import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  auth,
  formatThaiAuthError,
  GOOGLE_SIGN_IN_TIMEOUT_MS,
  isPermissionDeniedAuthError,
  resolveGoogleRedirectResult,
  signInWithGoogleSmart,
  signInWithGoogleViaRedirect,
} from '../lib/firebase';
import {
  getOrCreateUserProfile,
  getUserMemoryProfile,
  saveUserMemoryProfile,
  recordAuditLog,
} from '../services/firestoreService';
import type { UserMemoryProfile, UserProfile } from '../types/engineering';

export const ADMIN_EMAIL = 'frongsophonwit@gmail.com';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  memoryProfile: UserMemoryProfile | null;
  authReady: boolean;
  signingIn: boolean;
  authError: string | null;
  localMode: boolean;
  isAdmin: boolean;
  isStrictAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  clearAuthError: () => void;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateMemoryProfile: (
    updates: Omit<UserMemoryProfile, 'uid' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [memoryProfile, setMemoryProfile] = useState<UserMemoryProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [localMode, setLocalMode] = useState(false);
  const redirectCheckedRef = useRef(false);
  const localModeRef = useRef(false);

  const activateLocalMode = useCallback(() => {
    localModeRef.current = true;
    setUser(null);
    setProfile({
      uid: 'guest',
      displayName: 'Guest Engineer',
      email: '',
      role: 'User',
      department: 'Engineering & Maintenance',
    });
    setMemoryProfile({
      uid: 'guest',
      displayName: 'Guest Engineer',
      jobTitle: 'User',
      specialty: 'All-Discipline',
      responseStyle: 'step_by_step',
      managedAssets: '',
      notes: '',
    });
    setAuthError(null);
    setSigningIn(false);
    setLocalMode(true);
    setAuthReady(true);
  }, []);

  const loadProfile = useCallback(async (u: User) => {
    const fallbackProfile: UserProfile = {
      uid: u.uid,
      displayName: u.displayName || u.email?.split('@')[0] || 'Engineer',
      email: u.email || '',
      role:
        u.emailVerified && u.email?.toLowerCase() === ADMIN_EMAIL
          ? 'Administrator'
          : 'User',
      department: 'Engineering & Maintenance',
    };
    const fallbackMemory: UserMemoryProfile = {
      uid: u.uid,
      displayName: fallbackProfile.displayName,
      jobTitle: fallbackProfile.role,
      specialty: 'All-Discipline',
      responseStyle: 'step_by_step',
      managedAssets: '',
      notes: '',
    };

    // Set an immediate baseline profile so signed-in users never stall if Firestore is slow or offline
    setProfile((prev) => (prev?.uid === u.uid ? prev : fallbackProfile));
    setAuthError(null);

    try {
      const p = await getOrCreateUserProfile(
        u.uid,
        u.displayName || 'Engineer',
        u.email || '',
        u.emailVerified
      );
      setProfile(p);
      try {
        const mem = await getUserMemoryProfile(u.uid, p.displayName);
        setMemoryProfile(mem);
      } catch {
        setMemoryProfile((prev) =>
          prev?.uid === u.uid
            ? prev
            : {
                ...fallbackMemory,
                displayName: p.displayName,
                jobTitle: p.role,
              }
        );
      }
    } catch {
      // Keep the immediate fallback profile silently without locking out an authenticated user
      setProfile((prev) => (prev?.uid === u.uid ? prev : fallbackProfile));
      setMemoryProfile((prev) => (prev?.uid === u.uid ? prev : fallbackMemory));
    }
  }, []);

  useEffect(() => {
    let active = true;

    // 1. Collect redirect sign-in result (for mobile/PWA fallback) without hanging boot
    if (!redirectCheckedRef.current) {
      redirectCheckedRef.current = true;
      void resolveGoogleRedirectResult(8_000)
        .then(async (redirectCred) => {
          if (!active) return;
          if (redirectCred?.user) {
            setUser(redirectCred.user);
            await loadProfile(redirectCred.user);
            void recordAuditLog({
              action: 'USER_LOGIN',
              resourceType: 'auth',
              resourceId: redirectCred.user.uid,
              details: 'Signed in via Google Redirect Authentication',
            }).catch(() => undefined);
          }
        })
        .catch((err) => {
          if (!active) return;
          if (isPermissionDeniedAuthError(err)) {
            activateLocalMode();
          } else {
            setAuthError(formatThaiAuthError(err));
          }
        })
        .finally(() => {
          if (active) setSigningIn(false);
        });
    }

    // 2. Listen to Firebase auth state continuously
    let unsub: (() => void) | undefined;
    try {
      unsub = onAuthStateChanged(
        auth,
        async (firebaseUser) => {
          if (!active) return;
          setUser(firebaseUser);
          if (firebaseUser) {
            localModeRef.current = false;
            setLocalMode(false);
            await loadProfile(firebaseUser);
            if (active) setSigningIn(false);
          } else if (!localModeRef.current) {
            setProfile(null);
            setMemoryProfile(null);
          }
          if (active) setAuthReady(true);
        },
        (err) => {
          if (!active) return;
          if (isPermissionDeniedAuthError(err)) {
            activateLocalMode();
          } else {
            setAuthError(formatThaiAuthError(err));
            setAuthReady(true);
          }
        }
      );
    } catch (err) {
      if (isPermissionDeniedAuthError(err)) {
        activateLocalMode();
      } else {
        setAuthError(formatThaiAuthError(err));
        setAuthReady(true);
      }
    }

    // Safety fallback so authReady never stalls on offline/slow mobile networks
    const bootGuard = setTimeout(() => {
      if (active) setAuthReady(true);
    }, 6_000);

    return () => {
      active = false;
      clearTimeout(bootGuard);
      unsub?.();
    };
  }, [activateLocalMode, loadProfile]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    let safetyTimer: ReturnType<typeof setTimeout> | undefined;

    try {
      // Extra UI-level watchdog in case redirect/popup hangs silently on mobile webviews
      safetyTimer = setTimeout(() => {
        setSigningIn(false);
        setAuthError(formatThaiAuthError({ code: 'auth/timeout' }));
      }, GOOGLE_SIGN_IN_TIMEOUT_MS + 500);

      await signInWithGoogleSmart();
      // Clear watchdog as soon as Firebase Auth returns so Firestore latency cannot trigger a false timeout
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = undefined;
      }

      // Redirect navigation returns to this page; resolveGoogleRedirectResult
      // processes the result during page startup.
    } catch (err) {
      setAuthError(formatThaiAuthError(err));
      setSigningIn(false);
    } finally {
      if (safetyTimer) clearTimeout(safetyTimer);
    }
  }, [loadProfile]);

  const signInWithGoogleRedirect = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    let safetyTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      safetyTimer = setTimeout(() => {
        setSigningIn(false);
        setAuthError(formatThaiAuthError({ code: 'auth/timeout' }));
      }, GOOGLE_SIGN_IN_TIMEOUT_MS);
      await signInWithGoogleViaRedirect();
    } catch (err) {
      setAuthError(formatThaiAuthError(err));
      setSigningIn(false);
    } finally {
      if (safetyTimer) clearTimeout(safetyTimer);
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      if (auth.currentUser) {
        void recordAuditLog({
          action: 'USER_LOGOUT',
          resourceType: 'auth',
          resourceId: auth.currentUser.uid,
          details: 'Signed out',
        }).catch(() => undefined);
      }
      await signOut(auth);
      localModeRef.current = false;
      setLocalMode(false);
      setProfile(null);
      setMemoryProfile(null);
      setAuthError(null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ออกจากระบบไม่สำเร็จ');
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) {
      await loadProfile(user);
    }
  }, [user, loadProfile]);

  const updateMemoryProfile = useCallback(
    async (updates: Omit<UserMemoryProfile, 'uid' | 'createdAt' | 'updatedAt'>) => {
      if (!user) {
        const now = new Date().toISOString();
        const localSaved: UserMemoryProfile = {
          uid: 'guest',
          ...updates,
          createdAt: memoryProfile?.createdAt || now,
          updatedAt: now,
        };
        try {
          window.localStorage.setItem('field_diag_local_memory_v1', JSON.stringify(localSaved));
        } catch {
          // Ignore storage errors
        }
        setMemoryProfile(localSaved);
        return;
      }
      const saved = await saveUserMemoryProfile(user.uid, updates);
      setMemoryProfile(saved);
    },
    [user, memoryProfile?.createdAt]
  );

  const isStrictAdmin =
    Boolean(user?.emailVerified) && user?.email?.toLowerCase() === ADMIN_EMAIL;
  const isAdmin = isStrictAdmin || profile?.role === 'Administrator';

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        memoryProfile,
        authReady,
        signingIn,
        authError,
        localMode,
        isAdmin,
        isStrictAdmin,
        signInWithGoogle,
        signInWithGoogleRedirect,
        clearAuthError,
        logout,
        refreshProfile,
        updateMemoryProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

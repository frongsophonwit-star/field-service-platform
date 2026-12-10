import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { MemberPlan, MemberProfile, MemberStatus, ServiceLogEntry } from '../types/diagnostic';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance() {
  try {
    // Disable Fetch ReadableStream (useFetchStreams: false) and force XHR long-polling
    // to prevent 10-second WebChannel hangs behind mobile carriers, proxies, or preview iframes.
    const settings = {
      experimentalForceLongPolling: true,
      experimentalLongPollingOptions: { timeoutSeconds: 15 },
      useFetchStreams: false
    } as Parameters<typeof initializeFirestore>[1];

    return initializeFirestore(app, settings, firebaseConfig.firestoreDatabaseId);
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied on test/connection still proves server connectivity
    return true;
  }
}

void testFirestoreConnection();

export function normalizePlate(raw: string): string {
  return raw.trim().replace(/\s+/g, '').toUpperCase().slice(0, 64);
}

function sanitizeCodeList(codes: string[]): string[] {
  return codes
    .filter((c) => typeof c === 'string' && c.trim().length > 0)
    .map((c) => c.trim().slice(0, 32))
    .slice(0, 25);
}

function sanitizeDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `log_${Date.now()}`;
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGoogle(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export function subscribeUserServiceLogs(
  uid: string,
  onData: (logs: ServiceLogEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'serviceLogs';
  const q = query(collection(db, path), where('ownerId', '==', uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const sortedDocs = [...snapshot.docs].sort((a, b) => {
        const ta = a.data().createdAt?.toMillis?.() ?? 0;
        const tb = b.data().createdAt?.toMillis?.() ?? 0;
        return tb - ta;
      });
      const items: ServiceLogEntry[] = sortedDocs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? uid),
          source: 'cloud',
          timestamp: String(data.timestamp ?? ''),
          brand: String(data.brand ?? ''),
          modelName: String(data.modelName ?? ''),
          ecuUnit: String(data.ecuUnit ?? ''),
          plateOrVin: String(data.plateOrVin ?? ''),
          plateNormalized: String(data.plateNormalized ?? ''),
          connectionMode: (data.connectionMode ?? 'simulation') as ServiceLogEntry['connectionMode'],
          action: (data.action ?? 'scan') as ServiceLogEntry['action'],
          codesFound: Array.isArray(data.codesFound) ? data.codesFound.map(String) : [],
          codesCleared: Array.isArray(data.codesCleared) ? data.codesCleared.map(String) : [],
          remainingCodes: Array.isArray(data.remainingCodes) ? data.remainingCodes.map(String) : [],
          technicianNote: String(data.technicianNote ?? '')
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function saveCloudServiceLog(
  uid: string,
  entry: ServiceLogEntry,
  jobId?: string
): Promise<void> {
  const safeId = sanitizeDocId(entry.id);
  const path = `serviceLogs/${safeId}`;
  const plateTrimmed = entry.plateOrVin.trim().slice(0, 64);

  const payload = {
    ownerId: uid,
    timestamp: (entry.timestamp || new Date().toISOString()).slice(0, 64),
    createdAt: serverTimestamp(),
    brand: (entry.brand || 'Unknown').slice(0, 60),
    modelName: (entry.modelName || 'Unknown').slice(0, 120),
    ecuUnit: (entry.ecuUnit || 'Standard ECU').slice(0, 120),
    plateOrVin: plateTrimmed,
    plateNormalized: normalizePlate(plateTrimmed),
    connectionMode: entry.connectionMode,
    action: entry.action,
    codesFound: sanitizeCodeList(entry.codesFound),
    codesCleared: sanitizeCodeList(entry.codesCleared),
    remainingCodes: sanitizeCodeList(entry.remainingCodes),
    technicianNote: entry.technicianNote.trim().slice(0, 500),
    job_id: jobId?.trim().slice(0, 80) || null
  };

  try {
    await setDoc(doc(db, 'serviceLogs', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudServiceLogDetails(
  logId: string,
  plateOrVin: string,
  technicianNote: string
): Promise<void> {
  const safeId = sanitizeDocId(logId);
  const path = `serviceLogs/${safeId}`;
  const plateTrimmed = plateOrVin.trim().slice(0, 64);
  try {
    await updateDoc(doc(db, 'serviceLogs', safeId), {
      plateOrVin: plateTrimmed,
      plateNormalized: normalizePlate(plateTrimmed),
      technicianNote: technicianNote.trim().slice(0, 500)
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudServiceLog(logId: string): Promise<void> {
  const safeId = sanitizeDocId(logId);
  const path = `serviceLogs/${safeId}`;
  try {
    await deleteDoc(doc(db, 'serviceLogs', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const VALID_MEMBER_PLANS: readonly MemberPlan[] = ['free', 'pro_trial', 'pro_monthly', 'pro_yearly'];
const VALID_MEMBER_STATUSES: readonly MemberStatus[] = ['active', 'cancelled'];

export function isProMember(profile: MemberProfile | null): boolean {
  if (!profile) return false;
  if (profile.status !== 'active' || profile.plan === 'free') return false;
  if (profile.expiresAtIso) {
    const expiryMs = Date.parse(profile.expiresAtIso);
    if (!Number.isNaN(expiryMs) && expiryMs < Date.now()) {
      return false;
    }
  }
  return true;
}

export function computePlanExpiryIso(plan: MemberPlan): string {
  if (plan === 'free') return '';
  const now = new Date();
  const days = plan === 'pro_trial' ? 7 : plan === 'pro_monthly' ? 30 : 365;
  now.setDate(now.getDate() + days);
  return now.toISOString().slice(0, 64);
}

export function subscribeMemberProfile(
  uid: string,
  onData: (profile: MemberProfile | null) => void,
  onError?: (err: Error) => void
): () => void {
  const safeUid = sanitizeDocId(uid);
  const path = `memberProfiles/${safeUid}`;
  return onSnapshot(
    doc(db, 'memberProfiles', safeUid),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      const data = snapshot.data();
      const rawPlan = String(data.plan ?? 'free') as MemberPlan;
      const rawStatus = String(data.status ?? 'active') as MemberStatus;
      onData({
        ownerId: String(data.ownerId ?? safeUid),
        plan: VALID_MEMBER_PLANS.includes(rawPlan) ? rawPlan : 'free',
        status: VALID_MEMBER_STATUSES.includes(rawStatus) ? rawStatus : 'active',
        shopName: String(data.shopName ?? '').slice(0, 100),
        expiresAtIso: String(data.expiresAtIso ?? '').slice(0, 64),
        source: 'cloud'
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function activateMemberPlan(
  uid: string,
  plan: MemberPlan,
  shopName = ''
): Promise<MemberProfile> {
  const safeUid = sanitizeDocId(uid);
  const path = `memberProfiles/${safeUid}`;
  const cleanShop = shopName.trim().slice(0, 100);
  const status: MemberStatus = plan === 'free' ? 'cancelled' : 'active';
  const expiresAtIso = computePlanExpiryIso(plan);
  const docRef = doc(db, 'memberProfiles', safeUid);

  try {
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await setDoc(docRef, {
        ownerId: safeUid,
        plan,
        status,
        shopName: cleanShop,
        expiresAtIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } else {
      await updateDoc(docRef, {
        plan,
        status,
        shopName: cleanShop,
        expiresAtIso,
        updatedAt: serverTimestamp()
      });
    }
    return {
      ownerId: safeUid,
      plan,
      status,
      shopName: cleanShop,
      expiresAtIso,
      source: 'cloud'
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}


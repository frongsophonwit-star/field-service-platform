import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  browserLocalPersistence,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  type UserCredential,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createResilientFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createResilientFirestore();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Ensure local persistence so mobile/PWA redirect returns stay signed in
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence errors in restricted private/iframe browsers
});

export const GOOGLE_SIGN_IN_TIMEOUT_MS = 12_000;

const POPUP_FALLBACK_ERROR_CODES = new Set([
  'auth/popup-blocked',
  'auth/cancelled-popup-request',
  'auth/operation-not-supported-in-this-environment',
  'auth/web-storage-unsupported',
]);

export function isMobileOrStandalonePwa(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const standalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  const mobileUa = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(
    navigator.userAgent || ''
  );
  return standalone || mobileUa;
}

export function extractFirebaseAuthCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const match = msg.match(/auth\/[a-z0-9-]+/i);
  return match ? match[0].toLowerCase() : '';
}

export function isPermissionDeniedAuthError(error: unknown): boolean {
  const rawCode =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: unknown }).code
      : undefined;
  const code = extractFirebaseAuthCode(error);
  if (
    rawCode === 'PERMISSION_DENIED' ||
    rawCode === 'permission-denied' ||
    rawCode === 'auth/permission-denied' ||
    code === 'permission-denied' ||
    code === 'auth/permission-denied'
  ) {
    return true;
  }

  if (typeof error === 'object' && error !== null) {
    const typedError = error as {
      response?: { status?: unknown };
      status?: unknown;
    };
    if (typedError.response?.status === 403 || typedError.status === 403) return true;
  }

  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  return /(?:403|PERMISSION_DENIED)/i.test(message);
}

export function isPopupFallbackAuthError(error: unknown): boolean {
  const code = extractFirebaseAuthCode(error);
  return POPUP_FALLBACK_ERROR_CODES.has(code);
}

export function formatThaiAuthError(error: unknown): string {
  const code = extractFirebaseAuthCode(error);
  const host = typeof window !== 'undefined' ? window.location.hostname : 'โดเมนนี้';

  switch (code) {
    case 'auth/unauthorized-domain':
      return `โดเมน ${host} ยังไม่ได้เพิ่มใน Firebase Authorized domains กรุณาเพิ่มโดเมนนี้ใน Firebase Console → Authentication → Settings`;
    case 'auth/popup-closed-by-user':
      return 'ปิดหน้าต่างเข้าสู่ระบบก่อนเสร็จสมบูรณ์ กรุณากดลองใหม่อีกครั้ง';
    case 'auth/popup-blocked':
      return 'เบราว์เซอร์บล็อกหน้าต่าง Popup กรุณากดลองใหม่อีกครั้งหรือใช้ปุ่มเข้าสู่ระบบแบบเปลี่ยนหน้า (Redirect)';
    case 'auth/network-request-failed':
      return 'เครือข่ายขัดข้อง ไม่สามารถเชื่อมต่อ Google ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
    case 'auth/timeout':
      return `การเชื่อมต่อเข้าสู่ระบบค้างเกิน 12 วินาที (อาจถูกบล็อก Popup บนมือถือ หรือโดเมน ${host} ยังไม่ได้เพิ่มใน Firebase Authorized domains) กรุณากดลองใหม่`;
    case 'auth/too-many-requests':
      return 'มีการลองเข้าสู่ระบบถี่เกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง';
    default: {
      const raw = error instanceof Error ? error.message : '';
      return raw
        ? `เข้าสู่ระบบไม่สำเร็จ (${raw.slice(0, 140)}) กรุณากดลองใหม่อีกครั้ง`
        : 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณากดลองใหม่อีกครั้ง';
    }
  }
}

export interface SmartGoogleSignInResult {
  mode: 'popup' | 'redirect';
  credential: UserCredential | null;
}

/**
 * Reliable Google Sign-In for Desktop, Mobile, and Standalone PWA:
 * 1. Tries signInWithPopup first with a strict 12s timeout guard.
 * 2. Automatically falls back to signInWithRedirect on popup/mobile/PWA errors
 *    (auth/popup-blocked, auth/cancelled-popup-request, auth/operation-not-supported-in-this-environment).
 */
export async function signInWithGoogleSmart(
  timeoutMs: number = GOOGLE_SIGN_IN_TIMEOUT_MS
): Promise<SmartGoogleSignInResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error('auth/timeout') as Error & { code?: string };
      err.code = 'auth/timeout';
      reject(err);
    }, timeoutMs);
  });

  try {
    const credential = await Promise.race([
      signInWithPopup(auth, googleProvider),
      timeoutPromise,
    ]);
    return { mode: 'popup', credential };
  } catch (err) {
    if (isPopupFallbackAuthError(err)) {
      // Automatically switch to full-page redirect flow for mobile / PWA / popup-blocked browsers
      await signInWithRedirect(auth, googleProvider);
      return { mode: 'redirect', credential: null };
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Explicit redirect sign-in helper for mobile users retrying after a popup timeout.
 */
export async function signInWithGoogleViaRedirect(): Promise<void> {
  await signInWithRedirect(auth, googleProvider);
}

/**
 * Safely collects any pending Google redirect login result on page startup
 * with a non-hanging timeout so the app never freezes on boot.
 */
export async function resolveGoogleRedirectResult(
  timeoutMs: number = 8_000
): Promise<UserCredential | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    return await Promise.race([getRedirectResult(auth), timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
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
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore is currently offline; retrying automatically when network recovers.');
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}

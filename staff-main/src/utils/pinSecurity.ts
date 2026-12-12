import type { OrgRoleCode } from '../../../packages/contracts/src/org-rbac';
import type { AppPermissionKey, AppUser, UserAccessRole } from '../types';
import { ALL_APP_PERMISSIONS } from '../types';
import { safeJsonParse, safeStorageSet } from './safeStorage';

export const PIN_MIN_LENGTH = 4;
export const PIN_MAX_LENGTH = 6;
export const PIN_REGEX = /^\d{4,6}$/;
export const TEMP_PIN_TTL_MINUTES = 15;
export const TEMP_PIN_TTL_MS = TEMP_PIN_TTL_MINUTES * 60 * 1000;

export const LOCAL_PIN_STORE_KEY = 'techflow_local_pin_store_v1';

export type PinSyncMode = 'SYNCED_BACKEND' | 'LOCAL_DEVICE_ONLY';
export type PinStatusKind = 'SET' | 'TEMPORARY' | 'LOCKED' | 'UNSET';

export type PinValidationErrorCode =
  | 'INVALID_CURRENT_FORMAT'
  | 'INVALID_NEW_FORMAT'
  | 'SAME_AS_CURRENT';

export interface PinStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface LocalPinRecord {
  userId: string;
  userName?: string;
  accessRole?: UserAccessRole;
  department?: string;
  permissions?: AppPermissionKey[];
  pinHash: string;
  pinSalt: string;
  updatedAt: string;
  syncMode: PinSyncMode;
  isTemporary?: boolean;
  tempExpiresAt?: string;
  tempIssuedBy?: string;
  tempReason?: string;
  locked?: boolean;
}

export interface LocalFallbackAccountSpec {
  id: string;
  staffId: string;
  name: string;
  orgRole: OrgRoleCode;
  departmentCode: string;
  departmentName: string;
  accessRole: UserAccessRole;
  defaultPin: string;
  permissions: AppPermissionKey[];
}

export const LOCAL_FALLBACK_ACCOUNTS: readonly LocalFallbackAccountSpec[] = [
  {
    id: 'USR-ADMIN',
    staffId: 'EMP-ADMIN',
    name: 'ผู้ดูแลระบบเริ่มต้น (Admin)',
    orgRole: 'PRESIDENT',
    departmentCode: 'EXEC',
    departmentName: 'ผู้จัดการอาคาร (Manager)',
    accessRole: 'Admin',
    defaultPin: '9999',
    permissions: [...ALL_APP_PERMISSIONS],
  },
  {
    id: 'CHIEF-01',
    staffId: 'CHIEF-01',
    name: 'หัวหน้าช่างอาคาร',
    orgRole: 'CHIEF_ENG',
    departmentCode: 'ENG',
    departmentName: 'แผนกช่างอาคาร (MEP)',
    accessRole: 'Dept Head',
    defaultPin: '110826',
    permissions: ['home', 'staff', 'form', 'portal', 'employees', 'settings'],
  },
  {
    id: 'HK-LEAD-01',
    staffId: 'HK-LEAD-01',
    name: 'หัวหน้าแม่บ้าน',
    orgRole: 'HOUSEKEEPING',
    departmentCode: 'HK',
    departmentName: 'แผนกแม่บ้าน (Housekeeping)',
    accessRole: 'Dept Head',
    defaultPin: '220826',
    permissions: ['home', 'staff', 'form', 'portal', 'employees', 'settings'],
  },
  {
    id: 'SEC-LEAD-01',
    staffId: 'SEC-LEAD-01',
    name: 'หัวหน้า รปภ.',
    orgRole: 'SECURITY',
    departmentCode: 'SEC',
    departmentName: 'แผนก รปภ. (Security)',
    accessRole: 'Dept Head',
    defaultPin: '330826',
    permissions: ['home', 'staff', 'form', 'portal', 'employees', 'settings'],
  },
  {
    id: 'FIN-LEAD-01',
    staffId: 'FIN-LEAD-01',
    name: 'หัวหน้าฝ่ายบัญชีการเงิน',
    orgRole: 'FINANCE',
    departmentCode: 'FIN',
    departmentName: 'แผนกบัญชีการเงิน (Finance)',
    accessRole: 'Dept Head',
    defaultPin: '440826',
    permissions: ['home', 'staff', 'quotations', 'summary', 'employees', 'settings'],
  },
  {
    id: 'MGR-01',
    staffId: 'MGR-01',
    name: 'ผู้จัดการอาคาร',
    orgRole: 'MANAGER',
    departmentCode: 'MGT',
    departmentName: 'ผู้จัดการอาคาร (Manager)',
    accessRole: 'Admin',
    defaultPin: '550826',
    permissions: [...ALL_APP_PERMISSIONS],
  },
  {
    id: 'VP-01',
    staffId: 'VP-01',
    name: 'รองประธาน',
    orgRole: 'VP',
    departmentCode: 'EXEC',
    departmentName: 'ผู้จัดการอาคาร (Manager)',
    accessRole: 'Admin',
    defaultPin: '660826',
    permissions: ['home', 'summary', 'quotations', 'portal', 'settings'],
  },
  {
    id: 'PRES-01',
    staffId: 'PRES-01',
    name: 'ประธานบริษัท',
    orgRole: 'PRESIDENT',
    departmentCode: 'EXEC',
    departmentName: 'ผู้จัดการอาคาร (Manager)',
    accessRole: 'Admin',
    defaultPin: '770826',
    permissions: [...ALL_APP_PERMISSIONS],
  },
] as const;

/**
 * Normalizes a PIN input as a strict digit string without ever converting to Number,
 * guaranteeing leading zeros (e.g. "0619", "004210") are always preserved.
 */
export function normalizePinString(raw: unknown): string {
  if (typeof raw === 'string') {
    return raw.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH);
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return String(Math.trunc(Math.abs(raw))).replace(/\D/g, '').slice(0, PIN_MAX_LENGTH);
  }
  return '';
}

export function sanitizePinInput(raw: string): string {
  return normalizePinString(raw);
}

export function isValidPinFormat(pin: string): boolean {
  return typeof pin === 'string' && PIN_REGEX.test(pin);
}

export function validatePersonalPinChange(
  currentPinRaw: string,
  newPinRaw: string
):
  | { ok: true; currentPin: string; newPin: string }
  | { ok: false; code: PinValidationErrorCode; error: string } {
  const currentPin = sanitizePinInput(currentPinRaw);
  const newPin = sanitizePinInput(newPinRaw);

  if (!isValidPinFormat(currentPin)) {
    return {
      ok: false,
      code: 'INVALID_CURRENT_FORMAT',
      error: 'รหัส PIN เดิมต้องเป็นตัวเลข 4–6 หลัก',
    };
  }
  if (!isValidPinFormat(newPin)) {
    return {
      ok: false,
      code: 'INVALID_NEW_FORMAT',
      error: 'รหัส PIN ใหม่ต้องเป็นตัวเลข 4–6 หลัก',
    };
  }
  if (newPin === currentPin) {
    return {
      ok: false,
      code: 'SAME_AS_CURRENT',
      error: 'รหัส PIN ใหม่ต้องไม่ซ้ำกับรหัสเดิม',
    };
  }
  return { ok: true, currentPin, newPin };
}

export function mapPinChangeHttpError(status: number, serverError?: string | null): string {
  const cleaned = typeof serverError === 'string' ? serverError.trim() : '';
  if (status === 401) {
    if (cleaned && /เดิม|ไม่ถูกต้อง|PIN/i.test(cleaned)) {
      return cleaned;
    }
    return 'รหัส PIN เดิมไม่ถูกต้อง';
  }
  if (status === 409) {
    return cleaned || 'รหัส PIN ใหม่นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณาใช้รหัสอื่น';
  }
  if (status === 400) {
    return cleaned || 'รหัส PIN ใหม่ต้องเป็นตัวเลข 4–6 หลัก';
  }
  if (status === 403) {
    return cleaned || 'บัญชีนี้ถูกระงับหรือไม่มีสิทธิ์ดำเนินการเปลี่ยนรหัส PIN';
  }
  if (status === 404) {
    return cleaned || 'ไม่พบบัญชีผู้ใช้งานนี้บนเซิร์ฟเวอร์';
  }
  if (cleaned) return cleaned;
  return `ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เปลี่ยนรหัส PIN ได้ (HTTP ${Number(status) || 0})`;
}

export function isLocalFallbackAuthToken(token?: string | null): boolean {
  if (!token || typeof token !== 'string') return false;
  return (
    token === 'offline-verified' ||
    token.startsWith('local-jwt-') ||
    token.startsWith('dept-head:')
  );
}

// ============================================================================
// Pure TypeScript SHA-256 (FIPS 180-4) for Zero-Plaintext Local PIN Storage
// ============================================================================

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr32(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha256Hex(message: string): string {
  const utf8 = new TextEncoder().encode(message);
  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(utf8);
  padded[utf8.length] = 0x80;

  const view = new DataView(padded.buffer);
  const hiBits = Math.floor(bitLen / 0x100000000);
  const loBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, hiBits, false);
  view.setUint32(paddedLen - 4, loBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((v) => v.toString(16).padStart(8, '0'))
    .join('');
}

function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function hashPinWithSalt(pin: string, salt: string): string {
  let digest = sha256Hex(`techflow-pin-v1:${salt}:${pin}`);
  for (let i = 0; i < 64; i += 1) {
    digest = sha256Hex(`${digest}:${salt}:${i}`);
  }
  return digest;
}

export function createSaltedPinHash(pin: string): { pinHash: string; pinSalt: string } {
  const pinSalt = generateSaltHex();
  const pinHash = hashPinWithSalt(pin, pinSalt);
  return { pinHash, pinSalt };
}

export function verifyPinHash(candidatePin: string, pinHash: string, pinSalt: string): boolean {
  if (!candidatePin || !pinHash || !pinSalt) return false;
  const computed = hashPinWithSalt(candidatePin, pinSalt);
  if (computed.length !== pinHash.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i += 1) {
    diff |= computed.charCodeAt(i) ^ pinHash.charCodeAt(i);
  }
  return diff === 0;
}

export function generateSecureTemporaryPin(length: 4 | 5 | 6 = 6): string {
  const len = length === 4 || length === 5 ? length : 6;
  const bytes = new Uint8Array(len * 2);
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    let digits = '';
    for (let i = 0; i < len; i += 1) {
      digits += String(bytes[i] % 10);
    }
    // Avoid trivial all-same-digit PINs such as 000000 or 111111
    if (!/^(\d)\1+$/.test(digits)) {
      return digits;
    }
  }
  return '482916'.slice(0, len);
}

// ============================================================================
// Local PIN Store Helpers (Zero Plaintext)
// ============================================================================

function getBrowserStorage(storage?: PinStorageLike | null): PinStorageLike | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function readLocalPinStore(storage?: PinStorageLike | null): Record<string, LocalPinRecord> {
  const target = getBrowserStorage(storage);
  if (!target) return {};
  try {
    const raw = target.getItem(LOCAL_PIN_STORE_KEY);
    const parsed = safeJsonParse<Record<string, LocalPinRecord> | null>(raw, null);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed;
  } catch {
    return {};
  }
}

export function writeLocalPinStore(
  records: Record<string, LocalPinRecord>,
  storage?: PinStorageLike | null
): void {
  const target = getBrowserStorage(storage);
  if (!target) return;
  safeStorageSet(LOCAL_PIN_STORE_KEY, records, target);
}

export function getLocalPinRecord(
  userId: string,
  storage?: PinStorageLike | null
): LocalPinRecord | null {
  if (!userId) return null;
  const store = readLocalPinStore(storage);
  return store[userId] || null;
}

export function isLocalPinDuplicate(
  candidatePinRaw: unknown,
  excludeUserId?: string | null,
  storage?: PinStorageLike | null
): boolean {
  const candidatePin = normalizePinString(candidatePinRaw);
  if (!isValidPinFormat(candidatePin)) return false;

  const store = readLocalPinStore(storage);
  for (const [uid, rec] of Object.entries(store)) {
    if (excludeUserId && uid === excludeUserId) continue;
    if (verifyPinHash(candidatePin, rec.pinHash, rec.pinSalt)) {
      return true;
    }
  }
  for (const acc of LOCAL_FALLBACK_ACCOUNTS) {
    if (excludeUserId && acc.id === excludeUserId) continue;
    if (store[acc.id]) continue;
    if (acc.defaultPin === candidatePin) {
      return true;
    }
  }
  return false;
}

export function registerLocalEmployeePin(params: {
  userId: string;
  userName: string;
  pin: string;
  accessRole?: UserAccessRole;
  department?: string;
  permissions?: AppPermissionKey[];
  syncMode?: PinSyncMode;
  storage?: PinStorageLike | null;
  nowFn?: () => number;
}): LocalPinRecord {
  const cleanedPin = normalizePinString(params.pin);
  if (!isValidPinFormat(cleanedPin)) {
    throw new Error('รหัส PIN ต้องเป็นตัวเลข 4–6 หลักเท่านั้น (เช่น 0619 หรือ 482916)');
  }
  if (isLocalPinDuplicate(cleanedPin, params.userId, params.storage)) {
    throw new Error('รหัส PIN นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณาใช้รหัสอื่น');
  }
  const now = params.nowFn ? params.nowFn() : Date.now();
  const { pinHash, pinSalt } = createSaltedPinHash(cleanedPin);
  const store = readLocalPinStore(params.storage);
  const record: LocalPinRecord = {
    userId: params.userId,
    userName: params.userName,
    accessRole: params.accessRole,
    department: params.department,
    permissions: Array.isArray(params.permissions) ? [...params.permissions] : undefined,
    pinHash,
    pinSalt,
    updatedAt: new Date(now).toISOString(),
    syncMode: params.syncMode || 'LOCAL_DEVICE_ONLY',
    isTemporary: false,
    tempExpiresAt: undefined,
    tempIssuedBy: undefined,
    tempReason: undefined,
    locked: false,
  };
  store[params.userId] = record;
  writeLocalPinStore(store, params.storage);
  return record;
}

export function markLocalPinSynced(
  params: {
    userId: string;
    userName?: string;
    newPin: string;
    syncMode?: PinSyncMode;
    storage?: PinStorageLike | null;
    nowFn?: () => number;
  }
): LocalPinRecord {
  const now = params.nowFn ? params.nowFn() : Date.now();
  const { pinHash, pinSalt } = createSaltedPinHash(normalizePinString(params.newPin));
  const store = readLocalPinStore(params.storage);
  const existing = store[params.userId];
  const record: LocalPinRecord = {
    userId: params.userId,
    userName: params.userName || existing?.userName,
    accessRole: existing?.accessRole,
    department: existing?.department,
    permissions: existing?.permissions,
    pinHash,
    pinSalt,
    updatedAt: new Date(now).toISOString(),
    syncMode: params.syncMode || 'SYNCED_BACKEND',
    isTemporary: false,
    tempExpiresAt: undefined,
    tempIssuedBy: undefined,
    tempReason: undefined,
    locked: false,
  };
  store[params.userId] = record;
  writeLocalPinStore(store, params.storage);
  return record;
}

export function setLocalPinLockedState(
  userId: string,
  locked: boolean,
  storage?: PinStorageLike | null
): void {
  if (!userId) return;
  const store = readLocalPinStore(storage);
  const existing = store[userId];
  if (!existing) return;
  store[userId] = { ...existing, locked };
  writeLocalPinStore(store, storage);
}

export function createOpaqueLocalSessionToken(userId: string, nowFn: () => number = () => Date.now()): string {
  const safeId = userId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'USER';
  const nonce = generateSaltHex().slice(0, 12);
  return `local-jwt-usr-${safeId}-${nowFn().toString(36)}-${nonce}`;
}

export function findLocalFallbackAccount(userId: string): LocalFallbackAccountSpec | null {
  return LOCAL_FALLBACK_ACCOUNTS.find((a) => a.id === userId) || null;
}

export function buildLocalFallbackAppUser(
  account: LocalFallbackAccountSpec,
  options?: {
    customNames?: Record<string, string>;
    mustChangePin?: boolean;
    temporaryPinExpiresAt?: string;
    pinSyncMode?: PinSyncMode;
    nowIso?: string;
  }
): AppUser {
  const nowIso = options?.nowIso || new Date().toISOString();
  const displayName =
    options?.customNames?.[account.id] ||
    options?.customNames?.[account.name] ||
    account.name;

  return {
    id: account.id,
    name: displayName,
    accessRole: account.accessRole,
    orgRole: account.orgRole,
    department: account.departmentName,
    active: true,
    permissions: [...account.permissions],
    hasPin: true,
    mustChangePin: Boolean(options?.mustChangePin),
    temporaryPinExpiresAt: options?.temporaryPinExpiresAt,
    pinSyncMode: options?.pinSyncMode || 'LOCAL_DEVICE_ONLY',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export type LocalPinLoginResult =
  | {
      ok: true;
      token: string;
      user: AppUser;
      isTemporaryPin: boolean;
      temporaryPinExpiresAt?: string;
      syncMode: PinSyncMode;
    }
  | {
      ok: false;
      matchedRecord: boolean;
      expiredTemporary?: boolean;
      locked?: boolean;
      error?: string;
    };

export function verifyLocalFallbackLogin(
  candidatePinRaw: string,
  options?: {
    storage?: PinStorageLike | null;
    nowFn?: () => number;
    customNames?: Record<string, string>;
  }
): LocalPinLoginResult {
  const candidatePin = sanitizePinInput(candidatePinRaw);
  if (!isValidPinFormat(candidatePin)) {
    return { ok: false, matchedRecord: false };
  }

  const now = options?.nowFn ? options.nowFn() : Date.now();
  const nowIso = new Date(now).toISOString();
  const store = readLocalPinStore(options?.storage);

  // 1. Check locally-managed PIN records (personal changes & 15-min temporary reset PINs)
  for (const record of Object.values(store)) {
    if (!verifyPinHash(candidatePin, record.pinHash, record.pinSalt)) {
      continue;
    }
    if (record.locked) {
      return {
        ok: false,
        matchedRecord: true,
        locked: true,
        error: 'บัญชีนี้ถูกล็อกการใช้งาน กรุณาติดต่อผู้จัดการอาคารหรือผู้ดูแลระบบ',
      };
    }
    if (record.isTemporary) {
      const expMs = record.tempExpiresAt ? Date.parse(record.tempExpiresAt) : NaN;
      if (!Number.isFinite(expMs) || now > expMs) {
        return {
          ok: false,
          matchedRecord: true,
          expiredTemporary: true,
          error:
            'รหัส PIN ชั่วคราวหมดอายุแล้ว (เกิน 15 นาที) กรุณาขอรีเซ็ต PIN ใหม่จากผู้จัดการอาคารหรือผู้ดูแลระบบ',
        };
      }
    }

    const fallbackSpec = findLocalFallbackAccount(record.userId);
    const user: AppUser = fallbackSpec
      ? buildLocalFallbackAppUser(fallbackSpec, {
          customNames: options?.customNames,
          mustChangePin: Boolean(record.isTemporary),
          temporaryPinExpiresAt: record.isTemporary ? record.tempExpiresAt : undefined,
          pinSyncMode: record.syncMode,
          nowIso,
        })
      : {
          id: record.userId,
          name: record.userName || record.userId,
          accessRole: record.accessRole || 'Staff',
          orgRole: record.accessRole === 'Admin' ? 'PRESIDENT' : record.accessRole === 'Dept Head' ? 'CHIEF_ENG' : 'TECH',
          department: record.department,
          active: true,
          permissions:
            record.permissions && record.permissions.length > 0
              ? Array.from(new Set<AppPermissionKey>([...record.permissions, 'settings']))
              : ['home', 'staff', 'form', 'portal', 'settings'],
          hasPin: true,
          mustChangePin: Boolean(record.isTemporary),
          temporaryPinExpiresAt: record.isTemporary ? record.tempExpiresAt : undefined,
          pinSyncMode: record.syncMode,
          createdAt: record.updatedAt || nowIso,
          updatedAt: record.updatedAt || nowIso,
        };

    return {
      ok: true,
      token: createOpaqueLocalSessionToken(user.id, () => now),
      user,
      isTemporaryPin: Boolean(record.isTemporary),
      temporaryPinExpiresAt: record.isTemporary ? record.tempExpiresAt : undefined,
      syncMode: record.syncMode,
    };
  }

  // 2. Check built-in local fallback accounts ONLY if that account has NO local PIN override
  for (const account of LOCAL_FALLBACK_ACCOUNTS) {
    if (store[account.id]) {
      // Account has already changed its PIN or has an active temporary PIN -> default PIN is revoked!
      continue;
    }
    if (account.defaultPin === candidatePin) {
      const user = buildLocalFallbackAppUser(account, {
        customNames: options?.customNames,
        mustChangePin: false,
        pinSyncMode: 'LOCAL_DEVICE_ONLY',
        nowIso,
      });
      return {
        ok: true,
        token: createOpaqueLocalSessionToken(user.id, () => now),
        user,
        isTemporaryPin: false,
        syncMode: 'LOCAL_DEVICE_ONLY',
      };
    }
  }

  return { ok: false, matchedRecord: false };
}

export function changeLocalFallbackPin(params: {
  userId: string;
  userName?: string;
  currentPin: string;
  newPin: string;
  storage?: PinStorageLike | null;
  nowFn?: () => number;
}): {
  token: string;
  syncMode: PinSyncMode;
  updatedAt: string;
  clearedTemporaryPin: boolean;
} {
  const validation = validatePersonalPinChange(params.currentPin, params.newPin);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const { currentPin, newPin } = validation;
  const now = params.nowFn ? params.nowFn() : Date.now();
  const store = readLocalPinStore(params.storage);
  const existing = store[params.userId];
  const fallbackSpec = findLocalFallbackAccount(params.userId);

  let currentMatched = false;
  let clearedTemporaryPin = false;

  if (existing) {
    if (existing.locked) {
      throw new Error('บัญชีนี้ถูกล็อกการใช้งาน ไม่สามารถเปลี่ยนรหัส PIN ได้');
    }
    if (existing.isTemporary && existing.tempExpiresAt) {
      const expMs = Date.parse(existing.tempExpiresAt);
      if (Number.isFinite(expMs) && now > expMs) {
        throw new Error('รหัส PIN ชั่วคราวหมดอายุแล้ว (เกิน 15 นาที) กรุณาขอรีเซ็ต PIN ใหม่');
      }
      clearedTemporaryPin = true;
    }
    currentMatched = verifyPinHash(currentPin, existing.pinHash, existing.pinSalt);
  } else if (fallbackSpec) {
    currentMatched = fallbackSpec.defaultPin === currentPin;
  }

  if (!currentMatched) {
    throw new Error('รหัส PIN เดิมไม่ถูกต้อง');
  }

  // Prevent collision with other local accounts
  for (const [otherId, rec] of Object.entries(store)) {
    if (otherId === params.userId) continue;
    if (verifyPinHash(newPin, rec.pinHash, rec.pinSalt)) {
      throw new Error('รหัส PIN ใหม่นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณาใช้รหัสอื่น');
    }
  }
  for (const acc of LOCAL_FALLBACK_ACCOUNTS) {
    if (acc.id === params.userId || store[acc.id]) continue;
    if (acc.defaultPin === newPin) {
      throw new Error('รหัส PIN ใหม่นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณาใช้รหัสอื่น');
    }
  }

  const updatedAt = new Date(now).toISOString();
  const { pinHash, pinSalt } = createSaltedPinHash(newPin);
  store[params.userId] = {
    userId: params.userId,
    userName: params.userName || existing?.userName || fallbackSpec?.name,
    pinHash,
    pinSalt,
    updatedAt,
    syncMode: 'LOCAL_DEVICE_ONLY',
    isTemporary: false,
    tempExpiresAt: undefined,
    tempIssuedBy: undefined,
    tempReason: undefined,
    locked: false,
  };
  writeLocalPinStore(store, params.storage);

  return {
    token: createOpaqueLocalSessionToken(params.userId, () => now),
    syncMode: 'LOCAL_DEVICE_ONLY',
    updatedAt,
    clearedTemporaryPin,
  };
}

export function issueTemporaryResetPinLocal(params: {
  targetUserId: string;
  targetUserName: string;
  reason: string;
  issuedBy: string;
  tempPin?: string;
  ttlMs?: number;
  storage?: PinStorageLike | null;
  nowFn?: () => number;
}): {
  temporaryPin: string;
  expiresAt: string;
  ttlMinutes: number;
} {
  const cleanedReason = (params.reason || '').trim();
  if (cleanedReason.length < 4) {
    throw new Error('กรุณาระบุเหตุผลการออกรหัส PIN ชั่วคราวอย่างน้อย 4 ตัวอักษร');
  }

  const temporaryPin = params.tempPin
    ? sanitizePinInput(params.tempPin)
    : generateSecureTemporaryPin(6);

  if (!isValidPinFormat(temporaryPin)) {
    throw new Error('รหัส PIN ชั่วคราวต้องเป็นตัวเลข 4–6 หลักเท่านั้น');
  }

  const now = params.nowFn ? params.nowFn() : Date.now();
  const ttlMs = Math.max(60_000, Number(params.ttlMs) || TEMP_PIN_TTL_MS);
  const expiresAt = new Date(now + ttlMs).toISOString();
  const ttlMinutes = Math.max(1, Math.round(ttlMs / 60_000));

  const store = readLocalPinStore(params.storage);
  const { pinHash, pinSalt } = createSaltedPinHash(temporaryPin);
  store[params.targetUserId] = {
    userId: params.targetUserId,
    userName: params.targetUserName,
    pinHash,
    pinSalt,
    updatedAt: new Date(now).toISOString(),
    syncMode: 'LOCAL_DEVICE_ONLY',
    isTemporary: true,
    tempExpiresAt: expiresAt,
    tempIssuedBy: params.issuedBy,
    tempReason: cleanedReason.slice(0, 240),
    locked: false,
  };
  writeLocalPinStore(store, params.storage);

  return { temporaryPin, expiresAt, ttlMinutes };
}

export function getUserPinStatusSummary(params: {
  userId: string;
  hasPin: boolean;
  active: boolean;
  storage?: PinStorageLike | null;
  nowFn?: () => number;
}): {
  kind: PinStatusKind;
  label: string;
  expiresAt?: string;
  remainingMinutes?: number;
  expired?: boolean;
} {
  const now = params.nowFn ? params.nowFn() : Date.now();
  const record = getLocalPinRecord(params.userId, params.storage);

  if (!params.active || record?.locked) {
    return { kind: 'LOCKED', label: 'ถูกล็อก' };
  }

  if (record?.isTemporary) {
    const expMs = record.tempExpiresAt ? Date.parse(record.tempExpiresAt) : NaN;
    const remainingMs = Number.isFinite(expMs) ? expMs - now : 0;
    const remainingMinutes = Math.max(0, Math.ceil(remainingMs / 60_000));
    return {
      kind: 'TEMPORARY',
      label: 'รอตั้งค่าใหม่ (Temporary)',
      expiresAt: record.tempExpiresAt,
      remainingMinutes,
      expired: remainingMs <= 0,
    };
  }

  if (params.hasPin || Boolean(record?.pinHash)) {
    return { kind: 'SET', label: 'ตั้งค่าแล้ว' };
  }

  return { kind: 'UNSET', label: 'ยังไม่ตั้งค่า' };
}

/**
 * Defense-in-depth scrubber to guarantee plaintext PIN values are NEVER written
 * into Audit Log summaries, before/after diffs, or reasons.
 */
export function redactPinFromAuditText(text: string): string {
  if (typeof text !== 'string' || !text) return '';
  return text
    .replace(/(?:pin|passcode|รหัส\s*pin)\s*[:=]\s*["']?\d{4,6}["']?/gi, 'PIN=[REDACTED]')
    .replace(/\b(temporaryPin|tempPin|newPin|currentPin)\s*[:=]\s*["']?\d{4,6}["']?/gi, '$1=[REDACTED]');
}

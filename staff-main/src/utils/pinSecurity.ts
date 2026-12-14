import { ALL_APP_PERMISSIONS, type AppUser } from '../types';

export const STAFF_PIN_REGEX = /^\d{6}$/;
export const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/i;

/**
 * Unified SHA-256 PIN Hash shared by web--main (Owner) and staff-main (USR-ADMIN).
 * Never store or log raw PIN digits in frontend source code.
 */
export const UNIFIED_ADMIN_PIN_HASH =
  '01fd4d10e2dc405cf1909b47689607a412808ecb8b11e98d588c270b3bf9d36a';

export function isValidStaffPin(pin: string): boolean {
  return STAFF_PIN_REGEX.test(String(pin || '').trim());
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyUnifiedAdminPin(
  pin: string,
  expectedHash: string = UNIFIED_ADMIN_PIN_HASH
): Promise<boolean> {
  const cleaned = String(pin || '').trim();
  if (!isValidStaffPin(cleaned)) return false;
  const targetHash = SHA256_HEX_REGEX.test(expectedHash.trim())
    ? expectedHash.trim().toLowerCase()
    : UNIFIED_ADMIN_PIN_HASH;
  const computed = await sha256Hex(cleaned);
  return computed === targetHash;
}

export function createUnifiedAdminUser(): AppUser {
  const nowIso = new Date().toISOString();
  return {
    id: 'USR-ADMIN',
    name: 'Admin',
    accessRole: 'Admin',
    active: true,
    permissions: [...ALL_APP_PERMISSIONS],
    hasPin: true,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

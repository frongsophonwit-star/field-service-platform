/**
 * Safe Storage & JSON Parser Utilities (App Stability Shield — Layer 2)
 * Prevents unhandled JSON.parse exceptions, prototype pollution, and localStorage QuotaExceededError crashes.
 */

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface SafeStorageSetResult {
  ok: boolean;
  quotaExceeded: boolean;
  error?: string;
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function stripDangerousKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousKeys(item));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      out[k] = stripDangerousKeys(v);
    }
    return out;
  }
  return value;
}

function resolveStorage(custom?: StorageLike | null): StorageLike | null {
  if (custom) return custom;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    /quota/i.test(String(e.message || ''))
  );
}

/**
 * Safely parses JSON without ever throwing. Strips prototype pollution keys on objects.
 */
export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed === null || parsed === undefined) return fallback;
    return stripDangerousKeys(parsed) as T;
  } catch {
    return fallback;
  }
}

/**
 * Safely reads and JSON-parses a key from localStorage (or provided storage).
 */
export function safeStorageGet<T>(
  key: string,
  fallback: T,
  storage?: StorageLike | null
): T {
  const store = resolveStorage(storage);
  if (!store) return fallback;
  try {
    const raw = store.getItem(key);
    return safeJsonParse<T>(raw, fallback);
  } catch {
    return fallback;
  }
}

/**
 * Safely reads a plain string from localStorage without throwing on restricted contexts.
 */
export function safeStorageGetString(
  key: string,
  fallback = '',
  storage?: StorageLike | null
): string {
  const store = resolveStorage(storage);
  if (!store) return fallback;
  try {
    const raw = store.getItem(key);
    return typeof raw === 'string' ? raw : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Safely serializes and writes a value to localStorage, guarding against QuotaExceededError
 * and restricted storage environments.
 */
export function safeStorageSet(
  key: string,
  value: unknown,
  storage?: StorageLike | null
): SafeStorageSetResult {
  const store = resolveStorage(storage);
  if (!store) {
    return { ok: false, quotaExceeded: false, error: 'Storage is unavailable' };
  }
  let serialized: string;
  try {
    serialized = typeof value === 'string' ? value : JSON.stringify(value);
  } catch (err) {
    return {
      ok: false,
      quotaExceeded: false,
      error: err instanceof Error ? err.message : 'Failed to serialize storage payload',
    };
  }
  try {
    store.setItem(key, serialized);
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    const quota = isQuotaExceededError(err);
    return {
      ok: false,
      quotaExceeded: quota,
      error: quota
        ? 'พื้นที่จัดเก็บข้อมูลบนอุปกรณ์เต็ม (QuotaExceededError)'
        : err instanceof Error
          ? err.message
          : 'Failed to write storage',
    };
  }
}

export function safeStorageRemove(
  key: string,
  storage?: StorageLike | null
): boolean {
  const store = resolveStorage(storage);
  if (!store || typeof store.removeItem !== 'function') return false;
  try {
    store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * Safe numeric formatting helper guarding against null/undefined/NaN before .toLocaleString().
 */
export function safeLocaleNumber(
  value: unknown,
  locale = 'th-TH',
  options?: Intl.NumberFormatOptions
): string {
  return (Number(value) || 0).toLocaleString(locale, options);
}

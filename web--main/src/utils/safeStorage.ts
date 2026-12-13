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
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new Event('storage-usage-changed'));
      } catch {
        // Ignore event dispatch issues
      }
    }
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    const quota = isQuotaExceededError(err);
    if (quota && typeof window !== 'undefined') {
      try {
        window.dispatchEvent(
          new CustomEvent('storage-quota-exceeded', { detail: { key } })
        );
      } catch {
        // Ignore event dispatch issues
      }
    }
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
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new Event('storage-usage-changed'));
      } catch {
        // Ignore
      }
    }
    return true;
  } catch {
    return false;
  }
}

export interface LocalStorageUsageStats {
  usedBytes: number;
  usedMb: number;
  limitMb: number;
  percentUsed: number;
  isNearFull: boolean;
  isCritical: boolean;
}

const DEFAULT_STORAGE_LIMIT_MB = 5.0;

/**
 * Estimates current localStorage footprint in UTF-16 bytes (~2 bytes/char in browsers).
 */
export function getLocalStorageUsage(
  limitMb = DEFAULT_STORAGE_LIMIT_MB
): LocalStorageUsageStats {
  const safeLimitMb = Math.max(1, Number(limitMb) || DEFAULT_STORAGE_LIMIT_MB);
  if (typeof window === 'undefined') {
    return {
      usedBytes: 0,
      usedMb: 0,
      limitMb: safeLimitMb,
      percentUsed: 0,
      isNearFull: false,
      isCritical: false,
    };
  }
  try {
    const ls = window.localStorage;
    let totalChars = 0;
    for (let i = 0; i < ls.length; i += 1) {
      const k = ls.key(i);
      if (k !== null) {
        const v = ls.getItem(k) || '';
        totalChars += k.length + v.length;
      }
    }
    const usedBytes = totalChars * 2;
    const usedMb = usedBytes / (1024 * 1024);
    const percentUsed = Math.min(100, Math.round((usedMb / safeLimitMb) * 100));
    return {
      usedBytes,
      usedMb,
      limitMb: safeLimitMb,
      percentUsed,
      isNearFull: percentUsed >= 75,
      isCritical: percentUsed >= 90,
    };
  } catch {
    return {
      usedBytes: 0,
      usedMb: 0,
      limitMb: safeLimitMb,
      percentUsed: 0,
      isNearFull: false,
      isCritical: false,
    };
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

/**
 * Safe HTTP Client with 18s AbortController Timeout & Strict JSON Content-Type Guard
 * (App Stability Shield — Layer 3)
 */
import { safeJsonParse } from './safeStorage';

export const DEFAULT_HTTP_TIMEOUT_MS = 18_000;

export type SyncDeliveryMode = 'SERVER_SYNCED' | 'LOCAL_DEVICE_ONLY';

export const SYNC_STATUS_BADGE_LABELS: Record<SyncDeliveryMode, string> = {
  SERVER_SYNCED: 'Synced to Server/Worker',
  LOCAL_DEVICE_ONLY: 'Local Device Only',
};

export interface SafeFetchOptions extends Omit<RequestInit, 'signal'> {
  timeoutMs?: number;
  signal?: AbortSignal | null;
  fetchImpl?: typeof fetch;
  /** When true, allows non-JSON content-type responses if body still parses as valid JSON (e.g. GAS text/plain). */
  allowTextJson?: boolean;
}

export interface SafeHttpJsonResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  rawText: string;
  contentType: string;
  error?: string;
  timedOut: boolean;
  isNetworkError: boolean;
  isNonJson: boolean;
  shouldFallbackLocal: boolean;
}

export interface SafeHttpTextResult {
  ok: boolean;
  status: number;
  text: string;
  finalUrl: string;
  contentType: string;
  error?: string;
  timedOut: boolean;
  isNetworkError: boolean;
}

export function getSyncStatusBadgeLabel(mode: SyncDeliveryMode): string {
  return SYNC_STATUS_BADGE_LABELS[mode];
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string };
  return e.name === 'AbortError' || /abort|timed out|timeout/i.test(String(e.message || ''));
}

export async function fetchWithTimeout(
  url: string,
  options: SafeFetchOptions = {}
): Promise<Response> {
  const {
    timeoutMs = DEFAULT_HTTP_TIMEOUT_MS,
    signal: externalSignal,
    fetchImpl = globalThis.fetch.bind(globalThis),
    ...restInit
  } = options;

  const controller = new AbortController();
  const effectiveTimeout = Math.max(500, Number(timeoutMs) || DEFAULT_HTTP_TIMEOUT_MS);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const isGasPost =
    /script\.google\.com\/macros\/s\/.+\/exec/i.test(url) &&
    String(restInit.method || 'GET').toUpperCase() === 'POST';

  const normalizedInit: RequestInit = isGasPost
    ? {
        ...restInit,
        mode: restInit.mode ?? 'cors',
        redirect: 'follow',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
      }
    : restInit;

  const timer = setTimeout(() => controller.abort(), effectiveTimeout);
  try {
    return await fetchImpl(url, {
      ...normalizedInit,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function safeFetchJson<T = Record<string, unknown>>(
  url: string,
  options: SafeFetchOptions = {}
): Promise<SafeHttpJsonResult<T>> {
  const { allowTextJson = false, ...fetchOpts } = options;
  try {
    const res = await fetchWithTimeout(url, fetchOpts);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const rawText = await res.text().catch(() => '');
    const isJsonContentType = contentType.includes('application/json');

    if (!isJsonContentType) {
      if (allowTextJson && rawText.trim().startsWith('{')) {
        const parsed = safeJsonParse<T | null>(rawText, null);
        if (parsed !== null) {
          const errorFromBody =
            typeof (parsed as Record<string, unknown>).error === 'string'
              ? String((parsed as Record<string, unknown>).error)
              : undefined;
          return {
            ok: res.ok,
            status: res.status,
            data: parsed,
            rawText,
            contentType,
            error: res.ok ? undefined : errorFromBody || `คำขอไม่สำเร็จ (HTTP ${res.status})`,
            timedOut: false,
            isNetworkError: false,
            isNonJson: false,
            shouldFallbackLocal: res.status >= 500 || res.status === 0,
          };
        }
      }

      return {
        ok: false,
        status: res.status,
        data: null,
        rawText,
        contentType,
        error: `เซิร์ฟเวอร์ตอบกลับไม่ใช่ JSON (HTTP ${res.status}, content-type: ${contentType || 'unknown'})`,
        timedOut: false,
        isNetworkError: false,
        isNonJson: true,
        shouldFallbackLocal: true,
      };
    }

    const parsed = safeJsonParse<T | null>(rawText, null);
    if (parsed === null && rawText.trim() !== '') {
      return {
        ok: false,
        status: res.status,
        data: null,
        rawText,
        contentType,
        error: `ไม่สามารถอ่านข้อมูล JSON จากเซิร์ฟเวอร์ได้ (HTTP ${res.status})`,
        timedOut: false,
        isNetworkError: false,
        isNonJson: true,
        shouldFallbackLocal: res.status >= 500,
      };
    }

    const errorMsg =
      parsed && typeof parsed === 'object' && typeof (parsed as Record<string, unknown>).error === 'string'
        ? String((parsed as Record<string, unknown>).error)
        : undefined;

    return {
      ok: res.ok,
      status: res.status,
      data: parsed,
      rawText,
      contentType,
      error: res.ok ? undefined : errorMsg || `คำขอไม่สำเร็จ (HTTP ${res.status})`,
      timedOut: false,
      isNetworkError: false,
      isNonJson: false,
      shouldFallbackLocal: res.status >= 500 || res.status === 404 || res.status === 405,
    };
  } catch (err) {
    const timedOut = isAbortError(err);
    return {
      ok: false,
      status: 0,
      data: null,
      rawText: '',
      contentType: '',
      error: timedOut
        ? `หมดเวลาการเชื่อมต่อ (${Math.round((options.timeoutMs || DEFAULT_HTTP_TIMEOUT_MS) / 1000)} วินาที)`
        : err instanceof Error
          ? err.message
          : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้',
      timedOut,
      isNetworkError: !timedOut,
      isNonJson: false,
      shouldFallbackLocal: true,
    };
  }
}

export async function safeFetchText(
  url: string,
  options: SafeFetchOptions = {}
): Promise<SafeHttpTextResult> {
  try {
    const res = await fetchWithTimeout(url, options);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const text = await res.text().catch(() => '');
    return {
      ok: res.ok,
      status: res.status,
      text,
      finalUrl: res.url || url,
      contentType,
      error: res.ok ? undefined : `ดึงข้อมูลไม่สำเร็จ (HTTP ${res.status})`,
      timedOut: false,
      isNetworkError: false,
    };
  } catch (err) {
    const timedOut = isAbortError(err);
    return {
      ok: false,
      status: 0,
      text: '',
      finalUrl: url,
      contentType: '',
      error: timedOut
        ? `หมดเวลาการเชื่อมต่อ (${Math.round((options.timeoutMs || DEFAULT_HTTP_TIMEOUT_MS) / 1000)} วินาที)`
        : err instanceof Error
          ? err.message
          : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้',
      timedOut,
      isNetworkError: !timedOut,
    };
  }
}

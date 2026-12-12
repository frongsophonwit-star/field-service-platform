export const DEFAULT_METER_OCR_ENDPOINT =
  'https://meter-ocr-worker.frongsophonwit.workers.dev';

export const METER_OCR_ENDPOINT_STORAGE_KEY = 'meter_ocr_endpoint_url';

export interface MeterOcrScanResult {
  ok: boolean;
  rawReading: string;
  numericReading: string;
  endpoint: string;
  error?: string;
}

export function resolveMeterOcrEndpoint(explicitEndpoint?: string): string {
  if (explicitEndpoint && explicitEndpoint.trim()) {
    return explicitEndpoint.trim();
  }
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(METER_OCR_ENDPOINT_STORAGE_KEY);
      if (stored && stored.trim()) return stored.trim();
    } catch {
      // Ignore storage access errors in privacy mode
    }
    const config = (
      window as unknown as {
        __STAFF_CONFIG__?: { meterOcrEndpointUrl?: string; METER_OCR_ENDPOINT?: string };
      }
    ).__STAFF_CONFIG__;
    const configured = config?.meterOcrEndpointUrl || config?.METER_OCR_ENDPOINT;
    if (configured && configured.trim()) return configured.trim();
  }
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
  const fromEnv =
    env?.VITE_METER_OCR_ENDPOINT?.trim() || env?.VITE_OCR_WORKER_URL?.trim() || '';
  return fromEnv || DEFAULT_METER_OCR_ENDPOINT;
}

export function extractNumericMeterReading(rawText: string): string {
  if (!rawText) return '';
  const cleaned = rawText
    .replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)))
    .replace(/,/g, '')
    .trim();
  const match = cleaned.match(/\d+(?:\.\d+)?/);
  return match?.[0] || '';
}

function pickCandidateField(obj: Record<string, unknown>): unknown {
  return (
    obj.reading ??
    obj.value ??
    obj.text ??
    obj.meterReading ??
    obj.meter_reading ??
    obj.raw_text ??
    obj.digits
  );
}

export function extractOcrReadingFromPayload(payload: unknown): {
  rawReading: string;
  numericReading: string;
} {
  if (typeof payload === 'string' || typeof payload === 'number') {
    const raw = String(payload).trim();
    return { rawReading: raw, numericReading: extractNumericMeterReading(raw) };
  }
  if (!payload || typeof payload !== 'object') {
    return { rawReading: '', numericReading: '' };
  }

  const record = payload as Record<string, unknown>;
  let candidate = pickCandidateField(record);

  if (candidate === undefined && record.data && typeof record.data === 'object') {
    candidate = pickCandidateField(record.data as Record<string, unknown>);
  }
  if (candidate === undefined && record.result && typeof record.result === 'object') {
    candidate = pickCandidateField(record.result as Record<string, unknown>);
  }

  const rawReading =
    typeof candidate === 'string' || typeof candidate === 'number'
      ? String(candidate).trim()
      : '';

  return {
    rawReading,
    numericReading: extractNumericMeterReading(rawReading),
  };
}

export async function scanMeterImageWithOcr(params: {
  imageBase64: string;
  meterCode?: string;
  meterType?: string;
  endpointUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<MeterOcrScanResult> {
  const endpoint = resolveMeterOcrEndpoint(params.endpointUrl);
  const fetchFn = params.fetchImpl || globalThis.fetch.bind(globalThis);
  const timeoutMs = Math.max(3_000, Number(params.timeoutMs) || 20_000);
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller?.signal,
      body: JSON.stringify({
        image_base64: params.imageBase64,
        image: params.imageBase64,
        meter_code: params.meterCode || '',
        meter_type: params.meterType || 'ELECTRIC',
      }),
    });

    if (!response.ok) {
      return {
        ok: false,
        rawReading: '',
        numericReading: '',
        endpoint,
        error: `OCR Worker ตอบกลับสถานะ HTTP ${response.status}`,
      };
    }

    const contentType = response.headers.get('content-type') || '';
    const payload: unknown = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : await response.text().catch(() => '');

    const { rawReading, numericReading } = extractOcrReadingFromPayload(payload);
    return {
      ok: Boolean(numericReading),
      rawReading,
      numericReading,
      endpoint,
      ...(numericReading ? {} : { error: 'OCR อ่านตัวเลขจากภาพไม่ชัดเจน' }),
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      rawReading: '',
      numericReading: '',
      endpoint,
      error: isAbort
        ? 'เชื่อมต่อ OCR Worker เกินเวลาที่กำหนด (Timeout)'
        : err instanceof Error
          ? err.message
          : 'ไม่สามารถเชื่อมต่อ OCR Worker ได้',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const DEFAULT_METER_OCR_ENDPOINT =
  'https://meter-ocr-worker.frongsophonwit.workers.dev';

export const METER_OCR_ENDPOINT_STORAGE_KEY = 'meter_ocr_endpoint_url';
export const METER_OCR_TIMEOUT_MS = 18_000;

export interface MeterOcrScanResult {
  ok: boolean;
  rawReading: string;
  numericReading: string;
  confidencePct?: number;
  notes?: string;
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

/**
 * Strict Meter-Digits-Only Extractor ฝั่ง Client:
 * - แปลงเลขไทยเป็นอารบิก
 * - ตัดข้อความเลข Serial (S/N, Serial, No.), สเปกหน้าปัด (220V, 5(15)A, 50Hz, rev/kWh, Class), หน่วย (kWh, m3)
 * - คัดเฉพาะตัวเลขหน้าปัด (ตัวเลขล้วน + ทศนิยมไม่เกิน 1 จุด) และตัดเลขยาวเกิน 9 หลักทิ้ง
 */
export function extractMeterDigitsOnly(rawText: string): string {
  if (!rawText || typeof rawText !== 'string') return '';

  // 1) แปลงเลขไทยเป็นอารบิก
  let cleaned = rawText
    .replace(/[๐-๙]/g, (ch) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)))
    .trim();

  if (!cleaned) return '';

  // 2) ตัดเลข Serial / Barcode / เลขที่เครื่องออกก่อน
  cleaned = cleaned.replace(
    /\b(?:s\s*\/\s*n|serial(?:\s*no\.?)?|no\.?|barcode)\s*[:#-]?\s*[a-z0-9-]+/gi,
    ' '
  );

  // 3) ตัดสเปกหน้าปัดมิเตอร์ไฟฟ้า/ประปาออก (220V, 5(15)A, 50Hz, 1200 rev/kWh, Class 2)
  cleaned = cleaned
    .replace(/\b\d+\s*\(\s*\d+\s*\)\s*a\b/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:v|vac|vdc|hz|a|amp|amps|rev\/kwh|imp\/kwh|r\/kwh)\b/gi, ' ')
    .replace(/\bclass\s*\d+(?:\.\d+)?\b/gi, ' ')
    .replace(/(?:kwh|m3|m³|ลบ\.ม\.)/gi, ' ');

  // 4) ดึงกลุ่มตัวเลข (รองรับคอมมาคั่นหลักพัน และจุดทศนิยมหลายจุดเพื่อกรองให้เหลือไม่เกิน 1 จุด)
  const candidates = cleaned.match(/\d[\d,]*(?:\.\d+)*/g) || [];
  for (const candidate of candidates) {
    const noCommas = candidate.replace(/,/g, '');
    const dotIdx = noCommas.indexOf('.');
    let normalized = noCommas;
    if (dotIdx !== -1) {
      const intPart = noCommas.slice(0, dotIdx).replace(/\./g, '');
      const decPart = noCommas.slice(dotIdx + 1).replace(/\./g, '');
      normalized = decPart ? `${intPart || '0'}.${decPart}` : intPart;
    }

    const digitCount = normalized.replace(/\./g, '').length;
    // ตัดเลข Serial/บาร์โค้ดที่ยาวตั้งแต่ 10 หลักขึ้นไป (เกิน 9 หลัก) ทิ้ง
    if (digitCount > 0 && digitCount <= 9) {
      return normalized;
    }
  }

  return '';
}

export function extractNumericMeterReading(rawText: string): string {
  return extractMeterDigitsOnly(rawText);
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
  confidencePct?: number;
  notes?: string;
} {
  if (typeof payload === 'string' || typeof payload === 'number') {
    const raw = String(payload).trim();
    return { rawReading: raw, numericReading: extractMeterDigitsOnly(raw) };
  }
  if (!payload || typeof payload !== 'object') {
    return { rawReading: '', numericReading: '' };
  }

  const record = payload as Record<string, unknown>;
  let candidate = pickCandidateField(record);
  let source: Record<string, unknown> = record;

  if (candidate === undefined && record.data && typeof record.data === 'object') {
    source = record.data as Record<string, unknown>;
    candidate = pickCandidateField(source);
  }
  if (candidate === undefined && record.result && typeof record.result === 'object') {
    source = record.result as Record<string, unknown>;
    candidate = pickCandidateField(source);
  }

  const rawReading =
    typeof candidate === 'string' || typeof candidate === 'number'
      ? String(candidate).trim()
      : '';

  const rawConf = source.confidence_pct ?? source.confidence ?? record.confidence_pct;
  const confidencePct =
    rawConf !== undefined && Number.isFinite(Number(rawConf))
      ? Math.max(0, Math.min(100, Math.round(Number(rawConf))))
      : undefined;
  const notes =
    typeof source.notes === 'string' && source.notes.trim()
      ? source.notes.trim()
      : typeof record.notes === 'string' && record.notes.trim()
        ? record.notes.trim()
        : undefined;

  return {
    rawReading,
    numericReading: extractMeterDigitsOnly(rawReading),
    ...(confidencePct !== undefined ? { confidencePct } : {}),
    ...(notes ? { notes } : {}),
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
  const timeoutMs = Math.max(3_000, Number(params.timeoutMs) || METER_OCR_TIMEOUT_MS);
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

    const { rawReading, numericReading, confidencePct, notes } =
      extractOcrReadingFromPayload(payload);
    return {
      ok: Boolean(numericReading),
      rawReading,
      numericReading,
      ...(confidencePct !== undefined ? { confidencePct } : {}),
      ...(notes ? { notes } : {}),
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
        ? 'เชื่อมต่อ OCR Worker เกินเวลาที่กำหนด (Timeout 18 วินาที)'
        : err instanceof Error
          ? err.message
          : 'ไม่สามารถเชื่อมต่อ OCR Worker ได้',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

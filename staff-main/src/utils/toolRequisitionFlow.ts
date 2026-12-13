import type { ToolIdentificationMode } from '../types';
import { resolveMeterOcrEndpoint } from './meterOcrClient';

export const TOOL_OCR_TIMEOUT_MS = 18_000;
export const TOOL_AI_LOCK_CONFIDENCE_THRESHOLD = 75;

export const TOOL_CATEGORIES: readonly string[] = [
  'เครื่องมือไฟฟ้า',
  'เครื่องมือวัดและทดสอบ',
  'เครื่องมือช่างทั่วไป',
  'อุปกรณ์ความปลอดภัย (PPE)',
  'เครื่องมือระบบปรับอากาศ/ประปา',
  'อื่นๆ',
];

export interface ToolCatalogSuggestion {
  code: string;
  name: string;
  category?: string;
  unit?: string;
}

export interface ToolIdentifyResult {
  ok: boolean;
  toolName: string;
  toolCategory: string;
  toolCode: string;
  brandModel?: string;
  estimatedQty?: number;
  notes?: string;
  confidence: number; // 0..100
  aiLocked: boolean;
  identificationMode: ToolIdentificationMode;
  endpoint: string;
  fallbackReason?: string;
}

export interface ToolFieldLockState {
  requisitionId: true;
  borrowerName: true;
  borrowerDepartment: true;
  borrowedAt: true;
  status: true;
  toolName: boolean;
  toolCategory: boolean;
  toolCode: boolean;
  identificationMode: ToolIdentificationMode;
}

export interface ToolRequisitionStepInput {
  evidencePhotoUrl: string;
  scanCompleted: boolean;
  toolName: string;
  toolCategory: string;
  toolCode: string;
  quantity: number | string;
  jobOrBuilding: string;
  dueReturnDate: string;
  dueReturnTime: string;
  now?: Date;
}

export interface ToolRequisitionStepAccess {
  step1Done: boolean;
  step2Done: boolean;
  step3Done: boolean;
  maxUnlockedStep: 1 | 2 | 3 | 4;
  stepErrors: {
    1: string | null;
    2: string | null;
    3: string | null;
  };
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function generateRequisitionId(now: Date = new Date(), seq?: number): string {
  const yyyy = now.getFullYear();
  const mm = pad2(now.getMonth() + 1);
  const dd = pad2(now.getDate());
  const suffixNum =
    typeof seq === 'number' && Number.isFinite(seq) && seq >= 1
      ? Math.floor(seq) % 1000
      : Math.floor((now.getTime() % 900) + 100);
  const xxx = String(suffixNum).padStart(3, '0');
  return `TRQ-${yyyy}${mm}${dd}-${xxx}`;
}

export function normalizeConfidencePercent(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (num <= 1) return Math.round(num * 100);
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function evaluateToolFieldLocks(params: {
  confidence: number;
  isOffline: boolean;
  scanSucceeded: boolean;
}): ToolFieldLockState {
  const normalizedConf = normalizeConfidencePercent(params.confidence);
  const shouldLockAi =
    !params.isOffline &&
    params.scanSucceeded &&
    normalizedConf >= TOOL_AI_LOCK_CONFIDENCE_THRESHOLD;

  return {
    requisitionId: true,
    borrowerName: true,
    borrowerDepartment: true,
    borrowedAt: true,
    status: true,
    toolName: shouldLockAi,
    toolCategory: shouldLockAi,
    toolCode: shouldLockAi,
    identificationMode: shouldLockAi ? 'AI_AUTO_LOCK' : 'MANUAL_FALLBACK',
  };
}

export function validateDueReturnDateTime(
  dueDate: string,
  dueTime: string,
  now: Date = new Date()
): { valid: boolean; error: string | null } {
  const trimmedDate = String(dueDate || '').trim();
  const trimmedTime = String(dueTime || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
    return { valid: false, error: 'กรุณาเลือกวันที่กำหนดคืน' };
  }
  if (!/^\d{2}:\d{2}$/.test(trimmedTime)) {
    return { valid: false, error: 'กรุณาระบุเวลากำหนดคืน (HH:mm)' };
  }
  const [y, m, d] = trimmedDate.split('-').map(Number);
  const [hh, mm] = trimmedTime.split(':').map(Number);
  const target = new Date(y, m - 1, d, hh, mm, 0, 0);
  if (Number.isNaN(target.getTime())) {
    return { valid: false, error: 'วัน-เวลากำหนดคืนไม่ถูกต้อง' };
  }
  // Allow 60 seconds grace for clock skew on "now"
  const floorMs = now.getTime() - 60_000;
  if (target.getTime() < floorMs) {
    return { valid: false, error: 'ห้ามเลือกวัน-เวลากำหนดคืนย้อนหลัง' };
  }
  return { valid: true, error: null };
}

export function evaluateToolRequisitionStepAccess(
  input: ToolRequisitionStepInput
): ToolRequisitionStepAccess {
  const hasPhoto = Boolean(String(input.evidencePhotoUrl || '').trim());
  const step1Done = hasPhoto && Boolean(input.scanCompleted);
  const step1Error = !hasPhoto
    ? 'กรุณาถ่ายหรือแนบรูปเครื่องมือก่อนไปขั้นถัดไป'
    : !input.scanCompleted
      ? 'กำลังวิเคราะห์รูปเครื่องมือ กรุณารอสักครู่'
      : null;

  const parsedQty = Number(input.quantity);
  const qtyValid = Number.isInteger(parsedQty) && parsedQty > 0;
  const hasToolName = Boolean(String(input.toolName || '').trim());
  const hasToolCategory = Boolean(String(input.toolCategory || '').trim());
  const hasToolCode = Boolean(String(input.toolCode || '').trim());

  let step2Error: string | null = null;
  if (!hasToolName) step2Error = 'กรุณาระบุชื่อเครื่องมือ';
  else if (!hasToolCategory) step2Error = 'กรุณาเลือกหมวดหมู่เครื่องมือ';
  else if (!hasToolCode) step2Error = 'กรุณาระบุรหัสอ้างอิงเครื่องมือ';
  else if (!qtyValid) step2Error = 'จำนวนที่เบิกต้องมากกว่า 0 (จำนวนเต็ม)';

  const step2Done = step1Done && step2Error === null;

  const hasJob = Boolean(String(input.jobOrBuilding || '').trim());
  const dueCheck = validateDueReturnDateTime(
    input.dueReturnDate,
    input.dueReturnTime,
    input.now || new Date()
  );
  let step3Error: string | null = null;
  if (!hasJob) step3Error = 'กรุณาเลือกใบงานหรืออาคารที่ใช้งาน';
  else if (!dueCheck.valid) step3Error = dueCheck.error;

  const step3Done = step2Done && step3Error === null;

  let maxUnlockedStep: 1 | 2 | 3 | 4 = 1;
  if (step3Done) maxUnlockedStep = 4;
  else if (step2Done) maxUnlockedStep = 3;
  else if (step1Done) maxUnlockedStep = 2;

  return {
    step1Done,
    step2Done,
    step3Done,
    maxUnlockedStep,
    stepErrors: {
      1: step1Error,
      2: step2Error,
      3: step3Error,
    },
  };
}

function extractToolPayload(payload: unknown): {
  toolName: string;
  toolCategory: string;
  toolCode: string;
  brandModel: string;
  estimatedQty: number;
  notes: string;
  confidence: number;
} {
  if (!payload || typeof payload !== 'object') {
    return {
      toolName: '',
      toolCategory: '',
      toolCode: '',
      brandModel: '',
      estimatedQty: 1,
      notes: '',
      confidence: 0,
    };
  }
  const root = payload as Record<string, unknown>;
  const source =
    (root.data && typeof root.data === 'object' ? (root.data as Record<string, unknown>) : null) ||
    (root.result && typeof root.result === 'object'
      ? (root.result as Record<string, unknown>)
      : null) ||
    root;

  const toolName = String(
    source.toolName ?? source.tool_name ?? source.name ?? source.label ?? ''
  ).trim();
  const toolCategory = String(
    source.toolCategory ?? source.tool_category ?? source.category ?? ''
  ).trim();
  const toolCode = String(
    source.toolCode ?? source.tool_code ?? source.code ?? source.sku ?? source.referenceCode ?? ''
  ).trim();
  const brandModel = String(source.brandModel ?? source.brand_model ?? '').trim();
  const rawQty = Math.floor(Number(source.estimatedQty ?? source.estimated_qty ?? 1));
  const estimatedQty = Number.isFinite(rawQty) && rawQty >= 1 ? rawQty : 1;
  const notes = String(source.notes ?? '').trim();
  const confidence = normalizeConfidencePercent(
    source.confidence_pct ??
      source.confidence ??
      source.confidencePercent ??
      source.confidence_percent ??
      source.score ??
      0
  );

  return { toolName, toolCategory, toolCode, brandModel, estimatedQty, notes, confidence };
}

function matchCatalogCode(
  toolName: string,
  toolCode: string,
  catalog: readonly ToolCatalogSuggestion[] = []
): { code: string; category: string } {
  if (toolCode) {
    const exact = catalog.find((c) => c.code.toLowerCase() === toolCode.toLowerCase());
    return {
      code: toolCode,
      category: exact?.category || '',
    };
  }
  const lowerName = toolName.toLowerCase();
  const matched = catalog.find(
    (c) =>
      c.name.toLowerCase().includes(lowerName) ||
      lowerName.includes(c.name.toLowerCase())
  );
  if (matched) {
    return {
      code: matched.code,
      category: matched.category || '',
    };
  }
  return {
    code: toolName ? `TL-${Date.now().toString(36).slice(-4).toUpperCase()}` : '',
    category: '',
  };
}

export async function identifyToolFromImage(params: {
  imageBase64: string;
  endpointUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  isOffline?: boolean;
  catalog?: readonly ToolCatalogSuggestion[];
}): Promise<ToolIdentifyResult> {
  const endpoint = resolveMeterOcrEndpoint(params.endpointUrl);
  const offline =
    typeof params.isOffline === 'boolean'
      ? params.isOffline
      : typeof navigator !== 'undefined' && navigator.onLine === false;

  if (offline) {
    return {
      ok: false,
      toolName: '',
      toolCategory: '',
      toolCode: '',
      confidence: 0,
      aiLocked: false,
      identificationMode: 'MANUAL_FALLBACK',
      endpoint,
      fallbackReason: 'อุปกรณ์ออฟไลน์ — ปลดล็อกให้เลือกเครื่องมือจากคลังหรือกรอกเอง (MANUAL_FALLBACK)',
    };
  }

  const fetchFn = params.fetchImpl || globalThis.fetch.bind(globalThis);
  const timeoutMs = Math.max(3_000, Number(params.timeoutMs) || TOOL_OCR_TIMEOUT_MS);
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller?.signal,
      body: JSON.stringify({
        mode: 'tool_identify',
        image_base64: params.imageBase64,
        image: params.imageBase64,
      }),
    });

    if (!response.ok) {
      return {
        ok: false,
        toolName: '',
        toolCategory: '',
        toolCode: '',
        confidence: 0,
        aiLocked: false,
        identificationMode: 'MANUAL_FALLBACK',
        endpoint,
        fallbackReason: `Vision/OCR Endpoint ตอบกลับสถานะ HTTP ${response.status} — สลับเป็น MANUAL_FALLBACK`,
      };
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        toolName: '',
        toolCategory: '',
        toolCode: '',
        confidence: 0,
        aiLocked: false,
        identificationMode: 'MANUAL_FALLBACK',
        endpoint,
        fallbackReason: 'Vision/OCR Worker ยังไม่รองรับโหมด tool_identify — สลับเป็น MANUAL_FALLBACK',
      };
    }

    const payload: unknown = await response.json().catch(() => null);
    const extracted = extractToolPayload(payload);

    if (!extracted.toolName) {
      return {
        ok: false,
        toolName: '',
        toolCategory: '',
        toolCode: '',
        confidence: extracted.confidence,
        aiLocked: false,
        identificationMode: 'MANUAL_FALLBACK',
        endpoint,
        fallbackReason: 'AI ไม่สามารถระบุชนิดเครื่องมือจากภาพได้ชัดเจน — ปลดล็อกให้เลือกจากคลัง/กรอกเอง',
      };
    }

    const catalogMatch = matchCatalogCode(
      extracted.toolName,
      extracted.toolCode,
      params.catalog
    );
    const finalCategory = extracted.toolCategory || catalogMatch.category || 'เครื่องมือช่างทั่วไป';
    const finalCode = catalogMatch.code;
    const locks = evaluateToolFieldLocks({
      confidence: extracted.confidence,
      isOffline: false,
      scanSucceeded: true,
    });

    return {
      ok: true,
      toolName: extracted.toolName,
      toolCategory: finalCategory,
      toolCode: finalCode,
      ...(extracted.brandModel ? { brandModel: extracted.brandModel } : {}),
      estimatedQty: extracted.estimatedQty,
      ...(extracted.notes ? { notes: extracted.notes } : {}),
      confidence: extracted.confidence,
      aiLocked: locks.toolName,
      identificationMode: locks.identificationMode,
      endpoint,
      ...(locks.toolName
        ? {}
        : {
            fallbackReason: `ความมั่นใจ ${(Number(extracted.confidence) || 0).toLocaleString('th-TH')}% ต่ำกว่าเกณฑ์ ${TOOL_AI_LOCK_CONFIDENCE_THRESHOLD}% — ปลดล็อกให้ตรวจสอบ/แก้ไขเอง (MANUAL_FALLBACK)`,
          }),
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      toolName: '',
      toolCategory: '',
      toolCode: '',
      confidence: 0,
      aiLocked: false,
      identificationMode: 'MANUAL_FALLBACK',
      endpoint,
      fallbackReason: isAbort
        ? `หมดเวลาวิเคราะห์ภาพ (${Math.round(timeoutMs / 1000)} วินาที) — สลับเป็น MANUAL_FALLBACK`
        : 'ไม่สามารถเชื่อมต่อ Vision/OCR Worker ได้ — สลับเป็น MANUAL_FALLBACK',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

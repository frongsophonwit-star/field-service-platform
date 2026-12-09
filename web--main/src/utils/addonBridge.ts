import {
  ADDON_BRIDGE_SCHEMA_VERSION,
  AddonExecutionMode,
  AddonJobContext,
  AddonRecommendedPart,
  AddonSeverity,
  AddonSourceModule,
  AddonSyncMetadata,
  AddonSyncPayload,
  BridgeResult,
  DeepLinkBuildOptions,
  DeepLinkLaunchContext,
  FieldDiagResult,
  FieldDiagSyncPayload,
  Obd2DiagResult,
  Obd2DtcEntry,
  Obd2MetricReading,
  Obd2SyncPayload,
  isFieldDiagPayload,
  isObd2Payload,
} from '../types/addonBridge';

export const STANDALONE_ADDON_QUEUE_STORAGE_KEY = 'staff_main_standalone_addon_queue_v1';
export const MAX_PAYLOAD_JSON_BYTES = 128_000;
export const MAX_URL_RETURN_LENGTH = 3_800;

const MAX_SHORT_TEXT = 160;
const MAX_LONG_TEXT = 2_000;
const MAX_LIST_ITEMS = 25;
const MAX_MEDIA_URLS = 8;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_ID_REGEX = /^[A-Za-z0-9._:-]{2,120}$/;

export interface StorageAdapter {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface StandaloneQueuedRecord {
  payload: AddonSyncPayload;
  status: 'UNBOUND' | 'LINKED';
  linked_job_id?: string;
  saved_at: string;
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  if (typeof val !== 'object' || val === null || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function hasForbiddenPrototypeKeys(obj: Record<string, unknown>): boolean {
  return (
    Object.prototype.hasOwnProperty.call(obj, '__proto__') ||
    Object.prototype.hasOwnProperty.call(obj, 'constructor') ||
    Object.prototype.hasOwnProperty.call(obj, 'prototype')
  );
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function isValidIsoTimestamp(raw: string): boolean {
  if (!raw || raw.length > 40) return false;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) && /^\d{4}-\d{2}-\d{2}T/.test(raw);
}

/**
 * Generates an RFC-4122 v4 UUID using Web Crypto CSPRNG.
 */
export function generateEventUuid(): string {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Builds a deterministic, collision-resistant idempotency key for safe retries.
 */
export function buildIdempotencyKey(params: {
  tenant_id: string;
  job_id: string | null;
  source_module: AddonSourceModule;
  fingerprint: string;
}): string {
  const cleanTenant = sanitizeText(params.tenant_id, 48).replace(/[^A-Za-z0-9_-]/g, '_');
  const cleanJob = params.job_id
    ? sanitizeText(params.job_id, 48).replace(/[^A-Za-z0-9_-]/g, '_')
    : 'STANDALONE';
  const cleanFp = sanitizeText(params.fingerprint, 64)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'evt';
  return `idem:${cleanTenant}:${cleanJob}:${params.source_module}:${cleanFp}`;
}

/**
 * Strict URL validator for deep links and return URLs.
 * Blocks javascript:, data:, vbscript:, protocol-relative //, and enforces optional origin allowlist.
 */
export function validateSafeBridgeUrl(
  rawUrl: string,
  options?: { allowedOrigins?: string[]; allowRelativePath?: boolean }
): BridgeResult<string> {
  const trimmed = sanitizeText(rawUrl, 2048);
  if (!trimmed) {
    return { ok: false, code: 'UNSAFE_URL', error: 'URL ปลายทางว่างเปล่า' };
  }
  if (trimmed.startsWith('//')) {
    return {
      ok: false,
      code: 'UNSAFE_URL',
      error: 'ไม่อนุญาตใช้ protocol-relative URL (//...)',
    };
  }
  if (options?.allowRelativePath && trimmed.startsWith('/')) {
    return { ok: true, value: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, code: 'UNSAFE_URL', error: 'รูปแบบ URL ไม่ถูกต้อง' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      code: 'UNSAFE_URL',
      error: 'อนุญาตเฉพาะลิงก์ https:// หรือ http:// เท่านั้น',
    };
  }

  if (options?.allowedOrigins && options.allowedOrigins.length > 0) {
    const normalizedAllowed = options.allowedOrigins
      .map((o) => {
        try {
          return new URL(o).origin;
        } catch {
          return '';
        }
      })
      .filter(Boolean);
    if (!normalizedAllowed.includes(parsed.origin)) {
      return {
        ok: false,
        code: 'UNSAFE_URL',
        error: `โดเมนปลายทาง (${parsed.origin}) ไม่อยู่ในรายการที่อนุญาต (Origin Allowlist)`,
      };
    }
  }

  return { ok: true, value: parsed.toString() };
}

/**
 * Safe media attachment URL check (allows https/http or raster data:image base64; rejects svg/javascript).
 */
export function isSafeAddonMediaUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64_000) return false;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function validateStringList(raw: unknown, maxItems = MAX_LIST_ITEMS): string[] | null {
  if (!Array.isArray(raw) || raw.length > maxItems) return null;
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') return null;
    const clean = sanitizeText(item, MAX_SHORT_TEXT * 2);
    if (clean) out.push(clean);
  }
  return out;
}

function validateRecommendedParts(raw: unknown): AddonRecommendedPart[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_LIST_ITEMS) return null;
  const out: AddonRecommendedPart[] = [];
  for (const entry of raw) {
    if (!isPlainRecord(entry) || hasForbiddenPrototypeKeys(entry)) return null;
    const part_name = sanitizeText(entry.part_name, MAX_SHORT_TEXT);
    const quantity = Number(entry.quantity);
    if (!part_name || !Number.isFinite(quantity) || quantity <= 0 || quantity > 999) {
      return null;
    }
    const part_code = entry.part_code ? sanitizeText(entry.part_code, 64) : undefined;
    const note = entry.note ? sanitizeText(entry.note, MAX_SHORT_TEXT) : undefined;
    out.push({
      ...(part_code ? { part_code } : {}),
      part_name,
      quantity: Math.round(quantity),
      ...(note ? { note } : {}),
    });
  }
  return out;
}

function validateJobContext(
  raw: unknown,
  mode: AddonExecutionMode
): BridgeResult<AddonJobContext> {
  if (!isPlainRecord(raw) || hasForbiddenPrototypeKeys(raw)) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'context ต้องเป็น Object ที่ถูกต้อง' };
  }
  const tenant_id = sanitizeText(raw.tenant_id, 80);
  if (!SAFE_ID_REGEX.test(tenant_id)) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'tenant_id ไม่ถูกต้องหรือไม่ครบถ้วน' };
  }

  const rawJobId = raw.job_id === null || raw.job_id === undefined ? null : sanitizeText(raw.job_id, 80);
  if (mode === 'linked') {
    if (!rawJobId || !SAFE_ID_REGEX.test(rawJobId)) {
      return {
        ok: false,
        code: 'MISSING_JOB_ID',
        error: 'โหมดเชื่อมใบงาน (linked) ต้องระบุ job_id ที่ถูกต้อง',
      };
    }
  } else if (rawJobId !== null && rawJobId !== '' && !SAFE_ID_REGEX.test(rawJobId)) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'รูปแบบ job_id ไม่ถูกต้อง' };
  }

  const work_category = sanitizeText(raw.work_category, MAX_SHORT_TEXT);
  const asset_type = sanitizeText(raw.asset_type, MAX_SHORT_TEXT);
  const initial_symptom = sanitizeText(raw.initial_symptom, MAX_LONG_TEXT);
  if (!work_category || !asset_type) {
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      error: 'กรุณาระบุหมวดงาน (work_category) และประเภทอุปกรณ์/รถ (asset_type)',
    };
  }

  const asset_label = raw.asset_label ? sanitizeText(raw.asset_label, MAX_SHORT_TEXT) : undefined;
  const location = raw.location ? sanitizeText(raw.location, MAX_SHORT_TEXT) : undefined;

  return {
    ok: true,
    value: {
      tenant_id,
      job_id: rawJobId || null,
      work_category,
      asset_type,
      initial_symptom,
      ...(asset_label ? { asset_label } : {}),
      ...(location ? { location } : {}),
    },
  };
}

function validateFieldDiagResult(raw: unknown): BridgeResult<FieldDiagResult> {
  if (!isPlainRecord(raw) || hasForbiddenPrototypeKeys(raw)) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'ข้อมูล field_diag ไม่ถูกต้อง' };
  }
  const preliminary_cause = sanitizeText(raw.preliminary_cause, MAX_LONG_TEXT);
  if (!preliminary_cause) {
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      error: 'กรุณาระบุสาเหตุเบื้องต้น (preliminary_cause)',
    };
  }

  const next_checkpoints = validateStringList(raw.next_checkpoints);
  const recommended_checklist = validateStringList(raw.recommended_checklist);
  const recommended_parts = validateRecommendedParts(raw.recommended_parts);
  if (!next_checkpoints || !recommended_checklist || !recommended_parts) {
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      error: 'รายการจุดเช็ก เช็กลิสต์ หรืออะไหล่แนะนำใน field_diag ไม่ถูกต้อง',
    };
  }

  if (!Array.isArray(raw.media_urls) || raw.media_urls.length > MAX_MEDIA_URLS) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'จำนวนรูปภาพประกอบเกินกำหนดหรือไม่ถูกต้อง' };
  }
  const media_urls: string[] = [];
  for (const url of raw.media_urls) {
    if (!isSafeAddonMediaUrl(url)) {
      return {
        ok: false,
        code: 'UNSAFE_URL',
        error: 'พบ URL รูปภาพที่ไม่ปลอดภัยใน media_urls',
      };
    }
    media_urls.push(String(url).trim());
  }

  const technician_notes = sanitizeText(raw.technician_notes ?? '', MAX_LONG_TEXT);
  const allowedSeverities: AddonSeverity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
  const severity =
    typeof raw.severity === 'string' && allowedSeverities.includes(raw.severity as AddonSeverity)
      ? (raw.severity as AddonSeverity)
      : undefined;

  return {
    ok: true,
    value: {
      preliminary_cause,
      next_checkpoints,
      recommended_parts,
      recommended_checklist,
      media_urls,
      technician_notes,
      ...(severity ? { severity } : {}),
    },
  };
}

function validateObd2Result(raw: unknown): BridgeResult<Obd2DiagResult> {
  if (!isPlainRecord(raw) || hasForbiddenPrototypeKeys(raw)) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'ข้อมูล obd2 ไม่ถูกต้อง' };
  }

  if (!Array.isArray(raw.dtc_codes) || raw.dtc_codes.length > MAX_LIST_ITEMS) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'รายการรหัส DTC ไม่ถูกต้อง' };
  }
  const dtc_codes: Obd2DtcEntry[] = [];
  for (const item of raw.dtc_codes) {
    if (!isPlainRecord(item) || hasForbiddenPrototypeKeys(item)) {
      return { ok: false, code: 'SCHEMA_INVALID', error: 'รูปแบบรายการรหัส DTC ไม่ถูกต้อง' };
    }
    const code = sanitizeText(item.code, 32).toUpperCase();
    const description = sanitizeText(item.description, MAX_SHORT_TEXT * 2);
    const sev = item.severity;
    if (!code || !description || (sev !== 'LOW' && sev !== 'MEDIUM' && sev !== 'HIGH')) {
      return { ok: false, code: 'SCHEMA_INVALID', error: 'ข้อมูลรหัส DTC ไม่ครบถ้วน' };
    }
    const mil_blink = item.mil_blink ? sanitizeText(item.mil_blink, 48) : undefined;
    dtc_codes.push({
      code,
      ...(mil_blink ? { mil_blink } : {}),
      description,
      severity: sev,
    });
  }

  if (!Array.isArray(raw.key_metrics) || raw.key_metrics.length > MAX_LIST_ITEMS) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'ค่าตรวจเช็กสำคัญ (key_metrics) ไม่ถูกต้อง' };
  }
  const key_metrics: Obd2MetricReading[] = [];
  for (const m of raw.key_metrics) {
    if (!isPlainRecord(m) || hasForbiddenPrototypeKeys(m)) {
      return { ok: false, code: 'SCHEMA_INVALID', error: 'รูปแบบค่าตรวจเช็ก OBD2 ไม่ถูกต้อง' };
    }
    const label = sanitizeText(m.label, 80);
    const value = sanitizeText(String(m.value ?? ''), 64);
    if (!label || !value) {
      return { ok: false, code: 'SCHEMA_INVALID', error: 'ค่าตรวจเช็ก OBD2 ต้องมี label และ value' };
    }
    const unit = m.unit ? sanitizeText(m.unit, 24) : undefined;
    const status =
      m.status === 'NORMAL' || m.status === 'WARNING' || m.status === 'FAULT'
        ? m.status
        : undefined;
    key_metrics.push({
      label,
      value,
      ...(unit ? { unit } : {}),
      ...(status ? { status } : {}),
    });
  }

  const recommended_parts = validateRecommendedParts(raw.recommended_parts);
  const recommended_checkpoints = validateStringList(raw.recommended_checkpoints);
  if (!recommended_parts || !recommended_checkpoints) {
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      error: 'รายการอะไหล่หรือจุดเช็กแนะนำใน obd2 ไม่ถูกต้อง',
    };
  }

  const inspection_notes = sanitizeText(raw.inspection_notes ?? '', MAX_LONG_TEXT);
  const protocol = raw.protocol ? sanitizeText(raw.protocol, 64) : undefined;
  const vehicle_label = raw.vehicle_label ? sanitizeText(raw.vehicle_label, MAX_SHORT_TEXT) : undefined;

  return {
    ok: true,
    value: {
      ...(protocol ? { protocol } : {}),
      ...(vehicle_label ? { vehicle_label } : {}),
      dtc_codes,
      key_metrics,
      inspection_notes,
      recommended_parts,
      recommended_checkpoints,
    },
  };
}

/**
 * Full Zero-Trust runtime validator for the Shared JSON Payload.
 */
export function validateAddonSyncPayload(raw: unknown): BridgeResult<AddonSyncPayload> {
  if (!isPlainRecord(raw) || hasForbiddenPrototypeKeys(raw)) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'Payload ต้องเป็น JSON Object ที่ถูกต้อง' };
  }

  if (!isPlainRecord(raw.meta) || hasForbiddenPrototypeKeys(raw.meta)) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'ไม่พบส่วน meta ใน Payload' };
  }

  const metaRaw = raw.meta;
  if (metaRaw.schema_version !== ADDON_BRIDGE_SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      error: `ไม่รองรับ schema_version (${String(metaRaw.schema_version ?? 'unknown')})`,
    };
  }

  const event_id = sanitizeText(metaRaw.event_id, 64);
  if (!UUID_REGEX.test(event_id)) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'event_id ต้องเป็น UUID ที่ถูกต้อง' };
  }

  const idempotency_key = sanitizeText(metaRaw.idempotency_key, 160);
  if (!SAFE_ID_REGEX.test(idempotency_key)) {
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      error: 'idempotency_key ไม่ถูกต้องหรือไม่ครบถ้วน',
    };
  }

  const created_at = sanitizeText(metaRaw.created_at, 40);
  if (!isValidIsoTimestamp(created_at)) {
    return { ok: false, code: 'SCHEMA_INVALID', error: 'created_at ต้องเป็น ISO-8601 timestamp' };
  }

  const source_module = metaRaw.source_module;
  if (source_module !== 'field_diag' && source_module !== 'obd2') {
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      error: 'source_module ต้องเป็น "field_diag" หรือ "obd2"',
    };
  }

  const mode = metaRaw.mode;
  if (mode !== 'linked' && mode !== 'standalone') {
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      error: 'mode ต้องเป็น "linked" หรือ "standalone"',
    };
  }

  const standalone_origin_event_id = metaRaw.standalone_origin_event_id
    ? sanitizeText(metaRaw.standalone_origin_event_id, 64)
    : undefined;
  if (standalone_origin_event_id && !UUID_REGEX.test(standalone_origin_event_id)) {
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      error: 'standalone_origin_event_id ต้องเป็น UUID ที่ถูกต้อง',
    };
  }

  const contextRes = validateJobContext(raw.context, mode);
  if (!contextRes.ok || !contextRes.value) {
    return { ok: false, code: contextRes.code, error: contextRes.error };
  }

  const baseMeta: AddonSyncMetadata = {
    schema_version: ADDON_BRIDGE_SCHEMA_VERSION,
    event_id,
    idempotency_key,
    created_at,
    source_module,
    mode,
    ...(standalone_origin_event_id ? { standalone_origin_event_id } : {}),
  };

  if (source_module === 'field_diag') {
    const diagRes = validateFieldDiagResult(raw.field_diag);
    if (!diagRes.ok || !diagRes.value) {
      return { ok: false, code: diagRes.code, error: diagRes.error };
    }
    const payload: FieldDiagSyncPayload = {
      meta: { ...baseMeta, source_module: 'field_diag' },
      context: contextRes.value,
      field_diag: diagRes.value,
    };
    return { ok: true, value: payload };
  }

  const obdRes = validateObd2Result(raw.obd2);
  if (!obdRes.ok || !obdRes.value) {
    return { ok: false, code: obdRes.code, error: obdRes.error };
  }
  const payload: Obd2SyncPayload = {
    meta: { ...baseMeta, source_module: 'obd2' },
    context: contextRes.value,
    obd2: obdRes.value,
  };
  return { ok: true, value: payload };
}

/**
 * Validates and serializes an AddonSyncPayload into a canonical JSON string.
 */
export function serializeAddonPayload(
  payload: AddonSyncPayload,
  pretty = false
): BridgeResult<string> {
  const checked = validateAddonSyncPayload(payload);
  if (!checked.ok || !checked.value) {
    return { ok: false, code: checked.code, error: checked.error };
  }
  const json = JSON.stringify(checked.value, null, pretty ? 2 : 0);
  if (json.length > MAX_PAYLOAD_JSON_BYTES) {
    return {
      ok: false,
      code: 'PAYLOAD_TOO_LARGE',
      error: `ขนาดข้อมูลเกิน ${Math.round(MAX_PAYLOAD_JSON_BYTES / 1024)} KB`,
    };
  }
  return { ok: true, value: json };
}

/**
 * Safely parses and validates a JSON string received from an external module or Standalone export.
 */
export function deserializeAddonPayload(jsonText: string): BridgeResult<AddonSyncPayload> {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    return { ok: false, code: 'INVALID_JSON', error: 'ไม่พบข้อมูล JSON สำหรับนำเข้า' };
  }
  if (jsonText.length > MAX_PAYLOAD_JSON_BYTES) {
    return {
      ok: false,
      code: 'PAYLOAD_TOO_LARGE',
      error: 'ขนาดไฟล์ JSON เกินขีดจำกัดความปลอดภัย',
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, code: 'INVALID_JSON', error: 'รูปแบบ JSON ไม่ถูกต้อง (Parse Error)' };
  }
  return validateAddonSyncPayload(parsed);
}

/**
 * Factory helper to create a validated Field Problem Diagnostic payload.
 */
export function createFieldDiagPayload(params: {
  context: AddonJobContext;
  mode: AddonExecutionMode;
  result: FieldDiagResult;
  eventId?: string;
  idempotencyKey?: string;
  createdAt?: string;
}): BridgeResult<FieldDiagSyncPayload> {
  const event_id = params.eventId || generateEventUuid();
  const idempotency_key =
    params.idempotencyKey ||
    buildIdempotencyKey({
      tenant_id: params.context.tenant_id,
      job_id: params.context.job_id,
      source_module: 'field_diag',
      fingerprint: event_id.slice(0, 12),
    });

  const candidate: FieldDiagSyncPayload = {
    meta: {
      schema_version: ADDON_BRIDGE_SCHEMA_VERSION,
      event_id,
      idempotency_key,
      created_at: params.createdAt || new Date().toISOString(),
      source_module: 'field_diag',
      mode: params.mode,
    },
    context: params.context,
    field_diag: params.result,
  };
  const checked = validateAddonSyncPayload(candidate);
  if (!checked.ok || !checked.value || !isFieldDiagPayload(checked.value)) {
    return { ok: false, code: checked.code, error: checked.error };
  }
  return { ok: true, value: checked.value };
}

/**
 * Factory helper to create a validated OBD2 Diagnostic payload.
 */
export function createObd2Payload(params: {
  context: AddonJobContext;
  mode: AddonExecutionMode;
  result: Obd2DiagResult;
  eventId?: string;
  idempotencyKey?: string;
  createdAt?: string;
}): BridgeResult<Obd2SyncPayload> {
  const event_id = params.eventId || generateEventUuid();
  const dtcFp =
    params.result.dtc_codes.map((c) => c.code).sort().join('-') || event_id.slice(0, 12);
  const idempotency_key =
    params.idempotencyKey ||
    buildIdempotencyKey({
      tenant_id: params.context.tenant_id,
      job_id: params.context.job_id,
      source_module: 'obd2',
      fingerprint: `${dtcFp}-${event_id.slice(0, 8)}`,
    });

  const candidate: Obd2SyncPayload = {
    meta: {
      schema_version: ADDON_BRIDGE_SCHEMA_VERSION,
      event_id,
      idempotency_key,
      created_at: params.createdAt || new Date().toISOString(),
      source_module: 'obd2',
      mode: params.mode,
    },
    context: params.context,
    obd2: params.result,
  };
  const checked = validateAddonSyncPayload(candidate);
  if (!checked.ok || !checked.value || !isObd2Payload(checked.value)) {
    return { ok: false, code: checked.code, error: checked.error };
  }
  return { ok: true, value: checked.value };
}

/**
 * Converts a Standalone payload into a Linked payload bound to a specific staff-main job_id
 * while preserving the original standalone event_id for audit traceability.
 */
export function bindStandalonePayloadToJob(
  payload: AddonSyncPayload,
  target: { tenant_id: string; job_id: string }
): BridgeResult<AddonSyncPayload> {
  const checked = validateAddonSyncPayload(payload);
  if (!checked.ok || !checked.value) {
    return { ok: false, code: checked.code, error: checked.error };
  }
  const cleanTenant = sanitizeText(target.tenant_id, 80);
  const cleanJobId = sanitizeText(target.job_id, 80);
  if (!SAFE_ID_REGEX.test(cleanTenant) || !SAFE_ID_REGEX.test(cleanJobId)) {
    return {
      ok: false,
      code: 'SCHEMA_INVALID',
      error: 'tenant_id หรือ job_id ปลายทางไม่ถูกต้อง',
    };
  }
  if (checked.value.context.tenant_id !== cleanTenant) {
    return {
      ok: false,
      code: 'TENANT_MISMATCH',
      error: 'ไม่สามารถผูกข้อมูลข้ามองค์กร (tenant_id ไม่ตรงกัน)',
    };
  }

  const originEventId =
    checked.value.meta.standalone_origin_event_id || checked.value.meta.event_id;
  const boundIdempotencyKey = buildIdempotencyKey({
    tenant_id: cleanTenant,
    job_id: cleanJobId,
    source_module: checked.value.meta.source_module,
    fingerprint: `bind-${originEventId.slice(0, 12)}`,
  });

  const boundContext: AddonJobContext = {
    ...checked.value.context,
    tenant_id: cleanTenant,
    job_id: cleanJobId,
  };

  if (checked.value.meta.source_module === 'field_diag') {
    return validateAddonSyncPayload({
      ...checked.value,
      meta: {
        ...checked.value.meta,
        mode: 'linked',
        idempotency_key: boundIdempotencyKey,
        standalone_origin_event_id: originEventId,
      },
      context: boundContext,
    });
  }

  return validateAddonSyncPayload({
    ...checked.value,
    meta: {
      ...checked.value.meta,
      mode: 'linked',
      idempotency_key: boundIdempotencyKey,
      standalone_origin_event_id: originEventId,
    },
    context: boundContext,
  });
}

// ============================================================================
// DEEP LINK BUILDER & PARSER (staff-main <-> field_diag / obd2)
// ============================================================================

/**
 * Builds a validated Deep Link URL from a staff-main work order to launch
 * either the Field Diagnostic or OBD2 module with full job context.
 */
export function buildAddonDeepLink(options: DeepLinkBuildOptions): BridgeResult<string> {
  const baseCheck = validateSafeBridgeUrl(options.targetBaseUrl, {
    allowedOrigins: options.allowedTargetOrigins,
  });
  if (!baseCheck.ok || !baseCheck.value) {
    return { ok: false, code: 'UNSAFE_URL', error: baseCheck.error };
  }

  const mode: AddonExecutionMode = options.context.job_id ? 'linked' : 'standalone';
  const ctxCheck = validateJobContext(options.context, mode);
  if (!ctxCheck.ok || !ctxCheck.value) {
    return { ok: false, code: ctxCheck.code, error: ctxCheck.error };
  }

  let validatedReturnUrl: string | undefined;
  if (options.returnUrl) {
    const retCheck = validateSafeBridgeUrl(options.returnUrl, {
      allowedOrigins: options.allowedReturnOrigins,
    });
    if (!retCheck.ok || !retCheck.value) {
      return {
        ok: false,
        code: 'UNSAFE_URL',
        error: `return_url ไม่ปลอดภัย: ${retCheck.error}`,
      };
    }
    validatedReturnUrl = retCheck.value;
  }

  const url = new URL(baseCheck.value);
  url.searchParams.set('source_module', options.sourceModule);
  url.searchParams.set('mode', mode);
  url.searchParams.set('tenant_id', ctxCheck.value.tenant_id);
  if (ctxCheck.value.job_id) {
    url.searchParams.set('job_id', ctxCheck.value.job_id);
  }
  url.searchParams.set('work_category', ctxCheck.value.work_category);
  url.searchParams.set('asset_type', ctxCheck.value.asset_type);
  if (ctxCheck.value.initial_symptom) {
    url.searchParams.set('initial_symptom', ctxCheck.value.initial_symptom.slice(0, 240));
  }
  if (ctxCheck.value.asset_label) {
    url.searchParams.set('asset_label', ctxCheck.value.asset_label);
  }
  if (ctxCheck.value.location) {
    url.searchParams.set('location', ctxCheck.value.location);
  }
  if (validatedReturnUrl) {
    url.searchParams.set('return_url', validatedReturnUrl);
  }

  return { ok: true, value: url.toString() };
}

/**
 * Parses URL query parameters when opening an add-on module.
 * Falls back cleanly to Standalone Mode if job_id is omitted.
 */
export function parseAddonLaunchParams(
  search: string,
  defaultSourceModule: AddonSourceModule,
  options?: { defaultTenantId?: string; allowedReturnOrigins?: string[] }
): DeepLinkLaunchContext {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawJobId = sanitizeText(params.get('job_id') || '', 80);
  const job_id = rawJobId && SAFE_ID_REGEX.test(rawJobId) ? rawJobId : null;

  const rawTenant = sanitizeText(params.get('tenant_id') || '', 80);
  const tenant_id =
    rawTenant && SAFE_ID_REGEX.test(rawTenant)
      ? rawTenant
      : options?.defaultTenantId || 'tenant-galaxy-demo';

  const rawModule = params.get('source_module');
  const source_module: AddonSourceModule =
    rawModule === 'field_diag' || rawModule === 'obd2' ? rawModule : defaultSourceModule;

  const mode: AddonExecutionMode = job_id ? 'linked' : 'standalone';

  let return_url: string | null = null;
  const rawReturn = params.get('return_url');
  if (rawReturn) {
    const check = validateSafeBridgeUrl(rawReturn, {
      allowedOrigins: options?.allowedReturnOrigins,
    });
    if (check.ok && check.value) {
      return_url = check.value;
    }
  }

  return {
    mode,
    source_module,
    context: {
      tenant_id,
      job_id,
      work_category:
        sanitizeText(params.get('work_category') || '', MAX_SHORT_TEXT) || 'ซ่อมบำรุงทั่วไป',
      asset_type:
        sanitizeText(params.get('asset_type') || '', MAX_SHORT_TEXT) ||
        (source_module === 'obd2' ? 'รถจักรยานยนต์ / ยานยนต์' : 'อุปกรณ์ระบบอาคาร'),
      initial_symptom: sanitizeText(params.get('initial_symptom') || '', MAX_LONG_TEXT),
      ...(params.get('asset_label')
        ? { asset_label: sanitizeText(params.get('asset_label') || '', MAX_SHORT_TEXT) }
        : {}),
      ...(params.get('location')
        ? { location: sanitizeText(params.get('location') || '', MAX_SHORT_TEXT) }
        : {}),
    },
    return_url,
  };
}

// ============================================================================
// URL-SAFE ENCODING / RETURN-TO-STAFF-MAIN HELPER
// ============================================================================

function toBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64UrlUtf8(encoded: string): string {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const b64 = padded + '='.repeat(padLen);
  if (typeof atob === 'function') {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }
  return Buffer.from(b64, 'base64').toString('utf8');
}

export function encodePayloadForUrl(payload: AddonSyncPayload): BridgeResult<string> {
  const serialized = serializeAddonPayload(payload, false);
  if (!serialized.ok || !serialized.value) return serialized;
  return { ok: true, value: toBase64UrlUtf8(serialized.value) };
}

export function decodePayloadFromUrl(encoded: string): BridgeResult<AddonSyncPayload> {
  if (!encoded || encoded.length > MAX_PAYLOAD_JSON_BYTES * 2) {
    return { ok: false, code: 'INVALID_JSON', error: 'พารามิเตอร์ payload ไม่ถูกต้อง' };
  }
  try {
    const json = fromBase64UrlUtf8(encoded.trim());
    return deserializeAddonPayload(json);
  } catch {
    return { ok: false, code: 'INVALID_JSON', error: 'ไม่สามารถถอดรหัส payload จาก URL ได้' };
  }
}

export function buildReturnToStaffUrl(
  returnUrl: string,
  payload: AddonSyncPayload,
  allowedOrigins?: string[]
): BridgeResult<{ url: string; useClipboardFallback: boolean; json: string }> {
  const urlCheck = validateSafeBridgeUrl(returnUrl, { allowedOrigins });
  if (!urlCheck.ok || !urlCheck.value) {
    return { ok: false, code: 'UNSAFE_URL', error: urlCheck.error };
  }
  const serialized = serializeAddonPayload(payload, false);
  if (!serialized.ok || !serialized.value) {
    return { ok: false, code: serialized.code, error: serialized.error };
  }
  const encoded = toBase64UrlUtf8(serialized.value);
  const url = new URL(urlCheck.value);
  if (payload.context.job_id) {
    url.searchParams.set('job_id', payload.context.job_id);
  }
  url.searchParams.set('addon_sync', encoded);
  const fullUrl = url.toString();

  if (fullUrl.length > MAX_URL_RETURN_LENGTH) {
    url.searchParams.delete('addon_sync');
    url.searchParams.set('addon_sync_mode', 'clipboard');
    return {
      ok: true,
      value: {
        url: url.toString(),
        useClipboardFallback: true,
        json: serialized.value,
      },
    };
  }

  return {
    ok: true,
    value: {
      url: fullUrl,
      useClipboardFallback: false,
      json: serialized.value,
    },
  };
}

/**
 * Formats an AddonSyncPayload into a concise Thai technician closing note so
 * technicians never have to retype diagnostic causes, DTC codes, or parts.
 */
export function formatAddonResultForWorkOrderLog(payload: AddonSyncPayload): string {
  if (isFieldDiagPayload(payload)) {
    const d = payload.field_diag;
    const partsText =
      d.recommended_parts.length > 0
        ? ` | อะไหล่แนะนำ: ${d.recommended_parts.map((p) => `${p.part_name} x${p.quantity}`).join(', ')}`
        : '';
    const checkText =
      d.next_checkpoints.length > 0
        ? ` | จุดเช็กต่อ: ${d.next_checkpoints.slice(0, 3).join(' · ')}`
        : '';
    return `[ผลวิเคราะห์หน้างาน] สาเหตุเบื้องต้น: ${d.preliminary_cause}${checkText}${partsText}`;
  }

  const o = payload.obd2;
  const dtcText =
    o.dtc_codes.length > 0
      ? o.dtc_codes.map((c) => `${c.code} (${c.description})`).join(', ')
      : 'ไม่พบรหัสความผิดปกติค้างใน ECU';
  const metricText =
    o.key_metrics.length > 0
      ? ` | ค่าตรวจเช็ก: ${o.key_metrics
          .slice(0, 4)
          .map((m) => `${m.label} ${m.value}${m.unit ? ` ${m.unit}` : ''}`)
          .join(', ')}`
      : '';
  const partsText =
    o.recommended_parts.length > 0
      ? ` | อะไหล่/รายการแนะนำ: ${o.recommended_parts.map((p) => `${p.part_name} x${p.quantity}`).join(', ')}`
      : '';
  return `[ผลสแกน OBD2${o.vehicle_label ? ` · ${o.vehicle_label}` : ''}] โค้ด DTC: ${dtcText}${metricText}${partsText}`;
}

// ============================================================================
// STANDALONE OFFLINE QUEUE (PWA / APK / Urgent Off-Ticket Cases)
// ============================================================================

function getDefaultStorage(): StorageAdapter | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted storage
  }
  return null;
}

export function loadStandaloneAddonQueue(
  storage: StorageAdapter | null = getDefaultStorage()
): StandaloneQueuedRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STANDALONE_ADDON_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: StandaloneQueuedRecord[] = [];
    for (const item of parsed) {
      if (!isPlainRecord(item)) continue;
      const checked = validateAddonSyncPayload(item.payload);
      if (!checked.ok || !checked.value) continue;
      valid.push({
        payload: checked.value,
        status: item.status === 'LINKED' ? 'LINKED' : 'UNBOUND',
        ...(typeof item.linked_job_id === 'string' ? { linked_job_id: item.linked_job_id } : {}),
        saved_at:
          typeof item.saved_at === 'string' && item.saved_at
            ? item.saved_at
            : checked.value.meta.created_at,
      });
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveStandaloneAddonQueue(
  records: StandaloneQueuedRecord[],
  storage: StorageAdapter | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(STANDALONE_ADDON_QUEUE_STORAGE_KEY, JSON.stringify(records.slice(0, 40)));
  } catch {
    // Ignore quota errors
  }
}

export function enqueueStandaloneAddonPayload(
  payload: AddonSyncPayload,
  storage: StorageAdapter | null = getDefaultStorage()
): BridgeResult<{ queue: StandaloneQueuedRecord[]; duplicate: boolean }> {
  const checked = validateAddonSyncPayload(payload);
  if (!checked.ok || !checked.value) {
    return { ok: false, code: checked.code, error: checked.error };
  }
  const current = loadStandaloneAddonQueue(storage);
  const exists = current.some(
    (r) =>
      r.payload.meta.idempotency_key === checked.value!.meta.idempotency_key ||
      r.payload.meta.event_id === checked.value!.meta.event_id
  );
  if (exists) {
    return { ok: true, value: { queue: current, duplicate: true } };
  }
  const next: StandaloneQueuedRecord[] = [
    {
      payload: checked.value,
      status: checked.value.context.job_id ? 'LINKED' : 'UNBOUND',
      ...(checked.value.context.job_id ? { linked_job_id: checked.value.context.job_id } : {}),
      saved_at: new Date().toISOString(),
    },
    ...current,
  ];
  saveStandaloneAddonQueue(next, storage);
  return { ok: true, value: { queue: next, duplicate: false } };
}

export function markStandaloneRecordLinked(
  eventId: string,
  jobId: string,
  storage: StorageAdapter | null = getDefaultStorage()
): StandaloneQueuedRecord[] {
  const current = loadStandaloneAddonQueue(storage);
  const next = current.map((item) =>
    item.payload.meta.event_id === eventId
      ? { ...item, status: 'LINKED' as const, linked_job_id: jobId }
      : item
  );
  saveStandaloneAddonQueue(next, storage);
  return next;
}

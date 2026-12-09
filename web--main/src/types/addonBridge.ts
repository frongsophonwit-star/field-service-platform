export const ADDON_BRIDGE_SCHEMA_VERSION = '1.0' as const;

export type AddonSourceModule = 'field_diag' | 'obd2';
export type AddonExecutionMode = 'linked' | 'standalone';
export type AddonSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

/**
 * Shared work-order context passed from staff-main to field add-on modules
 * and echoed back in the return payload for strict tenant/job binding.
 */
export interface AddonJobContext {
  tenant_id: string;
  /** Required when mode === 'linked'; null when created in 'standalone' mode */
  job_id: string | null;
  work_category: string;
  asset_type: string;
  initial_symptom: string;
  asset_label?: string;
  location?: string;
}

export interface AddonRecommendedPart {
  part_code?: string;
  part_name: string;
  quantity: number;
  note?: string;
}

/**
 * Output payload produced by the Field Problem Diagnostic module ("field_diag").
 */
export interface FieldDiagResult {
  preliminary_cause: string;
  next_checkpoints: string[];
  recommended_parts: AddonRecommendedPart[];
  recommended_checklist: string[];
  media_urls: string[];
  technician_notes: string;
  severity?: AddonSeverity;
}

export interface Obd2DtcEntry {
  code: string;
  mil_blink?: string;
  description: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
}

export interface Obd2MetricReading {
  label: string;
  value: string;
  unit?: string;
  status?: 'NORMAL' | 'WARNING' | 'FAULT';
}

/**
 * Output payload produced by the Automotive/Motorcycle OBD2 module ("obd2").
 */
export interface Obd2DiagResult {
  protocol?: string;
  vehicle_label?: string;
  dtc_codes: Obd2DtcEntry[];
  key_metrics: Obd2MetricReading[];
  inspection_notes: string;
  recommended_parts: AddonRecommendedPart[];
  recommended_checkpoints: string[];
}

/**
 * Sync & audit envelope required on every cross-module event.
 */
export interface AddonSyncMetadata {
  schema_version: typeof ADDON_BRIDGE_SCHEMA_VERSION;
  event_id: string;
  idempotency_key: string;
  created_at: string;
  source_module: AddonSourceModule;
  mode: AddonExecutionMode;
  standalone_origin_event_id?: string;
}

export interface FieldDiagSyncPayload {
  meta: AddonSyncMetadata & { source_module: 'field_diag' };
  context: AddonJobContext;
  field_diag: FieldDiagResult;
}

export interface Obd2SyncPayload {
  meta: AddonSyncMetadata & { source_module: 'obd2' };
  context: AddonJobContext;
  obd2: Obd2DiagResult;
}

/**
 * Strict discriminated union representing the shared JSON contract between
 * staff-main (Core) and specialist field modules (field_diag | obd2).
 */
export type AddonSyncPayload = FieldDiagSyncPayload | Obd2SyncPayload;

export function isFieldDiagPayload(payload: AddonSyncPayload): payload is FieldDiagSyncPayload {
  return payload.meta.source_module === 'field_diag' && 'field_diag' in payload;
}

export function isObd2Payload(payload: AddonSyncPayload): payload is Obd2SyncPayload {
  return payload.meta.source_module === 'obd2' && 'obd2' in payload;
}

/**
 * Parsed inbound context when an add-on is launched via deep link from staff-main
 * or opened directly in standalone mode.
 */
export interface DeepLinkLaunchContext {
  mode: AddonExecutionMode;
  source_module: AddonSourceModule;
  context: AddonJobContext;
  return_url: string | null;
  launch_nonce?: string;
}

export interface DeepLinkBuildOptions {
  targetBaseUrl: string;
  sourceModule: AddonSourceModule;
  context: AddonJobContext;
  returnUrl?: string;
  allowedTargetOrigins?: string[];
  allowedReturnOrigins?: string[];
}

export interface AppliedAddonEventRecord {
  event_id: string;
  idempotency_key: string;
  job_id: string;
  tenant_id: string;
  source_module: AddonSourceModule;
  applied_at: string;
}

export type AddonSyncApplyStatus =
  | 'APPLIED'
  | 'DUPLICATE_IGNORED'
  | 'PENDING_BIND'
  | 'REJECTED';

export interface BridgeResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
  code?:
    | 'INVALID_JSON'
    | 'PAYLOAD_TOO_LARGE'
    | 'SCHEMA_INVALID'
    | 'UNSAFE_URL'
    | 'MISSING_JOB_ID'
    | 'TENANT_MISMATCH';
}

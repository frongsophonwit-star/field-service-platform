export type IndustryPackId =
  | 'building_mep'
  | 'general_service'
  | 'auto_fleet';

export interface TenantJWT {
  sub: string;
  tenant_id: string;
  role?: string;
  permissions?: string[];
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string | string[];
}

export interface SharedJobPayload {
  job_id?: string;
  tenant_id?: string;
  industry_pack_id?: IndustryPackId;
  created_at?: string;
  payload?: Record<string, unknown>;
}

export interface SyncBatchRequest<T = Record<string, unknown>> {
  tenant_id: string;
  batch_id: string;
  sync_version: number;
  items: T[];
}

export interface SyncConflictItem {
  client_event_id: string;
  idempotency_key: string;
  client_sync_version: number;
  server_sync_version: number;
  reason: 'CONFLICT' | 'VERSION_MISMATCH';
}

export interface SyncBatchResponse {
  status: 'ACCEPTED' | 'CONFLICT' | 'ERROR';
  accepted_client_event_ids?: string[];
  conflicts?: SyncConflictItem[];
  error?: string;
}

export interface DiagnosticEvidence {
  evidence_id: string;
  tenant_id?: string;
  job_id?: string;
  kind: 'measurement' | 'observation' | 'photo' | 'document';
  name: string;
  value: string | number | boolean;
  unit?: string;
  observed_at: string;
  source?: string;
  metadata?: Record<string, unknown>;
}

export interface TelemetryFrame {
  frame_id: string;
  tenant_id?: string;
  source: 'obd2' | 'building_meter' | 'other';
  captured_at: string;
  sequence?: number;
  values: Array<{
    name: string;
    value: number;
    unit?: string;
  }>;
  metadata?: Record<string, unknown>;
}

export interface AiFeedbackLabel {
  label_id: string;
  evidence_id?: string;
  tenant_id?: string;
  technician_id?: string;
  label: 'confirmed' | 'rejected' | 'uncertain';
  confidence?: number;
  confirmed_at: string;
  note?: string;
}

export interface PdpaRedactedKnowledgeEvent {
  event_id: string;
  tenant_id?: string;
  event_type: string;
  redacted_at: string;
  redacted_fields: string[];
  payload: Record<string, unknown>;
}

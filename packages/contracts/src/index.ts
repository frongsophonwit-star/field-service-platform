export type IndustryPackId =
  | 'building_mep'
  | 'general_service'
  | 'auto_fleet';

export type KnowledgeBranchId =
  | 'AUTO_OBD2'
  | 'MOTO_ECU'
  | 'BOARD_REPAIR'
  | 'BUILDING_MEP';

export type KnowledgeSourceType =
  | 'MANUAL_REF'
  | 'SHOP_VERIFIED'
  | 'FIELD_CASE';

export * from './phase6';
export * from './technician-os';

export interface StandardRepairKnowledgeRecord {
  id: string;
  tenant_id?: string;
  branch: KnowledgeBranchId;
  source_type: KnowledgeSourceType;
  make_model_year: string;
  dtc_or_symptom: string;
  measured_values_json: Record<string, string | number | boolean>;
  root_cause: string;
  verified_fix_steps: string[];
  replaced_parts_json: string[];
  source_reference?: string;
  updated_at?: string;
}

export interface RecommendedPart {
  sku: string;
  part_name: string;
  affiliate_url: string;
  estimated_price_thb?: number;
  source: 'WEB_MAIN_CATALOG' | 'AFFILIATE';
}

export interface VerifiedKnowledgeSearchResult extends StandardRepairKnowledgeRecord {
  confidence_score: number;
  recommended_parts: RecommendedPart[];
  measured_value_match?: {
    matched: number;
    total: number;
    score: number;
  };
}

export interface KnowledgeSearchQuery {
  tenant_id: string;
  branch?: KnowledgeBranchId;
  query?: string;
  industry_pack?: string;
  measured_values_json?: Record<string, string | number | boolean>;
  source_type?: KnowledgeSourceType;
  limit?: number;
}

export interface KnowledgeImportRequest {
  tenant_id: string;
  format: 'json' | 'csv';
  content: string | StandardRepairKnowledgeRecord[];
}

export const STANDARD_REPAIR_KNOWLEDGE_SEED: StandardRepairKnowledgeRecord[] = [
  {
    id: 'seed-auto-obd2-p0351',
    branch: 'AUTO_OBD2',
    source_type: 'MANUAL_REF',
    make_model_year: 'Toyota / Honda / Generic OBD-II 2010-2025',
    dtc_or_symptom: 'P0351 Ignition Coil A Primary/Secondary Circuit',
    measured_values_json: { coil_ohm: '0.8-1.2', battery_v: '12.6-14.4' },
    root_cause: 'คอยล์จุดระเบิดหรือสายสัญญาณคอยล์ขาดวงจร',
    verified_fix_steps: [
      'วัดแรงดันไฟเลี้ยงและกราวด์ที่ปลั๊กคอยล์',
      'วัดความต้านทานขดลวดคอยล์เทียบคู่มือ',
      'เปลี่ยนคอยล์ที่ยืนยันเสียและลบ DTC',
      'สตาร์ททดสอบและสแกนซ้ำจนไม่มีโค้ดกลับมา'
    ],
    replaced_parts_json: ['ignition coil', 'coil connector'],
    source_reference: 'OBD-II generic diagnostic reference',
  },
  {
    id: 'seed-moto-ecu-p0107',
    branch: 'MOTO_ECU',
    source_type: 'SHOP_VERIFIED',
    make_model_year: 'Motorcycle EFI Euro 4/5 2018-2025',
    dtc_or_symptom: 'P0107 MAP sensor circuit low',
    measured_values_json: { map_kpa_at_key_on: '98-102', vcc_v: '4.8-5.2' },
    root_cause: 'สายสัญญาณ MAP ช็อตกราวด์หรือเซ็นเซอร์ MAP เสื่อม',
    verified_fix_steps: [
      'วัด Vcc 5V และกราวด์ที่ปลั๊ก MAP',
      'วัดสัญญาณ MAP ขณะบิดกุญแจ ON',
      'ซ่อมสายหรือเปลี่ยน MAP แล้วลบโค้ด',
      'ยืนยันค่าตรงช่วงมาตรฐานและไม่มี DTC กลับมา'
    ],
    replaced_parts_json: ['MAP sensor', 'MAP connector'],
    source_reference: 'Verified workshop case',
  },
  {
    id: 'seed-board-repair-no-power',
    branch: 'BOARD_REPAIR',
    source_type: 'FIELD_CASE',
    make_model_year: 'Electronic control board / universal',
    dtc_or_symptom: 'เครื่องเปิดไม่ติด ไม่มีไฟเลี้ยงบอร์ด',
    measured_values_json: { input_v: '0', standby_v: '0', fuse_continuity: 'open' },
    root_cause: 'ฟิวส์หลักขาดหรือวงจรแหล่งจ่ายเสีย',
    verified_fix_steps: [
      'ตรวจไฟเข้าและความต่อเนื่องฟิวส์',
      'วัดจุดแรงดันก่อนและหลังฟิวส์',
      'ตรวจไดโอดและตัวเก็บประจุแหล่งจ่าย',
      'เปลี่ยนชิ้นส่วนที่ยืนยันเสียและทดสอบโหลด'
    ],
    replaced_parts_json: ['main fuse', 'rectifier diode', 'electrolytic capacitor'],
    source_reference: 'Field repair case',
  },
  {
    id: 'seed-building-mep-pump',
    branch: 'BUILDING_MEP',
    source_type: 'SHOP_VERIFIED',
    make_model_year: '3-phase water pump 11 kW / 380-400V',
    dtc_or_symptom: 'ปั๊มทริป Overload หรือกระแสไม่สมดุล',
    measured_values_json: { l1_l2_v: '395', l2_l3_v: '394', l3_l1_v: '396', current_a: '18' },
    root_cause: 'แรงดันเฟสไม่สมดุลหรือมอเตอร์/เพลาเกิดแรงเสียดทาน',
    verified_fix_steps: [
      'วัดแรงดันสามเฟสและกระแสทุกเฟส',
      'ตรวจความต่อเนื่องขดลวดและฉนวน',
      'ตรวจเพลา Mechanical Seal และลูกปืน',
      'ยืนยันกระแสภายใต้ Overload และไม่มีอาการทริป'
    ],
    replaced_parts_json: ['mechanical seal', 'bearing', 'overload relay'],
    source_reference: 'MEP shop verified case',
  },
];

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

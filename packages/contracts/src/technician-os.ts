export type TechnicianOsNavSection =
  | 'DASHBOARD'
  | 'WORK_ORDERS'
  | 'DIAGNOSTICS'
  | 'INVENTORY'
  | 'MAINTENANCE'
  | 'KNOWLEDGE_AI'
  | 'TECHNICIAN';

export interface DiagnosticMeasurementRecord {
  id: string;
  tenant_id: string;
  work_order_id: string;
  asset_id: string;
  technician_id: string;
  parameter_name: string;
  measured_value: number;
  unit: 'V' | 'A' | 'Ohm' | 'MOhm' | 'Bar' | 'C' | 'RPM' | '%';
  instrument_used: string;
  test_point: string;
  ambient_condition?: string;
  normal_min?: number;
  normal_max?: number;
  evaluation: 'NORMAL' | 'WARNING' | 'CRITICAL';
  measured_at: string;
}

export interface SafetyPermitRecord {
  requires_loto: boolean;
  loto_verified: boolean;
  ppe_items: Array<{ item: string; checked: boolean }>;
  risk_level: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  permit_number?: string;
  incident_note?: string;
}

export interface AiDiagnosticSuggestion {
  case_id: string;
  verification_status: 'VERIFIED_CASE' | 'AI_HYPOTHESIS';
  confidence_pct: number;
  suspected_root_cause: string;
  recommended_test_points: string[];
  inspection_sequence: string[];
  reference_source: string;
  safety_advisory: string;
}

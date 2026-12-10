export interface LotoSafetyGate {
  requires_loto: boolean;
  loto_verified: boolean;
  ppe_checked: boolean;
  risk_assessed: boolean;
  permit_number?: string;
}

export interface DiagnosticInput {
  parameter_name: string;
  measured_value: number;
  unit: 'V' | 'A' | 'Ohm' | 'MOhm' | 'Bar' | 'C' | 'RPM' | '%';
  instrument_used: string;
  test_point: string;
  normal_min: number;
  normal_max: number;
}

export interface DigitalServiceReportPayload {
  work_order_code: string;
  asset_code: string;
  root_cause_summary: string;
  parts_replaced: Array<{ sku: string; name: string; qty: number; cost_thb: number }>;
  customer_signature_data: string;
  closed_at: string;
}

export function canStartWorkOrder(gate: LotoSafetyGate): { allowed: boolean; reason?: string } {
  if (!gate.ppe_checked || !gate.risk_assessed) {
    return { allowed: false, reason: 'SAFETY_BLOCK: ต้องตรวจ PPE และประเมินความเสี่ยงก่อนเริ่มงาน' };
  }
  if (gate.requires_loto && !gate.loto_verified) {
    return { allowed: false, reason: 'LOTO_BLOCK: งานเสี่ยงสูงต้องยืนยันการตัดแยกพลังงาน (LOTO) ก่อนเริ่มงาน' };
  }
  return { allowed: true };
}

export function evaluateDiagnostic(input: DiagnosticInput): 'NORMAL' | 'WARNING' | 'CRITICAL' {
  if (!input.instrument_used.trim() || !input.test_point.trim()) {
    throw new Error('INVALID_DIAGNOSTIC: ต้องระบุเครื่องมือวัดและจุดที่วัดเสมอ');
  }
  const span = Math.max(input.normal_max - input.normal_min, 1);
  if (input.measured_value >= input.normal_min && input.measured_value <= input.normal_max) {
    return 'NORMAL';
  }
  const deviation =
    input.measured_value < input.normal_min
      ? input.normal_min - input.measured_value
      : input.measured_value - input.normal_max;
  return deviation > span * 0.25 ? 'CRITICAL' : 'WARNING';
}

export function calculateAssetHealth(operatingHours: number, expectedLifespanHours: number, openCriticalFaults: number): number {
  const ageRatio = Math.min(operatingHours / Math.max(expectedLifespanHours, 1), 1);
  const baseScore = Math.round((1 - ageRatio * 0.6) * 100);
  return Math.max(0, Math.min(100, baseScore - openCriticalFaults * 20));
}

export function validateServiceReportReady(report: DigitalServiceReportPayload): boolean {
  return Boolean(
    report.work_order_code &&
    report.root_cause_summary.trim().length >= 5 &&
    report.customer_signature_data.trim().length > 0
  );
}

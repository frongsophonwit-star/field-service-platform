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

// ============================================================================
// Tech Flow Phase 1 — Lean 5-Stage Work Order & Smart LOTO Gate Contracts
// ============================================================================

export type WorkOrderStage = 'OPEN' | 'IN_PROGRESS' | 'WAITING' | 'DONE' | 'CLOSED';

export type WorkOrderSubStatus =
  | 'WAITING_PARTS'
  | 'WAITING_VENDOR'
  | 'ON_HOLD'
  | 'REJECTED'
  | 'CANCELLED';

export type LotoDecisionMode = 'REQUIRED' | 'NOT_REQUIRED';

export const DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES: readonly string[] = [
  'MDB',
  'Transformer',
  'Chiller',
  'Generator',
  'Fire Pump',
] as const;

export interface MandatoryLotoPolicy {
  equipmentTypes: string[];
  updatedAt: string;
  updatedBy: string;
  updatedByRole: string;
}

export interface SmartLotoStartCheck {
  decision: LotoDecisionMode;
  // Branch A: LOTO Required
  ppeChecked: boolean;
  isolatedAndLocked: boolean;
  liveDeadLiveVerified: boolean;
  permitNumber?: string;
  evidencePhotoDataUrl?: string;
  // Branch B: LOTO Not Required
  nonLotoReasonCode?: string;
  nonLotoReasonNote?: string;
  // Audit metadata
  assessorName: string;
  assessorId?: string;
  assessedAt: string;
  mandatoryPolicyMatched?: string | null;
}

export interface SmartLotoDeisolationCheck {
  areaCleared: boolean;
  guardsRestored: boolean;
  locksAndTagsRemoved: boolean;
  reenergizedVerified: boolean;
  confirmedBy: string;
  confirmedAt: string;
  note?: string;
}

export interface SmartLotoRecord {
  jobId: string;
  assetId?: string;
  assetName?: string;
  startCheck: SmartLotoStartCheck;
  deisolationCheck?: SmartLotoDeisolationCheck;
  status: 'LOCKED_IN_PROGRESS' | 'EXEMPT_APPROVED' | 'DEISOLATED_CLOSED';
  updatedAt: string;
  updatedBy: string;
}

export function matchMandatoryLotoEquipment(
  candidateText: string,
  equipmentTypes: readonly string[] = DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES
): string | null {
  const normalized = (candidateText || '').trim().toLowerCase();
  if (!normalized) return null;
  for (const rawType of equipmentTypes) {
    const keyword = (rawType || '').trim();
    if (!keyword) continue;
    if (normalized.includes(keyword.toLowerCase())) {
      return keyword;
    }
  }
  return null;
}

export function evaluateSmartLotoStartGate(
  check: Partial<SmartLotoStartCheck> | null | undefined,
  mandatoryMatched: string | null
): { allowed: boolean; reason?: string } {
  if (!check || !check.decision) {
    return {
      allowed: false,
      reason: 'LOTO_DECISION_REQUIRED: กรุณาเลือกการประเมิน LOTO (ต้องทำ LOTO หรือ ไม่ต้องทำ LOTO) ก่อนเริ่มงาน',
    };
  }

  if (mandatoryMatched && check.decision === 'NOT_REQUIRED') {
    return {
      allowed: false,
      reason: `MANDATORY_LOTO_POLICY: เครื่องจักรกลุ่ม "${mandatoryMatched}" ถูกบังคับทำ LOTO ตามนโยบายหัวหน้าช่าง ไม่สามารถเลือก "ไม่ต้องทำ LOTO" ได้`,
    };
  }

  if (!check.assessorName || !check.assessorName.trim()) {
    return {
      allowed: false,
      reason: 'LOTO_ASSESSOR_REQUIRED: ต้องระบุชื่อผู้ประเมินความปลอดภัยก่อนบันทึก',
    };
  }

  if (check.decision === 'REQUIRED') {
    if (!check.ppeChecked) {
      return { allowed: false, reason: 'LOTO_PPE_REQUIRED: ต้องยืนยันการสวมอุปกรณ์ PPE ครบถ้วน' };
    }
    if (!check.isolatedAndLocked) {
      return {
        allowed: false,
        reason: 'LOTO_ISOLATION_REQUIRED: ต้องยืนยันการตัดแยกพลังงานและคล้องกุญแจ/ติดป้าย LOTO แล้ว',
      };
    }
    if (!check.liveDeadLiveVerified) {
      return {
        allowed: false,
        reason: 'LOTO_LIVE_DEAD_LIVE_REQUIRED: ต้องผ่านการทดสอบ Live-Dead-Live Test เพื่อยืนยันศูนย์พลังงาน',
      };
    }
    const hasPermit = Boolean(check.permitNumber && check.permitNumber.trim().length > 0);
    const hasPhoto = Boolean(check.evidencePhotoDataUrl && check.evidencePhotoDataUrl.trim().length > 0);
    if (!hasPermit && !hasPhoto) {
      return {
        allowed: false,
        reason: 'LOTO_EVIDENCE_REQUIRED: กรุณาระบุเลขใบอนุญาต LOTO/PTW หรือแนบรูปหลักฐานการคล้องกุญแจอย่างน้อย 1 อย่าง',
      };
    }
    return { allowed: true };
  }

  // NOT_REQUIRED branch (only allowed when mandatoryMatched is null)
  if (!check.nonLotoReasonCode || !check.nonLotoReasonCode.trim()) {
    return {
      allowed: false,
      reason: 'NON_LOTO_REASON_REQUIRED: กรุณาเลือกเหตุผลมาตรฐานที่ไม่ต้องทำ LOTO เพื่อบันทึกลง Audit Log',
    };
  }

  return { allowed: true };
}

export function evaluateSmartLotoCloseGate(
  record?: SmartLotoRecord | null
): { allowed: boolean; reason?: string } {
  if (!record) {
    return { allowed: true };
  }
  if (record.startCheck.decision !== 'REQUIRED') {
    return { allowed: true };
  }
  const deiso = record.deisolationCheck;
  if (
    !deiso ||
    !deiso.areaCleared ||
    !deiso.guardsRestored ||
    !deiso.locksAndTagsRemoved ||
    !deiso.reenergizedVerified ||
    !deiso.confirmedBy?.trim()
  ) {
    return {
      allowed: false,
      reason:
        'LOTO_DEISOLATION_LOCK: งานนี้มีการทำ LOTO ต้องผ่านด่าน "ยืนยันถอด LOTO และจ่ายไฟกลับ" ครบทุกข้อก่อนปิดงาน',
    };
  }
  return { allowed: true };
}


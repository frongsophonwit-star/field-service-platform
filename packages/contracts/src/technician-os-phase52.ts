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
  ppeChecked: boolean;
  isolatedAndLocked: boolean;
  liveDeadLiveVerified: boolean;
  permitNumber?: string;
  evidencePhotoDataUrl?: string;
  nonLotoReasonCode?: string;
  nonLotoReasonNote?: string;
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

// ============================================================================
// Tech Flow Phase 2 — Smart Engineering Measurement & Honest Asset Health
// ============================================================================

export type MeasurementGroupId =
  | 'ELECTRICAL'
  | 'HVAC'
  | 'PLUMBING_PUMP'
  | 'FIRE_PROTECTION';

export type MeasurementPhase = 'BEFORE_REPAIR' | 'AFTER_REPAIR';

export type MeasurementSeverity =
  | 'PASS'
  | 'WARNING'
  | 'FAIL'
  | 'CRITICAL'
  | 'INSUFFICIENT_DATA';

export type MeasurementUnit =
  | 'V'
  | 'A'
  | 'Ohm'
  | 'MOhm'
  | 'C'
  | 'Bar'
  | 'PSI'
  | 'mm/s'
  | 'State'
  | '%';

export interface EngineeringMeasurementThreshold {
  normalMin: number;
  normalMax: number;
  warningMin?: number;
  warningMax?: number;
  criticalMin?: number;
  criticalMax?: number;
}

export interface EngineeringMeasurementTemplate {
  id: string;
  group: MeasurementGroupId;
  parameterKey: string;
  parameterLabelTh: string;
  unit: MeasurementUnit;
  defaultTestPoint: string;
  defaultInstrument: string;
  threshold: EngineeringMeasurementThreshold;
  helperNote?: string;
}

export interface EngineeringMeasurementEntry {
  id: string;
  jobId: string;
  assetId: string;
  assetName?: string;
  group: MeasurementGroupId;
  phase: MeasurementPhase;
  templateId?: string;
  parameterKey: string;
  parameterLabel: string;
  measuredValue: number | null;
  unit: MeasurementUnit;
  threshold: EngineeringMeasurementThreshold;
  status: MeasurementSeverity;
  instrumentNameCode: string;
  testPoint: string;
  preliminaryRootCause?: string;
  photoDataUrl?: string;
  recordedBy: string;
  recordedAt: string;
}

export function evaluateEngineeringMeasurement(
  measuredValue: number | null | undefined,
  threshold?: EngineeringMeasurementThreshold | null
): MeasurementSeverity {
  if (
    measuredValue === null ||
    measuredValue === undefined ||
    !Number.isFinite(measuredValue) ||
    !threshold ||
    !Number.isFinite(threshold.normalMin) ||
    !Number.isFinite(threshold.normalMax) ||
    threshold.normalMax < threshold.normalMin
  ) {
    return 'INSUFFICIENT_DATA';
  }

  if (measuredValue >= threshold.normalMin && measuredValue <= threshold.normalMax) {
    return 'PASS';
  }

  const span = Math.max(
    threshold.normalMax - threshold.normalMin,
    Math.abs(threshold.normalMax) * 0.1,
    1
  );
  const warnMin =
    threshold.warningMin !== undefined && Number.isFinite(threshold.warningMin)
      ? threshold.warningMin
      : threshold.normalMin - span * 0.15;
  const warnMax =
    threshold.warningMax !== undefined && Number.isFinite(threshold.warningMax)
      ? threshold.warningMax
      : threshold.normalMax + span * 0.15;
  const critMin =
    threshold.criticalMin !== undefined && Number.isFinite(threshold.criticalMin)
      ? threshold.criticalMin
      : threshold.normalMin - span * 0.35;
  const critMax =
    threshold.criticalMax !== undefined && Number.isFinite(threshold.criticalMax)
      ? threshold.criticalMax
      : threshold.normalMax + span * 0.35;

  if (measuredValue < critMin || measuredValue > critMax) {
    return 'CRITICAL';
  }
  if (measuredValue >= warnMin && measuredValue <= warnMax) {
    return 'WARNING';
  }
  return 'FAIL';
}

export function validateEngineeringMeasurementSubmission(input: {
  assetId?: string;
  parameterLabel?: string;
  measuredValue: number | null | undefined;
  threshold: EngineeringMeasurementThreshold;
  instrumentNameCode?: string;
  preliminaryRootCause?: string;
}): { ok: boolean; status: MeasurementSeverity; error?: string } {
  const status = evaluateEngineeringMeasurement(input.measuredValue, input.threshold);

  if (!input.assetId || !input.assetId.trim()) {
    return { ok: false, status, error: 'กรุณาระบุรหัสเครื่องจักร (Asset ID) ก่อนบันทึกค่าตรวจวัด' };
  }
  if (!input.parameterLabel || !input.parameterLabel.trim()) {
    return { ok: false, status, error: 'กรุณาระบุชื่อพารามิเตอร์ที่ตรวจวัด' };
  }
  if (!input.instrumentNameCode || !input.instrumentNameCode.trim()) {
    return { ok: false, status, error: 'กรุณาระบุชื่อหรือรหัสเครื่องมือวัดที่ใช้' };
  }
  if (
    (status === 'FAIL' || status === 'CRITICAL') &&
    (!input.preliminaryRootCause || input.preliminaryRootCause.trim().length < 3)
  ) {
    return {
      ok: false,
      status,
      error:
        status === 'CRITICAL'
          ? 'CRITICAL_ALERT: ค่าตรวจวัดอยู่ในระดับวิกฤต (CRITICAL) — บังคับระบุสาเหตุเบื้องต้นก่อนบันทึก'
          : 'FAIL_ALERT: ค่าตรวจวัดไม่ผ่านเกณฑ์ (FAIL) — บังคับระบุสาเหตุเบื้องต้นก่อนบันทึก',
    };
  }

  return { ok: true, status };
}

export type AssetCriticality = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type AssetHealthStatus =
  | 'HEALTHY'
  | 'WATCH'
  | 'DEGRADED'
  | 'CRITICAL'
  | 'INSUFFICIENT_DATA';

export interface AssetHealthSnapshot {
  assetId: string;
  score: number | null;
  status: AssetHealthStatus;
  measurementScore: number | null;
  failureHistoryScore: number | null;
  pmComplianceScore: number | null;
  dataCompletenessPct: number;
  availableSignals: number;
  measurementCount: number;
  failureCount90d: number;
  openCriticalCount: number;
  pmCompletedCount: number;
  pmScheduledCount: number;
  reason: string;
  computedAt: string;
}

export interface HonestAssetHealthInput {
  assetId: string;
  measurements: ReadonlyArray<Pick<EngineeringMeasurementEntry, 'status' | 'recordedAt'>>;
  failureCount90d: number;
  openCriticalCount: number;
  totalRepairHistoryCount: number;
  pmCompletedCount: number;
  pmScheduledCount: number;
  overduePmCount?: number;
  computedAt?: string;
}

export interface AssetRegistryProfile {
  assetId: string;
  code: string;
  name: string;
  category: string;
  department: string;
  locationDetail?: string;
  criticality: AssetCriticality;
  mandatoryLoto: boolean;
  healthSnapshot: AssetHealthSnapshot;
  qrUrl?: string;
  syncVersion: number;
  updatedAt: string;
  updatedBy: string;
}

export function evaluateHonestAssetHealth(
  input: HonestAssetHealthInput
): AssetHealthSnapshot {
  const computedAt = input.computedAt || new Date().toISOString();
  const validMeasurements = input.measurements.filter(
    (m) => m.status && m.status !== 'INSUFFICIENT_DATA'
  );
  const measurementCount = validMeasurements.length;
  const pmScheduledCount = Math.max(0, Number(input.pmScheduledCount) || 0);
  const pmCompletedCount = Math.max(0, Number(input.pmCompletedCount) || 0);
  const overduePmCount = Math.max(0, Number(input.overduePmCount) || 0);
  const failureCount90d = Math.max(0, Number(input.failureCount90d) || 0);
  const openCriticalCount = Math.max(0, Number(input.openCriticalCount) || 0);
  const totalRepairHistoryCount = Math.max(0, Number(input.totalRepairHistoryCount) || 0);

  const hasMeasurements = measurementCount > 0;
  const hasPmSignal = pmScheduledCount > 0;
  const hasFailureSignal = totalRepairHistoryCount > 0 || failureCount90d > 0 || openCriticalCount > 0;

  const availableSignals =
    (hasMeasurements ? 1 : 0) + (hasPmSignal ? 1 : 0) + (hasFailureSignal ? 1 : 0);
  const dataCompletenessPct = Math.round((availableSignals / 3) * 100);

  // Honest rule: never fabricate 100/100 when real operational data is missing.
  if (!hasMeasurements && availableSignals < 2) {
    return {
      assetId: input.assetId,
      score: null,
      status: 'INSUFFICIENT_DATA',
      measurementScore: null,
      failureHistoryScore: null,
      pmComplianceScore: hasPmSignal
        ? Math.max(
            0,
            Math.min(
              100,
              Math.round((Math.min(pmCompletedCount, pmScheduledCount) / pmScheduledCount) * 100) -
                overduePmCount * 15
            )
          )
        : null,
      dataCompletenessPct,
      availableSignals,
      measurementCount,
      failureCount90d,
      openCriticalCount,
      pmCompletedCount,
      pmScheduledCount,
      reason:
        'ข้อมูลไม่เพียงพอสำหรับคำนวณคะแนนสุขภาพ (ต้องมีผลตรวจวัดทางวิศวกรรมอย่างน้อย 1 รายการ หรือมีทั้งประวัติ PM และประวัติซ่อมครบถ้วน)',
      computedAt,
    };
  }

  let measurementScore: number | null = null;
  if (hasMeasurements) {
    const sorted = [...validMeasurements].sort(
      (a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt)
    );
    const recent = sorted.slice(0, 6);
    const severityScoreMap: Record<Exclude<MeasurementSeverity, 'INSUFFICIENT_DATA'>, number> = {
      PASS: 100,
      WARNING: 72,
      FAIL: 38,
      CRITICAL: 10,
    };
    const sum = recent.reduce(
      (acc, m) =>
        acc + severityScoreMap[m.status as Exclude<MeasurementSeverity, 'INSUFFICIENT_DATA'>],
      0
    );
    let avg = sum / recent.length;
    if (recent[0]?.status === 'CRITICAL') avg = Math.min(avg, 25);
    else if (recent[0]?.status === 'FAIL') avg = Math.min(avg, 50);
    measurementScore = Math.max(0, Math.min(100, Math.round(avg)));
  }

  const failureHistoryScore = hasFailureSignal
    ? Math.max(0, Math.min(100, 100 - failureCount90d * 14 - openCriticalCount * 22))
    : null;

  const pmComplianceScore = hasPmSignal
    ? Math.max(
        0,
        Math.min(
          100,
          Math.round((Math.min(pmCompletedCount, pmScheduledCount) / pmScheduledCount) * 100) -
            overduePmCount * 15
        )
      )
    : null;

  let weightedSum = 0;
  let totalWeight = 0;
  if (measurementScore !== null) {
    weightedSum += measurementScore * 0.5;
    totalWeight += 0.5;
  }
  if (failureHistoryScore !== null) {
    weightedSum += failureHistoryScore * 0.25;
    totalWeight += 0.25;
  }
  if (pmComplianceScore !== null) {
    weightedSum += pmComplianceScore * 0.25;
    totalWeight += 0.25;
  }

  const score =
    totalWeight > 0 ? Math.max(0, Math.min(100, Math.round(weightedSum / totalWeight))) : null;
  if (score === null) {
    return {
      assetId: input.assetId,
      score: null,
      status: 'INSUFFICIENT_DATA',
      measurementScore,
      failureHistoryScore,
      pmComplianceScore,
      dataCompletenessPct,
      availableSignals,
      measurementCount,
      failureCount90d,
      openCriticalCount,
      pmCompletedCount,
      pmScheduledCount,
      reason: 'ไม่สามารถคำนวณคะแนนได้เนื่องจากไม่มีสัญญาณข้อมูลที่ใช้ได้',
      computedAt,
    };
  }

  const status: AssetHealthStatus =
    score >= 80 ? 'HEALTHY' : score >= 60 ? 'WATCH' : score >= 40 ? 'DEGRADED' : 'CRITICAL';

  return {
    assetId: input.assetId,
    score,
    status,
    measurementScore,
    failureHistoryScore,
    pmComplianceScore,
    dataCompletenessPct,
    availableSignals,
    measurementCount,
    failureCount90d,
    openCriticalCount,
    pmCompletedCount,
    pmScheduledCount,
    reason: `คำนวณจากข้อมูลจริง ${availableSignals}/3 มิติ (ความสมบูรณ์ข้อมูล ${dataCompletenessPct}%)`,
    computedAt,
  };
}

// ============================================================================
// Tech Flow Phase 3 — Inventory Dedup (10_billing_inventory) & Role KPI
// ============================================================================

export type InventoryMovementAction = 'ISSUE' | 'RETURN';

export interface InventoryMovementRecord {
  id: string;
  tenant_id: string;
  job_id: string;
  asset_id?: string;
  sku: string;
  part_name: string;
  action: InventoryMovementAction;
  qty: number;
  unit: string;
  unit_cost_thb: number;
  total_cost_thb: number;
  balance_before: number;
  balance_after: number;
  reorder_point: number;
  reorder_alert: boolean;
  idempotency_key: string;
  sync_version: number;
  note?: string;
  created_at: string;
  created_by: string;
  synced_to_remote: boolean;
}

export interface InventoryMovementInput {
  jobId: string;
  assetId?: string;
  sku: string;
  partName: string;
  action: InventoryMovementAction;
  qty: number;
  unit?: string;
  unitCostThb?: number;
  currentStockQty: number;
  reorderPoint?: number;
  idempotencyKey: string;
  note?: string;
}

export type KpiRoleView = 'TECHNICIAN' | 'CHIEF_ENG' | 'EXECUTIVE';

export interface KpiFormulaMetric {
  key: string;
  labelTh: string;
  displayValue: string;
  numericValue: number | null;
  unit?: string;
  formula: string;
  status: 'GOOD' | 'WARN' | 'ALERT' | 'NEUTRAL' | 'INSUFFICIENT_DATA';
  detail?: string;
}

export interface RoleKpiSummary {
  roleView: KpiRoleView;
  titleTh: string;
  generatedAt: string;
  metrics: KpiFormulaMetric[];
  teamWorkload?: Array<{ technician: string; openCount: number; doneCount: number }>;
  lowStockItems?: Array<{
    sku: string;
    name: string;
    qty: number;
    reorderPoint: number;
    unit: string;
  }>;
}


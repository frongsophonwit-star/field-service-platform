import type { SafetyPermitRecord } from '@field-service/contracts';

export type MeasurementEvaluation = 'NORMAL' | 'WARNING' | 'CRITICAL';

export function evaluateMeasurement(
  value: number,
  normalMin?: number,
  normalMax?: number
): MeasurementEvaluation {
  if (!Number.isFinite(value)) return 'CRITICAL';
  if (normalMin === undefined && normalMax === undefined) return 'NORMAL';
  if (
    (normalMin !== undefined && value < normalMin) ||
    (normalMax !== undefined && value > normalMax)
  ) {
    return 'CRITICAL';
  }
  return 'NORMAL';
}

export function canStartTechnicianWork(safety: SafetyPermitRecord): boolean {
  if (!safety.requires_loto) return true;
  return (
    safety.loto_verified &&
    safety.ppe_items.length > 0 &&
    safety.ppe_items.every((item) => item.checked) &&
    safety.risk_level !== 'LOW'
  );
}

export function buildTechnicianOsEnvelope(params: {
  tenantId: string;
  assetId: string;
  technicianId: string;
  workOrderId: string;
  recordType: string;
  payload: Record<string, unknown>;
  syncVersion?: number;
}) {
  return {
    tenant_id: params.tenantId,
    asset_id: params.assetId,
    technician_id: params.technicianId,
    work_order_id: params.workOrderId,
    record_type: params.recordType,
    sync_version: params.syncVersion ?? 1,
    payload: params.payload,
  };
}

export function isCalibrationDue(dueDate?: string, now = Date.now()): boolean {
  if (!dueDate) return false;
  const due = Date.parse(dueDate);
  return Number.isFinite(due) && due <= now;
}

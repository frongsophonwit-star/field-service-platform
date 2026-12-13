import {
  DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES,
  evaluateSmartLotoCloseGate,
  evaluateSmartLotoStartGate,
  matchMandatoryLotoEquipment,
  type MandatoryLotoPolicy,
  type SmartLotoRecord,
  type WorkOrderStage,
  type WorkOrderSubStatus,
} from '@field-service/contracts/technician-os-phase52';
import type { MobileNotificationItem, RepairStatus, RepairTicket } from '../types';
import { normalizeOperationalRole } from './orgRoleHelper';

export interface WorkOrderStageMeta {
  stage: WorkOrderStage;
  labelTh: string;
  shortLabel: string;
  legacyStatus: RepairStatus;
  badgeClass: string;
  activeButtonClass: string;
}

export const WORK_ORDER_STAGES: readonly WorkOrderStageMeta[] = [
  {
    stage: 'OPEN',
    labelTh: 'เปิดงาน',
    shortLabel: 'OPEN',
    legacyStatus: 'รอดำเนินการ',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
    activeButtonClass: 'border-amber-600 bg-amber-600 text-white shadow-sm',
  },
  {
    stage: 'IN_PROGRESS',
    labelTh: 'กำลังซ่อม',
    shortLabel: 'IN PROGRESS',
    legacyStatus: 'กำลังดำเนินการ',
    badgeClass: 'border-blue-200 bg-blue-50 text-[#0B3D91]',
    activeButtonClass: 'border-[#0B3D91] bg-[#0B3D91] text-white shadow-sm',
  },
  {
    stage: 'WAITING',
    labelTh: 'รอดำเนินการต่อ',
    shortLabel: 'WAITING',
    legacyStatus: 'กำลังดำเนินการ',
    badgeClass: 'border-violet-200 bg-violet-50 text-violet-800',
    activeButtonClass: 'border-violet-700 bg-violet-700 text-white shadow-sm',
  },
  {
    stage: 'DONE',
    labelTh: 'ซ่อมเสร็จ',
    shortLabel: 'DONE',
    legacyStatus: 'ดำเนินการเสร็จสิ้น',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    activeButtonClass: 'border-emerald-600 bg-emerald-600 text-white shadow-sm',
  },
  {
    stage: 'CLOSED',
    labelTh: 'ปิดงาน',
    shortLabel: 'CLOSED',
    legacyStatus: 'ดำเนินการเสร็จสิ้น',
    badgeClass: 'border-slate-300 bg-slate-100 text-slate-800',
    activeButtonClass: 'border-slate-900 bg-slate-900 text-white shadow-sm',
  },
] as const;

export interface WorkOrderSubStatusOption {
  code: WorkOrderSubStatus;
  labelTh: string;
  recommendedStage: WorkOrderStage;
}

export const WORK_ORDER_SUB_STATUSES: readonly WorkOrderSubStatusOption[] = [
  { code: 'WAITING_PARTS', labelTh: 'รออะไหล่ (WAITING_PARTS)', recommendedStage: 'WAITING' },
  { code: 'WAITING_VENDOR', labelTh: 'รอผู้รับเหมา / ช่างภายนอก (WAITING_VENDOR)', recommendedStage: 'WAITING' },
  { code: 'ON_HOLD', labelTh: 'พักงานชั่วคราว (ON_HOLD)', recommendedStage: 'WAITING' },
  { code: 'REJECTED', labelTh: 'ปฏิเสธใบงาน / ข้อมูลไม่ครบ (REJECTED)', recommendedStage: 'CLOSED' },
  { code: 'CANCELLED', labelTh: 'ยกเลิกใบงาน (CANCELLED)', recommendedStage: 'CLOSED' },
] as const;

export interface NonLotoStandardReason {
  code: string;
  labelTh: string;
  description: string;
}

export const NON_LOTO_STANDARD_REASONS: readonly NonLotoStandardReason[] = [
  {
    code: 'VISUAL_INSPECTION_ONLY',
    labelTh: 'ตรวจเช็กด้วยสายตา / วัดค่าภายนอก ไม่เปิดฝาครอบพลังงาน',
    description: 'ไม่มีการสัมผัสชิ้นส่วนที่มีไฟฟ้าหรือพลังงานสะสม',
  },
  {
    code: 'LOW_VOLTAGE_LIVE_DIAG',
    labelTh: 'งานตรวจวัดสัญญาณ/แรงดันต่ำ (< 50V) ที่ต้องจ่ายไฟเพื่อวิเคราะห์',
    description: 'จำกัดเฉพาะการวัดด้วยเครื่องมือฉนวนหุ้มและสวม PPE ตามมาตรฐาน',
  },
  {
    code: 'NO_HAZARDOUS_ENERGY',
    labelTh: 'งานโยธา / กายภาพ / อุปกรณ์ที่ไม่มีแหล่งพลังงานอันตราย',
    description: 'เช่น ประตู บานพับ สุขภัณฑ์ โครงสร้างทั่วไปที่ไม่เชื่อมไฟฟ้า/แรงดันสูง',
  },
  {
    code: 'PLUG_CORD_UNDER_CONTROL',
    labelTh: 'อุปกรณ์เสียบปลั๊กไฟที่ถอดปลั๊กอยู่ในระยะควบคุมของช่างตลอดเวลา',
    description: 'แหล่งจ่ายไฟเดียวและปลั๊กอยู่ในสายตาผู้ปฏิบัติงาน 100%',
  },
  {
    code: 'CLEANING_NON_INTRUSIVE',
    labelTh: 'ทำความสะอาด/ปรับตั้งภายนอกโดยไม่ถอดการ์ดป้องกัน',
    description: 'ไม่มีความเสี่ยงการสตาร์ทเครื่องโดยไม่ได้ตั้งใจ',
  },
] as const;

export const STAGE_META_MAP: Record<WorkOrderStage, WorkOrderStageMeta> = {
  OPEN: WORK_ORDER_STAGES[0],
  IN_PROGRESS: WORK_ORDER_STAGES[1],
  WAITING: WORK_ORDER_STAGES[2],
  DONE: WORK_ORDER_STAGES[3],
  CLOSED: WORK_ORDER_STAGES[4],
};

export function mapLegacyStatusToStage(
  status: RepairStatus,
  explicitStage?: WorkOrderStage | null
): WorkOrderStage {
  if (explicitStage && explicitStage in STAGE_META_MAP) {
    return explicitStage;
  }
  if (status === 'ดำเนินการเสร็จสิ้น') return 'DONE';
  if (status === 'กำลังดำเนินการ') return 'IN_PROGRESS';
  return 'OPEN';
}

export function mapStageToLegacyStatus(stage: WorkOrderStage): RepairStatus {
  return STAGE_META_MAP[stage]?.legacyStatus || 'รอดำเนินการ';
}

export function getSubStatusLabel(code?: WorkOrderSubStatus | ''): string {
  if (!code) return '';
  const found = WORK_ORDER_SUB_STATUSES.find((item) => item.code === code);
  return found ? found.labelTh : code;
}

export function getNonLotoReasonLabel(code?: string): string {
  if (!code) return '';
  const found = NON_LOTO_STANDARD_REASONS.find((item) => item.code === code);
  return found ? found.labelTh : code;
}

export function buildDefaultMandatoryLotoPolicy(): MandatoryLotoPolicy {
  return {
    equipmentTypes: [...DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES],
    updatedAt: new Date().toISOString(),
    updatedBy: 'System Default (Chief Engineer Policy)',
    updatedByRole: 'CHIEF_ENG',
  };
}

export function canConfigureMandatoryLotoPolicy(
  roleInput?: string | null,
  isAdmin = false
): boolean {
  if (isAdmin) return true;
  const normalized = normalizeOperationalRole({ role: roleInput, isAdmin });
  return normalized === 'CHIEF_ENG' || normalized === 'MANAGER' || normalized === 'PRESIDENT';
}

export function getJobMandatoryLotoMatch(
  job: Partial<
    Pick<
      RepairTicket,
      'assetId' | 'assetName' | 'issueGroup' | 'description' | 'department' | 'building' | 'locationDetail'
    >
  >,
  policyTypes: readonly string[] = DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES
): string | null {
  const combined = [
    job.assetId,
    job.assetName,
    job.issueGroup,
    job.description,
    job.department,
    job.building,
    job.locationDetail,
  ]
    .filter(Boolean)
    .join(' | ');
  return matchMandatoryLotoEquipment(combined, policyTypes);
}

export interface StageTransitionCheckResult {
  allowed: boolean;
  requiresStartLotoModal?: boolean;
  requiresDeisolationModal?: boolean;
  reason?: string;
}

/**
 * Enforces Tech Flow Phase 1 safety gates on 5-stage transitions:
 * 1) Moving from OPEN -> IN_PROGRESS / DONE / CLOSED requires Smart LOTO Start Gate.
 * 2) Moving to DONE or CLOSED when LOTO decision === 'REQUIRED' strictly requires
 *    completing the LOTO De-isolation & Re-energize confirmation gate.
 */
export function validateWorkOrderStageTransition(params: {
  currentStage: WorkOrderStage;
  targetStage: WorkOrderStage;
  subStatus?: WorkOrderSubStatus | '';
  lotoRecord?: SmartLotoRecord | null;
  mandatoryPolicyMatched: string | null;
}): StageTransitionCheckResult {
  const { currentStage, targetStage, subStatus, lotoRecord, mandatoryPolicyMatched } = params;

  // Cancelling or rejecting an unstarted ticket does not require LOTO
  const isCancelOrReject =
    targetStage === 'CLOSED' && (subStatus === 'CANCELLED' || subStatus === 'REJECTED');

  // Gate 1: Starting work (or jumping to DONE/CLOSED without LOTO assessment)
  const needsWorkExecution =
    targetStage === 'IN_PROGRESS' ||
    ((targetStage === 'DONE' || targetStage === 'CLOSED') && !isCancelOrReject);

  if (needsWorkExecution) {
    if (!lotoRecord) {
      // Allow closing legacy in-progress tickets only if NOT matching mandatory policy
      const isLegacyAlreadyWorking =
        (currentStage === 'IN_PROGRESS' || currentStage === 'WAITING' || currentStage === 'DONE') &&
        (targetStage === 'DONE' || targetStage === 'CLOSED') &&
        !mandatoryPolicyMatched;
      if (!isLegacyAlreadyWorking) {
        return {
          allowed: false,
          requiresStartLotoModal: true,
          reason: mandatoryPolicyMatched
            ? `เครื่องจักรกลุ่ม "${mandatoryPolicyMatched}" บังคับทำ LOTO ตามนโยบายหัวหน้าช่าง กรุณาผ่านด่าน Smart LOTO ก่อน`
            : 'กรุณาประเมิน Smart LOTO (ต้องทำ LOTO หรือ ไม่ต้องทำ LOTO) ก่อนเริ่มปฏิบัติงาน',
        };
      }
    } else {
      const startCheckRes = evaluateSmartLotoStartGate(
        lotoRecord.startCheck,
        mandatoryPolicyMatched
      );
      if (!startCheckRes.allowed) {
        return {
          allowed: false,
          requiresStartLotoModal: true,
          reason: startCheckRes.reason,
        };
      }
    }
  }

  // Gate 2: Closing / Completing a job that performed LOTO requires De-isolation & Re-energize confirmation
  if ((targetStage === 'DONE' || targetStage === 'CLOSED') && !isCancelOrReject) {
    const closeCheckRes = evaluateSmartLotoCloseGate(lotoRecord);
    if (!closeCheckRes.allowed) {
      return {
        allowed: false,
        requiresDeisolationModal: true,
        reason: closeCheckRes.reason,
      };
    }
  }

  return { allowed: true };
}

export type WorkOrderRiskLevel = 'NORMAL' | 'HIGH';
export type MinimalLotoLockStatus = 'LOCKED' | 'UNLOCKED' | 'NONE';

/**
 * Generates an automatic work order code based on risk level:
 * - NORMAL: WO-N-YYMM-XXXX
 * - HIGH (Mandatory LOTO): WO-H-YYMM-XXXX
 */
export function generateWorkOrderCode(
  riskLevel: WorkOrderRiskLevel,
  existingCodes: readonly string[] = [],
  nowDate: Date = new Date()
): string {
  const prefix = riskLevel === 'HIGH' ? 'WO-H' : 'WO-N';
  const yy = String(nowDate.getFullYear()).slice(-2);
  const mm = String(nowDate.getMonth() + 1).padStart(2, '0');
  const yymm = `${yy}${mm}`;
  const fullPrefix = `${prefix}-${yymm}-`;
  const existingSet = new Set(existingCodes.map((c) => String(c || '').trim().toUpperCase()));

  let maxSeq = 0;
  for (const raw of existingCodes) {
    const code = String(raw || '').trim().toUpperCase();
    if (code.startsWith(fullPrefix)) {
      const tail = code.slice(fullPrefix.length);
      const parsed = Number.parseInt(tail, 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  let seq = maxSeq + 1;
  let candidate = `${fullPrefix}${String(seq).padStart(4, '0')}`;
  while (existingSet.has(candidate)) {
    seq += 1;
    candidate = `${fullPrefix}${String(seq).padStart(4, '0')}`;
  }
  return candidate;
}

export function resolveWorkOrderDisplayCode(
  ticket: Partial<Pick<RepairTicket, 'id' | 'workOrderCode'>> | null | undefined
): string {
  if (!ticket) return '';
  return String(ticket.workOrderCode || ticket.id || '').trim();
}

/**
 * Builds a SmartLotoRecord from the embedded Minimal LOTO form inputs.
 * - NORMAL: exempts LOTO automatically without requiring a long manual reason.
 * - HIGH: records wp_ref, padlock_code, lockStatus (LOCKED/UNLOCKED), and auto-filled assessor + timestamp.
 */
export function buildMinimalLotoRecord(params: {
  jobId?: string;
  riskLevel: WorkOrderRiskLevel;
  wpRef?: string;
  padlockCode?: string;
  lockStatus?: MinimalLotoLockStatus;
  assessorName: string;
  assessorId?: string;
  nowIso?: string;
}): SmartLotoRecord {
  const nowIso = params.nowIso || new Date().toISOString();
  const safeJobId = (params.jobId || '').trim() || 'PENDING-WO';
  const safeAssessor = (params.assessorName || '').trim() || 'เจ้าหน้าที่ผู้ประเมิน';
  const wpRef = (params.wpRef || '').trim();
  const padlockCode = (params.padlockCode || '').trim();

  if (params.riskLevel === 'NORMAL') {
    return {
      jobId: safeJobId,
      status: 'EXEMPT_APPROVED',
      startCheck: {
        decision: 'NOT_REQUIRED',
        ppeChecked: false,
        isolatedAndLocked: false,
        liveDeadLiveVerified: false,
        nonLotoReasonCode: 'NO_HAZARDOUS_ENERGY',
        nonLotoReasonNote: 'งานทั่วไป (ไม่ต้อง LOTO)',
        assessorName: safeAssessor,
        assessorId: params.assessorId,
        assessedAt: nowIso,
      },
      updatedAt: nowIso,
      updatedBy: safeAssessor,
    };
  }

  const isUnlocked = params.lockStatus === 'UNLOCKED';
  const permitLabel = [wpRef, padlockCode ? `LOCK:${padlockCode}` : ''].filter(Boolean).join(' | ');

  return {
    jobId: safeJobId,
    status: isUnlocked ? 'DEISOLATED_CLOSED' : 'LOCKED_IN_PROGRESS',
    startCheck: {
      decision: 'REQUIRED',
      ppeChecked: true,
      isolatedAndLocked: true,
      liveDeadLiveVerified: true,
      permitNumber: permitLabel || wpRef || padlockCode || undefined,
      assessorName: safeAssessor,
      assessorId: params.assessorId,
      assessedAt: nowIso,
    },
    ...(isUnlocked
      ? {
          deisolationCheck: {
            areaCleared: true,
            guardsRestored: true,
            locksAndTagsRemoved: true,
            reenergizedVerified: true,
            confirmedBy: safeAssessor,
            confirmedAt: nowIso,
            note: padlockCode ? `ปลดล็อกแม่กุญแจ ${padlockCode}` : 'ปลดล็อก LOTO เรียบร้อย',
          },
        }
      : {}),
    updatedAt: nowIso,
    updatedBy: safeAssessor,
  };
}

export interface SafetyMeasurementSheetRow {
  id: string;
  tenant_id: string;
  job_id: string;
  asset_id: string;
  record_type: 'LOTO_START' | 'LOTO_EXEMPT' | 'LOTO_DEISOLATION' | 'LOTO_POLICY' | 'WORK_ORDER_STAGE';
  payload_json: string;
  status: string;
  created_at: string;
  created_by: string;
  updated_at: string;
  updated_by: string;
}

/**
 * Builds a MobileNotificationItem for a newly submitted repair ticket (both WO-N and WO-H / LOTO),
 * embedding the full `relatedTicket` snapshot plus all LOTO metadata so tapping the banner
 * immediately opens the Zoom Detail Modal with full details for every department.
 */
export function buildRepairSubmitNotification(
  ticket: RepairTicket,
  nowIso: string = new Date().toISOString()
): MobileNotificationItem {
  const woCode = resolveWorkOrderDisplayCode(ticket) || ticket.id;
  const isLoto =
    ticket.riskLevel === 'HIGH' ||
    woCode.toUpperCase().startsWith('WO-H-') ||
    ticket.lotoRecord?.startCheck.decision === 'REQUIRED' ||
    Boolean(ticket.lotoWpRef || ticket.lotoPadlockCode);

  const lotoWpRef =
    (ticket.lotoWpRef || '').trim() ||
    (ticket.lotoRecord?.startCheck.permitNumber || '').trim() ||
    undefined;
  const lotoPadlockCode = (ticket.lotoPadlockCode || '').trim() || undefined;
  const lotoLockStatus: MinimalLotoLockStatus =
    ticket.lotoLockStatus ||
    (isLoto
      ? ticket.lotoRecord?.status === 'DEISOLATED_CLOSED'
        ? 'UNLOCKED'
        : 'LOCKED'
      : 'NONE');

  const location = [ticket.branch, ticket.department, ticket.locationDetail]
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .join(' · ');

  const imageUrls = Array.from(
    new Set([...(ticket.imageUrls || []), ...(ticket.beforePhotoUrls || [])])
  ).filter((u) => typeof u === 'string' && u.trim().length > 0);

  const enrichedTicket: RepairTicket = {
    ...ticket,
    workOrderCode: woCode,
    riskLevel: isLoto ? 'HIGH' : 'NORMAL',
    lotoWpRef,
    lotoPadlockCode,
    lotoLockStatus,
    imageUrls: imageUrls.length > 0 ? imageUrls : ticket.imageUrls || [],
  };

  return {
    id: `alert-${ticket.id}-${Date.now()}`,
    timestamp: nowIso,
    eventType: 'new_repair',
    ticketId: ticket.id,
    workOrderCode: woCode,
    isLoto,
    riskLevel: isLoto ? 'HIGH' : 'NORMAL',
    lotoWpRef,
    lotoPadlockCode,
    lotoLockStatus,
    location: location || ticket.department || '',
    issueDescription: ticket.description || ticket.issueGroup || '',
    title: isLoto
      ? `แจ้งซ่อม LOTO ${woCode} · ${ticket.department}`
      : `แจ้งซ่อมใหม่ ${woCode} · ${ticket.department}`,
    message: `${ticket.issueGroup}: ${ticket.description}`,
    imageUrl: imageUrls[0],
    imageUrls,
    relatedTicket: enrichedTicket,
    targetView: 'staff',
    priority: isLoto || ticket.priority === 'ด่วนมาก' ? 'urgent' : 'normal',
    readBy: [],
  };
}

/**
 * Resolves the full RepairTicket for a notification, using `notification.relatedTicket`
 * immediately and falling back to searching `tickets` state by `id` or `workOrderCode`
 * (for historical notifications or updated ticket status).
 */
export function resolveNotificationRelatedTicket(
  notification: MobileNotificationItem | null | undefined,
  tickets: readonly RepairTicket[]
): RepairTicket | null {
  if (!notification) return null;

  const targetId = (notification.ticketId || notification.relatedTicket?.id || '').trim();
  const targetWo = (
    notification.workOrderCode ||
    notification.relatedTicket?.workOrderCode ||
    ''
  )
    .trim()
    .toUpperCase();

  const fromState =
    tickets.find((t) => {
      if (targetId && t.id === targetId) return true;
      const tWo = (t.workOrderCode || '').trim().toUpperCase();
      if (targetWo && tWo && tWo === targetWo) return true;
      if (targetId && tWo && tWo === targetId.toUpperCase()) return true;
      if (targetWo && t.id.trim().toUpperCase() === targetWo) return true;
      return false;
    }) || null;

  if (fromState && notification.relatedTicket) {
    return {
      ...notification.relatedTicket,
      ...fromState,
      workOrderCode: fromState.workOrderCode || notification.relatedTicket.workOrderCode || notification.workOrderCode,
      riskLevel: fromState.riskLevel || notification.relatedTicket.riskLevel || notification.riskLevel,
      lotoWpRef: fromState.lotoWpRef || notification.relatedTicket.lotoWpRef || notification.lotoWpRef,
      lotoPadlockCode:
        fromState.lotoPadlockCode || notification.relatedTicket.lotoPadlockCode || notification.lotoPadlockCode,
      lotoLockStatus:
        fromState.lotoLockStatus || notification.relatedTicket.lotoLockStatus || notification.lotoLockStatus,
      lotoRecord: fromState.lotoRecord || notification.relatedTicket.lotoRecord,
      imageUrls:
        fromState.imageUrls && fromState.imageUrls.length > 0
          ? fromState.imageUrls
          : notification.relatedTicket.imageUrls || notification.imageUrls || [],
    };
  }

  return fromState || notification.relatedTicket || null;
}

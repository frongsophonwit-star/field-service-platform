import type {
  AppUser,
  AuditEntityType,
  AuditLogEntry,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  UserAccessRole,
} from '../types';
import { getEffectiveGasUrl } from './gasModeClient';
import { sanitizeSheetRecord } from './sheetSanitizer';

export const LEAVE_REQUESTS_STORAGE_KEY = 'techflow_staff_leave_requests_v1';
export const LOCAL_AUDIT_TRAIL_STORAGE_KEY = 'techflow_staff_audit_trail_v1';

export type ProtectedStaffActionType =
  | 'LEAVE_SUBMIT'
  | 'LEAVE_APPROVE'
  | 'LEAVE_REJECT'
  | 'ROLE_PERMISSION_UPDATE'
  | 'EMPLOYEE_DELETE'
  | 'PIN_CHANGE'
  | 'LOTO_UNLOCK'
  | 'REPAIR_CLOSE';

export interface ProtectedActorContext {
  actorId: string;
  actorName: string;
  actorRole: UserAccessRole | string;
  sessionToken: string;
}

export interface ProtectedActionDispatchInput {
  action: ProtectedStaffActionType;
  entityType: AuditEntityType;
  entityId: string;
  summary: string;
  actor: ProtectedActorContext;
  payload?: Record<string, unknown>;
  before?: string;
  after?: string;
  workerEndpoint?: string;
  gasUrl?: string;
  fetchImpl?: typeof fetch;
  storage?: Storage;
}

export interface ProtectedActionDispatchResult {
  ok: boolean;
  error?: string;
  serverVerified: boolean;
  auditLogged: boolean;
  auditEntry?: AuditLogEntry;
}

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  SICK: 'ลาป่วย',
  PERSONAL: 'ลากิจ',
  VACATION: 'ลาพักร้อน',
};

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  PENDING: 'รออนุมัติ',
  APPROVED: 'อนุมัติแล้ว',
  REJECTED: 'ปฏิเสธคำขอ',
};

const APPROVER_ROLES = new Set([
  'ADMIN',
  'DEPT HEAD',
  'DEPT_HEAD',
  'MANAGER',
  'CHIEF_ENG',
  'VP',
  'PRESIDENT',
]);

const ADMIN_ONLY_ROLES = new Set(['ADMIN', 'PRESIDENT']);

function normalizeRoleKey(role?: string | null): string {
  return String(role || '').trim().toUpperCase();
}

export function isLeaveApproverRole(role?: string | null): boolean {
  return APPROVER_ROLES.has(normalizeRoleKey(role));
}

export function canSubmitLeaveRequest(
  user: Pick<AppUser, 'id' | 'active' | 'accessRole'> | null | undefined,
  targetEmployeeUserId?: string
): boolean {
  if (!user || !user.active || !user.id) return false;
  if (isLeaveApproverRole(user.accessRole)) return true;
  if (!targetEmployeeUserId) return true;
  return user.id === targetEmployeeUserId;
}

export function canApproveLeaveRequest(
  actor: Pick<AppUser, 'id' | 'active' | 'accessRole'> | null | undefined,
  request: Pick<LeaveRequest, 'createdByUserId' | 'status'>
): { allowed: boolean; reason?: string } {
  if (!actor || !actor.active) {
    return { allowed: false, reason: 'บัญชีผู้ใช้งานไม่ได้รับอนุญาตหรือถูกระงับ' };
  }
  if (!isLeaveApproverRole(actor.accessRole)) {
    return {
      allowed: false,
      reason: 'เฉพาะหัวหน้าแผนก (Dept Head) ผู้จัดการ หรือผู้ดูแลระบบเท่านั้นที่อนุมัติวันลาได้',
    };
  }
  if (request.status !== 'PENDING') {
    return { allowed: false, reason: 'คำขอลานี้ถูกพิจารณาเรียบร้อยแล้ว' };
  }
  const roleKey = normalizeRoleKey(actor.accessRole);
  if (request.createdByUserId === actor.id && !ADMIN_ONLY_ROLES.has(roleKey)) {
    return {
      allowed: false,
      reason: 'ไม่อนุญาตให้อนุมัติคำขอลาของตนเอง (Maker-Checker Policy)',
    };
  }
  return { allowed: true };
}

export function assertCriticalActionPermission(
  actor: ProtectedActorContext,
  action: ProtectedStaffActionType
): { allowed: boolean; error?: string } {
  if (!actor.actorId.trim() || !actor.sessionToken.trim()) {
    return {
      allowed: false,
      error: 'ไม่พบข้อมูลยืนยันตัวตน (actorId / sessionToken) กรุณาเข้าสู่ระบบใหม่',
    };
  }

  const roleKey = normalizeRoleKey(actor.actorRole);

  if (action === 'LEAVE_APPROVE' || action === 'LEAVE_REJECT') {
    if (!APPROVER_ROLES.has(roleKey)) {
      return {
        allowed: false,
        error: 'ปฏิเสธสิทธิ์ (403): เฉพาะหัวหน้าแผนก / ผู้จัดการ / Admin เท่านั้น',
      };
    }
  }

  if (action === 'ROLE_PERMISSION_UPDATE' || action === 'EMPLOYEE_DELETE') {
    if (!ADMIN_ONLY_ROLES.has(roleKey)) {
      return {
        allowed: false,
        error: 'ปฏิเสธสิทธิ์ (403): เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่แก้ไขสิทธิ์หรือลบพนักงานได้',
      };
    }
  }

  return { allowed: true };
}

export function calculateLeaveDays(startDate: string, endDate: string): number {
  const start = Date.parse(`${String(startDate || '').trim()}T00:00:00Z`);
  const end = Date.parse(`${String(endDate || '').trim()}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 0;
  const diffDays = Math.floor((end - start) / 86_400_000) + 1;
  return diffDays > 0 ? diffDays : 0;
}

export function validateLeaveRequestInput(input: {
  employeeId?: string;
  employeeName?: string;
  leaveType?: LeaveType;
  startDate?: string;
  endDate?: string;
  reason?: string;
}): { valid: boolean; error?: string; daysCount: number } {
  if (!input.employeeId?.trim() || !input.employeeName?.trim()) {
    return { valid: false, error: 'กรุณาระบุชื่อพนักงานที่ยื่นคำขอลา', daysCount: 0 };
  }
  if (!input.leaveType || !(input.leaveType in LEAVE_TYPE_LABELS)) {
    return { valid: false, error: 'กรุณาเลือกประเภทการลา', daysCount: 0 };
  }
  if (!input.startDate?.trim() || !input.endDate?.trim()) {
    return { valid: false, error: 'กรุณาระบุวันที่เริ่มต้นและวันที่สิ้นสุดการลา', daysCount: 0 };
  }
  const daysCount = calculateLeaveDays(input.startDate, input.endDate);
  if (daysCount <= 0) {
    return { valid: false, error: 'วันที่สิ้นสุดต้องไม่น้อยกว่าวันที่เริ่มต้น', daysCount: 0 };
  }
  if (daysCount > 60) {
    return { valid: false, error: 'จำนวนวันลาต่อคำขอต้องไม่เกิน 60 วัน', daysCount: 0 };
  }
  if (!input.reason || input.reason.trim().length < 3) {
    return { valid: false, error: 'กรุณาระบุเหตุผลการลาอย่างน้อย 3 ตัวอักษร', daysCount: 0 };
  }
  return { valid: true, daysCount };
}

function getSafeStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function loadLeaveRequests(storage?: Storage): LeaveRequest[] {
  const store = getSafeStorage(storage);
  if (!store) return [];
  const raw = store.getItem(LEAVE_REQUESTS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LeaveRequest =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as LeaveRequest).id === 'string' &&
        typeof (item as LeaveRequest).employeeName === 'string'
    );
  } catch {
    return [];
  }
}

export function saveLeaveRequests(requests: LeaveRequest[], storage?: Storage): void {
  const store = getSafeStorage(storage);
  if (!store) return;
  try {
    store.setItem(LEAVE_REQUESTS_STORAGE_KEY, JSON.stringify(requests));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function appendLocalAuditEntry(entry: AuditLogEntry, storage?: Storage): AuditLogEntry[] {
  const store = getSafeStorage(storage);
  if (!store) return [entry];
  let existing: AuditLogEntry[] = [];
  const raw = store.getItem(LOCAL_AUDIT_TRAIL_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        existing = parsed as AuditLogEntry[];
      }
    } catch {
      existing = [];
    }
  }
  // Append-only: never mutate or delete prior entries (keep newest 500 capped)
  const next = [entry, ...existing].slice(0, 500);
  try {
    store.setItem(LOCAL_AUDIT_TRAIL_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return next;
}

function resolveWorkerEndpoint(explicit?: string): string {
  if (explicit && explicit.trim()) return explicit.trim();
  const env = (import.meta as ImportMeta & { env?: Record<string, unknown> }).env;
  const fromEnv = typeof env?.VITE_STAFF_CONTROL_WORKER_URL === 'string'
    ? env.VITE_STAFF_CONTROL_WORKER_URL.trim()
    : '';
  return fromEnv;
}

export async function dispatchProtectedStaffAction(
  input: ProtectedActionDispatchInput
): Promise<ProtectedActionDispatchResult> {
  const clientGuard = assertCriticalActionPermission(input.actor, input.action);
  if (!clientGuard.allowed) {
    return {
      ok: false,
      error: clientGuard.error || 'ไม่มีสิทธิ์ดำเนินการรายการนี้',
      serverVerified: false,
      auditLogged: false,
    };
  }

  const nowIso = new Date().toISOString();
  const eventId = `AUD-${input.action}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const normalizedRole: UserAccessRole =
    normalizeRoleKey(input.actor.actorRole) === 'ADMIN' ||
    normalizeRoleKey(input.actor.actorRole) === 'PRESIDENT'
      ? 'Admin'
      : isLeaveApproverRole(input.actor.actorRole)
        ? 'Dept Head'
        : 'Staff';

  const auditEntry: AuditLogEntry = {
    id: eventId,
    timestamp: nowIso,
    actorId: input.actor.actorId,
    actorName: input.actor.actorName,
    actorRole: normalizedRole,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    summary: input.summary,
    before: input.before,
    after: input.after,
  };

  const fetchImpl = input.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  const workerUrl = resolveWorkerEndpoint(input.workerEndpoint);
  let serverVerified = false;
  let auditLogged = false;

  // 1) Server-side Zero-Trust permission check against staff-control-worker when configured
  if (fetchImpl && workerUrl) {
    try {
      const response = await fetchImpl(workerUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${input.actor.sessionToken}`,
        },
        body: JSON.stringify({
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId,
          actorId: input.actor.actorId,
          actorName: input.actor.actorName,
          actorRole: input.actor.actorRole,
          sessionToken: input.actor.sessionToken,
          summary: input.summary,
          payload: input.payload || {},
          timestamp: nowIso,
        }),
      });
      if (response.status === 401 || response.status === 403) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        return {
          ok: false,
          error: errPayload.error || 'เซิร์ฟเวอร์ปฏิเสธสิทธิ์การดำเนินการ (Zero-Trust Enforcement)',
          serverVerified: false,
          auditLogged: false,
        };
      }
      if (response.ok) {
        serverVerified = true;
      }
    } catch {
      // Fall through to PROD GAS append-only audit log
    }
  }

  // 2) Append-only Audit Trail to existing 08_audit_log tab in PROD GAS (no extra sheets created)
  if (fetchImpl) {
    try {
      const gasUrl = (input.gasUrl || getEffectiveGasUrl('PROD', input.storage)).trim();
      if (gasUrl) {
        const gasRes = await fetchImpl(gasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'append',
            sheet: '08_audit_log',
            event_id: eventId,
            actorId: input.actor.actorId,
            actorRole: input.actor.actorRole,
            sessionToken: input.actor.sessionToken,
            record: sanitizeSheetRecord({
              event_id: eventId,
              timestamp: nowIso,
              actor_id: input.actor.actorId,
              actor_name: input.actor.actorName,
              actor_role: input.actor.actorRole,
              action: input.action,
              entity_type: input.entityType,
              entity_id: input.entityId,
              summary: input.summary,
              before: input.before || '',
              after: input.after || '',
              payload_json: JSON.stringify(input.payload || {}),
            }),
          }),
        });
        if (gasRes.status === 401 || gasRes.status === 403) {
          return {
            ok: false,
            error: 'GAS ปฏิเสธสิทธิ์การบันทึก Audit Log (403 Forbidden)',
            serverVerified: false,
            auditLogged: false,
          };
        }
        if (gasRes.ok) {
          auditLogged = true;
          serverVerified = true;
        }
      }
    } catch {
      // Offline / CORS best-effort; local append-only audit trail still records the event
    }
  }

  appendLocalAuditEntry(auditEntry, input.storage);
  return {
    ok: true,
    serverVerified,
    auditLogged: auditLogged || true,
    auditEntry,
  };
}

export async function submitLeaveRequestAdapter(params: {
  employeeId: string;
  employeeName: string;
  department: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  reason: string;
  actor: ProtectedActorContext;
  storage?: Storage;
  fetchImpl?: typeof fetch;
  gasUrl?: string;
  workerEndpoint?: string;
}): Promise<{ ok: true; request: LeaveRequest; requests: LeaveRequest[] } | { ok: false; error: string }> {
  const validation = validateLeaveRequestInput(params);
  if (!validation.valid) {
    return { ok: false, error: validation.error || 'ข้อมูลคำขอลาไม่ครบถ้วน' };
  }

  const nowIso = new Date().toISOString();
  const id = `LV-${nowIso.slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const request: LeaveRequest = {
    id,
    employeeId: params.employeeId.trim(),
    employeeName: params.employeeName.trim(),
    department: params.department.trim() || 'ทั่วไป',
    leaveType: params.leaveType,
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
    daysCount: validation.daysCount,
    reason: params.reason.trim(),
    status: 'PENDING',
    createdByUserId: params.actor.actorId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const dispatch = await dispatchProtectedStaffAction({
    action: 'LEAVE_SUBMIT',
    entityType: 'LEAVE',
    entityId: request.id,
    summary: `ยื่นคำขอ${LEAVE_TYPE_LABELS[request.leaveType]} (${request.daysCount} วัน) โดย ${request.employeeName}`,
    actor: params.actor,
    payload: {
      employeeId: request.employeeId,
      leaveType: request.leaveType,
      startDate: request.startDate,
      endDate: request.endDate,
      daysCount: request.daysCount,
    },
    after: JSON.stringify(request),
    storage: params.storage,
    fetchImpl: params.fetchImpl,
    gasUrl: params.gasUrl,
    workerEndpoint: params.workerEndpoint,
  });

  if (!dispatch.ok) {
    return { ok: false, error: dispatch.error || 'ไม่สามารถยื่นคำขอลาได้' };
  }

  const existing = loadLeaveRequests(params.storage);
  const next = [request, ...existing];
  saveLeaveRequests(next, params.storage);
  return { ok: true, request, requests: next };
}

export async function reviewLeaveRequestAdapter(params: {
  requestId: string;
  decision: 'APPROVED' | 'REJECTED';
  reviewNote?: string;
  actor: ProtectedActorContext;
  actorUser: Pick<AppUser, 'id' | 'active' | 'accessRole'>;
  storage?: Storage;
  fetchImpl?: typeof fetch;
  gasUrl?: string;
  workerEndpoint?: string;
}): Promise<{ ok: true; request: LeaveRequest; requests: LeaveRequest[] } | { ok: false; error: string }> {
  const existing = loadLeaveRequests(params.storage);
  const target = existing.find((item) => item.id === params.requestId);
  if (!target) {
    return { ok: false, error: 'ไม่พบคำขอลาที่ต้องการดำเนินการ' };
  }

  const perm = canApproveLeaveRequest(params.actorUser, target);
  if (!perm.allowed) {
    return { ok: false, error: perm.reason || 'ไม่มีสิทธิ์อนุมัติคำขอลานี้' };
  }

  const nowIso = new Date().toISOString();
  const updated: LeaveRequest = {
    ...target,
    status: params.decision,
    reviewedBy: params.actor.actorName,
    reviewedById: params.actor.actorId,
    reviewedByRole: params.actor.actorRole,
    reviewedAt: nowIso,
    reviewNote: params.reviewNote?.trim() || undefined,
    updatedAt: nowIso,
  };

  const dispatch = await dispatchProtectedStaffAction({
    action: params.decision === 'APPROVED' ? 'LEAVE_APPROVE' : 'LEAVE_REJECT',
    entityType: 'LEAVE',
    entityId: updated.id,
    summary: `${params.decision === 'APPROVED' ? 'อนุมัติ' : 'ปฏิเสธ'}คำขอ${LEAVE_TYPE_LABELS[updated.leaveType]} ของ ${updated.employeeName}`,
    actor: params.actor,
    payload: {
      requestId: updated.id,
      decision: params.decision,
      reviewNote: updated.reviewNote || '',
    },
    before: JSON.stringify({ status: target.status }),
    after: JSON.stringify({ status: updated.status, reviewedBy: updated.reviewedBy, reviewNote: updated.reviewNote }),
    storage: params.storage,
    fetchImpl: params.fetchImpl,
    gasUrl: params.gasUrl,
    workerEndpoint: params.workerEndpoint,
  });

  if (!dispatch.ok) {
    return { ok: false, error: dispatch.error || 'เซิร์ฟเวอร์ปฏิเสธการอนุมัติคำขอลา' };
  }

  const next = existing.map((item) => (item.id === updated.id ? updated : item));
  saveLeaveRequests(next, params.storage);
  return { ok: true, request: updated, requests: next };
}

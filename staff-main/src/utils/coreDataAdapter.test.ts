import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertCriticalActionPermission,
  calculateLeaveDays,
  canApproveLeaveRequest,
  canSubmitLeaveRequest,
  dispatchProtectedStaffAction,
  loadLeaveRequests,
  LOCAL_AUDIT_TRAIL_STORAGE_KEY,
  reviewLeaveRequestAdapter,
  submitLeaveRequestAdapter,
  validateLeaveRequestInput,
} from './coreDataAdapter.ts';
import {
  getConfirmActionVariantStyle,
  validateConfirmActionReason,
} from './confirmActionModalLogic.ts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

test('Leave Management: Role permissions enforce who can submit and approve leave requests', () => {
  const staffUser = { id: 'USR-TECH-1', active: true, accessRole: 'Staff' as const };
  const deptHead = { id: 'USR-HEAD-1', active: true, accessRole: 'Dept Head' as const };
  const adminUser = { id: 'USR-ADMIN', active: true, accessRole: 'Admin' as const };
  const suspendedHead = { id: 'USR-HEAD-2', active: false, accessRole: 'Dept Head' as const };

  assert.equal(canSubmitLeaveRequest(staffUser, 'USR-TECH-1'), true);
  assert.equal(canSubmitLeaveRequest(staffUser, 'USR-OTHER'), false);
  assert.equal(canSubmitLeaveRequest(deptHead, 'USR-TECH-1'), true);
  assert.equal(canSubmitLeaveRequest(suspendedHead, 'USR-TECH-1'), false);

  const pendingReq = { createdByUserId: 'USR-TECH-1', status: 'PENDING' as const };
  assert.equal(canApproveLeaveRequest(staffUser, pendingReq).allowed, false);
  assert.equal(canApproveLeaveRequest(deptHead, pendingReq).allowed, true);
  assert.equal(canApproveLeaveRequest(adminUser, pendingReq).allowed, true);
  assert.equal(canApproveLeaveRequest(suspendedHead, pendingReq).allowed, false);

  // Maker-Checker: Dept Head cannot approve own leave request
  const ownHeadReq = { createdByUserId: 'USR-HEAD-1', status: 'PENDING' as const };
  assert.equal(canApproveLeaveRequest(deptHead, ownHeadReq).allowed, false);
  assert.equal(canApproveLeaveRequest(adminUser, ownHeadReq).allowed, true);

  // Already reviewed request cannot be approved again
  assert.equal(
    canApproveLeaveRequest(deptHead, { createdByUserId: 'USR-TECH-1', status: 'APPROVED' }).allowed,
    false
  );
});

test('Leave Management: calculateLeaveDays and validateLeaveRequestInput validate ranges and reason', () => {
  assert.equal(calculateLeaveDays('2026-12-15', '2026-12-15'), 1);
  assert.equal(calculateLeaveDays('2026-12-15', '2026-12-17'), 3);
  assert.equal(calculateLeaveDays('2026-12-18', '2026-12-15'), 0);

  const invalidReason = validateLeaveRequestInput({
    employeeId: 'EMP-01',
    employeeName: 'ช่างสมชาย',
    leaveType: 'SICK',
    startDate: '2026-12-15',
    endDate: '2026-12-16',
    reason: 'ก',
  });
  assert.equal(invalidReason.valid, false);

  const validInput = validateLeaveRequestInput({
    employeeId: 'EMP-01',
    employeeName: 'ช่างสมชาย',
    leaveType: 'VACATION',
    startDate: '2026-12-20',
    endDate: '2026-12-22',
    reason: 'ลาพักร้อนประจำปีกลับต่างจังหวัด',
  });
  assert.equal(validInput.valid, true);
  assert.equal(validInput.daysCount, 3);
});

test('Leave Management + Zero-Trust Adapter: submits, approves, sends actorId/actorRole/sessionToken, and logs to 08_audit_log', async () => {
  const storage = createMemoryStorage();
  const capturedCalls: Array<{ url: string; body: Record<string, unknown> }> = [];

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    capturedCalls.push({ url: String(input), body });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const submitRes = await submitLeaveRequestAdapter({
    employeeId: 'EMP-TECH-01',
    employeeName: 'ช่างกิตติ',
    department: 'วิศวกรรมอาคาร',
    leaveType: 'PERSONAL',
    startDate: '2026-12-20',
    endDate: '2026-12-21',
    reason: 'ติดต่อธุระราชการที่สำนักงานเขต',
    actor: {
      actorId: 'USR-TECH-01',
      actorName: 'ช่างกิตติ',
      actorRole: 'Staff',
      sessionToken: 'tok-staff-01',
    },
    storage,
    fetchImpl: mockFetch,
    workerEndpoint: 'https://staff-control-worker.example.dev/api/action',
    gasUrl: 'https://script.google.com/macros/s/mock/exec',
  });

  assert.equal(submitRes.ok, true);
  if (!submitRes.ok) return;
  assert.equal(submitRes.request.status, 'PENDING');
  assert.equal(submitRes.request.daysCount, 2);

  // Verify worker received Zero-Trust identity fields
  const workerSubmitCall = capturedCalls.find((c) => c.url.includes('staff-control-worker'));
  assert.ok(workerSubmitCall);
  assert.equal(workerSubmitCall.body.actorId, 'USR-TECH-01');
  assert.equal(workerSubmitCall.body.actorRole, 'Staff');
  assert.equal(workerSubmitCall.body.sessionToken, 'tok-staff-01');

  // Verify GAS received append to 08_audit_log
  const gasAuditCall = capturedCalls.find((c) => c.url.includes('script.google.com'));
  assert.ok(gasAuditCall);
  assert.equal(gasAuditCall.body.sheet, '08_audit_log');

  // Staff cannot approve
  const deniedApprove = await reviewLeaveRequestAdapter({
    requestId: submitRes.request.id,
    decision: 'APPROVED',
    actor: {
      actorId: 'USR-TECH-02',
      actorName: 'ช่างอีกคน',
      actorRole: 'Staff',
      sessionToken: 'tok-staff-02',
    },
    actorUser: { id: 'USR-TECH-02', active: true, accessRole: 'Staff' },
    storage,
    fetchImpl: mockFetch,
  });
  assert.equal(deniedApprove.ok, false);

  // Dept Head can approve
  const approveRes = await reviewLeaveRequestAdapter({
    requestId: submitRes.request.id,
    decision: 'APPROVED',
    reviewNote: 'อนุมัติตามโควตา',
    actor: {
      actorId: 'USR-HEAD-01',
      actorName: 'หัวหน้าวิศวกรรม',
      actorRole: 'Dept Head',
      sessionToken: 'tok-head-01',
    },
    actorUser: { id: 'USR-HEAD-01', active: true, accessRole: 'Dept Head' },
    storage,
    fetchImpl: mockFetch,
    workerEndpoint: 'https://staff-control-worker.example.dev/api/action',
    gasUrl: 'https://script.google.com/macros/s/mock/exec',
  });
  assert.equal(approveRes.ok, true);
  if (!approveRes.ok) return;
  assert.equal(approveRes.request.status, 'APPROVED');
  assert.equal(approveRes.request.reviewedBy, 'หัวหน้าวิศวกรรม');

  const stored = loadLeaveRequests(storage);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].status, 'APPROVED');

  // Append-only local audit trail should have 2 entries (SUBMIT + APPROVE)
  const auditRaw = storage.getItem(LOCAL_AUDIT_TRAIL_STORAGE_KEY);
  assert.ok(auditRaw);
  const auditList = JSON.parse(auditRaw) as Array<{ action: string }>;
  assert.equal(auditList.length, 2);
  assert.equal(auditList[0].action, 'LEAVE_APPROVE');
  assert.equal(auditList[1].action, 'LEAVE_SUBMIT');
});

test('Zero-Trust Enforcement: blocks unauthorized client actions and respects backend 403', async () => {
  const clientDenied = assertCriticalActionPermission(
    {
      actorId: 'USR-STAFF-1',
      actorName: 'พนักงาน',
      actorRole: 'Staff',
      sessionToken: 'tok-1',
    },
    'ROLE_PERMISSION_UPDATE'
  );
  assert.equal(clientDenied.allowed, false);

  const mock403Fetch = (async () =>
    new Response(JSON.stringify({ error: 'Forbidden by staff-control-worker' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const backendDenied = await dispatchProtectedStaffAction({
    action: 'EMPLOYEE_DELETE',
    entityType: 'EMPLOYEE',
    entityId: 'EMP-99',
    summary: 'ลบพนักงานทดสอบ',
    actor: {
      actorId: 'USR-ADMIN',
      actorName: 'Admin',
      actorRole: 'Admin',
      sessionToken: 'tok-expired',
    },
    workerEndpoint: 'https://staff-control-worker.example.dev/api/action',
    fetchImpl: mock403Fetch,
    storage: createMemoryStorage(),
  });
  assert.equal(backendDenied.ok, false);
  assert.match(backendDenied.error || '', /Forbidden/i);
});

test('ConfirmActionModal: variant styles use Emerald for approve/loto/close-job and validate required reason', () => {
  const approveStyle = getConfirmActionVariantStyle('approve');
  assert.match(approveStyle.confirmButtonClass, /emerald-600/);

  const lotoStyle = getConfirmActionVariantStyle('loto');
  assert.match(lotoStyle.confirmButtonClass, /emerald-600/);

  const closeJobStyle = getConfirmActionVariantStyle('close-job');
  assert.match(closeJobStyle.confirmButtonClass, /emerald-600/);

  const dangerStyle = getConfirmActionVariantStyle('danger');
  assert.match(dangerStyle.confirmButtonClass, /rose-600/);

  const roleStyle = getConfirmActionVariantStyle('role');
  assert.match(roleStyle.confirmButtonClass, /#0F244A/);

  assert.equal(validateConfirmActionReason(false, '').valid, true);
  assert.equal(validateConfirmActionReason(true, '').valid, false);
  assert.equal(validateConfirmActionReason(true, 'ab').valid, false);
  assert.equal(validateConfirmActionReason(true, 'ตรวจสอบพื้นที่ปลอดภัยแล้ว').valid, true);
});

import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  FilePlus2,
  Filter,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  AppUser,
  Employee,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
} from '../types';
import {
  LEAVE_STATUS_LABELS,
  LEAVE_TYPE_LABELS,
  calculateLeaveDays,
  canApproveLeaveRequest,
  isLeaveApproverRole,
  loadLeaveRequests,
  reviewLeaveRequestAdapter,
  submitLeaveRequestAdapter,
  type ProtectedActorContext,
} from '../utils/coreDataAdapter';
import { formatThaiDateTime, getTodayBangkokDateKey } from '../utils/repairLogic';
import { AsyncStateView } from './AsyncStateView';
import { ConfirmActionModal } from './ConfirmActionModal';

interface LeaveManagementPanelProps {
  employees: Employee[];
  currentUser: AppUser | null;
  authToken: string;
  activeEmployeeId?: string | null;
  onAuditRecorded?: () => void;
}

const LEAVE_TYPE_BADGE: Record<LeaveType, string> = {
  SICK: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200',
  PERSONAL: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  VACATION: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
};

const LEAVE_STATUS_BADGE: Record<LeaveStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-800 ring-1 ring-rose-200',
};

export const LeaveManagementPanel: React.FC<LeaveManagementPanelProps> = ({
  employees,
  currentUser,
  authToken,
  activeEmployeeId,
  onAuditRecorded,
}) => {
  const todayKey = useMemo(() => getTodayBangkokDateKey(), []);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | LeaveStatus>('ALL');

  // Form state
  const matchedSelf = useMemo(() => {
    if (activeEmployeeId) {
      const found = employees.find((e) => e.id === activeEmployeeId);
      if (found) return found;
    }
    if (currentUser) {
      const byUserId = employees.find((e) => e.userId === currentUser.id);
      if (byUserId) return byUserId;
      const byName = employees.find(
        (e) => e.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase()
      );
      if (byName) return byName;
    }
    return employees[0] || null;
  }, [employees, activeEmployeeId, currentUser]);

  const canApproveAny = isLeaveApproverRole(currentUser?.accessRole);

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    matchedSelf?.id || currentUser?.id || ''
  );
  const [leaveType, setLeaveType] = useState<LeaveType>('SICK');
  const [startDate, setStartDate] = useState<string>(todayKey);
  const [endDate, setEndDate] = useState<string>(todayKey);
  const [reason, setReason] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // ConfirmActionModal state
  const [reviewTarget, setReviewTarget] = useState<{
    request: LeaveRequest;
    decision: 'APPROVED' | 'REJECTED';
  } | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);

  useEffect(() => {
    if (!selectedEmployeeId && (matchedSelf?.id || currentUser?.id)) {
      setSelectedEmployeeId(matchedSelf?.id || currentUser?.id || '');
    }
  }, [matchedSelf, currentUser, selectedEmployeeId]);

  const reloadRequests = () => {
    setLoading(true);
    setLoadError(null);
    try {
      const loaded = loadLeaveRequests();
      setRequests(loaded);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'ไม่สามารถอ่านข้อมูลคำขอลาได้');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reloadRequests();
  }, []);

  const actorContext: ProtectedActorContext | null = useMemo(() => {
    if (!currentUser) return null;
    return {
      actorId: currentUser.id,
      actorName: currentUser.name,
      actorRole: currentUser.accessRole,
      sessionToken: authToken || 'offline-verified',
    };
  }, [currentUser, authToken]);

  const selectedEmployee = useMemo(() => {
    return (
      employees.find((e) => e.id === selectedEmployeeId) ||
      matchedSelf ||
      (currentUser
        ? {
            id: currentUser.id,
            name: currentUser.name,
            department: 'ปฏิบัติการ',
          }
        : null)
    );
  }, [employees, selectedEmployeeId, matchedSelf, currentUser]);

  const estimatedDays = useMemo(
    () => calculateLeaveDays(startDate, endDate),
    [startDate, endDate]
  );

  const summary = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let approvedDays = 0;
    for (const item of requests) {
      if (item.status === 'PENDING') pending += 1;
      else if (item.status === 'APPROVED') {
        approved += 1;
        approvedDays += Number(item.daysCount) || 0;
      } else if (item.status === 'REJECTED') {
        rejected += 1;
      }
    }
    return { pending, approved, rejected, approvedDays };
  }, [requests]);

  const visibleRequests = useMemo(() => {
    const base = canApproveAny
      ? requests
      : requests.filter(
          (item) =>
            item.createdByUserId === currentUser?.id ||
            item.employeeId === matchedSelf?.id
        );
    if (statusFilter === 'ALL') return base;
    return base.filter((item) => item.status === statusFilter);
  }, [requests, statusFilter, canApproveAny, currentUser, matchedSelf]);

  const handleSubmitLeave = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!actorContext || !selectedEmployee) {
      setFormError('ไม่พบข้อมูลผู้ใช้งานที่เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitLeaveRequestAdapter({
        employeeId: selectedEmployee.id,
        employeeName: selectedEmployee.name,
        department: selectedEmployee.department || 'ปฏิบัติการ',
        leaveType,
        startDate,
        endDate,
        reason,
        actor: actorContext,
      });
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      setRequests(res.requests);
      setReason('');
      setFormSuccess(
        `ยื่นคำขอ${LEAVE_TYPE_LABELS[res.request.leaveType]} (${(Number(res.request.daysCount) || 0).toLocaleString()} วัน) สำเร็จ และบันทึกลง 08_audit_log แล้ว`
      );
      onAuditRecorded?.();
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReview = async (reviewNote?: string) => {
    if (!reviewTarget || !actorContext || !currentUser) return;
    setReviewBusy(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      const res = await reviewLeaveRequestAdapter({
        requestId: reviewTarget.request.id,
        decision: reviewTarget.decision,
        reviewNote,
        actor: actorContext,
        actorUser: currentUser,
      });
      if (!res.ok) {
        setFormError(res.error);
        setReviewTarget(null);
        return;
      }
      setRequests(res.requests);
      setFormSuccess(
        `${reviewTarget.decision === 'APPROVED' ? 'อนุมัติ' : 'ปฏิเสธ'}คำขอลาของ ${res.request.employeeName} เรียบร้อยแล้ว (บันทึก 08_audit_log แล้ว)`
      );
      setReviewTarget(null);
      onAuditRecorded?.();
    } finally {
      setReviewBusy(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="leave-management-panel">
      {/* Header + Summary KPIs */}
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] p-5 text-white shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 ring-1 ring-emerald-400/30">
              <ShieldCheck className="h-3.5 w-3.5" />
              Zero-Trust Leave Workflow · 08_audit_log
            </span>
            <h2 className="mt-2 font-display text-lg font-extrabold tracking-tight text-white">
              ลาและอนุมัติวันหยุด (Leave Management)
            </h2>
            <p className="mt-0.5 text-xs text-blue-100/80">
              ยื่นคำขอลาป่วย / ลากิจ / ลาพักร้อน พร้อมระบบอนุมัติตามสิทธิ์ Role และบันทึก Audit Trail แบบ Append-Only
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white/10 px-3 py-2 ring-1 ring-white/15">
              <div className="text-[10px] font-semibold text-amber-200">รออนุมัติ</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-white">
                {(Number(summary.pending) || 0).toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-500/20 px-3 py-2 ring-1 ring-emerald-400/30">
              <div className="text-[10px] font-semibold text-emerald-200">อนุมัติแล้ว</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-white">
                {(Number(summary.approved) || 0).toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2 ring-1 ring-white/15">
              <div className="text-[10px] font-semibold text-blue-200">วันลาอนุมัติ</div>
              <div className="mt-0.5 font-mono text-lg font-extrabold tabular-nums text-white">
                {(Number(summary.approvedDays) || 0).toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Feedback Banners via AsyncStateView */}
      {formError && (
        <AsyncStateView
          state="error"
          compact
          title="ไม่สามารถดำเนินการคำขอลาได้"
          description={formError}
          actionLabel="ปิดข้อความ"
          onAction={() => setFormError(null)}
        />
      )}

      {formSuccess && (
        <AsyncStateView
          state="success"
          compact
          title="บันทึกคำขอลาสำเร็จ"
          description={formSuccess}
          actionLabel="รับทราบ"
          onAction={() => setFormSuccess(null)}
        />
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Submit Leave Request Form */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5 lg:col-span-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
              <FilePlus2 className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-[#0F244A]">
                ยื่นคำขอลาใหม่
              </h3>
              <p className="text-xs text-slate-500">
                ระบุประเภทการลา ช่วงวันที่ และเหตุผลประกอบ
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmitLeave} className="mt-4 space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700">
                พนักงานผู้ขอลา
              </label>
              {canApproveAny && employees.length > 0 ? (
                <select
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.department || 'ทั่วไป'})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-[#0F244A]">
                  {selectedEmployee?.name || currentUser?.name || 'พนักงาน'}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">
                ประเภทการลา
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {(['SICK', 'PERSONAL', 'VACATION'] as LeaveType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setLeaveType(type)}
                    className={`min-h-[42px] rounded-xl border px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                      leaveType === type
                        ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {LEAVE_TYPE_LABELS[type]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  วันที่เริ่มต้น
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setStartDate(nextStart);
                    if (endDate < nextStart) setEndDate(nextStart);
                  }}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  วันที่สิ้นสุด
                </label>
                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2 text-xs">
              <span className="font-semibold text-[#0F244A]">จำนวนวันลาที่คำนวณได้</span>
              <span className="font-mono font-extrabold text-blue-700 tabular-nums">
                {(Number(estimatedDays) || 0).toLocaleString()} วัน
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700">
                เหตุผลการลา <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="เช่น ป่วยมีไข้สูง พบแพทย์ / ติดธุระราชการ / ลาพักผ่อนประจำปี"
                required
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || estimatedDays <= 0}
              data-testid="leave-submit-btn"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              <CalendarCheck2 className="h-4 w-4" />
              {submitting ? 'กำลังส่งคำขอลา...' : 'ส่งคำขอลา'}
            </button>
          </form>
        </section>

        {/* Right: Leave Requests List & Approval Queue */}
        <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5 lg:col-span-7">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-[#0F244A]" />
              <h3 className="font-display text-sm font-bold text-[#0F244A]">
                รายการคำขอลา ({(Number(visibleRequests.length) || 0).toLocaleString()})
              </h3>
            </div>
            <div
              role="tablist"
              aria-label="กรองสถานะคำขอลา"
              className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-slate-100/90 p-1 ring-1 ring-slate-200/70 no-scrollbar"
            >
              {(['ALL', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === st}
                  onClick={() => setStatusFilter(st)}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#0F244A] text-white shadow-xs'
                      : 'text-slate-600 hover:bg-white hover:text-[#0F244A]'
                  }`}
                >
                  {st === 'ALL' ? 'ทั้งหมด' : LEAVE_STATUS_LABELS[st]}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4">
            {loading ? (
              <AsyncStateView state="loading" compact title="กำลังโหลดรายการคำขอลา..." />
            ) : loadError ? (
              <AsyncStateView
                state="error"
                compact
                title="โหลดรายการคำขอลาไม่สำเร็จ"
                description={loadError}
                onAction={reloadRequests}
              />
            ) : visibleRequests.length === 0 ? (
              <AsyncStateView
                state="empty"
                compact
                title="ยังไม่มีคำขอลาในตัวกรองนี้"
                description="พนักงานสามารถยื่นคำขอลาได้จากแบบฟอร์มด้านซ้าย และหัวหน้าแผนกสามารถอนุมัติได้ทันที"
              />
            ) : (
              <div className="space-y-3">
                {visibleRequests.map((item) => {
                  const approvalCheck = canApproveLeaveRequest(currentUser, item);
                  return (
                    <article
                      key={item.id}
                      data-testid={`leave-card-${item.id}`}
                      className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:border-blue-200"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-sm font-bold text-[#0F244A]">
                              {item.employeeName}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${LEAVE_TYPE_BADGE[item.leaveType]}`}
                            >
                              {LEAVE_TYPE_LABELS[item.leaveType]}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${LEAVE_STATUS_BADGE[item.status]}`}
                            >
                              {LEAVE_STATUS_LABELS[item.status]}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-600">
                            แผนก: <strong>{item.department}</strong> · วันที่{' '}
                            <span className="font-mono font-semibold text-slate-800">
                              {item.startDate}
                            </span>{' '}
                            ถึง{' '}
                            <span className="font-mono font-semibold text-slate-800">
                              {item.endDate}
                            </span>{' '}
                            (
                            <strong className="font-mono text-blue-700">
                              {(Number(item.daysCount) || 0).toLocaleString()} วัน
                            </strong>
                            )
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400">
                          {item.id}
                        </span>
                      </div>

                      <p className="mt-2 rounded-lg bg-white px-3 py-2 text-xs text-slate-700 ring-1 ring-slate-200/70">
                        เหตุผล: {item.reason}
                      </p>

                      {item.reviewedBy && (
                        <p className="mt-2 text-[11px] text-slate-500">
                          พิจารณาโดย <strong>{item.reviewedBy}</strong> ({item.reviewedByRole})
                          {item.reviewedAt ? ` · ${formatThaiDateTime(item.reviewedAt)}` : ''}
                          {item.reviewNote ? ` · หมายเหตุ: ${item.reviewNote}` : ''}
                        </p>
                      )}

                      {item.status === 'PENDING' && approvalCheck.allowed && (
                        <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            data-testid={`leave-reject-${item.id}`}
                            onClick={() =>
                              setReviewTarget({ request: item, decision: 'REJECTED' })
                            }
                            className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 text-xs font-bold text-rose-700 transition hover:bg-rose-50 cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            ปฏิเสธ
                          </button>
                          <button
                            type="button"
                            data-testid={`leave-approve-${item.id}`}
                            onClick={() =>
                              setReviewTarget({ request: item, decision: 'APPROVED' })
                            }
                            className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            อนุมัติวันลา
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* ConfirmActionModal for Approve / Reject Leave */}
      <ConfirmActionModal
        open={Boolean(reviewTarget)}
        variant={reviewTarget?.decision === 'APPROVED' ? 'approve' : 'danger'}
        title={
          reviewTarget?.decision === 'APPROVED'
            ? `ยืนยันอนุมัติวันลาของ ${reviewTarget.request.employeeName}`
            : `ยืนยันปฏิเสธคำขอลาของ ${reviewTarget?.request.employeeName || ''}`
        }
        description={
          reviewTarget?.decision === 'APPROVED'
            ? 'ระบบจะส่งคำสั่งตรวจสอบสิทธิ์ฝั่งเซิร์ฟเวอร์ (Zero-Trust) และบันทึกประวัติการอนุมัติลง 08_audit_log แบบ Append-Only'
            : 'กรุณาระบุเหตุผลในการปฏิเสธคำขอลา ระบบจะส่งตรวจสอบสิทธิ์ฝั่งเซิร์ฟเวอร์และบันทึก 08_audit_log'
        }
        details={
          reviewTarget
            ? [
                `เลขที่คำขอ: ${reviewTarget.request.id}`,
                `ประเภท: ${LEAVE_TYPE_LABELS[reviewTarget.request.leaveType]} (${(Number(reviewTarget.request.daysCount) || 0).toLocaleString()} วัน)`,
                `ช่วงวันที่: ${reviewTarget.request.startDate} ถึง ${reviewTarget.request.endDate}`,
                `ผู้พิจารณา: ${currentUser?.name || '-'} (${currentUser?.accessRole || '-'})`,
              ]
            : undefined
        }
        confirmLabel={
          reviewTarget?.decision === 'APPROVED' ? 'ยืนยันอนุมัติวันลา' : 'ยืนยันปฏิเสธคำขอ'
        }
        requireReason={reviewTarget?.decision === 'REJECTED'}
        reasonLabel="เหตุผลที่ปฏิเสธคำขอลา"
        reasonPlaceholder="ระบุเหตุผล เช่น ตรงกับช่วงปิดซ่อมบำรุงหลักของอาคาร..."
        busy={reviewBusy}
        onConfirm={handleConfirmReview}
        onCancel={() => setReviewTarget(null)}
      />
    </div>
  );
};

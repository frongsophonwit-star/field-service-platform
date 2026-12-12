import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type { AppUser, OwnerTenantRecord } from '../../types';
import {
  getControlRoleLabel,
  type ControlCenterRole,
  type ControlCenterUser,
  type PinResetRequestRecord,
} from '../../services/coreDataAdapter';
import {
  STANDARD_DEPARTMENTS,
  canActorChangeTargetRole,
  canActorManageUserProfile,
  canApprovePinResetRequests,
  getActorPinActionMode,
  getAssignableControlRoles,
  getGovernanceTierLabel,
  isProtectedHighRoleTarget,
  type GovernanceSubject,
  type GovernanceTier,
} from '../../utils/orgRoleHelper';
import { sanitizePinInput } from '../../utils/pinSecurity';
import { formatThaiDateTime, formatThaiNumber } from './formatters';

interface UsersRolesTabProps {
  users: ControlCenterUser[];
  tenants: OwnerTenantRecord[];
  currentUser?: AppUser;
  actorGovernanceTier: GovernanceTier;
  actorDepartment?: string;
  pinResetRequests: PinResetRequestRecord[];
  loading: boolean;
  searchQuery: string;
  inFlightKeys: ReadonlySet<string>;
  onRefresh: () => Promise<void>;
  onCreateUser: (input: {
    name: string;
    pin?: string;
    createWithoutPin?: boolean;
    role: ControlCenterRole;
    active: boolean;
    department?: string;
    tenantId?: string;
    tenantLabel?: string;
  }) => Promise<boolean>;
  onRequestUpdateUser: (
    user: ControlCenterUser,
    patch: {
      name?: string;
      role?: ControlCenterRole;
      active?: boolean;
      department?: string;
      tenantId?: string;
      tenantLabel?: string;
      reason?: string;
    }
  ) => void;
  onSubmitPinResetRequest: (user: ControlCenterUser, reason: string) => Promise<boolean>;
  onRequestIssueTempPin: (user: ControlCenterUser, reason: string) => void;
  onApprovePinResetRequest: (req: PinResetRequestRecord, reason: string) => void;
  onRejectPinResetRequest: (req: PinResetRequestRecord, reason: string) => Promise<boolean>;
}

const ROLE_BADGE: Record<ControlCenterRole, string> = {
  SUPER_ADMIN: 'bg-purple-100 text-purple-800 border-purple-200',
  TENANT_ADMIN: 'bg-blue-100 text-blue-800 border-blue-200',
  STAFF: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const UsersRolesTab: React.FC<UsersRolesTabProps> = ({
  users,
  tenants,
  currentUser,
  actorGovernanceTier,
  actorDepartment = '',
  pinResetRequests,
  loading,
  searchQuery,
  inFlightKeys,
  onRefresh,
  onCreateUser,
  onRequestUpdateUser,
  onSubmitPinResetRequest,
  onRequestIssueTempPin,
  onApprovePinResetRequest,
  onRejectPinResetRequest,
}) => {
  const [roleFilter, setRoleFilter] = useState<ControlCenterRole | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [newName, setNewName] = useState('');
  const [newPin, setNewPin] = useState('');
  const [newRole, setNewRole] = useState<ControlCenterRole>('STAFF');
  const [newDepartment, setNewDepartment] = useState(
    actorDepartment || STANDARD_DEPARTMENTS[0].name
  );
  const [newTenantId, setNewTenantId] = useState('');

  // Inline name edit state (for Dept Head / Manager / Admin editing employee profile name)
  const [editingNameUserId, setEditingNameUserId] = useState<string | null>(null);
  const [editingNameDraft, setEditingNameDraft] = useState('');

  // Reason Modal state for PIN Reset Request (Dept Head) or Temporary PIN Issue (Manager / Admin)
  const [pinModal, setPinModal] = useState<
    | { mode: 'REQUEST_RESET'; user: ControlCenterUser }
    | { mode: 'ISSUE_TEMP'; user: ControlCenterUser }
    | { mode: 'APPROVE_REQUEST'; request: PinResetRequestRecord }
    | { mode: 'REJECT_REQUEST'; request: PinResetRequestRecord }
    | null
  >(null);
  const [reasonDraft, setReasonDraft] = useState('');
  const [reasonError, setReasonError] = useState('');

  const actorSubject: GovernanceSubject = useMemo(
    () => ({
      id: currentUser?.id,
      name: currentUser?.name,
      orgRole: currentUser?.orgRole,
      accessRole: currentUser?.accessRole,
      department: actorDepartment || currentUser?.department,
    }),
    [currentUser, actorDepartment]
  );

  const assignableRoles = useMemo(
    () => getAssignableControlRoles(actorGovernanceTier),
    [actorGovernanceTier]
  );

  const canCreateAnyUser =
    actorGovernanceTier === 'OWNER_ADMIN' ||
    actorGovernanceTier === 'BUILDING_MANAGER' ||
    actorGovernanceTier === 'DEPT_HEAD';
  const canApproveRequests = canApprovePinResetRequests(actorGovernanceTier);
  const isDeptHead = actorGovernanceTier === 'DEPT_HEAD';

  const isCreating = inFlightKeys.has('user:create');
  const isRefreshing = inFlightKeys.has('users:refresh');

  // Scope visible rows: Dept Head sees their department + self; Manager/Owner sees all
  const scopedUsers = useMemo(() => {
    if (!isDeptHead) return users;
    return users.filter((u) => {
      if (currentUser?.id && u.id === currentUser.id) return true;
      return canActorManageUserProfile(actorSubject, {
        id: u.id,
        name: u.name,
        orgRole: u.orgRole,
        accessRole: u.legacyAccessRole,
        controlRole: u.role,
        department: u.department,
      });
    });
  }, [users, isDeptHead, currentUser?.id, actorSubject]);

  const q = searchQuery.trim().toLowerCase();
  const filteredUsers = scopedUsers.filter((u) => {
    if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
    if (statusFilter === 'ACTIVE' && !u.active) return false;
    if (statusFilter === 'SUSPENDED' && u.active) return false;
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.id.toLowerCase().includes(q) ||
      (u.department || '').toLowerCase().includes(q) ||
      (u.tenantLabel || '').toLowerCase().includes(q) ||
      getControlRoleLabel(u.role).toLowerCase().includes(q)
    );
  });

  const superAdminCount = scopedUsers.filter((u) => u.role === 'SUPER_ADMIN' && u.active).length;
  const tenantAdminCount = scopedUsers.filter((u) => u.role === 'TENANT_ADMIN' && u.active).length;
  const activeCount = scopedUsers.filter((u) => u.active).length;

  const pendingPinRequests = useMemo(
    () => pinResetRequests.filter((r) => r.status === 'PENDING'),
    [pinResetRequests]
  );

  const visiblePinRequests = useMemo(() => {
    if (canApproveRequests) return pendingPinRequests;
    if (isDeptHead && currentUser?.id) {
      return pinResetRequests.filter((r) => r.requestedById === currentUser.id).slice(0, 10);
    }
    return [];
  }, [canApproveRequests, pendingPinRequests, isDeptHead, pinResetRequests, currentUser?.id]);

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const tenant = tenants.find((t) => t.id === newTenantId);
    const chosenRole: ControlCenterRole = isDeptHead
      ? 'STAFF'
      : assignableRoles.includes(newRole)
        ? newRole
        : 'STAFF';
    const chosenDept = isDeptHead
      ? actorDepartment || currentUser?.department || STANDARD_DEPARTMENTS[0].name
      : newDepartment;

    const ok = await onCreateUser({
      name: newName,
      pin: isDeptHead ? undefined : newPin,
      createWithoutPin: isDeptHead,
      role: chosenRole,
      active: true,
      department: chosenDept,
      tenantId: tenant?.id,
      tenantLabel: tenant?.label,
    });
    if (ok) {
      setNewName('');
      setNewPin('');
      setNewRole('STAFF');
      setNewTenantId('');
      setShowCreate(false);
    }
  };

  const handleConfirmPinModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinModal) return;
    const cleaned = reasonDraft.trim();
    if (cleaned.length < 4) {
      setReasonError('กรุณาระบุเหตุผลอย่างน้อย 4 ตัวอักษรเพื่อบันทึกใน Audit Log');
      return;
    }
    setReasonError('');

    if (pinModal.mode === 'REQUEST_RESET') {
      const ok = await onSubmitPinResetRequest(pinModal.user, cleaned);
      if (ok) {
        setPinModal(null);
        setReasonDraft('');
      }
      return;
    }

    if (pinModal.mode === 'ISSUE_TEMP') {
      const targetUser = pinModal.user;
      setPinModal(null);
      setReasonDraft('');
      onRequestIssueTempPin(targetUser, cleaned);
      return;
    }

    if (pinModal.mode === 'APPROVE_REQUEST') {
      const req = pinModal.request;
      setPinModal(null);
      setReasonDraft('');
      onApprovePinResetRequest(req, cleaned);
      return;
    }

    if (pinModal.mode === 'REJECT_REQUEST') {
      const ok = await onRejectPinResetRequest(pinModal.request, cleaned);
      if (ok) {
        setPinModal(null);
        setReasonDraft('');
      }
    }
  };

  const renderPinStatusBadge = (user: ControlCenterUser) => {
    const status = !user.active ? 'LOCKED' : user.pinStatus || (user.hasPin ? 'SET' : 'UNSET');
    if (status === 'LOCKED') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700 whitespace-nowrap">
          <Lock className="h-3 w-3" />
          ถูกล็อก
        </span>
      );
    }
    if (status === 'TEMPORARY') {
      const mins = Number(user.tempPinRemainingMinutes) || 0;
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 whitespace-nowrap">
          <Clock className="h-3 w-3" />
          รอตั้งค่าใหม่ (Temporary{mins > 0 ? ` · ${formatThaiNumber(mins)} นาที` : ''})
        </span>
      );
    }
    if (status === 'SET') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 whitespace-nowrap">
          <ShieldCheck className="h-3 w-3" />
          ตั้งค่าแล้ว
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 whitespace-nowrap">
        ยังไม่ตั้งค่า
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header & Least Privilege Summary */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Users className="h-4 w-4 text-[#0B3D91]" />
                ผู้ใช้งาน บทบาทสิทธิ์ และความปลอดภัย PIN (Least Privilege RBAC)
              </h4>
              <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-[#0B3D91]">
                {getGovernanceTierLabel(actorGovernanceTier)}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Zero Plaintext Exposure: ระบบไม่แสดงรหัส PIN ของพนักงานเป็นตัวเลขสดในตาราง — แสดงเฉพาะสถานะ (ตั้งค่าแล้ว / รอตั้งค่าใหม่ / ถูกล็อก) และบันทึกทุกคำสั่งลง Audit Log
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              รีเฟรชรายชื่อ
            </button>
            {canCreateAnyUser && (
              <button
                type="button"
                onClick={() => setShowCreate((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
              >
                <Plus className="h-3.5 w-3.5" />
                {isDeptHead ? 'เพิ่มพนักงานในแผนก' : 'เพิ่มผู้ใช้งาน'}
              </button>
            )}
          </div>
        </div>

        {/* Mini Role KPI + Filters */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
              ทั้งหมด {formatThaiNumber(scopedUsers.length)}
            </span>
            <span className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700">
              เปิดใช้งาน {formatThaiNumber(activeCount)}
            </span>
            {!isDeptHead && (
              <>
                <span className="rounded-lg bg-purple-50 px-2.5 py-1 font-semibold text-purple-800">
                  Super Admin {formatThaiNumber(superAdminCount)}
                </span>
                <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-semibold text-blue-800">
                  Tenant Admin {formatThaiNumber(tenantAdminCount)}
                </span>
              </>
            )}
            {canApproveRequests && pendingPinRequests.length > 0 && (
              <span className="rounded-lg bg-amber-100 px-2.5 py-1 font-bold text-amber-900">
                คำขอรีเซ็ต PIN รออนุมัติ {formatThaiNumber(pendingPinRequests.length)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as ControlCenterRole | 'ALL')}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">ทุกบทบาท</option>
              <option value="SUPER_ADMIN">Super Admin</option>
              <option value="TENANT_ADMIN">Tenant Admin</option>
              <option value="STAFF">Staff</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'SUSPENDED')}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="ALL">ทุกสถานะบัญชี</option>
              <option value="ACTIVE">เปิดใช้งาน (Active)</option>
              <option value="SUSPENDED">ระงับบัญชี (Suspended)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Pending PIN Reset Requests Queue (Owner/Admin Approval or Dept Head Tracker) */}
      {visiblePinRequests.length > 0 && (
        <div
          data-testid="pin-reset-requests-panel"
          className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h5 className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-amber-700" />
              {canApproveRequests
                ? `คำขอรีเซ็ต PIN จากหัวหน้าแผนก (รออนุมัติ ${formatThaiNumber(visiblePinRequests.length)} รายการ)`
                : `สถานะคำขอรีเซ็ต PIN ที่คุณส่งให้ผู้ดูแล (${formatThaiNumber(visiblePinRequests.length)} รายการล่าสุด)`}
            </h5>
          </div>
          <div className="space-y-2">
            {visiblePinRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl border border-amber-200 bg-white p-3 text-xs"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900">{req.targetUserName}</span>
                    <span className="font-mono text-[10px] text-slate-400">{req.targetUserId}</span>
                    {req.targetDepartment && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                        {req.targetDepartment}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        req.status === 'PENDING'
                          ? 'bg-amber-100 text-amber-900'
                          : req.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {req.status === 'PENDING'
                        ? 'รออนุมัติ'
                        : req.status === 'APPROVED'
                          ? 'อนุมัติแล้ว'
                          : 'ปฏิเสธ'}
                    </span>
                  </div>
                  <p className="text-slate-700">
                    เหตุผล: <strong className="font-semibold">{req.reason}</strong>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    ผู้ส่งคำขอ: {req.requestedByName} ({req.requestedByRole}) ·{' '}
                    {formatThaiDateTime(req.requestedAt)}
                  </p>
                </div>

                {canApproveRequests && req.status === 'PENDING' && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setReasonDraft(`อนุมัติคำขอจาก ${req.requestedByName}: ${req.reason}`);
                        setReasonError('');
                        setPinModal({ mode: 'APPROVE_REQUEST', request: req });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      อนุมัติ &amp; ออก PIN ชั่วคราว (15 นาที)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReasonDraft('');
                        setReasonError('');
                        setPinModal({ mode: 'REJECT_REQUEST', request: req });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-50 whitespace-nowrap"
                    >
                      ปฏิเสธ
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add User Form */}
      {showCreate && canCreateAnyUser && (
        <form
          onSubmit={handleSubmitCreate}
          className="rounded-xl border border-blue-200 bg-white p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-slate-900">
              {isDeptHead
                ? `เพิ่มรายชื่อพนักงานในแผนก (${actorDepartment || currentUser?.department || 'แผนกของคุณ'})`
                : 'สร้างบัญชีผู้ใช้งานใหม่'}
            </div>
            {isDeptHead && (
              <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-800">
                หัวหน้าแผนกไม่สามารถตั้ง PIN หรือเปลี่ยน Role โดยตรงได้
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ชื่อผู้ใช้งาน *
              </label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                disabled={isCreating}
                placeholder="เช่น คุณวิชัย ศรีสุข"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                required
              />
            </div>

            {!isDeptHead ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  PIN ชั่วคราวเริ่มต้น (ตัวเลข 4–6 หลัก) *
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={newPin}
                  onChange={(e) => setNewPin(sanitizePinInput(e.target.value))}
                  disabled={isCreating}
                  placeholder="ตัวเลข 4–6 หลัก เช่น 482916"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono focus:border-blue-500 focus:outline-none"
                  required
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  การตั้งรหัส PIN (Least Privilege)
                </label>
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  หลังเพิ่มรายชื่อ ให้กด &ldquo;ส่งคำขอรีเซ็ต PIN ให้ผู้ดูแล&rdquo; เพื่อออก PIN ชั่วคราว
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                บทบาท (Role)
              </label>
              {isDeptHead ? (
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                  <Lock className="h-3.5 w-3.5" />
                  Staff (ล็อกตามสิทธิ์หัวหน้าแผนก)
                </div>
              ) : (
                <select
                  value={assignableRoles.includes(newRole) ? newRole : 'STAFF'}
                  onChange={(e) => setNewRole(e.target.value as ControlCenterRole)}
                  disabled={isCreating || assignableRoles.length === 0}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  {assignableRoles.map((r) => (
                    <option key={r} value={r}>
                      {getControlRoleLabel(r)}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                แผนกสังกัด
              </label>
              {isDeptHead ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 truncate">
                  {actorDepartment || currentUser?.department || STANDARD_DEPARTMENTS[0].name}
                </div>
              ) : (
                <select
                  value={newDepartment}
                  onChange={(e) => setNewDepartment(e.target.value)}
                  disabled={isCreating}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  {STANDARD_DEPARTMENTS.map((dept) => (
                    <option key={dept.id} value={dept.name}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {!isDeptHead && tenants.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  สังกัดบริษัทลูกค้า (ไม่บังคับ)
                </label>
                <select
                  value={newTenantId}
                  onChange={(e) => setNewTenantId(e.target.value)}
                  disabled={isCreating}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <option value="">ส่วนกลาง (Platform)</option>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              disabled={isCreating}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={isCreating}
              className="rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              style={{ backgroundColor: 'var(--brand-primary, #0B3D91)' }}
            >
              {isCreating ? 'กำลังสร้างบัญชี...' : 'สร้างบัญชีผู้ใช้'}
            </button>
          </div>
        </form>
      )}

      {/* Users Table (Zero Plaintext Exposure + Strict Least Privilege) */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">กำลังโหลดรายชื่อผู้ใช้งาน...</div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            ไม่พบบัญชีผู้ใช้งานตามเงื่อนไขที่เลือก
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="px-4 py-3">ผู้ใช้งาน / แผนก</th>
                  <th className="px-4 py-3">บทบาท (Role)</th>
                  <th className="px-4 py-3">สถานะ PIN</th>
                  <th className="px-4 py-3">สถานะบัญชี</th>
                  <th className="px-4 py-3 text-right">จัดการ PIN &amp; บัญชี</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((user) => {
                  const busy = inFlightKeys.has(`user:${user.id}`);
                  const isSelf = Boolean(currentUser?.id && currentUser.id === user.id);
                  const targetSubject: GovernanceSubject = {
                    id: user.id,
                    name: user.name,
                    orgRole: user.orgRole,
                    accessRole: user.legacyAccessRole,
                    controlRole: user.role,
                    department: user.department,
                  };
                  const canManageProfile = canActorManageUserProfile(actorSubject, targetSubject);
                  const canChangeRole = canActorChangeTargetRole(actorSubject, targetSubject);
                  const pinActionMode = getActorPinActionMode(actorSubject, targetSubject);
                  const isProtectedHigh = isProtectedHighRoleTarget(targetSubject);
                  const isEditingName = editingNameUserId === user.id;

                  return (
                    <tr key={user.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        {isEditingName ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={editingNameDraft}
                              onChange={(e) => setEditingNameDraft(e.target.value)}
                              className="w-44 rounded-lg border border-blue-300 px-2 py-1 text-xs text-slate-900 focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={busy || !editingNameDraft.trim()}
                              onClick={() => {
                                onRequestUpdateUser(user, { name: editingNameDraft.trim() });
                                setEditingNameUserId(null);
                              }}
                              aria-label="บันทึกชื่อใหม่"
                              className="rounded-lg bg-emerald-600 p-1 text-white hover:bg-emerald-700 disabled:opacity-50"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingNameUserId(null)}
                              aria-label="ยกเลิกการแก้ไขชื่อ"
                              className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-100"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <span>{user.name}</span>
                            {isSelf && (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                คุณ
                              </span>
                            )}
                            {canManageProfile && !isProtectedHigh && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingNameUserId(user.id);
                                  setEditingNameDraft(user.name);
                                }}
                                title="แก้ไขชื่อพนักงาน"
                                aria-label={`แก้ไขชื่อ ${user.name}`}
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                              >
                                <Edit3 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="font-mono text-slate-400">{user.id}</span>
                          {user.department && (
                            <>
                              <span>·</span>
                              <span>{user.department}</span>
                            </>
                          )}
                          <span>·</span>
                          <span className="font-mono text-slate-400">
                            อัปเดต {formatThaiDateTime(user.updatedAt)}
                          </span>
                        </div>
                      </td>

                      {/* Role Column (Strictly Enforced by Least Privilege) */}
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${ROLE_BADGE[user.role]}`}
                          >
                            {getControlRoleLabel(user.role)}
                          </span>
                          {canChangeRole ? (
                            <select
                              aria-label={`เปลี่ยนบทบาทของ ${user.name}`}
                              value={user.role}
                              disabled={busy}
                              onChange={(e) =>
                                onRequestUpdateUser(user, {
                                  role: e.target.value as ControlCenterRole,
                                })
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 disabled:opacity-50"
                            >
                              {assignableRoles.map((r) => (
                                <option key={r} value={r}>
                                  {getControlRoleLabel(r)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span
                              title={
                                isDeptHead
                                  ? 'หัวหน้าแผนกไม่สามารถเปลี่ยน Role ของตนเองหรือผู้อื่นได้'
                                  : 'ไม่สามารถแก้ไขบทบาทของบัญชีระดับนี้ได้'
                              }
                              className="inline-flex items-center gap-1 text-[10px] text-slate-400"
                            >
                              <Lock className="h-3 w-3" />
                              ล็อกสิทธิ์
                            </span>
                          )}
                        </div>
                      </td>

                      {/* PIN Status Column (Zero Plaintext Exposure) */}
                      <td className="px-4 py-3">{renderPinStatusBadge(user)}</td>

                      {/* Account Status */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        {user.active ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 className="h-3 w-3" />
                            เปิดใช้งาน
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                            <UserX className="h-3 w-3" />
                            ถูกระงับ
                          </span>
                        )}
                      </td>

                      {/* Actions Column */}
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {pinActionMode === 'SELF_SERVICE' && (
                            <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                              เปลี่ยน PIN ส่วนตัวในหน้าความปลอดภัย
                            </span>
                          )}

                          {pinActionMode === 'REQUEST_PIN_RESET' && (
                            <button
                              type="button"
                              disabled={busy}
                              data-testid={`request-pin-reset-${user.id}`}
                              onClick={() => {
                                setReasonDraft('');
                                setReasonError('');
                                setPinModal({ mode: 'REQUEST_RESET', user });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                            >
                              <Send className="h-3.5 w-3.5" />
                              ส่งคำขอรีเซ็ต PIN ให้ผู้ดูแล
                            </button>
                          )}

                          {pinActionMode === 'ISSUE_TEMP_PIN' && (
                            <button
                              type="button"
                              disabled={busy}
                              data-testid={`issue-temp-pin-${user.id}`}
                              onClick={() => {
                                setReasonDraft('');
                                setReasonError('');
                                setPinModal({ mode: 'ISSUE_TEMP', user });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-bold text-[#0B3D91] hover:bg-blue-100 disabled:opacity-50"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              ออก PIN ชั่วคราว (15 นาที)
                            </button>
                          )}

                          {canManageProfile && !isSelf && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onRequestUpdateUser(user, { active: !user.active })}
                              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50 ${
                                user.active
                                  ? 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                                  : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              }`}
                            >
                              {user.active ? (
                                <>
                                  <UserX className="h-3.5 w-3.5" />
                                  {busy ? 'กำลังบันทึก...' : 'ระงับบัญชี'}
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3.5 w-3.5" />
                                  {busy ? 'กำลังบันทึก...' : 'เปิดบัญชี'}
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Reason Prompt Modal (Mandatory Reason before Requesting Reset or Step-Up Temp PIN Issue) */}
      {pinModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pin-reason-modal-title"
        >
          <form
            onSubmit={handleConfirmPinModal}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50 px-5 py-4">
              <div>
                <h3 id="pin-reason-modal-title" className="text-sm font-bold text-slate-900">
                  {pinModal.mode === 'REQUEST_RESET'
                    ? `ส่งคำขอรีเซ็ต PIN ให้ผู้ดูแล — ${pinModal.user.name}`
                    : pinModal.mode === 'ISSUE_TEMP'
                      ? `ระบุเหตุผลออก PIN ชั่วคราว (15 นาที) — ${pinModal.user.name}`
                      : pinModal.mode === 'APPROVE_REQUEST'
                        ? `อนุมัติคำขอรีเซ็ต PIN — ${pinModal.request.targetUserName}`
                        : `ปฏิเสธคำขอรีเซ็ต PIN — ${pinModal.request.targetUserName}`}
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {pinModal.mode === 'REQUEST_RESET'
                    ? 'คำขอจะถูกส่งต่อไปยังผู้ดูแลสูงสุด (PRESIDENT / ADMIN) พร้อมบันทึกใน Audit Log'
                    : pinModal.mode === 'ISSUE_TEMP' || pinModal.mode === 'APPROVE_REQUEST'
                      ? 'หลังระบุเหตุผล ระบบจะเปิดหน้าต่าง Step-Up Confirmation เพื่อยืนยันก่อนออก PIN ชั่วคราว 4–6 หลัก (อายุ 15 นาที)'
                      : 'กรุณาระบุเหตุผลการปฏิเสธเพื่อแจ้งผู้ส่งคำขอและบันทึกใน Audit Log'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPinModal(null)}
                aria-label="ปิดหน้าต่าง"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div>
                <label
                  htmlFor="pin-governance-reason"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  เหตุผลประกอบการดำเนินการ (บังคับกรอกอย่างน้อย 4 ตัวอักษร) *
                </label>
                <textarea
                  id="pin-governance-reason"
                  rows={3}
                  value={reasonDraft}
                  onChange={(e) => setReasonDraft(e.target.value)}
                  placeholder="เช่น พนักงานลืมรหัส PIN หน้างานกะเช้า / เปลี่ยนเครื่องมือถือใหม่"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-[#0B3D91] focus:outline-none"
                  required
                />
              </div>

              {reasonError && (
                <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {reasonError}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3.5">
              <button
                type="button"
                onClick={() => setPinModal(null)}
                className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className={`min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-bold text-white ${
                  pinModal.mode === 'REJECT_REQUEST'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#0B3D91] hover:bg-[#1565C0]'
                }`}
              >
                {pinModal.mode === 'REQUEST_RESET'
                  ? 'ส่งคำขอรีเซ็ต PIN'
                  : pinModal.mode === 'REJECT_REQUEST'
                    ? 'ยืนยันปฏิเสธคำขอ'
                    : 'ดำเนินการต่อ (Step-Up Confirmation)'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

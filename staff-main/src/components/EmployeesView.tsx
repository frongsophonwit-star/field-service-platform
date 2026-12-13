import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Award,
  BarChart3,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Filter,
  KeyRound,
  LogIn,
  LogOut,
  Moon,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import {
  ALL_APP_PERMISSIONS,
  PERMISSION_OPTIONS,
  type AppPermissionKey,
  type AppUser,
  type AttendanceArchiveStats,
  type AttendanceLog,
  type AttendancePolicy,
  type AttendanceStatus,
  type CompanyBranding,
  type DepartmentConfig,
  type Employee,
  type EmployeeDutyStatus,
  type EmployeeRole,
  type GranularPermissions,
  type RepairTicket,
  type UserAccessRole,
  type WorkShift,
} from '../types';
import {
  GRANULAR_ROLE_PRESETS,
  applyGranularRolePreset,
  normalizeGranularPermissions,
  syncAccessRoleSelection,
} from '../utils/enterpriseLogic';
import {
  computeEmployeeWorkload,
  computeMonthlyAttendanceSummary,
  DEFAULT_ATTENDANCE_POLICY,
  evaluateAttendancePunctuality,
  formatDecimalHoursThai,
  formatEmployeeRoles,
  formatWorkDurationThai,
  getEmployeeRoles,
  normalizeAttendancePolicy,
  parseStandardDateTimeMs,
  validateEmployeeInput,
} from '../utils/repairLogic';
import {
  ATTENDANCE_ARCHIVE_THRESHOLD,
  DEFAULT_WORK_SHIFTS,
  computeShiftAttendanceBreakdown,
  resolveShiftForAttendance,
} from '../utils/shiftOtLogic';
import { ConfirmDialog } from './ConfirmDialog';
import { EmployeePerformancePanel } from './EmployeePerformancePanel';
import { ShiftRosterView } from './ShiftRosterView';
import { WorkShiftsPanel, type WorkShiftDraftPayload } from './WorkShiftsPanel';
import {
  getUserPinStatusSummary,
  isLocalPinDuplicate,
  isValidPinFormat,
  normalizePinString,
} from '../utils/pinSecurity';
import {
  canActorManageUserProfile,
  isProtectedHighRoleTarget,
  resolveGovernanceTier,
  type GovernanceSubject,
} from '../utils/orgRoleHelper';
import {
  reportRbacDenied,
  reportValidationError,
} from '../utils/actionFeedback';

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

function triggerUtf8CsvDownload(filename: string, headers: string[], rows: Array<Array<unknown>>) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface EmployeeUnifiedCreatePayload {
  name: string;
  role: EmployeeRole;
  roles: EmployeeRole[];
  department: string;
  branch?: string;
  phone: string;
  specialty: string;
  status: EmployeeDutyStatus;
  shiftId?: string;
  pin?: string;
  createWithoutPin?: boolean;
  accessRole: UserAccessRole;
  active: boolean;
  permissions: AppPermissionKey[];
  granular?: GranularPermissions;
}

export interface EmployeeUnifiedUpdatePayload {
  name?: string;
  role?: EmployeeRole;
  roles?: EmployeeRole[];
  department?: string;
  branch?: string;
  phone?: string;
  specialty?: string;
  status?: EmployeeDutyStatus;
  shiftId?: string;
  pin?: string;
  accessRole?: UserAccessRole;
  active?: boolean;
  permissions?: AppPermissionKey[];
  granular?: GranularPermissions;
}

interface EmployeesViewProps {
  employees: Employee[];
  activeEmployeeId: string;
  repairs: RepairTicket[];
  currentUser?: AppUser | null;
  authToken?: string;
  branding?: CompanyBranding;
  attendanceLogs: AttendanceLog[];
  activeAttendanceLog?: AttendanceLog | null;
  attendancePolicy?: AttendancePolicy;
  workShifts?: WorkShift[];
  departments?: DepartmentConfig[];
  archiveStats?: AttendanceArchiveStats;
  isAdmin?: boolean;
  onRefreshData?: () => Promise<void>;
  onSaveAttendancePolicy?: (policy: AttendancePolicy) => Promise<void>;
  onCreateShift?: (payload: WorkShiftDraftPayload) => Promise<void>;
  onUpdateShift?: (id: string, payload: Partial<WorkShiftDraftPayload>) => Promise<void>;
  onDeleteShift?: (id: string) => Promise<void>;
  onRunAttendanceArchive?: () => Promise<{
    movedCount: number;
    gasMovedCount: number;
    gasMessage: string;
  }>;
  onFetchArchivedAttendance?: () => Promise<AttendanceLog[]>;
  onCreateEmployee: (input: EmployeeUnifiedCreatePayload) => Promise<string | void>;
  onUpdateEmployee: (id: string, patch: EmployeeUnifiedUpdatePayload) => Promise<string | void>;
  onSetEmployeePasscode: (id: string, passcode: string) => Promise<string | void>;
  onDeleteEmployee: (id: string) => Promise<void>;
  onSetActiveEmployee: (id: string, passcode?: string) => Promise<void>;
  onCheckIn: () => Promise<void>;
  onCheckOut: (note?: string) => Promise<void>;
  onRequestAttendanceAdjust: (
    logId: string,
    payload: { requestedLogoutAt: string; requestedNote: string }
  ) => Promise<void>;
  onAdminUpdateAttendance: (
    logId: string,
    payload: {
      loginAt: string;
      logoutAt: string;
      status: AttendanceStatus;
      note: string;
      shiftId?: string;
    }
  ) => Promise<void>;
}

const ROLES: EmployeeRole[] = [
  'ผู้ดูแลระบบ',
  'หัวหน้าช่าง',
  'ช่างเทคนิค',
  'พนักงานคลัง',
  'ฝ่ายบริการลูกค้า',
];

const DUTY_STATUSES: EmployeeDutyStatus[] = [
  'พร้อมปฏิบัติงาน',
  'กำลังออกหน้างาน',
  'ลางาน / พัก',
];

const ATTENDANCE_STATUS_META: Record<
  AttendanceStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  WORKING: {
    label: 'กำลังทำงาน',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-500',
  },
  COMPLETED: {
    label: 'ออกงานปกติ',
    badgeClass: 'border-blue-200 bg-blue-50 text-[#0B3D91]',
    dotClass: 'bg-[#1565C0]',
  },
  AUTO_CLOSED: {
    label: 'ปิดรอบอัตโนมัติ (รอตรวจสอบ)',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-900',
    dotClass: 'bg-amber-500',
  },
  MANUAL_ADJUSTED: {
    label: 'Admin ปรับเวลา',
    badgeClass: 'border-indigo-200 bg-indigo-50 text-indigo-900',
    dotClass: 'bg-indigo-600',
  },
};

function toDateTimeLocalValue(standardTs: string): string {
  const m = String(standardTs || '')
    .trim()
    .match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/);
  if (!m) return '';
  return `${m[1]}T${m[2]}`;
}

function fromDateTimeLocalValue(localVal: string): string {
  const trimmed = String(localVal || '').trim();
  if (!trimmed) return '';
  const m = trimmed.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/);
  if (!m) return trimmed;
  return `${m[1]} ${m[2]}:${m[3] || '00'}`;
}

export const EmployeesView: React.FC<EmployeesViewProps> = ({
  employees,
  activeEmployeeId,
  repairs,
  currentUser,
  authToken = '',
  branding,
  attendanceLogs,
  activeAttendanceLog,
  attendancePolicy,
  workShifts = DEFAULT_WORK_SHIFTS,
  departments = [],
  archiveStats,
  isAdmin = false,
  onRefreshData,
  onSaveAttendancePolicy,
  onCreateShift,
  onUpdateShift,
  onDeleteShift,
  onRunAttendanceArchive,
  onFetchArchivedAttendance,
  onCreateEmployee,
  onUpdateEmployee,
  onSetEmployeePasscode,
  onDeleteEmployee,
  onSetActiveEmployee,
  onCheckIn,
  onCheckOut,
  onRequestAttendanceAdjust,
  onAdminUpdateAttendance,
}) => {
  const [activeTab, setActiveTab] = useState<'roster' | 'shift_roster' | 'attendance' | 'performance'>('roster');
  const [refreshing, setRefreshing] = useState(false);

  // Roster filters & unified form states (Employee Profile + Login PIN + Permissions in ONE form)
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState<EmployeeDutyStatus | 'ALL'>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [inspectEmployee, setInspectEmployee] = useState<Employee | null>(null);
  const [approvingLogId, setApprovingLogId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);

  const [name, setName] = useState('');
  const [roles, setRoles] = useState<EmployeeRole[]>(['ช่างเทคนิค']);
  const [customRoleInput, setCustomRoleInput] = useState('');
  const [department, setDepartment] = useState('ฝ่ายอาคาร');
  const [branch, setBranch] = useState('');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [dutyStatus, setDutyStatus] = useState<EmployeeDutyStatus>('พร้อมปฏิบัติงาน');
  const [empShiftId, setEmpShiftId] = useState<string>(
    workShifts.find((s) => s.isDefault)?.id || workShifts[0]?.id || 'SHIFT-DAY'
  );
  const [empPasscode, setEmpPasscode] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [accessRole, setAccessRole] = useState<UserAccessRole>('Staff');
  const [accountActive, setAccountActive] = useState(true);
  const [permissions, setPermissions] = useState<AppPermissionKey[]>(['home', 'staff', 'form', 'portal', 'settings']);
  const [granular, setGranular] = useState<GranularPermissions>(() =>
    normalizeGranularPermissions(undefined, 'Staff')
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const formErrorRef = useRef<HTMLParagraphElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const actorDepartment = useMemo(() => {
    if (currentUser?.department) return currentUser.department;
    const matched = employees.find(
      (e) =>
        (currentUser?.id && e.userId === currentUser.id) ||
        (currentUser?.name && e.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase())
    );
    return matched?.department || '';
  }, [currentUser, employees]);

  const actorSubject: GovernanceSubject = useMemo(
    () => ({
      id: currentUser?.id,
      name: currentUser?.name,
      orgRole: currentUser?.orgRole,
      accessRole: currentUser?.accessRole || (isAdmin ? 'Admin' : 'Staff'),
      department: actorDepartment,
    }),
    [currentUser, isAdmin, actorDepartment]
  );

  const governanceTier = useMemo(() => resolveGovernanceTier(actorSubject), [actorSubject]);
  const isDeptHeadTier = governanceTier === 'DEPT_HEAD';
  const isManagerTier = governanceTier === 'BUILDING_MANAGER';
  const canCreateOrEditEmployees =
    isAdmin ||
    governanceTier === 'OWNER_ADMIN' ||
    governanceTier === 'BUILDING_MANAGER' ||
    governanceTier === 'DEPT_HEAD';
  const canSetPinDirectly =
    governanceTier === 'OWNER_ADMIN' || governanceTier === 'BUILDING_MANAGER';
  const canAssignAdminRole = governanceTier === 'OWNER_ADMIN';

  useEffect(() => {
    if (formError && formErrorRef.current && typeof formErrorRef.current.scrollIntoView === 'function') {
      formErrorRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [formError]);

  // Per-employee 4-digit PIN editor state
  const [passTarget, setPassTarget] = useState<Employee | null>(null);
  const [passDraft, setPassDraft] = useState('');
  const [showPassDraft, setShowPassDraft] = useState(false);
  const [passError, setPassError] = useState('');
  const [passSaving, setPassSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const permissionLabelMap = useMemo(() => {
    const map = new Map<AppPermissionKey, string>();
    for (const opt of PERMISSION_OPTIONS) {
      map.set(opt.key, opt.label);
    }
    return map;
  }, []);

  // Attendance tab states (Daily Log vs Monthly Summary)
  const effectivePolicy = useMemo(
    () => normalizeAttendancePolicy(attendancePolicy || DEFAULT_ATTENDANCE_POLICY),
    [attendancePolicy]
  );
  const effectiveArchiveStats: AttendanceArchiveStats = archiveStats || {
    activeCount: attendanceLogs.length,
    archivedCount: 0,
    threshold: ATTENDANCE_ARCHIVE_THRESHOLD,
    lastArchivedAt: null,
  };
  const shiftById = useMemo(() => new Map(workShifts.map((s) => [s.id, s])), [workShifts]);
  const [attViewMode, setAttViewMode] = useState<'daily' | 'monthly' | 'shifts'>('daily');
  const [attKeyword, setAttKeyword] = useState('');
  const [attStatusFilter, setAttStatusFilter] = useState<AttendanceStatus | 'ALL'>('ALL');
  const [attDateFrom, setAttDateFrom] = useState('');
  const [attDateTo, setAttDateTo] = useState('');
  const [attMonthFilter, setAttMonthFilter] = useState(() => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const m = parts.find((p) => p.type === 'month')?.value || '11';
    return `${y}-${m}`;
  });
  const [attLateOnly, setAttLateOnly] = useState(false);
  const [attUnclosedOnly, setAttUnclosedOnly] = useState(false);
  const [attEmployeeFilter, setAttEmployeeFilter] = useState('ALL');
  const [attBusy, setAttBusy] = useState(false);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  // Attendance Shift_Start & Grace_Minutes policy editor (Admin only)
  const [policyEditing, setPolicyEditing] = useState(false);
  const [policyStartDraft, setPolicyStartDraft] = useState(effectivePolicy.shiftStart);
  const [policyGraceDraft, setPolicyGraceDraft] = useState(String(effectivePolicy.graceMinutes));
  const [policySaving, setPolicySaving] = useState(false);

  useEffect(() => {
    setPolicyStartDraft(effectivePolicy.shiftStart);
    setPolicyGraceDraft(String(effectivePolicy.graceMinutes));
  }, [effectivePolicy.shiftStart, effectivePolicy.graceMinutes]);

  // Staff missed-checkout request modal state
  const [reqTarget, setReqTarget] = useState<AttendanceLog | null>(null);
  const [reqLogoutLocal, setReqLogoutLocal] = useState('');
  const [reqNote, setReqNote] = useState('');
  const [reqError, setReqError] = useState('');
  const [reqSaving, setReqSaving] = useState(false);

  // Admin attendance edit modal state
  const [editAttTarget, setEditAttTarget] = useState<AttendanceLog | null>(null);
  const [editLoginLocal, setEditLoginLocal] = useState('');
  const [editLogoutLocal, setEditLogoutLocal] = useState('');
  const [editAttStatus, setEditAttStatus] = useState<AttendanceStatus>('MANUAL_ADJUSTED');
  const [editAttShiftId, setEditAttShiftId] = useState<string>('');
  const [editAttNote, setEditAttNote] = useState('');
  const [editAttError, setEditAttError] = useState('');
  const [editAttSaving, setEditAttSaving] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowTickMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const workloadMap = useMemo(
    () => computeEmployeeWorkload(employees, repairs),
    [employees, repairs]
  );

  // Per-employee customer rating summary & unique departments
  const ratingByEmpId = useMemo(() => {
    const map: Record<string, { avg: number; count: number }> = {};
    for (const emp of employees) {
      const empName = emp.name.trim().toLowerCase();
      const empCode = emp.code.trim().toLowerCase();
      let sum = 0;
      let count = 0;
      for (const r of repairs) {
        const tech = String(r.technician || '').trim().toLowerCase();
        if (!tech) continue;
        if (tech === empName || tech.includes(empName) || (empCode.length >= 3 && tech.includes(empCode))) {
          if (typeof r.customerRating === 'number' && r.customerRating >= 1 && r.customerRating <= 5) {
            sum += r.customerRating;
            count++;
          }
        }
      }
      if (count > 0) {
        map[emp.id] = { avg: Number((sum / count).toFixed(1)), count };
      }
    }
    return map;
  }, [employees, repairs]);

  const uniqueDepartments = useMemo(() => {
    const set = new Set<string>();
    for (const d of departments) {
      if (d.active !== false && d.name?.trim()) set.add(d.name.trim());
    }
    for (const emp of employees) {
      if (emp.department?.trim()) set.add(emp.department.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [employees, departments]);

  const uniqueBranches = useMemo(() => {
    const set = new Set<string>();
    for (const emp of employees) {
      if (emp.branch?.trim()) set.add(emp.branch.trim());
    }
    for (const r of repairs) {
      if (r.branch?.trim()) set.add(r.branch.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [employees, repairs]);

  const activeEmployeeRecord = useMemo(
    () =>
      employees.find(
        (e) =>
          e.id === activeEmployeeId ||
          (currentUser?.id && e.userId === currentUser.id) ||
          (currentUser?.name && e.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase())
      ) || null,
    [employees, activeEmployeeId, currentUser]
  );

  const employeeByIdOrName = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const e of employees) {
      map.set(e.id.trim().toLowerCase(), e);
      map.set(e.name.trim().toLowerCase(), e);
    }
    return map;
  }, [employees]);

  const getLogShiftBreakdown = (log: AttendanceLog) => {
    const matchedEmp =
      employeeByIdOrName.get(log.employeeId.trim().toLowerCase()) ||
      employeeByIdOrName.get(log.employeeName.trim().toLowerCase());
    const shift = resolveShiftForAttendance({
      shiftId: log.shiftId,
      employee: matchedEmp,
      shifts: workShifts,
      fallbackPolicy: effectivePolicy,
    });
    const computed = computeShiftAttendanceBreakdown({
      loginAt: log.loginAt,
      logoutAt: log.logoutAt || null,
      workDate: log.workDate,
      shift,
    });
    const hasStoredSplit =
      typeof log.regularMinutes === 'number' || typeof log.otMinutes === 'number';
    const otMins = hasStoredSplit ? Math.max(0, Number(log.otMinutes) || 0) : computed.otMinutes;
    const regMins = hasStoredSplit
      ? Math.max(0, Number(log.regularMinutes) || Math.max(0, log.workMinutes - otMins))
      : log.logoutAt
        ? computed.regularMinutes
        : 0;
    const punctuality = log.punctuality || computed.punctuality;
    const lateMinutes =
      typeof log.lateMinutes === 'number' ? Math.max(0, log.lateMinutes) : computed.lateMinutes;
    return {
      shift,
      shiftName: log.shiftName || shift.name,
      isOvernight: typeof log.isOvernight === 'boolean' ? log.isOvernight : shift.isOvernight,
      regularMinutes: regMins,
      otMinutes: otMins,
      punctuality,
      lateMinutes,
    };
  };

  const inspectEmployeeJobs = useMemo(() => {
    if (!inspectEmployee) return [];
    const empName = inspectEmployee.name.trim().toLowerCase();
    const empCode = inspectEmployee.code.trim().toLowerCase();
    return repairs
      .filter((r) => {
        const tech = String(r.technician || '').trim().toLowerCase();
        return tech === empName || tech.includes(empName) || (empCode.length >= 3 && tech.includes(empCode));
      })
      .slice(0, 20);
  }, [inspectEmployee, repairs]);

  const inspectEmployeeAttendance = useMemo(() => {
    if (!inspectEmployee) return [];
    const empName = inspectEmployee.name.trim().toLowerCase();
    const empId = inspectEmployee.id.trim().toLowerCase();
    return attendanceLogs
      .filter(
        (l) =>
          l.employeeId.trim().toLowerCase() === empId ||
          l.employeeName.trim().toLowerCase() === empName
      )
      .slice(0, 8);
  }, [inspectEmployee, attendanceLogs]);

  // Map employee active WORKING shift for roster live badge
  const workingByEmpKey = useMemo(() => {
    const map = new Map<string, AttendanceLog>();
    for (const log of attendanceLogs) {
      if (log.status !== 'WORKING') continue;
      if (log.employeeId) map.set(log.employeeId.trim().toLowerCase(), log);
      if (log.employeeName) map.set(log.employeeName.trim().toLowerCase(), log);
    }
    return map;
  }, [attendanceLogs]);

  const counts = useMemo(() => {
    let ready = 0;
    let field = 0;
    let off = 0;
    let withPass = 0;
    for (const emp of employees) {
      if (emp.status === 'พร้อมปฏิบัติงาน') ready++;
      else if (emp.status === 'กำลังออกหน้างาน') field++;
      else off++;
      if (emp.hasPasscode) withPass++;
    }
    return { total: employees.length, ready, field, off, withPass };
  }, [employees]);

  const attCounts = useMemo(() => {
    let working = 0;
    let completed = 0;
    let autoClosed = 0;
    let manualAdjusted = 0;
    let pendingRequests = 0;
    let lateCount = 0;
    let onTimeCount = 0;
    let totalCompletedMins = 0;
    let totalRegularMins = 0;
    let totalOtMins = 0;
    for (const log of attendanceLogs) {
      const otMins = Math.max(0, Number(log.otMinutes) || 0);
      const regMins =
        typeof log.regularMinutes === 'number'
          ? Math.max(0, log.regularMinutes)
          : Math.max(0, (Number(log.workMinutes) || 0) - otMins);
      if (log.status === 'WORKING') working++;
      else if (log.status === 'COMPLETED') {
        completed++;
        totalCompletedMins += Math.max(0, Number(log.workMinutes) || 0);
        totalRegularMins += regMins;
        totalOtMins += otMins;
      } else if (log.status === 'AUTO_CLOSED') autoClosed++;
      else if (log.status === 'MANUAL_ADJUSTED') {
        manualAdjusted++;
        totalCompletedMins += Math.max(0, Number(log.workMinutes) || 0);
        totalRegularMins += regMins;
        totalOtMins += otMins;
      }
      if (log.requestedLogoutAt) pendingRequests++;
      const p = log.punctuality
        ? { punctuality: log.punctuality }
        : evaluateAttendancePunctuality(log.loginAt, log.workDate, effectivePolicy);
      if (p.punctuality === 'LATE') lateCount++;
      else onTimeCount++;
    }
    return {
      working,
      completed,
      autoClosed,
      manualAdjusted,
      pendingRequests,
      lateCount,
      onTimeCount,
      totalCompletedMins,
      totalRegularMins,
      totalOtMins,
    };
  }, [attendanceLogs, effectivePolicy]);

  const attentionCount = attCounts.autoClosed + attCounts.pendingRequests;

  const myActiveShift = useMemo(() => {
    if (activeAttendanceLog && activeAttendanceLog.status === 'WORKING') {
      return activeAttendanceLog;
    }
    if (!currentUser) return null;
    const myName = currentUser.name.trim().toLowerCase();
    return (
      attendanceLogs.find(
        (l) =>
          l.status === 'WORKING' &&
          (l.userId === currentUser.id ||
            l.employeeId === currentUser.id ||
            l.employeeName.trim().toLowerCase() === myName)
      ) || null
    );
  }, [activeAttendanceLog, attendanceLogs, currentUser]);

  const myAutoClosedShifts = useMemo(() => {
    if (!currentUser) return [];
    const myName = currentUser.name.trim().toLowerCase();
    return attendanceLogs.filter(
      (l) =>
        l.status === 'AUTO_CLOSED' &&
        (l.userId === currentUser.id ||
          l.employeeId === currentUser.id ||
          l.employeeName.trim().toLowerCase() === myName)
    );
  }, [attendanceLogs, currentUser]);

  const activeElapsedLabel = useMemo(() => {
    if (!myActiveShift) return '';
    const startMs = parseStandardDateTimeMs(myActiveShift.loginAt);
    if (startMs === null) return 'กำลังทำงาน';
    const diffMins = Math.max(0, Math.round((nowTickMs - startMs) / 60_000));
    return formatWorkDurationThai(diffMins);
  }, [myActiveShift, nowTickMs]);

  const filteredEmployees = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return employees.filter((emp) => {
      if (statusFilter !== 'ALL' && emp.status !== statusFilter) return false;
      if (departmentFilter !== 'ALL' && emp.department.trim() !== departmentFilter) return false;
      if (branchFilter !== 'ALL' && (emp.branch || '').trim() !== branchFilter) return false;
      if (!kw) return true;
      const haystack = [
        emp.code,
        emp.name,
        formatEmployeeRoles(emp),
        emp.department,
        emp.branch || '',
        emp.phone,
        emp.specialty,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(kw);
    });
  }, [employees, keyword, statusFilter, departmentFilter, branchFilter]);

  const uniqueAttendanceEmployees = useMemo(() => {
    const seen = new Map<string, string>();
    for (const log of attendanceLogs) {
      if (log.employeeName && !seen.has(log.employeeName)) {
        seen.set(log.employeeName, log.employeeName);
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'th'));
  }, [attendanceLogs]);

  const filteredAttendance = useMemo(() => {
    const kw = attKeyword.trim().toLowerCase();
    return attendanceLogs.filter((log) => {
      if (attStatusFilter !== 'ALL' && log.status !== attStatusFilter) return false;
      if (attUnclosedOnly && log.status !== 'WORKING' && log.status !== 'AUTO_CLOSED') {
        return false;
      }
      if (attDateFrom && log.workDate < attDateFrom) return false;
      if (attDateTo && log.workDate > attDateTo) return false;
      if (isAdmin && attEmployeeFilter !== 'ALL' && log.employeeName !== attEmployeeFilter) {
        return false;
      }
      if (attLateOnly) {
        const p = evaluateAttendancePunctuality(log.loginAt, log.workDate, effectivePolicy);
        if (p.punctuality !== 'LATE') return false;
      }
      if (!kw) return true;
      const haystack = [
        log.id,
        log.employeeId,
        log.employeeName,
        log.role,
        log.workDate,
        log.loginAt,
        log.logoutAt,
        log.note,
        log.adjustedBy || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(kw);
    });
  }, [
    attendanceLogs,
    attStatusFilter,
    attUnclosedOnly,
    attDateFrom,
    attDateTo,
    attEmployeeFilter,
    attLateOnly,
    attKeyword,
    isAdmin,
    effectivePolicy,
  ]);

  const monthlySummaryRows = useMemo(() => {
    const allRows = computeMonthlyAttendanceSummary(
      attendanceLogs,
      attMonthFilter,
      effectivePolicy
    );
    const kw = attKeyword.trim().toLowerCase();
    return allRows.filter((row) => {
      if (isAdmin && attEmployeeFilter !== 'ALL' && row.employeeName !== attEmployeeFilter) {
        return false;
      }
      if (attLateOnly && row.lateCount === 0) return false;
      if (attUnclosedOnly && row.autoClosedCount === 0 && row.workingCount === 0) return false;
      if (!kw) return true;
      return `${row.employeeName} ${row.employeeId} ${row.role}`.toLowerCase().includes(kw);
    });
  }, [
    attendanceLogs,
    attMonthFilter,
    effectivePolicy,
    isAdmin,
    attEmployeeFilter,
    attLateOnly,
    attUnclosedOnly,
    attKeyword,
  ]);

  const handleSavePolicySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveAttendancePolicy) return;
    setActionError(null);
    setFeedback(null);
    setPolicySaving(true);
    try {
      const graceNum = Math.max(0, Math.min(120, Math.round(Number(policyGraceDraft) || 0)));
      await onSaveAttendancePolicy({
        shiftStart: policyStartDraft,
        graceMinutes: graceNum,
      });
      setPolicyEditing(false);
      setFeedback(
        `บันทึกกติกาเวลาเข้างานใหม่แล้ว (เริ่มงาน ${policyStartDraft} น. · ผ่อนผัน ${graceNum} นาที)`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'บันทึกกติกาเวลาเข้างานไม่สำเร็จ');
    } finally {
      setPolicySaving(false);
    }
  };

  const handleManualRefresh = async () => {
    if (!onRefreshData) return;
    setRefreshing(true);
    setActionError(null);
    try {
      await onRefreshData();
      setFeedback('อัปเดตข้อมูลพนักงานและประวัติเข้า-ออกงานล่าสุดจากเซิร์ฟเวอร์แล้ว');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ไม่สามารถรีเฟรชข้อมูลได้');
    } finally {
      setRefreshing(false);
    }
  };

  const toggleRoleOption = (targetRole: EmployeeRole) => {
    setRoles((prev) =>
      prev.includes(targetRole)
        ? prev.filter((r) => r !== targetRole)
        : [...prev, targetRole]
    );
  };

  const handleAddCustomRole = () => {
    const cleaned = customRoleInput.trim();
    if (cleaned.length < 2) {
      reportValidationError(
        'เพิ่มตำแหน่งงานใหม่',
        ['ชื่อตำแหน่งงาน (อย่างน้อย 2 ตัวอักษร)'],
        'กรุณาระบุชื่อตำแหน่งงานอย่างน้อย 2 ตัวอักษร'
      );
      return;
    }
    setRoles((prev) => (prev.includes(cleaned) ? prev : [...prev, cleaned]));
    setCustomRoleInput('');
  };

  const openCreateForm = () => {
    const initialDept = isDeptHeadTier ? actorDepartment || 'ฝ่ายอาคาร' : 'ฝ่ายอาคาร';
    const synced = syncAccessRoleSelection({ nextRole: 'Staff', department: initialDept });
    setEditingEmployee(null);
    setName('');
    setRoles(['ช่างเทคนิค']);
    setCustomRoleInput('');
    setDepartment(initialDept);
    setBranch('');
    setPhone('');
    setSpecialty('');
    setDutyStatus('พร้อมปฏิบัติงาน');
    setEmpShiftId(workShifts.find((s) => s.isDefault)?.id || workShifts[0]?.id || 'SHIFT-DAY');
    setEmpPasscode('');
    setShowPin(false);
    setAccessRole('Staff');
    setAccountActive(true);
    setPermissions(synced.permissions);
    setGranular(synced.granular);
    setActivePresetId(synced.matchedPresetId);
    setFormError('');
    setFormOpen(true);
  };

  const openEditForm = (emp: Employee) => {
    setEditingEmployee(emp);
    setName(emp.name);
    const existingRoles = getEmployeeRoles(emp);
    setRoles(existingRoles.length > 0 ? existingRoles : ['ช่างเทคนิค']);
    setCustomRoleInput('');
    setDepartment(emp.department);
    setBranch(emp.branch || '');
    setPhone(emp.phone);
    setSpecialty(emp.specialty);
    setDutyStatus(emp.status);
    setEmpShiftId(
      emp.shiftId || workShifts.find((s) => s.isDefault)?.id || workShifts[0]?.id || 'SHIFT-DAY'
    );
    setEmpPasscode('');
    setShowPin(false);
    const resolvedAccessRole: UserAccessRole =
      emp.accessRole === 'Admin' || emp.id === 'EMP-ADMIN'
        ? 'Admin'
        : emp.accessRole === 'Dept Head'
          ? 'Dept Head'
          : 'Staff';
    setAccessRole(resolvedAccessRole);
    setAccountActive(emp.accountActive !== false);
    setPermissions(
      resolvedAccessRole === 'Admin'
        ? [...ALL_APP_PERMISSIONS]
        : emp.permissions && emp.permissions.length > 0
          ? [...emp.permissions]
          : syncAccessRoleSelection({ nextRole: resolvedAccessRole, department: emp.department }).permissions
    );
    setGranular(normalizeGranularPermissions(emp.granular, resolvedAccessRole));
    setActivePresetId(null);
    setFormError('');
    setFormOpen(true);
  };

  const handleDepartmentInputChange = (nextDept: string) => {
    if (isDeptHeadTier) return;
    setDepartment(nextDept);
    // Auto-pull department defaults on BOTH add & edit (skip EMP-ADMIN to protect primary admin)
    const isPrimaryAdmin =
      editingEmployee?.id === 'EMP-ADMIN' || editingEmployee?.userId === 'USR-ADMIN';
    if (isPrimaryAdmin) return;
    const matched = departments.find(
      (d) => d.name.trim().toLowerCase() === nextDept.trim().toLowerCase()
    );
    if (matched) {
      const targetRole: UserAccessRole =
        matched.defaultAccessRole === 'Admin' && !canAssignAdminRole
          ? 'Dept Head'
          : matched.defaultAccessRole;
      setAccessRole(targetRole);
      setPermissions(
        targetRole === 'Admin'
          ? [...ALL_APP_PERMISSIONS]
          : Array.from(new Set<AppPermissionKey>([...matched.defaultPermissions, 'settings']))
      );
      setGranular(
        normalizeGranularPermissions(
          targetRole === 'Dept Head'
            ? { ...matched.defaultGranular, assignedJobsOnly: false }
            : matched.defaultGranular,
          targetRole
        )
      );
      setActivePresetId(null);
      if (matched.defaultShiftId) {
        setEmpShiftId(matched.defaultShiftId);
      }
    }
  };

  const handleAccessRoleChange = (nextRole: UserAccessRole) => {
    if (isDeptHeadTier) {
      reportRbacDenied(
        'เปลี่ยนระดับสิทธิ์พนักงาน',
        'DEPT_HEAD',
        'เฉพาะผู้จัดการอาคารหรือผู้ดูแลระบบเท่านั้น'
      );
      return;
    }
    if (nextRole === 'Admin' && !canAssignAdminRole) {
      const msg = 'ผู้จัดการอาคารไม่สามารถแต่งตั้งบัญชีระดับ Admin ได้';
      setFormError(msg);
      reportRbacDenied('แต่งตั้งระดับสิทธิ์ Admin', 'MANAGER', 'เฉพาะผู้ดูแลระบบสูงสุด (OWNER_ADMIN) เท่านั้น');
      return;
    }
    setFormError('');
    const synced = syncAccessRoleSelection({ nextRole, department });
    setAccessRole(synced.accessRole);
    setPermissions(synced.permissions);
    setGranular(synced.granular);
    setActivePresetId(synced.matchedPresetId);
  };

  const handleApplyPreset = (presetId: string) => {
    if (isDeptHeadTier) {
      reportRbacDenied(
        'เลือกชุดสิทธิ์สำเร็จรูป (Preset)',
        'DEPT_HEAD',
        'เฉพาะผู้จัดการอาคารหรือผู้ดูแลระบบเท่านั้น'
      );
      return;
    }
    const applied = applyGranularRolePreset(presetId);
    if (!applied) return;
    if (applied.accessRole === 'Admin' && !canAssignAdminRole) {
      setFormError('ผู้จัดการอาคารไม่สามารถเลือก Preset ระดับ Admin ได้');
      return;
    }
    setFormError('');
    setAccessRole(applied.accessRole);
    setPermissions(applied.permissions);
    setGranular(applied.granular);
    setActivePresetId(applied.presetId);
  };

  const togglePermissionKey = (key: AppPermissionKey) => {
    setActivePresetId(null);
    setPermissions((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFeedback(null);
    const pendingCustom = customRoleInput.trim();
    const finalRoles: EmployeeRole[] =
      pendingCustom.length >= 2 && !roles.includes(pendingCustom)
        ? [...roles, pendingCustom]
        : roles;
    const primaryRole: EmployeeRole = finalRoles[0] || 'ช่างเทคนิค';
    const trimmedName = name.trim();
    const trimmedDept = (isDeptHeadTier ? actorDepartment || department : department).trim();

    const check = validateEmployeeInput({
      name: trimmedName,
      role: primaryRole,
      roles: finalRoles,
      department: trimmedDept,
      phone,
    });
    if (!check.valid) {
      setFormError(check.error || 'กรุณากรอกข้อมูลพนักงานให้ครบถ้วน');
      return;
    }

    // Duplicate employee name pre-check so users get immediate clear reason
    const duplicateNameEmp = employees.find(
      (emp) =>
        emp.id !== editingEmployee?.id &&
        emp.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicateNameEmp) {
      setFormError(
        `มีรายชื่อพนักงาน "${duplicateNameEmp.name}" (${duplicateNameEmp.code}) อยู่ในระบบแล้ว กรุณาใช้ชื่ออื่นหรือแก้ไขรายการเดิม`
      );
      return;
    }

    // Preserve leading zeros (e.g. "0619") strictly as digit string
    const cleanedPin = normalizePinString(empPasscode);
    const createWithoutPin = !editingEmployee && !canSetPinDirectly;
    if (!editingEmployee && !createWithoutPin) {
      if (!isValidPinFormat(cleanedPin)) {
        setFormError('กรุณากำหนดรหัส PIN เข้าสู่ระบบเป็นตัวเลข 4–6 หลัก (เช่น 0619 หรือ 482916)');
        return;
      }
      if (isLocalPinDuplicate(cleanedPin)) {
        setFormError('รหัส PIN นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณากำหนดรหัส PIN อื่น');
        return;
      }
    } else if (editingEmployee && canSetPinDirectly && cleanedPin) {
      if (!isValidPinFormat(cleanedPin)) {
        setFormError('รหัส PIN ใหม่ต้องเป็นตัวเลข 4–6 หลักเท่านั้น (หรือเว้นว่างหากไม่เปลี่ยน)');
        return;
      }
      if (isLocalPinDuplicate(cleanedPin, editingEmployee.userId || editingEmployee.id)) {
        setFormError('รหัส PIN นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณากำหนดรหัส PIN อื่น');
        return;
      }
    }

    const effectiveAccessRole: UserAccessRole = isDeptHeadTier
      ? editingEmployee?.accessRole || 'Staff'
      : accessRole === 'Admin' && !canAssignAdminRole
        ? 'Dept Head'
        : accessRole;
    const finalPermissions =
      effectiveAccessRole === 'Admin'
        ? [...ALL_APP_PERMISSIONS]
        : Array.from(new Set<AppPermissionKey>([...permissions, 'settings']));

    setSubmitting(true);
    try {
      if (editingEmployee) {
        const msg = await onUpdateEmployee(editingEmployee.id, {
          name: trimmedName,
          role: primaryRole,
          roles: finalRoles,
          department: trimmedDept,
          branch: branch.trim() || undefined,
          phone: phone.trim(),
          specialty: specialty.trim() || 'งานซ่อมบำรุงทั่วไป',
          status: dutyStatus,
          shiftId: empShiftId || undefined,
          pin: canSetPinDirectly && cleanedPin ? cleanedPin : undefined,
          accessRole: effectiveAccessRole,
          active: accountActive,
          permissions: finalPermissions,
          granular: normalizeGranularPermissions(granular, effectiveAccessRole),
        });
        setFeedback(
          (typeof msg === 'string' && msg) ||
            `อัปเดตข้อมูลและสิทธิ์ของ "${trimmedName}" เรียบร้อยแล้ว`
        );
      } else {
        const msg = await onCreateEmployee({
          name: trimmedName,
          role: primaryRole,
          roles: finalRoles,
          department: trimmedDept,
          branch: branch.trim() || undefined,
          phone: phone.trim(),
          specialty: specialty.trim() || 'งานซ่อมบำรุงทั่วไป',
          status: dutyStatus,
          shiftId: empShiftId || undefined,
          pin: createWithoutPin ? undefined : cleanedPin,
          createWithoutPin,
          accessRole: effectiveAccessRole,
          active: accountActive,
          permissions: finalPermissions,
          granular: normalizeGranularPermissions(granular, effectiveAccessRole),
        });
        setFeedback(
          (typeof msg === 'string' && msg) ||
            `เพิ่มพนักงาน "${trimmedName}" พร้อมตั้งกะทำงานและซิงก์แผนก/สิทธิ์เรียบร้อยแล้ว`
        );
      }
      setFormOpen(false);
      setEditingEmployee(null);
      setEmpPasscode('');
      setCustomRoleInput('');
    } catch (err) {
      setFormError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'บันทึกข้อมูลพนักงานไม่สำเร็จ กรุณาตรวจสอบข้อมูลหรือการเชื่อมต่อเซิร์ฟเวอร์'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEmployeePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passTarget) return;
    if (!canSetPinDirectly) {
      setPassError('หัวหน้าแผนกไม่สามารถตั้งรหัส PIN โดยตรงได้ กรุณาส่งคำขอรีเซ็ต PIN ให้ผู้ดูแลระบบ');
      return;
    }
    setPassError('');
    const cleaned = normalizePinString(passDraft);
    if (!isValidPinFormat(cleaned)) {
      setPassError('รหัส PIN เข้าสู่ระบบต้องเป็นตัวเลข 4–6 หลักเท่านั้น (เช่น 0619 หรือ 482916)');
      return;
    }
    if (isLocalPinDuplicate(cleaned, passTarget.userId || passTarget.id)) {
      setPassError('รหัส PIN นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณากำหนดรหัส PIN อื่น');
      return;
    }

    setPassSaving(true);
    try {
      const msg = await onSetEmployeePasscode(passTarget.id, cleaned);
      setFeedback(
        (typeof msg === 'string' && msg) ||
          `อัปเดตรหัส PIN (4–6 หลัก) ของ "${passTarget.name}" เรียบร้อยแล้ว`
      );
      setPassTarget(null);
      setPassDraft('');
      setShowPassDraft(false);
    } catch (err) {
      setPassError(
        err instanceof Error && err.message.trim()
          ? err.message
          : 'บันทึกรหัส PIN พนักงานไม่สำเร็จ'
      );
    } finally {
      setPassSaving(false);
    }
  };

  const handleQuickToggleAccount = async (emp: Employee) => {
    setActionError(null);
    setFeedback(null);
    setTogglingId(emp.id);
    const nextActive = emp.accountActive === false;
    try {
      await onUpdateEmployee(emp.id, {
        active: nextActive,
        status: nextActive ? 'พร้อมปฏิบัติงาน' : 'ลางาน / พัก',
      });
      setFeedback(
        nextActive
          ? `เปิดสิทธิ์การเข้าใช้งานให้ "${emp.name}" เรียบร้อยแล้ว`
          : `ระงับสิทธิ์การเข้าใช้งานของ "${emp.name}" ทันทีแล้ว`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'เปลี่ยนสถานะบัญชีไม่สำเร็จ');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDeleteEmployee(deleteTarget.id);
      setFeedback(`ลบข้อมูลพนักงาน "${deleteTarget.name}" ออกจากระบบและซิงก์ Google Sheet แล้ว`);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'ลบข้อมูลพนักงานไม่สำเร็จ');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleQuickCheckIn = async () => {
    setAttBusy(true);
    setActionError(null);
    try {
      await onCheckIn();
      setFeedback('บันทึกเวลาเข้างาน (Check-in) และเปิดรอบการทำงานวันนี้เรียบร้อยแล้ว');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'บันทึกเวลาเข้างานไม่สำเร็จ');
    } finally {
      setAttBusy(false);
    }
  };

  const handleQuickCheckOut = async () => {
    setAttBusy(true);
    setActionError(null);
    try {
      await onCheckOut();
      setFeedback('บันทึกเวลาออกงาน (Check-out) และคำนวณชั่วโมงทำงานรวมเรียบร้อยแล้ว');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'บันทึกเวลาออกงานไม่สำเร็จ');
    } finally {
      setAttBusy(false);
    }
  };

  const openStaffRequestModal = (log: AttendanceLog) => {
    setReqTarget(log);
    const defaultTime = log.requestedLogoutAt
      ? toDateTimeLocalValue(log.requestedLogoutAt)
      : `${log.workDate || log.loginAt.slice(0, 10)}T17:30`;
    setReqLogoutLocal(defaultTime);
    setReqNote(log.requestedNote || '');
    setReqError('');
  };

  const handleSubmitStaffRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqTarget) return;
    setReqError('');
    const formattedLogout = fromDateTimeLocalValue(reqLogoutLocal);
    if (!formattedLogout) {
      setReqError('กรุณาเลือกวันและเวลาออกงานจริง');
      return;
    }
    if (reqNote.trim().length < 3) {
      setReqError('กรุณาระบุเหตุผล (เช่น ลืมกดออกงานหลังเลิกกะ)');
      return;
    }
    setReqSaving(true);
    try {
      await onRequestAttendanceAdjust(reqTarget.id, {
        requestedLogoutAt: formattedLogout,
        requestedNote: reqNote.trim(),
      });
      setFeedback(`ส่งคำขอแจ้งเวลาออกงานย้อนหลังสำหรับรอบ ${reqTarget.id} ให้ Admin ตรวจสอบแล้ว`);
      setReqTarget(null);
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'ส่งคำขอปรับเวลาไม่สำเร็จ');
    } finally {
      setReqSaving(false);
    }
  };

  const openAdminEditModal = (log: AttendanceLog) => {
    setEditAttTarget(log);
    setEditLoginLocal(toDateTimeLocalValue(log.loginAt));
    setEditLogoutLocal(
      toDateTimeLocalValue(log.logoutAt || log.requestedLogoutAt || `${log.workDate} 17:30:00`)
    );
    setEditAttStatus(log.status === 'WORKING' || log.status === 'AUTO_CLOSED' ? 'MANUAL_ADJUSTED' : log.status);
    setEditAttShiftId(
      log.shiftId || workShifts.find((s) => s.isDefault)?.id || workShifts[0]?.id || 'SHIFT-DAY'
    );
    setEditAttNote(log.note || '');
    setEditAttError('');
  };

  const handleSubmitAdminEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAttTarget) return;
    setEditAttError('');
    const loginAt = fromDateTimeLocalValue(editLoginLocal);
    const logoutAt =
      editAttStatus === 'COMPLETED' || editAttStatus === 'MANUAL_ADJUSTED'
        ? fromDateTimeLocalValue(editLogoutLocal)
        : '';
    if (!loginAt) {
      setEditAttError('กรุณาระบุเวลาเข้างาน');
      return;
    }
    if ((editAttStatus === 'COMPLETED' || editAttStatus === 'MANUAL_ADJUSTED') && !logoutAt) {
      setEditAttError('กรุณาระบุเวลาออกงานเมื่อปิดรอบหรือปรับเวลา');
      return;
    }
    setEditAttSaving(true);
    try {
      await onAdminUpdateAttendance(editAttTarget.id, {
        loginAt,
        logoutAt,
        status: editAttStatus,
        note: editAttNote.trim(),
        shiftId: editAttShiftId || undefined,
      });
      setFeedback(`ปรับปรุงเวลาทำงานรอบ ${editAttTarget.id} พร้อมคำนวณชั่วโมงปกติ/OT ใหม่เรียบร้อยแล้ว`);
      setEditAttTarget(null);
    } catch (err) {
      setEditAttError(err instanceof Error ? err.message : 'บันทึกการปรับเวลาไม่สำเร็จ');
    } finally {
      setEditAttSaving(false);
    }
  };

  const handleQuickApproveRequestedLogout = async (log: AttendanceLog) => {
    if (!log.requestedLogoutAt) return;
    setApprovingLogId(log.id);
    setActionError(null);
    setFeedback(null);
    try {
      await onAdminUpdateAttendance(log.id, {
        loginAt: log.loginAt,
        logoutAt: log.requestedLogoutAt,
        status: 'MANUAL_ADJUSTED',
        note: log.requestedNote
          ? `อนุมัติตามคำขอพนักงาน: ${log.requestedNote}`
          : 'อนุมัติเวลาออกงานย้อนหลังตามคำขอพนักงาน',
      });
      setFeedback(`อนุมัติเวลาออกงานรอบ ${log.id} (${log.employeeName}) เป็น ${log.requestedLogoutAt} เรียบร้อยแล้ว`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'อนุมัติคำขอปรับเวลาไม่สำเร็จ');
    } finally {
      setApprovingLogId(null);
    }
  };

  const handleExportEmployeesCsv = () => {
    triggerUtf8CsvDownload(
      `employees-roster-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'รหัสพนักงาน',
        'ชื่อ-นามสกุล',
        'ตำแหน่ง',
        'แผนก',
        'เบอร์โทร',
        'ความเชี่ยวชาญ',
        'สถานะปฏิบัติงาน',
        'ระดับสิทธิ์',
        'สถานะบัญชี',
        'งานกำลังทำ',
        'งานเสร็จสิ้น',
        'คะแนนลูกค้าเฉลี่ย',
      ],
      filteredEmployees.map((emp) => {
        const load = workloadMap[emp.id] || { active: 0, done: 0, total: 0 };
        const rating = ratingByEmpId[emp.id];
        return [
          emp.code,
          emp.name,
          formatEmployeeRoles(emp),
          emp.department,
          emp.phone,
          emp.specialty,
          emp.status,
          emp.accessRole || 'Staff',
          emp.accountActive === false ? 'ระงับสิทธิ์' : 'เปิดใช้งาน',
          load.active,
          load.done,
          rating ? `${rating.avg} (${rating.count})` : '-',
        ];
      })
    );
  };

  const handleExportAttendanceCsv = () => {
    if (attViewMode === 'monthly') {
      triggerUtf8CsvDownload(
        `attendance-monthly-${attMonthFilter}.csv`,
        [
          'เดือน',
          'รหัสพนักงาน',
          'ชื่อพนักงาน',
          'ตำแหน่ง',
          'วันเข้างาน',
          'จำนวนรอบทั้งหมด',
          'รอบคำนวณสมบูรณ์',
          'ชั่วโมงปกติ (Regular)',
          'ชั่วโมง OT',
          'ชั่วโมงทำงานรวม',
          'ตรงเวลา (ครั้ง)',
          'มาสาย (ครั้ง)',
          'รวมนาทีมาสาย',
          'ปิดรอบอัตโนมัติ (รอตรวจ)',
        ],
        monthlySummaryRows.map((row) => [
          attMonthFilter,
          row.employeeId,
          row.employeeName,
          row.role,
          row.workDays,
          row.totalShifts,
          row.completedShiftsCount,
          formatDecimalHoursThai(row.totalRegularMinutes),
          formatDecimalHoursThai(row.totalOtMinutes),
          formatDecimalHoursThai(row.completedMinutes),
          row.onTimeCount,
          row.lateCount,
          row.totalLateMinutes,
          row.autoClosedCount,
        ])
      );
      return;
    }
    triggerUtf8CsvDownload(
      `attendance-daily-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Log_ID',
        'วันที่',
        'รหัสพนักงาน',
        'ชื่อพนักงาน',
        'ตำแหน่ง',
        'กะทำงาน',
        'กะข้ามคืน',
        'เวลาเข้างาน',
        'เวลาออกงาน',
        'สถานะตรงเวลา',
        'นาทีมาสาย',
        'สถานะรอบ',
        'ชั่วโมงปกติ',
        'ชั่วโมง OT',
        'ระยะเวลาทำงานรวม',
        'หมายเหตุ',
        'ผู้ปรับเวลา',
      ],
      filteredAttendance.map((log) => {
        const bd = getLogShiftBreakdown(log);
        return [
          log.id,
          log.workDate,
          log.employeeId,
          log.employeeName,
          log.role,
          bd.shiftName,
          bd.isOvernight ? 'TRUE' : 'FALSE',
          log.loginAt,
          log.logoutAt || '',
          bd.punctuality === 'LATE' ? 'มาสาย' : 'ตรงเวลา',
          bd.lateMinutes,
          log.status,
          formatWorkDurationThai(bd.regularMinutes),
          bd.otMinutes > 0 ? formatWorkDurationThai(bd.otMinutes) : '0 นาที',
          log.workDuration || formatWorkDurationThai(log.workMinutes),
          log.note || '',
          log.adjustedBy || '',
        ];
      })
    );
  };

  const statusColorClass = (status: EmployeeDutyStatus) => {
    if (status === 'พร้อมปฏิบัติงาน') return 'text-emerald-700';
    if (status === 'กำลังออกหน้างาน') return 'text-amber-700';
    return 'text-slate-500';
  };

  return (
    <div className="space-y-5">
      {/* Top Section Switcher: Roster vs Attendance Logs */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex rounded-2xl border border-slate-200 bg-white p-1 shadow-2xs"
          role="tablist"
          aria-label="หมวดหมู่ระบบพนักงาน"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'roster'}
            data-testid="employees-tab-roster"
            onClick={() => setActiveTab('roster')}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition whitespace-nowrap sm:text-sm ${
              activeTab === 'roster'
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Users className="h-4 w-4" />
            รายชื่อพนักงาน ({employees.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'shift_roster'}
            data-testid="employees-tab-shift-roster"
            onClick={() => setActiveTab('shift_roster')}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition whitespace-nowrap sm:text-sm cursor-pointer ${
              activeTab === 'shift_roster'
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Calendar className="h-4 w-4" />
            ตารางกะรายเดือน
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'attendance'}
            data-testid="employees-tab-attendance"
            onClick={() => setActiveTab('attendance')}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition whitespace-nowrap sm:text-sm cursor-pointer ${
              activeTab === 'attendance'
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Clock className="h-4 w-4" />
            ประวัติเข้า-ออกงาน
            {myActiveShift && (
              <span
                className="h-2 w-2 rounded-full bg-emerald-400"
                title="กำลังปฏิบัติงานอยู่"
              />
            )}
            {attentionCount > 0 && (
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                  activeTab === 'attendance'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {attentionCount}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'performance'}
            data-testid="employees-tab-performance"
            onClick={() => setActiveTab('performance')}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition whitespace-nowrap sm:text-sm cursor-pointer ${
              activeTab === 'performance'
                ? 'bg-[#0B3D91] text-white'
                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Award className="h-4 w-4" />
            ผลงาน &amp; KPI ช่าง
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRefreshData && (
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              รีเฟรชล่าสุด
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="ปิดข้อความแจ้งเตือน"
            className="text-emerald-700 hover:text-emerald-950"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-800"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="ปิดข้อความแจ้งเตือนข้อผิดพลาด"
            className="text-red-700 hover:text-red-950"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {activeTab === 'roster' ? (
        <>
          {/* KPI Summary Cards */}
          <section aria-label="สรุปสถานะพนักงาน" className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">พนักงานทั้งหมด</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums" data-testid="emp-total">
                {counts.total}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">พร้อมปฏิบัติงาน</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                {counts.ready}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">กำลังออกหน้างาน</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-amber-700 tabular-nums">
                {counts.field}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">กำลังเข้างานวันนี้</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-[#0B3D91] tabular-nums">
                {attCounts.working}
              </p>
            </div>
          </section>

          {/* Roster Toolbar */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <Users className="h-5 w-5 text-[#1565C0]" />
                  ระบบจัดการพนักงานและสิทธิ์ผู้ใช้งาน (รวมศูนย์ในหน้าเดียว)
                </h2>
                <p className="text-xs text-slate-500">
                  กรอกเพิ่มพนักงานครั้งเดียวจบ ทั้งข้อมูลทีมช่าง รหัส PIN (4–6 หลัก) และสิทธิ์เมนู ซิงก์ตรงลงแผ่นงานเดียว (Employees) บน Google Sheet
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportEmployeesCsv}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="h-4 w-4 text-[#1565C0]" />
                  ส่งออก CSV
                </button>
                {canCreateOrEditEmployees && (
                  <button
                    type="button"
                    onClick={openCreateForm}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" />
                    เพิ่มพนักงานใหม่
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="ค้นหาชื่อ รหัสพนักงาน ตำแหน่ง แผนก หรือทักษะ..."
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 pl-10 pr-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
                />
              </div>

              <select
                aria-label="กรองตามแผนกพนักงาน"
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-[#1565C0] focus:outline-none"
              >
                <option value="ALL">ทุกแผนก ({uniqueDepartments.length})</option>
                {uniqueDepartments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>

              {uniqueBranches.length > 0 && (
                <select
                  aria-label="กรองตามสาขา"
                  value={branchFilter}
                  onChange={(e) => setBranchFilter(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-[#1565C0] focus:outline-none"
                >
                  <option value="ALL">ทุกสาขา ({uniqueBranches.length})</option>
                  {uniqueBranches.map((br) => (
                    <option key={br} value={br}>
                      สาขา: {br}
                    </option>
                  ))}
                </select>
              )}

              <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="กรองสถานะพนักงาน">
                {(['ALL', ...DUTY_STATUSES] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    role="tab"
                    aria-selected={statusFilter === st}
                    onClick={() => setStatusFilter(st)}
                    className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-semibold transition whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'ALL' ? 'ทั้งหมด' : st}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Set/Update Individual Employee 4-6 Digit Login PIN Modal Panel (Owner/Manager only) */}
          {canSetPinDirectly && passTarget && (
            <section className="rounded-2xl border border-[#1565C0]/30 bg-blue-50/40 p-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <KeyRound className="h-4 w-4 text-[#0B3D91]" />
                    เปลี่ยนรหัส PIN (4–6 หลัก)เข้าสู่ระบบ: {passTarget.name} ({passTarget.code})
                  </h3>
                  <p className="text-xs text-slate-600">
                    ใช้รหัส PIN (4–6 หลัก)นี้สำหรับเข้าสู่ระบบแอปและลงเวลาเข้า-ออกงานอัตโนมัติ (เข้ารหัส Hash บนเซิร์ฟเวอร์)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPassTarget(null);
                    setShowPassDraft(false);
                  }}
                  aria-label="ปิดหน้าต่างเปลี่ยนรหัส PIN"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveEmployeePasscode} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="ind-emp-passcode" className="block text-xs font-semibold text-slate-700">
                    รหัส PIN (4–6 หลัก)ใหม่ (ตัวเลขเท่านั้น เช่น 1234)
                  </label>
                  <div className="relative mt-1">
                    <input
                      id="ind-emp-passcode"
                      data-testid="emp-individual-passcode-input"
                      type={showPassDraft ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={6}
                      value={passDraft}
                      onChange={(e) => setPassDraft(normalizePinString(e.target.value))}
                      placeholder="กรอกตัวเลข 4–6 หลัก (เช่น 0619)"
                      className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 pr-10 font-mono text-sm tracking-[0.25em] text-slate-900 placeholder:font-sans placeholder:tracking-normal focus:border-[#1565C0] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassDraft((v) => !v)}
                      aria-label={showPassDraft ? 'ซ่อนรหัส PIN' : 'แสดงรหัส PIN'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      {showPassDraft ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={passSaving}
                    data-testid="emp-individual-passcode-save"
                    className="min-h-[42px] rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap"
                  >
                    {passSaving ? 'กำลังบันทึก...' : 'บันทึกรหัส PIN ใหม่'}
                  </button>
                </div>
              </form>
              {passError && (
                <p role="alert" className="mt-2 text-xs font-medium text-red-700">
                  {passError}
                </p>
              )}
            </section>
          )}

          {/* Create / Edit Employee Form Panel */}
          {canCreateOrEditEmployees && formOpen && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-bold text-slate-900">
                  {editingEmployee ? `แก้ไขข้อมูล: ${editingEmployee.name}` : 'เพิ่มพนักงานใหม่'}
                </h3>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  aria-label="ปิดแบบฟอร์ม"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="emp-name" className="block text-xs font-semibold text-slate-700">
                      ชื่อ-นามสกุล / ชื่อเล่นช่าง *
                    </label>
                    <input
                      id="emp-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="เช่น ช่างสมชาย / เจ้าหน้าที่อาคาร"
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="emp-custom-role" className="block text-xs font-semibold text-slate-700">
                        ตำแหน่ง / บทบาท * (เลือกหรือเพิ่มได้มากกว่า 1 ตำแหน่ง)
                      </label>
                      <span className="text-[11px] font-semibold text-[#0B3D91] tabular-nums">
                        เลือกแล้ว {roles.length} ตำแหน่ง
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-2">
                      {Array.from(new Set([...ROLES, ...roles])).map((r) => {
                        const selected = roles.includes(r);
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() => toggleRoleOption(r)}
                            aria-pressed={selected}
                            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                              selected
                                ? 'border-[#0B3D91] bg-[#0B3D91] text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {selected && <CheckCircle2 className="h-3.5 w-3.5" />}
                            <span>{r}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                      <input
                        id="emp-custom-role"
                        type="text"
                        value={customRoleInput}
                        onChange={(e) => setCustomRoleInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomRole();
                          }
                        }}
                        placeholder="พิมพ์เพิ่มตำแหน่ง/บทบาทอื่น เช่น ผู้จัดการ, ช่างแอร์, จัดซื้อ"
                        className="min-h-[40px] flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomRole}
                        disabled={customRoleInput.trim().length < 2}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        เพิ่มตำแหน่ง
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="emp-dept" className="block text-xs font-semibold text-slate-700">
                      แผนก / ทีมสังกัด * (ซิงก์ Settings อัตโนมัติ)
                    </label>
                    <input
                      id="emp-dept"
                      type="text"
                      list="synced-departments-datalist"
                      value={department}
                      onChange={(e) => handleDepartmentInputChange(e.target.value)}
                      placeholder="เลือกหรือพิมพ์ชื่อแผนกใหม่ (เช่น ฝ่ายอาคาร)"
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none"
                    />
                    <datalist id="synced-departments-datalist">
                      {uniqueDepartments.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                    <p className="mt-1 text-[10px] text-slate-500">
                      เปลี่ยนแผนกเพื่อดึงสิทธิ์/กะเริ่มต้นอัตโนมัติ (ยกเว้น EMP-ADMIN)
                    </p>
                  </div>

                  <div>
                    <label htmlFor="emp-branch" className="block text-xs font-semibold text-slate-700">
                      สาขา / ไซต์งาน (ไม่บังคับ)
                    </label>
                    <input
                      id="emp-branch"
                      type="text"
                      list="synced-branches-datalist"
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      placeholder="เช่น สำนักงานใหญ่ / สาขาบางนา"
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none"
                    />
                    <datalist id="synced-branches-datalist">
                      {uniqueBranches.map((br) => (
                        <option key={br} value={br} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label htmlFor="emp-shift" className="block text-xs font-semibold text-slate-700">
                      กะทำงานประจำ (Work Shift &amp; OT)
                    </label>
                    <select
                      id="emp-shift"
                      value={empShiftId}
                      onChange={(e) => setEmpShiftId(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
                    >
                      {workShifts.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.startTime}–{s.endTime}{s.isOvernight ? ' · ข้ามคืน' : ''})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="emp-phone" className="block text-xs font-semibold text-slate-700">
                      เบอร์โทรศัพท์ติดต่อ (ไม่บังคับ)
                    </label>
                    <input
                      id="emp-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="เช่น 089-111-2233"
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm text-slate-900 placeholder:font-sans focus:border-[#1565C0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="emp-specialty" className="block text-xs font-semibold text-slate-700">
                      ความเชี่ยวชาญเฉพาะทาง
                    </label>
                    <input
                      id="emp-specialty"
                      type="text"
                      value={specialty}
                      onChange={(e) => setSpecialty(e.target.value)}
                      placeholder="เช่น HVAC, ไฟฟ้า, โครงสร้าง"
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="emp-status" className="block text-xs font-semibold text-slate-700">
                      สถานะปฏิบัติงาน
                    </label>
                    <select
                      id="emp-status"
                      value={dutyStatus}
                      onChange={(e) => setDutyStatus(e.target.value as EmployeeDutyStatus)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none"
                    >
                      {DUTY_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Unified Login PIN & Access Permissions Block (Single-Step Onboarding) */}
                <div className="space-y-4 rounded-xl border border-blue-200/80 bg-blue-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-200/60 pb-2.5">
                    <div className="flex items-center gap-2">
                      <Shield className="h-4 w-4 text-[#0B3D91]" />
                      <h4 className="text-xs font-bold text-slate-900 sm:text-sm">
                        บัญชีเข้าสู่ระบบและสิทธิ์เมนู (กรอกครั้งเดียวจบ ไม่ต้องไปเพิ่มซ้ำอีก)
                      </h4>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                    <div>
                      <label htmlFor="emp-passcode-field" className="block text-xs font-semibold text-slate-700">
                        {!canSetPinDirectly
                          ? 'รหัส PIN เข้าสู่ระบบ (จำกัดสิทธิ์หัวหน้าแผนก)'
                          : editingEmployee
                            ? 'เปลี่ยนรหัส PIN (4–6 หลัก) (เว้นว่างหากไม่เปลี่ยน)'
                            : 'รหัส PIN (4–6 หลัก)สำหรับเข้าสู่ระบบ *'}
                      </label>
                      {!canSetPinDirectly ? (
                        <div className="mt-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                          หัวหน้าแผนกไม่สามารถตั้งรหัส PIN ให้พนักงานโดยตรงได้ — หลังบันทึกให้ส่งคำขอรีเซ็ต PIN ให้ผู้ดูแลระบบในหน้าตั้งค่า RBAC
                        </div>
                      ) : (
                        <>
                          <div className="relative mt-1">
                            <input
                              id="emp-passcode-field"
                              type={showPin ? 'text' : 'password'}
                              inputMode="numeric"
                              maxLength={6}
                              value={empPasscode}
                              onChange={(e) => {
                                setFormError('');
                                setEmpPasscode(normalizePinString(e.target.value));
                              }}
                              placeholder="ตัวเลข 4–6 หลัก เช่น 0619 หรือ 482916"
                              autoComplete="new-password"
                              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 pr-10 font-mono text-sm tracking-[0.25em] text-slate-900 placeholder:font-sans placeholder:tracking-normal focus:border-[#1565C0] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPin((v) => !v)}
                              aria-label={showPin ? 'ซ่อนรหัส PIN' : 'แสดงรหัส PIN'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                              {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                          <p className="mt-1 text-[10px] text-slate-500">
                            รองรับเลข 0 นำหน้า (เช่น 0619) · เก็บเป็น Hash เท่านั้น ไม่แสดง PIN สด
                          </p>
                        </>
                      )}
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-slate-700">ระดับสิทธิ์บัญชี (3 ระดับ)</span>
                      <div className="mt-1 grid grid-cols-3 gap-1">
                        {(['Staff', 'Dept Head', 'Admin'] as const).map((r) => {
                          const disabled =
                            isDeptHeadTier || (r === 'Admin' && !canAssignAdminRole);
                          return (
                            <button
                              key={r}
                              type="button"
                              disabled={disabled}
                              onClick={() => handleAccessRoleChange(r)}
                              title={
                                disabled
                                  ? 'สิทธิ์ปัจจุบันไม่สามารถเลือกบทบาทนี้ได้ตามหลัก Least Privilege'
                                  : undefined
                              }
                              className={`min-h-[42px] rounded-xl border px-1.5 text-[11px] font-bold transition ${
                                disabled
                                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 opacity-60'
                                  : accessRole === r
                                    ? 'cursor-pointer border-[#0B3D91] bg-[#0B3D91] text-white'
                                    : 'cursor-pointer border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {r === 'Admin' ? 'Admin' : r === 'Dept Head' ? 'Dept Head' : 'Staff'}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-slate-700">สถานะการล็อกอิน</span>
                      <div className="mt-1 grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setAccountActive(true)}
                          className={`min-h-[42px] rounded-xl border text-xs font-bold transition ${
                            accountActive
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          เปิดใช้งาน
                        </button>
                        <button
                          type="button"
                          onClick={() => setAccountActive(false)}
                          className={`min-h-[42px] rounded-xl border text-xs font-bold transition ${
                            !accountActive
                              ? 'border-red-600 bg-red-600 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          ระงับสิทธิ์
                        </button>
                      </div>
                    </div>
                  </div>

                  {accessRole === 'Admin' ? (
                    <p className="rounded-lg bg-white/80 px-3 py-2 text-xs font-medium text-[#0B3D91]">
                      บัญชีระดับ <strong>Admin</strong> สามารถเข้าถึงได้ทุกเมนูและจัดการพนักงาน/คลัง/คลาวด์ได้ทั้งหมดโดยอัตโนมัติ
                    </p>
                  ) : (
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-700">
                          สิทธิ์การเข้าถึงเมนู ({permissions.length}/{PERMISSION_OPTIONS.length} เมนู)
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setPermissions([...ALL_APP_PERMISSIONS])}
                            className="text-[11px] font-semibold text-[#0B3D91] hover:underline"
                          >
                            เลือกทั้งหมด
                          </button>
                          <button
                            type="button"
                            onClick={() => setPermissions(['home', 'staff', 'form', 'portal'])}
                            className="text-[11px] font-semibold text-slate-600 hover:underline"
                          >
                            ค่าเริ่มต้นช่าง
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {PERMISSION_OPTIONS.map((opt) => {
                          const checked = permissions.includes(opt.key);
                          return (
                            <label
                              key={opt.key}
                              className={`flex min-h-[38px] cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                                checked
                                  ? 'border-[#0B3D91] bg-white text-[#0B3D91]'
                                  : 'border-slate-200 bg-white/60 text-slate-600 hover:bg-white'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePermissionKey(opt.key)}
                                className="h-4 w-4 rounded border-slate-300 text-[#0B3D91] focus:ring-[#1565C0]"
                              />
                              <span className="truncate">{opt.label}</span>
                            </label>
                          );
                        })}
                      </div>

                      {/* Granular RBAC Checkboxes & Presets */}
                      <div className="mt-3 pt-3 border-t border-slate-200/80 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-700">
                            สิทธิ์เชิงลึก &amp; โมดูลเสริม (Granular RBAC)
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {GRANULAR_ROLE_PRESETS.filter((p) => p.accessRole !== 'Admin').map((preset) => {
                              const isSelectedPreset = activePresetId === preset.id;
                              return (
                                <button
                                  key={preset.id}
                                  type="button"
                                  disabled={isDeptHeadTier}
                                  data-testid={`role-preset-${preset.id}`}
                                  onClick={() => handleApplyPreset(preset.id)}
                                  className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition ${
                                    isDeptHeadTier
                                      ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                                      : isSelectedPreset
                                        ? 'cursor-pointer border-[#0B3D91] bg-[#0B3D91] text-white'
                                        : 'cursor-pointer border-blue-200 bg-white text-[#0B3D91] hover:bg-blue-50'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {([
                            ['assignedJobsOnly', 'เห็นเฉพาะงานที่ได้รับมอบหมาย / งานรอรับ'],
                            ['canEditPrices', 'แก้ไขราคาอะไหล่และใบเสนอราคาได้'],
                            ['canApprovePR', 'อนุมัติใบขอซื้อ (PR) / ออกใบสั่งซื้อ (PO)'],
                            ['canViewFinancials', 'เข้าถึงใบแจ้งหนี้ การเงิน และตรวจสลิป'],
                            ['canDeleteRecords', 'ลบเอกสารและรายการข้อมูลสำคัญได้'],
                            ['canViewAuditLogs', 'ดูประวัติตรวจสอบระบบ (Audit Logs)'],
                            ['canUseEngHelper', 'ใช้โมดูลวิเคราะห์ปัญหาหน้างาน (EngHelper)'],
                            ['canUseObd2', 'ใช้โมดูลสแกนรหัสปัญหา OBD2'],
                          ] as const).map(([gKey, gLabel]) => (
                            <label
                              key={gKey}
                              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(granular[gKey])}
                                onChange={(e) => {
                                  setActivePresetId(null);
                                  setGranular((prev) => ({ ...prev, [gKey]: e.target.checked }));
                                }}
                                className="h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
                              />
                              <span>{gLabel}</span>
                            </label>
                          ))}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          หมายเหตุ: โมดูลเสริมจะเปิดใช้งานได้เมื่อทั้งแพ็กเกจองค์กร ({(branding?.packageTier || 'enterprise').toUpperCase()}) และสิทธิ์ของบัญชีนี้เปิดอนุญาตพร้อมกัน · การเปลี่ยนสิทธิ์ทุกครั้งจะถูกบันทึกใน Audit Logs
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {formError && (
                  <p
                    ref={formErrorRef}
                    role="alert"
                    data-testid="employee-form-error"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                    <span>{formError}</span>
                  </p>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[42px] rounded-xl bg-[#0B3D91] px-5 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
                  >
                    {submitting
                      ? 'กำลังบันทึก...'
                      : editingEmployee
                        ? 'บันทึกการแก้ไข'
                        : 'บันทึกพนักงานใหม่'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Employee Cards Grid */}
          {filteredEmployees.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              ไม่พบรายชื่อพนักงานที่ตรงกับเงื่อนไขการค้นหา
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filteredEmployees.map((emp) => {
                const isActiveUser = emp.id === activeEmployeeId;
                const load = workloadMap[emp.id] || { active: 0, done: 0, total: 0 };
                const liveShift =
                  workingByEmpKey.get(emp.id.trim().toLowerCase()) ||
                  workingByEmpKey.get(emp.name.trim().toLowerCase());

                return (
                  <article
                    key={emp.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-bold text-slate-800 tabular-nums">
                              {emp.code}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-[#0B3D91]">{formatEmployeeRoles(emp)}</span>
                            {isActiveUser && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  ผู้ใช้งานปัจจุบัน
                                </span>
                              </>
                            )}
                          </div>
                          <h3 className="mt-1 text-base font-bold text-slate-900">{emp.name}</h3>
                        </div>

                        <div className="flex flex-col items-end gap-1">
                          <span className={`text-xs font-bold whitespace-nowrap ${statusColorClass(emp.status)}`}>
                            ● {emp.status}
                          </span>
                          {liveShift && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-800">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              เข้างาน {liveShift.loginAt.slice(11, 16)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 space-y-1 text-xs text-slate-600">
                        <p className="flex flex-wrap items-center gap-1.5">
                          <span>
                            แผนก: <strong className="font-semibold text-slate-800">{emp.department}</strong>
                            {emp.branch ? ` · สาขา: ${emp.branch}` : ''}
                            {emp.specialty ? ` · ทักษะ: ${emp.specialty}` : ''}
                          </span>
                          {(() => {
                            const empShift =
                              (emp.shiftId && shiftById.get(emp.shiftId)) ||
                              workShifts.find((s) => s.isDefault);
                            if (!empShift) return null;
                            return (
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                                  empShift.isOvernight
                                    ? 'border border-indigo-200 bg-indigo-50 text-indigo-800'
                                    : 'border border-blue-200 bg-[#F4F7FB] text-[#0B3D91]'
                                }`}
                              >
                                {empShift.isOvernight && <Moon className="h-3 w-3" />}
                                {empShift.name} ({empShift.startTime}–{empShift.endTime})
                              </span>
                            );
                          })()}
                        </p>
                        <div className="flex flex-wrap items-center gap-2.5">
                          {emp.phone && (
                            <a
                              href={`tel:${emp.phone.replace(/[^0-9+]/g, '')}`}
                              className="flex items-center gap-1.5 font-mono tabular-nums text-[#0B3D91] hover:underline"
                            >
                              <Phone className="h-3.5 w-3.5 text-[#1565C0]" />
                              {emp.phone}
                            </a>
                          )}
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                              emp.accessRole === 'Admin'
                                ? 'bg-[#0B3D91] text-white'
                                : emp.accessRole === 'Dept Head'
                                  ? 'border border-indigo-200 bg-indigo-50 text-indigo-800'
                                  : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {emp.accessRole === 'Admin'
                              ? 'Admin'
                              : emp.accessRole === 'Dept Head'
                                ? 'Dept Head'
                                : 'Staff'}
                          </span>
                          {(() => {
                            const pinMeta = getUserPinStatusSummary({
                              userId: emp.userId || emp.id,
                              hasPin: Boolean(emp.hasPasscode || emp.hasLoginPin),
                              active: emp.accountActive !== false,
                            });
                            return (
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                  pinMeta.kind === 'LOCKED'
                                    ? 'text-red-700'
                                    : pinMeta.kind === 'TEMPORARY'
                                      ? 'text-amber-700'
                                      : pinMeta.kind === 'SET'
                                        ? 'text-emerald-700'
                                        : 'text-slate-500'
                                }`}
                              >
                                <ShieldCheck className="h-3.5 w-3.5" />
                                {pinMeta.label}
                              </span>
                            );
                          })()}
                        </div>
                        {emp.accessRole === 'Admin' ? (
                          <p className="text-[11px] text-[#0B3D91]">
                            สิทธิ์เมนู: เข้าถึงได้ครบทุกเมนู (ผู้ดูแลระบบ)
                          </p>
                        ) : emp.permissions && emp.permissions.length > 0 ? (
                          <p className="truncate text-[11px] text-slate-500">
                            สิทธิ์เมนู ({emp.permissions.length}):{' '}
                            {emp.permissions
                              .map((k) => permissionLabelMap.get(k) || k)
                              .join(', ')}
                          </p>
                        ) : null}
                      </div>

                      {/* Workload Stats Strip + Customer Rating + Inspect Profile Button */}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
                          <span>
                            กำลังทำ:{' '}
                            <strong className="font-mono text-amber-700 tabular-nums">{load.active}</strong>
                          </span>
                          <span>
                            เสร็จสิ้น:{' '}
                            <strong className="font-mono text-emerald-700 tabular-nums">{load.done}</strong>
                          </span>
                          <span>
                            รวม:{' '}
                            <strong className="font-mono text-slate-900 tabular-nums">{load.total} งาน</strong>
                          </span>
                          {ratingByEmpId[emp.id] && (
                            <span className="inline-flex items-center gap-1 font-mono font-bold text-amber-700 tabular-nums">
                              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                              {ratingByEmpId[emp.id].avg.toFixed(1)}
                              <span className="font-normal text-slate-400">({ratingByEmpId[emp.id].count})</span>
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setInspectEmployee(emp)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-[#0B3D91] hover:bg-blue-50 whitespace-nowrap"
                        >
                          <Briefcase className="h-3 w-3" />
                          ดูงาน &amp; โปรไฟล์
                        </button>
                      </div>
                    </div>

                    {/* Employee Controls (Least Privilege Scoped) */}
                    {canCreateOrEditEmployees &&
                      canActorManageUserProfile(actorSubject, {
                        id: emp.userId || emp.id,
                        name: emp.name,
                        accessRole: emp.accessRole,
                        department: emp.department,
                      }) &&
                      !(
                        isManagerTier &&
                        isProtectedHighRoleTarget({
                          id: emp.userId || emp.id,
                          name: emp.name,
                          accessRole: emp.accessRole,
                        })
                      ) && (
                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                        <select
                          aria-label={`เปลี่ยนสถานะของ ${emp.name}`}
                          value={emp.status}
                          onChange={async (e) => {
                            setActionError(null);
                            try {
                              await onUpdateEmployee(emp.id, { status: e.target.value as EmployeeDutyStatus });
                            } catch (err) {
                              setActionError(err instanceof Error ? err.message : 'เปลี่ยนสถานะพนักงานไม่สำเร็จ');
                            }
                          }}
                          className="min-h-[38px] flex-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:border-[#1565C0] focus:outline-none"
                        >
                          {DUTY_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>

                        {!isActiveUser && (
                          <button
                            type="button"
                            onClick={async () => {
                              setActionError(null);
                              try {
                                await onSetActiveEmployee(emp.id);
                              } catch (err) {
                                setActionError(err instanceof Error ? err.message : 'สลับผู้ใช้งานไม่สำเร็จ');
                              }
                            }}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                          >
                            <UserCheck className="h-3.5 w-3.5 text-[#1565C0]" />
                            ใช้งานบัญชีนี้
                          </button>
                        )}

                        {!(currentUser && emp.userId === currentUser.id) && (
                          <button
                            type="button"
                            disabled={togglingId === emp.id}
                            onClick={() => void handleQuickToggleAccount(emp)}
                            className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap disabled:opacity-60 ${
                              emp.accountActive === false
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                            }`}
                          >
                            {emp.accountActive === false ? (
                              <>
                                <UserCheck className="h-3.5 w-3.5" />
                                เปิดสิทธิ์
                              </>
                            ) : (
                              <>
                                <UserX className="h-3.5 w-3.5" />
                                ระงับสิทธิ์
                              </>
                            )}
                          </button>
                        )}

                        {canSetPinDirectly && (
                          <button
                            type="button"
                            onClick={() => {
                              setPassTarget(emp);
                              setPassDraft('');
                              setShowPassDraft(false);
                              setPassError('');
                            }}
                            aria-label={`เปลี่ยนรหัส PIN ${emp.name}`}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B3D91] hover:bg-blue-50 whitespace-nowrap"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            {emp.hasPasscode ? 'เปลี่ยน PIN' : 'ตั้ง PIN'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openEditForm(emp)}
                          aria-label={`แก้ไข ${emp.name}`}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          แก้ไข & สิทธิ์
                        </button>

                        {employees.length > 1 && !(currentUser && emp.userId === currentUser.id) && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(emp)}
                            aria-label={`ลบ ${emp.name}`}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            ลบ
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : activeTab === 'shift_roster' ? (
        <ShiftRosterView
          authToken={authToken}
          employees={employees}
          departments={departments}
          workShifts={workShifts}
          currentUserId={currentUser?.id}
          currentUserRole={currentUser?.accessRole || (isAdmin ? 'Admin' : 'Staff')}
          currentUserDepartment={activeEmployeeRecord?.department || ''}
          currentUserName={currentUser?.name || ''}
          branding={branding}
        />
      ) : activeTab === 'performance' ? (
        <EmployeePerformancePanel
          employees={employees}
          repairs={repairs}
          attendanceLogs={attendanceLogs}
          attendancePolicy={effectivePolicy}
          onInspectEmployee={(emp) => setInspectEmployee(emp)}
        />
      ) : (
        /* ==================== TAB 2: ATTENDANCE LOGS ==================== */
        <div className="space-y-5">
          {/* Active Shift Card for Logged-in User */}
          <section
            aria-label="สถานะรอบการทำงานปัจจุบัน"
            className={`rounded-2xl border p-5 ${
              myActiveShift
                ? 'border-emerald-200 bg-emerald-50/60'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                      myActiveShift
                        ? 'border-emerald-300 bg-white text-emerald-800'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        myActiveShift ? 'animate-pulse bg-emerald-500' : 'bg-slate-400'
                      }`}
                    />
                    {myActiveShift ? 'กำลังทำงาน (Check-in แล้ว)' : 'ยังไม่เปิดรอบการทำงาน'}
                  </span>
                  {myActiveShift && (
                    <span className="font-mono text-xs font-bold text-slate-700">
                      {myActiveShift.id}
                    </span>
                  )}
                </div>

                <h2 className="text-base font-bold text-slate-900">
                  {currentUser?.name || 'ผู้ใช้งาน'}{' '}
                  <span className="text-xs font-semibold text-slate-500">
                    ({currentUser?.accessRole || 'Staff'})
                  </span>
                </h2>

                {myActiveShift ? (
                  <p className="text-xs text-slate-700">
                    เข้างานเมื่อ{' '}
                    <strong className="font-mono text-slate-900">{myActiveShift.loginAt}</strong> ·
                    ทำงานมาแล้ว{' '}
                    <strong className="font-mono text-emerald-800">{activeElapsedLabel}</strong>
                  </p>
                ) : (
                  <p className="text-xs text-slate-600">
                    ระบบจะบันทึกเวลาเข้างานอัตโนมัติทุกครั้งที่ล็อกอิน หรือสามารถกดปุ่มลงเวลาเข้างานด้านขวาได้ทันที
                  </p>
                )}
                <p className="text-[11px] text-slate-500">
                  การปิดแท็บหรือสลับไปแอปอื่นจะไม่ปิดรอบอัตโนมัติ — กด &ldquo;ออกงาน / ปิดรอบ&rdquo; หรือ &ldquo;ออกจากระบบ&rdquo; เมื่อเลิกงาน
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {myActiveShift ? (
                  <button
                    type="button"
                    data-testid="attendance-checkout-btn"
                    disabled={attBusy}
                    onClick={handleQuickCheckOut}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60 whitespace-nowrap"
                  >
                    <LogOut className="h-4 w-4" />
                    {attBusy ? 'กำลังบันทึก...' : 'กดออกงาน / ปิดรอบ (Check-out)'}
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="attendance-checkin-btn"
                    disabled={attBusy}
                    onClick={handleQuickCheckIn}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap"
                  >
                    <LogIn className="h-4 w-4" />
                    {attBusy ? 'กำลังบันทึก...' : 'ลงเวลาเข้างาน (Check-in)'}
                  </button>
                )}
              </div>
            </div>

            {myAutoClosedShifts.length > 0 && (
              <div className="mt-4 flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-bold">
                      พบรอบการทำงานวันก่อนที่ยังไม่ได้กดออกงาน {myAutoClosedShifts.length} รายการ (AUTO_CLOSED)
                    </p>
                    <p className="text-[11px] text-amber-900">
                      ระบบยังไม่นับชั่วโมงข้ามคืนให้ เพื่อป้องกันเวลาคลาดเคลื่อน — กรุณาแจ้งเวลาออกงานจริงให้ Admin ตรวจสอบ
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    isAdmin
                      ? openAdminEditModal(myAutoClosedShifts[0])
                      : openStaffRequestModal(myAutoClosedShifts[0])
                  }
                  className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 whitespace-nowrap"
                >
                  {isAdmin ? 'ปรับเวลาทันที' : 'แจ้งเวลาออกงานย้อนหลัง'}
                </button>
              </div>
            )}
          </section>

          {/* Attendance KPI Summary */}
          <section aria-label="สรุปสถิติเข้า-ออกงาน" className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">กำลังทำงาน (WORKING)</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                {attCounts.working}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">ตรงเวลา / มาสาย</p>
              <p className="mt-1.5 font-mono text-xl font-bold tabular-nums">
                <span className="text-emerald-700">{attCounts.onTimeCount}</span>
                <span className="mx-1.5 text-slate-300">/</span>
                <span className="text-rose-600">{attCounts.lateCount}</span>
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">ปิดรอบอัตโนมัติ (รอตรวจ)</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-amber-700 tabular-nums">
                {attCounts.autoClosed}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">ชั่วโมงปกติ / OT สะสม</p>
              <p className="mt-1.5 font-mono text-lg font-bold text-[#0B3D91] tabular-nums">
                {formatDecimalHoursThai(attCounts.totalRegularMins)}
                <span className="ml-1.5 text-sm font-bold text-indigo-700">
                  + OT {formatDecimalHoursThai(attCounts.totalOtMins)}
                </span>
              </p>
            </div>
          </section>

          {/* Shift_Start & Grace_Minutes Rule Bar + Daily/Monthly/Shifts Mode & Filters */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
            {/* Header + Daily / Monthly / Shifts Toggle */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Clock className="h-5 w-5 text-[#1565C0]" />
                  {attViewMode === 'daily'
                    ? 'ตารางสรุปรายวัน & ชั่วโมงปกติ/OT (Daily Attendance Log)'
                    : attViewMode === 'monthly'
                      ? 'ตารางสรุปรายเดือน แยกปกติ & OT (Monthly Summary)'
                      : 'จัดการกะทำงาน (Work Shifts) & Auto-Archive (500 แถว)'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isAdmin
                    ? 'มุมมอง Admin: ดูสรุปรายวัน/รายเดือน แยกชั่วโมงปกติกับ OT ตั้งกะข้ามคืน (Is_Overnight) และจัดการ Auto-Archive ได้ครบในหน้าเดียว'
                    : 'มุมมอง Staff: แสดงข้อมูลการเข้า-ออกงาน ชั่วโมงปกติ และชั่วโมง OT ของคุณเอง'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex rounded-xl bg-slate-100 p-1"
                  role="tablist"
                  aria-label="สลับโหมดสรุปรายวัน รายเดือน หรือกะทำงาน"
                >
                  <button
                    type="button"
                    role="tab"
                    data-testid="att-mode-daily"
                    aria-selected={attViewMode === 'daily'}
                    onClick={() => setAttViewMode('daily')}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition whitespace-nowrap ${
                      attViewMode === 'daily'
                        ? 'bg-[#0B3D91] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    รายวัน
                  </button>
                  <button
                    type="button"
                    role="tab"
                    data-testid="att-mode-monthly"
                    aria-selected={attViewMode === 'monthly'}
                    onClick={() => setAttViewMode('monthly')}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition whitespace-nowrap ${
                      attViewMode === 'monthly'
                        ? 'bg-[#0B3D91] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    รายเดือน
                  </button>
                  <button
                    type="button"
                    role="tab"
                    data-testid="att-mode-shifts"
                    aria-selected={attViewMode === 'shifts'}
                    onClick={() => setAttViewMode('shifts')}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition whitespace-nowrap ${
                      attViewMode === 'shifts'
                        ? 'bg-[#0B3D91] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Archive className="h-3.5 w-3.5" />
                    กะ &amp; Archive ({effectiveArchiveStats.activeCount}/{effectiveArchiveStats.threshold})
                  </button>
                </div>
                {attViewMode !== 'shifts' && (
                  <button
                    type="button"
                    onClick={handleExportAttendanceCsv}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5 text-[#1565C0]" />
                    ส่งออก CSV
                  </button>
                )}
              </div>
            </div>

            {attViewMode !== 'shifts' && (
              <>
                {/* Shift_Start & Grace_Minutes Configuration Strip */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                      <Settings2 className="h-4 w-4 text-[#0B3D91] shrink-0" />
                      <span>
                        กติกาเวลาเข้างาน (Shift_Start):{' '}
                        <strong className="font-mono text-slate-900">{effectivePolicy.shiftStart} น.</strong>
                      </span>
                      <span className="text-slate-300">·</span>
                      <span>
                        ผ่อนผัน (Grace):{' '}
                        <strong className="font-mono text-slate-900">{effectivePolicy.graceMinutes} นาที</strong>
                      </span>
                      <span className="text-[11px] text-slate-500">
                        (ใช้เมื่อพนักงานยังไม่ได้ระบุกะเฉพาะ · สามารถตั้งกะข้ามคืนได้ในแท็บ &ldquo;กะ &amp; Archive&rdquo;)
                      </span>
                    </div>

                    {isAdmin && onSaveAttendancePolicy && (
                      <button
                        type="button"
                        onClick={() => setPolicyEditing((v) => !v)}
                        className="inline-flex min-h-[32px] items-center justify-center rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3D91] hover:bg-blue-50 whitespace-nowrap"
                      >
                        {policyEditing ? 'ปิดการตั้งค่า' : 'ตั้งเวลาเริ่มงาน / ผ่อนผัน'}
                      </button>
                    )}
                  </div>

                  {isAdmin && policyEditing && onSaveAttendancePolicy && (
                    <form
                      onSubmit={handleSavePolicySubmit}
                      className="mt-3 flex flex-col gap-2.5 border-t border-slate-200 pt-3 sm:flex-row sm:items-end"
                    >
                      <div>
                        <label htmlFor="att-shift-start" className="block text-[11px] font-semibold text-slate-700">
                          เวลาเริ่มงานมาตรฐาน (Shift_Start)
                        </label>
                        <input
                          id="att-shift-start"
                          type="time"
                          value={policyStartDraft}
                          onChange={(e) => setPolicyStartDraft(e.target.value)}
                          className="mt-1 min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label htmlFor="att-grace-mins" className="block text-[11px] font-semibold text-slate-700">
                          เวลาผ่อนผัน (นาที, 0–120)
                        </label>
                        <input
                          id="att-grace-mins"
                          type="number"
                          min={0}
                          max={120}
                          value={policyGraceDraft}
                          onChange={(e) => setPolicyGraceDraft(e.target.value)}
                          className="mt-1 min-h-[38px] w-28 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={policySaving}
                        className="min-h-[38px] rounded-lg bg-[#0B3D91] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
                      >
                        {policySaving ? 'กำลังบันทึก...' : 'บันทึกกติกาเข้างาน'}
                      </button>
                    </form>
                  )}
                </div>

                {/* Filter Inputs */}
                {attViewMode === 'daily' ? (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={attKeyword}
                        onChange={(e) => setAttKeyword(e.target.value)}
                        placeholder="ค้นหา Log_ID ชื่อ หรือหมายเหตุ..."
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 pl-9 pr-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                      />
                    </div>

                    <div>
                      <input
                        type="date"
                        aria-label="ตั้งแต่วันที่"
                        title="ตั้งแต่วันที่"
                        value={attDateFrom}
                        onChange={(e) => setAttDateFrom(e.target.value)}
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-800 focus:border-[#1565C0] focus:outline-none"
                      />
                    </div>

                    <div>
                      <input
                        type="date"
                        aria-label="ถึงวันที่"
                        title="ถึงวันที่"
                        value={attDateTo}
                        onChange={(e) => setAttDateTo(e.target.value)}
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-800 focus:border-[#1565C0] focus:outline-none"
                      />
                    </div>

                    <select
                      aria-label="กรองตามสถานะเข้าออกงาน"
                      value={attStatusFilter}
                      onChange={(e) => setAttStatusFilter(e.target.value as AttendanceStatus | 'ALL')}
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-[#1565C0] focus:outline-none"
                    >
                      <option value="ALL">สถานะรอบทั้งหมด</option>
                      <option value="WORKING">กำลังทำงาน (WORKING)</option>
                      <option value="COMPLETED">ออกงานปกติ (COMPLETED)</option>
                      <option value="AUTO_CLOSED">ปิดรอบอัตโนมัติ (AUTO_CLOSED)</option>
                      <option value="MANUAL_ADJUSTED">Admin ปรับเวลา (MANUAL_ADJUSTED)</option>
                    </select>

                    {isAdmin && (
                      <select
                        aria-label="กรองตามรายชื่อพนักงาน"
                        value={attEmployeeFilter}
                        onChange={(e) => setAttEmployeeFilter(e.target.value)}
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-[#1565C0] focus:outline-none"
                      >
                        <option value="ALL">พนักงานทุกคน</option>
                        {uniqueAttendanceEmployees.map((empName) => (
                          <option key={empName} value={empName}>
                            {empName}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    <div className="relative">
                      <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="month"
                        aria-label="เลือกเดือนและปีสรุปรายเดือน"
                        value={attMonthFilter}
                        onChange={(e) => setAttMonthFilter(e.target.value)}
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 font-mono text-xs font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none"
                      />
                    </div>

                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={attKeyword}
                        onChange={(e) => setAttKeyword(e.target.value)}
                        placeholder="ค้นหาชื่อหรือรหัสพนักงาน..."
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 pl-9 pr-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                      />
                    </div>

                    {isAdmin && (
                      <select
                        aria-label="กรองตามรายชื่อพนักงานรายเดือน"
                        value={attEmployeeFilter}
                        onChange={(e) => setAttEmployeeFilter(e.target.value)}
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-[#1565C0] focus:outline-none"
                      >
                        <option value="ALL">พนักงานทุกคน</option>
                        {uniqueAttendanceEmployees.map((empName) => (
                          <option key={empName} value={empName}>
                            {empName}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {/* Quick Filter Toggles (Late Only & Unclosed/Auto-Closed Only) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                      <Filter className="h-3.5 w-3.5" />
                      ตัวกรองด่วน:
                    </span>
                    <button
                      type="button"
                      aria-pressed={attLateOnly}
                      onClick={() => setAttLateOnly((v) => !v)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-bold transition ${
                        attLateOnly
                          ? 'border-rose-300 bg-rose-50 text-rose-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      เฉพาะที่มาสาย (LATE)
                    </button>
                    <button
                      type="button"
                      aria-pressed={attUnclosedOnly}
                      onClick={() => setAttUnclosedOnly((v) => !v)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-bold transition ${
                        attUnclosedOnly
                          ? 'border-amber-300 bg-amber-50 text-amber-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      เฉพาะรอบยังไม่ปิด / ปิดอัตโนมัติ
                    </button>
                    {(attDateFrom || attDateTo || attLateOnly || attUnclosedOnly || attStatusFilter !== 'ALL' || attEmployeeFilter !== 'ALL' || attKeyword) && (
                      <button
                        type="button"
                        onClick={() => {
                          setAttKeyword('');
                          setAttDateFrom('');
                          setAttDateTo('');
                          setAttStatusFilter('ALL');
                          setAttEmployeeFilter('ALL');
                          setAttLateOnly(false);
                          setAttUnclosedOnly(false);
                        }}
                        className="inline-flex min-h-[34px] items-center rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                      >
                        ล้างตัวกรอง
                      </button>
                    )}
                  </div>

                  <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                    {attViewMode === 'daily'
                      ? `แสดง ${filteredAttendance.length} / ${attendanceLogs.length} รายการ`
                      : `สรุป ${monthlySummaryRows.length} คน · เดือน ${attMonthFilter}`}
                  </span>
                </div>
              </>
            )}
          </section>

          {/* Staff Missed-Checkout Request Panel */}
          {reqTarget && (
            <section className="rounded-2xl border border-amber-300 bg-amber-50/70 p-5">
              <div className="flex items-center justify-between border-b border-amber-200 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    แจ้งเวลาออกงานย้อนหลัง: {reqTarget.id} ({reqTarget.workDate})
                  </h3>
                  <p className="text-xs text-slate-600">
                    เข้างานเมื่อ <span className="font-mono font-bold">{reqTarget.loginAt}</span> · ส่งคำขอให้ Admin ตรวจสอบและอนุมัติเวลาออกงานจริง
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReqTarget(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={handleSubmitStaffRequest} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="req-logout-dt" className="block text-xs font-semibold text-slate-700">
                    วันและเวลาที่ออกงานจริง *
                  </label>
                  <input
                    id="req-logout-dt"
                    type="datetime-local"
                    value={reqLogoutLocal}
                    onChange={(e) => setReqLogoutLocal(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="req-logout-note" className="block text-xs font-semibold text-slate-700">
                    เหตุผลที่ลืมกดออกงาน *
                  </label>
                  <input
                    id="req-logout-note"
                    type="text"
                    value={reqNote}
                    onChange={(e) => setReqNote(e.target.value)}
                    placeholder="เช่น ออกงาน 17:30 น. แต่ลืมกดล็อกเอาต์"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </div>
                {reqError && (
                  <p role="alert" className="sm:col-span-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                    {reqError}
                  </p>
                )}
                <div className="sm:col-span-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReqTarget(null)}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={reqSaving}
                    className="min-h-[40px] rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
                  >
                    {reqSaving ? 'กำลังส่งคำขอ...' : 'ส่งคำขอให้ Admin ตรวจสอบ'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Admin Edit / Force-Close Attendance Panel */}
          {isAdmin && editAttTarget && (
            <section className="rounded-2xl border border-[#1565C0]/30 bg-blue-50/50 p-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Admin แก้ไข / ปิดรอบการทำงาน: {editAttTarget.id} — {editAttTarget.employeeName}
                  </h3>
                  <p className="text-xs text-slate-600">
                    ระบบจะคำนวณชั่วโมงทำงานใหม่ บันทึกชื่อผู้แก้ไข (Adjusted_By) และซิงก์ลงแท็บ Attendance_Logs อัตโนมัติ
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditAttTarget(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {editAttTarget.requestedLogoutAt && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
                  <strong>คำขอจากพนักงาน:</strong> ขอปรับเวลาออกงานเป็น{' '}
                  <span className="font-mono font-bold">{editAttTarget.requestedLogoutAt}</span> (
                  {editAttTarget.requestedNote})
                </div>
              )}

              <form onSubmit={handleSubmitAdminEdit} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor="admin-edit-login" className="block text-xs font-semibold text-slate-700">
                    เวลาเข้างาน (Login_At) *
                  </label>
                  <input
                    id="admin-edit-login"
                    type="datetime-local"
                    value={editLoginLocal}
                    onChange={(e) => setEditLoginLocal(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="admin-edit-logout" className="block text-xs font-semibold text-slate-700">
                    เวลาออกงาน (Logout_At)
                  </label>
                  <input
                    id="admin-edit-logout"
                    type="datetime-local"
                    disabled={editAttStatus === 'WORKING' || editAttStatus === 'AUTO_CLOSED'}
                    value={editLogoutLocal}
                    onChange={(e) => setEditLogoutLocal(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 disabled:bg-slate-100 focus:border-[#1565C0] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="admin-edit-status" className="block text-xs font-semibold text-slate-700">
                    สถานะรอบการทำงาน *
                  </label>
                  <select
                    id="admin-edit-status"
                    value={editAttStatus}
                    onChange={(e) => setEditAttStatus(e.target.value as AttendanceStatus)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  >
                    <option value="MANUAL_ADJUSTED">Admin ปรับเวลา (MANUAL_ADJUSTED)</option>
                    <option value="COMPLETED">ออกงานปกติ (COMPLETED)</option>
                    <option value="AUTO_CLOSED">ปิดรอบอัตโนมัติ (AUTO_CLOSED)</option>
                    <option value="WORKING">เปิดรอบทำงานต่อ (WORKING)</option>
                  </select>
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label htmlFor="admin-edit-shift" className="block text-xs font-semibold text-slate-700">
                    กะทำงานที่ใช้คำนวณชั่วโมงปกติ &amp; OT
                  </label>
                  <select
                    id="admin-edit-shift"
                    value={editAttShiftId}
                    onChange={(e) => setEditAttShiftId(e.target.value)}
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  >
                    {workShifts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.startTime}–{s.endTime}{s.isOvernight ? ' · กะข้ามคืน Is_Overnight' : ''})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label htmlFor="admin-edit-note" className="block text-xs font-semibold text-slate-700">
                    หมายเหตุการแก้ไข (Note)
                  </label>
                  <input
                    id="admin-edit-note"
                    type="text"
                    value={editAttNote}
                    onChange={(e) => setEditAttNote(e.target.value)}
                    placeholder="ระบุเหตุผลในการปรับเวลาหรือปิดรอบการทำงาน"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                  />
                </div>

                {editAttError && (
                  <p role="alert" className="sm:col-span-2 lg:col-span-3 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                    {editAttError}
                  </p>
                )}

                <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditAttTarget(null)}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={editAttSaving}
                    className="min-h-[40px] rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
                  >
                    {editAttSaving ? 'กำลังบันทึก...' : 'บันทึกการปรับเวลา'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Attendance Content: Work Shifts & Archive OR Monthly Summary OR Daily Attendance Log */}
          {attViewMode === 'shifts' ? (
            <WorkShiftsPanel
              shifts={workShifts}
              archiveStats={effectiveArchiveStats}
              isAdmin={isAdmin}
              onCreateShift={onCreateShift || (async () => {})}
              onUpdateShift={onUpdateShift || (async () => {})}
              onDeleteShift={onDeleteShift || (async () => {})}
              onRunArchive={
                onRunAttendanceArchive ||
                (async () => ({ movedCount: 0, gasMovedCount: 0, gasMessage: 'ยังไม่เชื่อมต่อ' }))
              }
              onFetchArchivedLogs={onFetchArchivedAttendance || (async () => [])}
            />
          ) : attViewMode === 'monthly' ? (
            monthlySummaryRows.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                ยังไม่มีข้อมูลสรุปรายเดือนในเดือน {attMonthFilter} ที่ตรงกับเงื่อนไขการค้นหา
              </div>
            ) : (
              <>
                {/* Monthly Summary Mobile Cards */}
                <div className="space-y-3 md:hidden">
                  {monthlySummaryRows.map((row) => (
                    <article
                      key={row.employeeKey}
                      className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">{row.employeeName}</h3>
                          <p className="font-mono text-[11px] text-slate-500">
                            {row.employeeId} · {row.role}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAttViewMode('daily');
                            setAttDateFrom(`${attMonthFilter}-01`);
                            setAttDateTo(`${attMonthFilter}-31`);
                            if (isAdmin) setAttEmployeeFilter(row.employeeName);
                          }}
                          className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-[#0B3D91]"
                        >
                          ดูรายวัน
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 p-3 text-xs">
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-500">จำนวนวันที่เข้างาน</span>
                          <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                            {row.workDays} วัน ({row.totalShifts} รอบ)
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-500">ชั่วโมงปกติ / OT</span>
                          <span className="font-mono text-xs font-bold text-[#0B3D91] tabular-nums">
                            ปกติ {formatWorkDurationThai(row.totalRegularMinutes)}
                          </span>
                          <span className="block font-mono text-[11px] font-bold text-indigo-700 tabular-nums">
                            OT {formatWorkDurationThai(row.totalOtMinutes)}
                          </span>
                          <span className="block font-mono text-[10px] text-slate-500">
                            รวม {formatDecimalHoursThai(row.completedMinutes)} ({row.completedShiftsCount} รอบ)
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-500">มาสาย / นาทีสะสม</span>
                          {row.lateCount > 0 ? (
                            <span className="font-mono font-bold text-rose-700 tabular-nums">
                              {row.lateCount} ครั้ง · {row.totalLateMinutes} นาที
                            </span>
                          ) : (
                            <span className="font-semibold text-emerald-700">ตรงเวลาทุกครั้ง</span>
                          )}
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-500">รอบปิดไม่ปกติ</span>
                          {row.autoClosedCount > 0 ? (
                            <span className="font-mono font-bold text-amber-800 tabular-nums">
                              {row.autoClosedCount} รอบ (รอตรวจ)
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-600">0 รอบ</span>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>

                {/* Monthly Summary Desktop Table */}
                <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                        <th className="px-4 py-3">พนักงาน (Employee_Name / Role)</th>
                        <th className="px-4 py-3 text-right">วันเข้างาน</th>
                        <th className="px-4 py-3">ชั่วโมงปกติ / OT (Regular &amp; OT)</th>
                        <th className="px-4 py-3">สาย / รวมนาทีสาย (Late)</th>
                        <th className="px-4 py-3 text-center">ปิดไม่ปกติ (AUTO_CLOSED)</th>
                        <th className="px-4 py-3 text-right">รายละเอียด</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {monthlySummaryRows.map((row) => (
                        <tr key={row.employeeKey} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 align-top">
                            <div className="font-bold text-slate-900">{row.employeeName}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {row.employeeId} · {row.role}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top text-right font-mono tabular-nums">
                            <div className="font-bold text-slate-900">{row.workDays} วัน</div>
                            <div className="text-[11px] text-slate-500">{row.totalShifts} รอบ</div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
                              <span className="inline-flex items-center rounded-md border border-blue-200 bg-[#F4F7FB] px-2 py-0.5 text-[11px] font-bold text-[#0B3D91]">
                                ปกติ {formatWorkDurationThai(row.totalRegularMinutes)}
                              </span>
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                                  row.totalOtMinutes > 0
                                    ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                                    : 'border-slate-200 bg-slate-50 text-slate-500'
                                }`}
                              >
                                OT {formatWorkDurationThai(row.totalOtMinutes)}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                (รวม {formatDecimalHoursThai(row.completedMinutes)})
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="text-emerald-700">
                                คำนวณครบแล้ว {row.completedShiftsCount} รอบ
                              </span>
                              {row.workingCount > 0 && (
                                <span className="text-blue-700">· กำลังทำงาน {row.workingCount} รอบ</span>
                              )}
                              {row.autoClosedCount > 0 && (
                                <span className="font-semibold text-amber-800">
                                  · รอตรวจ {row.autoClosedCount} รอบ
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            {row.lateCount > 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 font-mono text-[11px] font-bold text-rose-800">
                                สาย {row.lateCount} ครั้ง · รวม {row.totalLateMinutes} นาที
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                                ตรงเวลาทั้งหมด ({row.onTimeCount})
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-center">
                            {row.autoClosedCount > 0 ? (
                              <span className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-900">
                                {row.autoClosedCount} รอบรอตรวจ
                              </span>
                            ) : (
                              <span className="font-mono text-xs text-slate-400">0</span>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setAttViewMode('daily');
                                setAttDateFrom(`${attMonthFilter}-01`);
                                setAttDateTo(`${attMonthFilter}-31`);
                                if (isAdmin) setAttEmployeeFilter(row.employeeName);
                              }}
                              className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#0B3D91] hover:bg-blue-50"
                            >
                              ดูรายการรายวัน
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )
          ) : filteredAttendance.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              ยังไม่มีประวัติการเข้า-ออกงานรายวันที่ตรงกับเงื่อนไขการค้นหา
            </div>
          ) : (
            <>
              {/* Daily Attendance Mobile Cards */}
              <div className="space-y-3 md:hidden">
                {filteredAttendance.map((log) => {
                  const meta = ATTENDANCE_STATUS_META[log.status] || ATTENDANCE_STATUS_META.COMPLETED;
                  const bd = getLogShiftBreakdown(log);
                  const liveStartMs = log.status === 'WORKING' ? parseStandardDateTimeMs(log.loginAt) : null;
                  const liveMins =
                    liveStartMs !== null ? Math.max(0, Math.round((nowTickMs - liveStartMs) / 60_000)) : null;

                  return (
                    <article
                      key={log.id}
                      className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-500">
                            <span className="font-bold text-slate-900">{log.workDate}</span>
                            <span>·</span>
                            <span>{log.id}</span>
                            <span
                              className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                bd.isOvernight
                                  ? 'bg-indigo-50 text-indigo-800'
                                  : 'bg-[#F4F7FB] text-[#0B3D91]'
                              }`}
                            >
                              {bd.isOvernight && <Moon className="h-2.5 w-2.5" />}
                              {bd.shiftName}
                            </span>
                          </div>
                          <h3 className="mt-0.5 text-sm font-bold text-slate-900">
                            {log.employeeName}{' '}
                            <span className="text-xs font-medium text-slate-500">
                              ({log.employeeId} · {log.role})
                            </span>
                          </h3>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${meta.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                          {meta.label}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-xs">
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-500">เข้างาน (Login_At)</span>
                          <span className="font-mono font-semibold text-slate-900">{log.loginAt || '-'}</span>
                          <div className="mt-1">
                            {bd.punctuality === 'LATE' ? (
                              <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                สาย {bd.lateMinutes} นาที (LATE)
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                ตรงเวลา (ON_TIME)
                              </span>
                            )}
                          </div>
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-slate-500">ออกงาน (Logout_At)</span>
                          <span className="font-mono font-semibold text-slate-900">
                            {log.logoutAt ||
                              (log.status === 'WORKING'
                                ? 'กำลังทำงานอยู่'
                                : log.status === 'AUTO_CLOSED'
                                  ? 'ปิดอัตโนมัติ / รอตรวจ'
                                  : '-')}
                          </span>
                        </div>
                        <div className="col-span-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-200/70 pt-1.5">
                          <span className="text-[11px] text-slate-500">ชั่วโมงปกติ / OT</span>
                          {log.status === 'WORKING' ? (
                            <span className="font-mono font-bold text-emerald-700">
                              กำลังนับ ({liveMins !== null ? formatWorkDurationThai(liveMins) : '-'})
                            </span>
                          ) : log.status === 'AUTO_CLOSED' ? (
                            <span className="font-mono text-slate-400">-</span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5 font-mono">
                              <span className="rounded bg-white px-1.5 py-0.5 text-[11px] font-bold text-[#0B3D91]">
                                ปกติ {formatWorkDurationThai(bd.regularMinutes)}
                              </span>
                              {bd.otMinutes > 0 && (
                                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[11px] font-bold text-indigo-800">
                                  OT +{formatWorkDurationThai(bd.otMinutes)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {log.requestedLogoutAt && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                          รอ Admin ตรวจ: แจ้งออกงาน {log.requestedLogoutAt} ({log.requestedNote})
                        </p>
                      )}

                      {log.note && <p className="text-xs text-slate-600">หมายเหตุ: {log.note}</p>}

                      {log.adjustedBy && (
                        <p className="text-[11px] text-indigo-700">
                          แก้ไขโดย {log.adjustedBy} · {log.adjustedAt}
                        </p>
                      )}

                      <div className="flex flex-wrap justify-end gap-2 pt-1">
                        {!isAdmin && (log.status === 'AUTO_CLOSED' || log.status === 'WORKING') && (
                          <button
                            type="button"
                            onClick={() => openStaffRequestModal(log)}
                            className="min-h-[38px] rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900"
                          >
                            แจ้งเวลาออกงานย้อนหลัง
                          </button>
                        )}
                        {isAdmin && log.requestedLogoutAt && (
                          <button
                            type="button"
                            disabled={approvingLogId === log.id}
                            onClick={() => void handleQuickApproveRequestedLogout(log)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {approvingLogId === log.id ? 'กำลังอนุมัติ...' : 'อนุมัติตามที่ขอ'}
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => openAdminEditModal(log)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            แก้ไข / ปิดรอบ
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Daily Attendance Desktop Table */}
              <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                      <th className="px-4 py-3">วันที่ / พนักงาน / กะ</th>
                      <th className="px-4 py-3">เวลาเข้างาน &amp; สถานะ</th>
                      <th className="px-4 py-3">เวลาออกงาน &amp; สถานะรอบ</th>
                      <th className="px-4 py-3">ชั่วโมงปกติ &amp; OT</th>
                      <th className="px-4 py-3">หมายเหตุ / ผู้แก้ไข</th>
                      <th className="px-4 py-3 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAttendance.map((log) => {
                      const meta = ATTENDANCE_STATUS_META[log.status] || ATTENDANCE_STATUS_META.COMPLETED;
                      const bd = getLogShiftBreakdown(log);
                      const liveStartMs = log.status === 'WORKING' ? parseStandardDateTimeMs(log.loginAt) : null;
                      const liveMins =
                        liveStartMs !== null ? Math.max(0, Math.round((nowTickMs - liveStartMs) / 60_000)) : null;

                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 align-top">
                            <div className="font-mono font-bold text-slate-900">{log.workDate}</div>
                            <div className="mt-0.5 font-bold text-slate-800">{log.employeeName}</div>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500">
                              <span>{log.employeeId}</span>
                              <span
                                className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  bd.isOvernight
                                    ? 'border border-indigo-200 bg-indigo-50 text-indigo-800'
                                    : 'border border-blue-200 bg-[#F4F7FB] text-[#0B3D91]'
                                }`}
                              >
                                {bd.isOvernight && <Moon className="h-2.5 w-2.5" />}
                                {bd.shiftName}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top whitespace-nowrap">
                            <div className="font-mono font-semibold text-slate-900">{log.loginAt || '-'}</div>
                            <div className="mt-1">
                              {bd.punctuality === 'LATE' ? (
                                <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                                  สาย {bd.lateMinutes} นาที (LATE)
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                                  ตรงเวลา (ON_TIME)
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top whitespace-nowrap">
                            <div className="font-mono text-slate-800">
                              {log.logoutAt || <span className="text-slate-400">ยังไม่ออกงาน</span>}
                            </div>
                            <div className="mt-1">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${meta.badgeClass}`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                                {meta.label}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top font-mono whitespace-nowrap">
                            {log.status === 'WORKING' ? (
                              <div>
                                <span className="font-bold text-emerald-700">กำลังนับ</span>
                                {liveMins !== null && (
                                  <div className="text-[11px] text-slate-500">
                                    ({formatWorkDurationThai(liveMins)})
                                  </div>
                                )}
                              </div>
                            ) : log.status === 'AUTO_CLOSED' ? (
                              <span className="text-slate-400">-</span>
                            ) : (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="rounded border border-blue-200 bg-[#F4F7FB] px-1.5 py-0.5 text-[11px] font-bold text-[#0B3D91]">
                                    ปกติ {formatWorkDurationThai(bd.regularMinutes)}
                                  </span>
                                  {bd.otMinutes > 0 && (
                                    <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-bold text-indigo-800">
                                      OT +{formatWorkDurationThai(bd.otMinutes)}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  รวม {formatDecimalHoursThai(log.workMinutes)}
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="max-w-xs px-4 py-3 align-top">
                            {log.requestedLogoutAt && (
                              <div className="mb-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900">
                                คำขอ: ออกงาน {log.requestedLogoutAt} ({log.requestedNote})
                              </div>
                            )}
                            <p className="text-slate-600 break-words">{log.note || '-'}</p>
                            {log.adjustedBy && (
                              <p className="mt-0.5 text-[11px] font-medium text-indigo-700">
                                ปรับโดย {log.adjustedBy} ({log.adjustedAt})
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                            {isAdmin ? (
                              <div className="inline-flex items-center gap-1.5">
                                {log.requestedLogoutAt && (
                                  <button
                                    type="button"
                                    disabled={approvingLogId === log.id}
                                    onClick={() => void handleQuickApproveRequestedLogout(log)}
                                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    {approvingLogId === log.id ? 'กำลังอนุมัติ...' : 'อนุมัติทันที'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openAdminEditModal(log)}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                  แก้ไข / ปิดรอบ
                                </button>
                              </div>
                            ) : log.status === 'AUTO_CLOSED' || log.status === 'WORKING' ? (
                              <button
                                type="button"
                                onClick={() => openStaffRequestModal(log)}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900 hover:bg-amber-100"
                              >
                                แจ้งเวลาออกงาน
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">สมบูรณ์</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Employee Profile & Assigned Jobs Modal */}
      {inspectEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-bold text-[#0B3D91]">{inspectEmployee.code}</span>
                  <span>·</span>
                  <span>{formatEmployeeRoles(inspectEmployee)}</span>
                  <span>·</span>
                  <span>{inspectEmployee.department}</span>
                </div>
                <h3 className="mt-0.5 text-lg font-bold text-slate-900">{inspectEmployee.name}</h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  ความเชี่ยวชาญ: {inspectEmployee.specialty || 'งานซ่อมบำรุงทั่วไป'}
                  {inspectEmployee.phone ? ` · โทร: ${inspectEmployee.phone}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectEmployee(null)}
                aria-label="ปิดหน้าต่างโปรไฟล์พนักงาน"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[70vh] overflow-y-auto p-5 space-y-5">
              {/* Workload & Rating Summary */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500">งานกำลังทำ</p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-amber-700 tabular-nums">
                    {(workloadMap[inspectEmployee.id] || { active: 0 }).active}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500">งานปิดสำเร็จ</p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-emerald-700 tabular-nums">
                    {(workloadMap[inspectEmployee.id] || { done: 0 }).done}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold text-slate-500">คะแนนลูกค้า</p>
                  <p className="mt-0.5 flex items-center gap-1 font-mono text-xl font-bold text-amber-600 tabular-nums">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                    {ratingByEmpId[inspectEmployee.id]
                      ? ratingByEmpId[inspectEmployee.id].avg.toFixed(1)
                      : '-'}
                  </p>
                </div>
              </div>

              {/* Assigned Repair Tickets */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  ใบงานซ่อมที่รับผิดชอบล่าสุด ({inspectEmployeeJobs.length})
                </h4>
                {inspectEmployeeJobs.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                    ยังไม่มีรายการงานซ่อมที่มอบหมายให้พนักงานท่านนี้
                  </p>
                ) : (
                  <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {inspectEmployeeJobs.map((job) => (
                      <div key={job.id} className="flex flex-col gap-1 p-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="font-mono font-bold text-slate-900">{job.id}</span>
                            <span className="text-slate-400">·</span>
                            <span className="font-semibold text-slate-700">{job.department}</span>
                            <span className="text-slate-400">·</span>
                            <span className="text-slate-500">{job.issueGroup}</span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-600">{job.description}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 text-xs">
                          {typeof job.customerRating === 'number' && job.customerRating > 0 && (
                            <span className="inline-flex items-center gap-0.5 font-mono font-bold text-amber-600">
                              <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                              {job.customerRating}
                            </span>
                          )}
                          <span
                            className={`font-bold whitespace-nowrap ${
                              job.status === 'ดำเนินการเสร็จสิ้น'
                                ? 'text-emerald-700'
                                : job.status === 'กำลังดำเนินการ'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {job.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Attendance Shifts */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  ประวัติเข้า-ออกงานล่าสุด ({inspectEmployeeAttendance.length})
                </h4>
                {inspectEmployeeAttendance.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                    ยังไม่มีบันทึกเวลาเข้า-ออกงาน
                  </p>
                ) : (
                  <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {inspectEmployeeAttendance.map((log) => (
                      <div key={log.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                        <div className="font-mono text-slate-700">
                          <span className="font-bold text-slate-900">{log.workDate}</span> · เข้า {log.loginAt.slice(11, 16) || '-'} · ออก {log.logoutAt ? log.logoutAt.slice(11, 16) : '-'}
                        </div>
                        <span className="font-mono font-semibold text-[#0B3D91]">
                          {log.status === 'WORKING'
                            ? 'กำลังทำงาน'
                            : log.workDuration || formatWorkDurationThai(log.workMinutes)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setInspectEmployee(null)}
                className="min-h-[38px] rounded-xl bg-[#0B3D91] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#1565C0]"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบข้อมูลพนักงาน"
        description={
          deleteTarget
            ? `คุณต้องการลบรายชื่อ "${deleteTarget.name}" (${deleteTarget.code}) ออกจากระบบพนักงานใช่หรือไม่`
            : ''
        }
        details={[
          'ประวัติงานซ่อมเดิมและประวัติเข้า-ออกงานเดิมจะยังคงอยู่ครบถ้วน',
          'หากลบผู้ใช้งานปัจจุบัน ระบบจะสลับไปยังพนักงานคนแรกในรายชื่อโดยอัตโนมัติ',
        ]}
        confirmLabel="ยืนยันลบพนักงาน"
        cancelLabel="ยกเลิก"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

import type {
  AppPermissionKey,
  AttendanceLog,
  AttendancePolicy,
  AttendancePunctuality,
  DepartmentConfig,
  Employee,
  GranularPermissions,
  UserAccessRole,
  WorkShift,
} from '../types/index.ts';
import {
  DEFAULT_ATTENDANCE_POLICY,
  formatWorkDurationThai,
  normalizeAttendancePolicy,
  parseStandardDateTimeMs,
  REPAIR_DEPARTMENTS,
} from './repairLogic.ts';
import { buildStandardCompanyDepartmentConfigs } from './enterpriseLogic.ts';

export const ATTENDANCE_ARCHIVE_THRESHOLD = 500;

export const DEFAULT_WORK_SHIFTS: WorkShift[] = [
  {
    id: 'SHIFT-DAY',
    code: 'DAY',
    name: 'กะปกติ (กลางวัน)',
    startTime: '08:30',
    endTime: '17:30',
    breakMinutes: 60,
    graceMinutes: 5,
    otGraceMinutes: 15,
    standardMinutes: 480,
    isOvernight: false,
    isDefault: true,
    active: true,
  },
  {
    id: 'SHIFT-AFTERNOON',
    code: 'AFT',
    name: 'กะบ่าย',
    startTime: '14:00',
    endTime: '23:00',
    breakMinutes: 60,
    graceMinutes: 5,
    otGraceMinutes: 15,
    standardMinutes: 480,
    isOvernight: false,
    isDefault: false,
    active: true,
  },
  {
    id: 'SHIFT-NIGHT',
    code: 'NIGHT',
    name: 'กะดึก (ข้ามคืน)',
    startTime: '22:00',
    endTime: '07:00',
    breakMinutes: 60,
    graceMinutes: 10,
    otGraceMinutes: 15,
    standardMinutes: 480,
    isOvernight: true,
    isDefault: false,
    active: true,
  },
];

export const DEFAULT_DEPARTMENT_PERMISSIONS: AppPermissionKey[] = [
  'home',
  'staff',
  'form',
  'portal',
];

export function isValidHHmm(val: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(val || '').trim());
}

export function hhmmToMinutes(hhmm: string): number {
  const m = String(hhmm || '').trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!m) return 0;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

export type Roster1515ShiftCode = 'M' | 'A' | 'A1' | 'B' | 'B1' | 'O' | 'HD' | 'PL' | 'SL';

export interface RosterShiftTimeSlot {
  startTime?: string; // Optional HH:mm (e.g. "08:30", "22:00")
  endTime?: string; // Optional HH:mm (e.g. "17:30", "07:00")
}

export interface RosterShiftDefaultSpec {
  label: string;
  startTime?: string;
  endTime?: string;
  isOvernight: boolean;
  isWorkingShift: boolean;
}

export const DEFAULT_ROSTER_SHIFT_TIMES: Record<Roster1515ShiftCode, RosterShiftDefaultSpec> = {
  M: {
    label: 'กะเช้า/ปกติ',
    startTime: '08:30',
    endTime: '17:30',
    isOvernight: false,
    isWorkingShift: true,
  },
  A: {
    label: 'กะเช้าพิเศษ',
    startTime: '07:00',
    endTime: '16:00',
    isOvernight: false,
    isWorkingShift: true,
  },
  A1: {
    label: 'กะบ่าย',
    startTime: '14:00',
    endTime: '23:00',
    isOvernight: false,
    isWorkingShift: true,
  },
  B: {
    label: 'กะเย็น-ดึก',
    startTime: '16:00',
    endTime: '01:00',
    isOvernight: true,
    isWorkingShift: true,
  },
  B1: {
    label: 'กะดึก (ข้ามคืน)',
    startTime: '22:00',
    endTime: '07:00',
    isOvernight: true,
    isWorkingShift: true,
  },
  O: {
    label: 'วันหยุด (Off)',
    isOvernight: false,
    isWorkingShift: false,
  },
  HD: {
    label: 'วันหยุดนักขัตฤกษ์',
    isOvernight: false,
    isWorkingShift: false,
  },
  PL: {
    label: 'ลากิจ / พักร้อน',
    isOvernight: false,
    isWorkingShift: false,
  },
  SL: {
    label: 'ลาป่วย',
    isOvernight: false,
    isWorkingShift: false,
  },
};

export function isOvernightShiftRange(startTime?: string, endTime?: string): boolean {
  if (!startTime || !endTime || !isValidHHmm(startTime) || !isValidHHmm(endTime)) {
    return false;
  }
  return hhmmToMinutes(endTime) <= hhmmToMinutes(startTime);
}

export function computeShiftRangeMinutes(startTime?: string, endTime?: string): number {
  if (!startTime || !endTime || !isValidHHmm(startTime) || !isValidHHmm(endTime)) {
    return 0;
  }
  const startM = hhmmToMinutes(startTime);
  const endM = hhmmToMinutes(endTime);
  const diff = endM - startM;
  return diff > 0 ? diff : diff + 24 * 60;
}

export function formatRosterShiftTimeRange(
  startTime?: string,
  endTime?: string,
  compact = false
): string {
  if (!startTime || !endTime || !isValidHHmm(startTime) || !isValidHHmm(endTime)) {
    return '-';
  }
  const overnight = isOvernightShiftRange(startTime, endTime);
  if (compact) {
    return overnight ? `${startTime}–${endTime} (+1)` : `${startTime}–${endTime}`;
  }
  return overnight ? `${startTime}–${endTime} (ข้ามคืน)` : `${startTime}–${endTime}`;
}

export interface ResolvedRosterShiftTime {
  startTime?: string;
  endTime?: string;
  isOvernight: boolean;
  durationMinutes: number;
  isCustom: boolean;
  label: string;
}

export function resolveRosterShiftTimeRange(
  code: Roster1515ShiftCode,
  cellOverride?: RosterShiftTimeSlot | null,
  memberFallback?: RosterShiftTimeSlot | null
): ResolvedRosterShiftTime {
  const spec = DEFAULT_ROSTER_SHIFT_TIMES[code] || DEFAULT_ROSTER_SHIFT_TIMES.M;

  const hasValidCellOverride =
    Boolean(cellOverride?.startTime && cellOverride?.endTime) &&
    isValidHHmm(cellOverride!.startTime!) &&
    isValidHHmm(cellOverride!.endTime!);

  if (hasValidCellOverride) {
    const startTime = String(cellOverride!.startTime).trim();
    const endTime = String(cellOverride!.endTime).trim();
    const isCustom = startTime !== spec.startTime || endTime !== spec.endTime;
    return {
      startTime,
      endTime,
      isOvernight: isOvernightShiftRange(startTime, endTime),
      durationMinutes: computeShiftRangeMinutes(startTime, endTime),
      isCustom,
      label: formatRosterShiftTimeRange(startTime, endTime),
    };
  }

  if (!spec.isWorkingShift) {
    return {
      startTime: undefined,
      endTime: undefined,
      isOvernight: false,
      durationMinutes: 0,
      isCustom: false,
      label: '-',
    };
  }

  const hasValidMemberFallback =
    Boolean(memberFallback?.startTime && memberFallback?.endTime) &&
    isValidHHmm(memberFallback!.startTime!) &&
    isValidHHmm(memberFallback!.endTime!);

  const startTime = hasValidMemberFallback ? String(memberFallback!.startTime).trim() : spec.startTime;
  const endTime = hasValidMemberFallback ? String(memberFallback!.endTime).trim() : spec.endTime;

  return {
    startTime,
    endTime,
    isOvernight: isOvernightShiftRange(startTime, endTime),
    durationMinutes: computeShiftRangeMinutes(startTime, endTime),
    isCustom: Boolean(
      hasValidMemberFallback && (startTime !== spec.startTime || endTime !== spec.endTime)
    ),
    label: formatRosterShiftTimeRange(startTime, endTime),
  };
}

/**
 * Computes net standard working minutes for a shift.
 * When `isOvernight` is true (or endTime <= startTime), spans across midnight (+1440 min).
 */
export function computeShiftStandardMinutes(
  startTime: string,
  endTime: string,
  breakMinutes = 60,
  isOvernight = false
): number {
  const startM = hhmmToMinutes(startTime);
  const endM = hhmmToMinutes(endTime);
  let span = endM - startM;
  if (isOvernight || span <= 0) {
    span += 24 * 60;
  }
  const safeBreak = Math.max(0, Math.min(240, Math.round(Number(breakMinutes) || 0)));
  return Math.max(60, span - safeBreak);
}

export function normalizeWorkShift(input: Partial<WorkShift>, fallbackIndex = 1): WorkShift {
  const startTime = isValidHHmm(input.startTime || '') ? String(input.startTime).trim() : '08:30';
  const endTime = isValidHHmm(input.endTime || '') ? String(input.endTime).trim() : '17:30';
  const inferredOvernight = hhmmToMinutes(endTime) <= hhmmToMinutes(startTime);
  const isOvernight = typeof input.isOvernight === 'boolean' ? input.isOvernight : inferredOvernight;
  const breakMinutes = Number.isFinite(Number(input.breakMinutes))
    ? Math.max(0, Math.min(240, Math.round(Number(input.breakMinutes))))
    : 60;
  const graceMinutes = Number.isFinite(Number(input.graceMinutes))
    ? Math.max(0, Math.min(120, Math.round(Number(input.graceMinutes))))
    : 5;
  const otGraceMinutes = Number.isFinite(Number(input.otGraceMinutes))
    ? Math.max(0, Math.min(120, Math.round(Number(input.otGraceMinutes))))
    : 15;
  const standardMinutes =
    Number.isFinite(Number(input.standardMinutes)) && Number(input.standardMinutes) >= 60
      ? Math.round(Number(input.standardMinutes))
      : computeShiftStandardMinutes(startTime, endTime, breakMinutes, isOvernight);

  return {
    id: String(input.id || `SHIFT-${String(fallbackIndex).padStart(3, '0')}`).trim(),
    code: String(input.code || `S${fallbackIndex}`).trim().toUpperCase().slice(0, 16),
    name: String(input.name || `กะทำงาน ${fallbackIndex}`).trim().slice(0, 80),
    startTime,
    endTime,
    breakMinutes,
    graceMinutes,
    otGraceMinutes,
    standardMinutes,
    isOvernight,
    isDefault: Boolean(input.isDefault),
    active: input.active !== false,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  };
}

export function resolveShiftForAttendance(params: {
  shiftId?: string | null;
  employee?: Pick<Employee, 'shiftId'> | null;
  shifts?: WorkShift[];
  fallbackPolicy?: AttendancePolicy;
}): WorkShift {
  const list = Array.isArray(params.shifts) && params.shifts.length > 0 ? params.shifts : DEFAULT_WORK_SHIFTS;
  const preferredId = String(params.shiftId || params.employee?.shiftId || '').trim();
  if (preferredId) {
    const matched = list.find((s) => s.id === preferredId);
    if (matched) return normalizeWorkShift(matched);
  }
  const defaultShift = list.find((s) => s.isDefault && s.active !== false) || list.find((s) => s.active !== false) || list[0];
  if (defaultShift) {
    const normalized = normalizeWorkShift(defaultShift);
    // Keep compatibility with legacy AttendancePolicy overrides if default shift is SHIFT-DAY and policy was explicitly set
    if (params.fallbackPolicy && normalized.id === 'SHIFT-DAY') {
      const pol = normalizeAttendancePolicy(params.fallbackPolicy);
      if (pol.shiftStart !== DEFAULT_ATTENDANCE_POLICY.shiftStart || pol.graceMinutes !== DEFAULT_ATTENDANCE_POLICY.graceMinutes) {
        return {
          ...normalized,
          startTime: pol.shiftStart,
          graceMinutes: pol.graceMinutes,
        };
      }
    }
    return normalized;
  }

  const pol = normalizeAttendancePolicy(params.fallbackPolicy || DEFAULT_ATTENDANCE_POLICY);
  return normalizeWorkShift({
    id: 'SHIFT-DAY',
    code: 'DAY',
    name: 'กะปกติ (กลางวัน)',
    startTime: pol.shiftStart,
    endTime: '17:30',
    breakMinutes: 60,
    graceMinutes: pol.graceMinutes,
    otGraceMinutes: 15,
    standardMinutes: 480,
    isOvernight: false,
    isDefault: true,
    active: true,
  });
}

export interface ShiftAttendanceBreakdown {
  shiftId: string;
  shiftName: string;
  isOvernight: boolean;
  shiftStart: string;
  shiftEnd: string;
  graceMinutes: number;
  punctuality: AttendancePunctuality;
  lateMinutes: number;
  grossMinutes: number;
  netWorkMinutes: number;
  regularMinutes: number;
  otMinutes: number;
  workDuration: string;
  regularDuration: string;
  otDuration: string;
}

/**
 * Adds whole days to a YYYY-MM-DD key safely without local timezone drift.
 */
export function addCalendarDaysToDateKey(dateKey: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || '').trim());
  if (!m) return dateKey;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days, 12, 0, 0));
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Computes real-time punctuality (with late grace), total net working minutes,
 * Regular hours vs OT hours, with full support for overnight shifts (isOvernight: true).
 */
export function computeShiftAttendanceBreakdown(params: {
  loginAt?: string | null;
  logoutAt?: string | null;
  workDate?: string | null;
  shift: WorkShift;
}): ShiftAttendanceBreakdown {
  const shift = normalizeWorkShift(params.shift);
  const loginMs = parseStandardDateTimeMs(params.loginAt);
  const logoutMs = parseStandardDateTimeMs(params.logoutAt);

  const datePart =
    (/^\d{4}-\d{2}-\d{2}$/.test(String(params.workDate || '').trim())
      ? String(params.workDate).trim()
      : String(params.loginAt || '').trim().slice(0, 10));

  let punctuality: AttendancePunctuality = 'ON_TIME';
  let lateMinutes = 0;

  const shiftStartMs = /^\d{4}-\d{2}-\d{2}$/.test(datePart)
    ? parseStandardDateTimeMs(`${datePart} ${shift.startTime}:00`)
    : null;

  const endDatePart = shift.isOvernight && /^\d{4}-\d{2}-\d{2}$/.test(datePart)
    ? addCalendarDaysToDateKey(datePart, 1)
    : datePart;
  const shiftEndMs = /^\d{4}-\d{2}-\d{2}$/.test(endDatePart)
    ? parseStandardDateTimeMs(`${endDatePart} ${shift.endTime}:00`)
    : null;

  if (loginMs !== null && shiftStartMs !== null) {
    const diffMs = loginMs - shiftStartMs;
    const graceMs = shift.graceMinutes * 60_000;
    if (diffMs > graceMs) {
      punctuality = 'LATE';
      lateMinutes = Math.max(1, Math.floor(diffMs / 60_000));
    }
  }

  let grossMinutes = 0;
  let netWorkMinutes = 0;
  let regularMinutes = 0;
  let otMinutes = 0;

  if (loginMs !== null && logoutMs !== null && logoutMs >= loginMs) {
    grossMinutes = Math.max(0, Math.round((logoutMs - loginMs) / 60_000));
    // Deduct meal break only when shift span exceeds 4 hours + break (prevents penalizing short emergency callouts)
    const shouldDeductBreak = shift.breakMinutes > 0 && grossMinutes >= 240 + shift.breakMinutes;
    netWorkMinutes = shouldDeductBreak
      ? Math.max(0, grossMinutes - shift.breakMinutes)
      : grossMinutes;

    const afterShiftEndMins =
      shiftEndMs !== null && logoutMs > shiftEndMs
        ? Math.max(0, Math.round((logoutMs - shiftEndMs) / 60_000))
        : 0;
    const overStandardMins = Math.max(0, netWorkMinutes - shift.standardMinutes);

    if (afterShiftEndMins > shift.otGraceMinutes) {
      otMinutes = Math.min(netWorkMinutes, afterShiftEndMins);
    } else if (overStandardMins > shift.otGraceMinutes) {
      otMinutes = overStandardMins;
    } else {
      otMinutes = 0;
    }

    regularMinutes = Math.max(0, netWorkMinutes - otMinutes);
  }

  return {
    shiftId: shift.id,
    shiftName: shift.name,
    isOvernight: shift.isOvernight,
    shiftStart: shift.startTime,
    shiftEnd: shift.endTime,
    graceMinutes: shift.graceMinutes,
    punctuality,
    lateMinutes,
    grossMinutes,
    netWorkMinutes,
    regularMinutes,
    otMinutes,
    workDuration: netWorkMinutes > 0 ? formatWorkDurationThai(netWorkMinutes) : '0 นาที',
    regularDuration: regularMinutes > 0 ? formatWorkDurationThai(regularMinutes) : '0 นาที',
    otDuration: otMinutes > 0 ? formatWorkDurationThai(otMinutes) : '0 นาที',
  };
}

/**
 * Checks if a cross-midnight active shift is still legitimately within its overnight shift window.
 * Prevents auto-closing an overnight employee who checks out after 00:00 (e.g., 07:00 or 09:00 OT).
 */
export function isWithinOvernightShiftWindow(
  log: Pick<AttendanceLog, 'loginAt' | 'workDate' | 'isOvernight'>,
  nowMs: number,
  maxHours = 18
): boolean {
  if (!log.isOvernight) return false;
  const loginMs = parseStandardDateTimeMs(log.loginAt);
  if (loginMs === null) return false;
  const elapsedMs = nowMs - loginMs;
  return elapsedMs >= 0 && elapsedMs <= maxHours * 60 * 60 * 1000;
}

/**
 * Partitions Attendance_Logs to enforce the 500-row cap (Auto-Archive System).
 * - Always keeps all active `WORKING` shifts in `activeLogs`.
 * - Keeps newest completed/closed shifts up to `maxActiveRows`.
 * - Moves older overflow rows into `archivedLogs` for `Attendance_Logs_Archive`.
 */
export function partitionAttendanceForArchive(
  logs: AttendanceLog[],
  maxActiveRows = ATTENDANCE_ARCHIVE_THRESHOLD
): {
  activeLogs: AttendanceLog[];
  archivedLogs: AttendanceLog[];
  movedCount: number;
} {
  const safeMax = Math.max(10, Math.round(Number(maxActiveRows) || ATTENDANCE_ARCHIVE_THRESHOLD));
  if (!Array.isArray(logs) || logs.length <= safeMax) {
    return {
      activeLogs: Array.isArray(logs) ? [...logs] : [],
      archivedLogs: [],
      movedCount: 0,
    };
  }

  // Sort newest first by loginAt descending
  const sorted = [...logs].sort((a, b) => String(b.loginAt || '').localeCompare(String(a.loginAt || '')));
  const workingRows = sorted.filter((l) => l.status === 'WORKING');
  const closedRows = sorted.filter((l) => l.status !== 'WORKING');

  const closedKeepLimit = Math.max(0, safeMax - workingRows.length);
  const keptClosed = closedRows.slice(0, closedKeepLimit);
  const archivedLogs = closedRows.slice(closedKeepLimit);

  const activeLogs = [...workingRows, ...keptClosed].sort((a, b) =>
    String(b.loginAt || '').localeCompare(String(a.loginAt || ''))
  );

  return {
    activeLogs,
    archivedLogs,
    movedCount: archivedLogs.length,
  };
}

/**
 * Builds standard 1-company corporate DepartmentConfig list (8 standard departments)
 * merged with any existing employee departments so custom departments are never lost.
 */
export function buildInitialDepartments(
  existingEmployees: Array<Pick<Employee, 'department'>> = []
): DepartmentConfig[] {
  const now = new Date().toISOString();
  const standard = buildStandardCompanyDepartmentConfigs();
  const seen = new Set(standard.map((d) => d.name.trim().toLowerCase()));
  const extras: DepartmentConfig[] = [];
  let seq = standard.length;

  for (const emp of existingEmployees) {
    const deptName = String(emp.department || '')
      .trim()
      .replace(/ฝ่ายอาคารสถานที่/g, 'ฝ่ายอาคาร');
    if (!deptName || seen.has(deptName.toLowerCase())) continue;
    seen.add(deptName.toLowerCase());
    seq += 1;
    extras.push({
      id: `DEPT-${String(seq).padStart(3, '0')}`,
      name: deptName,
      defaultAccessRole: 'Staff',
      defaultPermissions: [...DEFAULT_DEPARTMENT_PERMISSIONS],
      defaultShiftId: 'SHIFT-DAY',
      active: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  return [...standard, ...extras];
}

/**
 * Auto Department & Permission Sync helper:
 * Ensures any department name exists in `departments`, preserving existing configs
 * or automatically registering a new DepartmentConfig with normalized permissions.
 */
export function ensureDepartmentSynced(
  departments: DepartmentConfig[],
  input: {
    name: string;
    defaultAccessRole?: UserAccessRole;
    defaultPermissions?: AppPermissionKey[];
    defaultGranular?: GranularPermissions;
    defaultShiftId?: string;
  }
): {
  departments: DepartmentConfig[];
  department: DepartmentConfig;
  created: boolean;
} {
  const cleanedName = String(input.name || '')
    .trim()
    .replace(/ฝ่ายอาคารสถานที่/g, 'ฝ่ายอาคาร')
    .slice(0, 120);

  const list = Array.isArray(departments) ? [...departments] : [];
  const existingIndex = list.findIndex(
    (d) => d.name.trim().toLowerCase() === cleanedName.toLowerCase()
  );

  const now = new Date().toISOString();
  if (existingIndex !== -1) {
    const existing = list[existingIndex];
    const updated: DepartmentConfig = {
      ...existing,
      active: true,
      defaultAccessRole: input.defaultAccessRole ?? existing.defaultAccessRole,
      defaultPermissions:
        Array.isArray(input.defaultPermissions) && input.defaultPermissions.length > 0
          ? Array.from(new Set(input.defaultPermissions))
          : existing.defaultPermissions,
      defaultGranular: input.defaultGranular ?? existing.defaultGranular,
      defaultShiftId: input.defaultShiftId ?? existing.defaultShiftId,
      updatedAt: now,
    };
    list[existingIndex] = updated;
    return { departments: list, department: updated, created: false };
  }

  let maxNum = 0;
  for (const d of list) {
    const m = String(d.id || '').match(/DEPT-(\d+)/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }

  const nextRole: UserAccessRole =
    input.defaultAccessRole === 'Admin'
      ? 'Admin'
      : input.defaultAccessRole === 'Dept Head'
        ? 'Dept Head'
        : 'Staff';
  const nextPerms: AppPermissionKey[] =
    nextRole === 'Admin'
      ? ['home', 'form', 'customer', 'staff', 'portal', 'strack', 'quotations', 'summary', 'employees', 'settings']
      : Array.isArray(input.defaultPermissions) && input.defaultPermissions.length > 0
        ? Array.from(new Set(input.defaultPermissions))
        : [...DEFAULT_DEPARTMENT_PERMISSIONS];

  const createdDept: DepartmentConfig = {
    id: `DEPT-${String(maxNum + 1).padStart(3, '0')}`,
    name: cleanedName,
    defaultAccessRole: nextRole,
    defaultPermissions: nextPerms,
    defaultGranular:
      input.defaultGranular
        ? { ...input.defaultGranular }
        : nextRole === 'Admin'
        ? {
            assignedJobsOnly: false,
            canEditPrices: true,
            canApprovePR: true,
            canDeleteRecords: true,
            canViewFinancials: true,
            canViewAuditLogs: true,
          }
        : nextRole === 'Dept Head'
          ? {
              assignedJobsOnly: false,
              canEditPrices: false,
              canApprovePR: true,
              canDeleteRecords: false,
              canViewFinancials: false,
              canViewAuditLogs: true,
            }
          : {
              assignedJobsOnly: false,
              canEditPrices: false,
              canApprovePR: false,
              canDeleteRecords: false,
              canViewFinancials: false,
              canViewAuditLogs: false,
            },
    defaultShiftId: input.defaultShiftId || 'SHIFT-DAY',
    active: true,
    createdAt: now,
    updatedAt: now,
  };

  list.push(createdDept);
  return { departments: list, department: createdDept, created: true };
}

/**
 * Merges configured DepartmentConfig names with legacy REPAIR_DEPARTMENTS into a clean dropdown list.
 */
export function getMergedDepartmentOptions(departments?: DepartmentConfig[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const d of departments || []) {
    if (d.active === false) continue;
    const name = String(d.name || '').trim();
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      out.push(name);
    }
  }
  for (const legacy of REPAIR_DEPARTMENTS) {
    const name = String(legacy || '').trim();
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      out.push(name);
    }
  }
  return out;
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  Plus,
  RotateCcw,
  ShieldCheck,
  Table2,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Employee } from '../../types';
import {
  DEFAULT_ROSTER_SHIFT_TIMES,
  computeShiftRangeMinutes,
  formatRosterShiftTimeRange,
  isOvernightShiftRange,
  isValidHHmm,
  resolveRosterShiftTimeRange,
  type Roster1515ShiftCode,
  type RosterShiftTimeSlot,
} from '../../utils/shiftOtLogic';
import { safeStorageGet, safeStorageSet } from '../../utils/safeStorage';
import { reportRbacDenied, reportValidationError } from '../../utils/actionFeedback';

export type RosterShiftCode = Roster1515ShiftCode;
export type { RosterShiftTimeSlot };
export {
  DEFAULT_ROSTER_SHIFT_TIMES,
  formatRosterShiftTimeRange,
  isOvernightShiftRange,
  resolveRosterShiftTimeRange,
};

export const ROSTER_SHIFT_CODES: readonly RosterShiftCode[] = [
  'M',
  'A',
  'A1',
  'B',
  'B1',
  'O',
  'HD',
  'PL',
  'SL',
];

const SHIFT_BADGE_STYLES: Record<RosterShiftCode, string> = {
  M: 'bg-blue-100 text-blue-800 border-blue-200',
  A: 'bg-violet-100 text-violet-800 border-violet-200',
  A1: 'bg-violet-200 text-violet-900 border-violet-300',
  B: 'bg-amber-100 text-amber-800 border-amber-200',
  B1: 'bg-orange-100 text-orange-800 border-orange-200',
  O: 'bg-slate-100 text-slate-700 border-slate-200',
  HD: 'bg-rose-100 text-rose-800 border-rose-200',
  PL: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  SL: 'bg-cyan-100 text-cyan-800 border-cyan-200',
};

export interface RosterMemberRow {
  id: string;
  employeeId: string;
  name: string;
  roleLabel: string;
  department: string;
  shifts: Record<string, RosterShiftCode>;
  /** Optional default start/end time (HH:mm) for this member; falls back to shift-code default when omitted */
  startTime?: string;
  endTime?: string;
  /** Optional per-date time overrides (HH:mm); omitted on legacy stored rosters without breaking them */
  shiftTimes?: Record<string, RosterShiftTimeSlot>;
}

export interface RosterCycleData {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD (typically 15th)
  endDate: string; // YYYY-MM-DD (typically 15th next month)
  dates: string[];
  department: string;
  members: RosterMemberRow[];
  createdAt: string;
  createdBy: string;
}

export interface RosterAuditEntryInput {
  reason: string;
  date: string;
  beforeCode: string;
  afterCode: string;
  targetName: string;
  startTime?: string;
  endTime?: string;
}

const ROSTER_STORAGE_KEY = 'technician_os_shift_roster_1515_v1';

function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildCycle1515Dates(startIso?: string): {
  startDate: string;
  endDate: string;
  dates: string[];
} {
  let start: Date;
  if (startIso && /^\d{4}-\d{2}-\d{2}$/.test(startIso)) {
    const [y, m, d] = startIso.split('-').map(Number);
    start = new Date(y, m - 1, d, 12, 0, 0, 0);
  } else {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getDate() >= 15 ? now.getMonth() : now.getMonth() - 1;
    start = new Date(year, month, 15, 12, 0, 0, 0);
  }

  const end = new Date(start.getFullYear(), start.getMonth() + 1, 15, 12, 0, 0, 0);
  const dates: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor <= end && dates.length < 33) {
    dates.push(formatIsoDate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }

  return {
    startDate: dates[0] || formatIsoDate(start),
    endDate: dates[dates.length - 1] || formatIsoDate(end),
    dates,
  };
}

function buildDefaultShiftsForMember(dates: string[], offset: number): Record<string, RosterShiftCode> {
  const pattern: RosterShiftCode[] = ['M', 'M', 'A', 'A', 'B', 'B', 'O'];
  const map: Record<string, RosterShiftCode> = {};
  dates.forEach((d, idx) => {
    map[d] = pattern[(idx + offset) % pattern.length];
  });
  return map;
}

function formatDurationHours(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '-';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hrs} ชม. ${mins} น.` : `${hrs} ชม.`;
}

function readStoredRoster(department: string, employees: Employee[], actorName: string): RosterCycleData {
  const parsed = safeStorageGet<RosterCycleData | null>(ROSTER_STORAGE_KEY, null);
  if (parsed && Array.isArray(parsed.dates) && Array.isArray(parsed.members)) {
    // Legacy records without startTime/endTime/shiftTimes remain 100% valid
    return parsed;
  }

  const cycle = buildCycle1515Dates();
  const seedMembers: RosterMemberRow[] =
    employees.length > 0
      ? employees.slice(0, 6).map((emp, idx) => ({
          id: `RM-${emp.id}`,
          employeeId: emp.id,
          name: emp.name,
          roleLabel: emp.role || 'ช่างเทคนิค',
          department: emp.department || department,
          shifts: buildDefaultShiftsForMember(cycle.dates, idx),
        }))
      : [
          {
            id: 'RM-SEED-1',
            employeeId: 'CHIEF-01',
            name: 'หัวหน้าช่างอาคาร',
            roleLabel: 'หัวหน้าช่างอาคาร (CHIEF_ENG)',
            department,
            shifts: buildDefaultShiftsForMember(cycle.dates, 0),
          },
          {
            id: 'RM-SEED-2',
            employeeId: 'TECH-01',
            name: 'ช่างสมชาย (กะเช้า/บ่าย)',
            roleLabel: 'ช่างอาคาร',
            department,
            shifts: buildDefaultShiftsForMember(cycle.dates, 2),
          },
          {
            id: 'RM-SEED-3',
            employeeId: 'TECH-02',
            name: 'ช่างวิชัย (กะบ่าย/ดึก)',
            roleLabel: 'ช่างอาคาร',
            department,
            shifts: buildDefaultShiftsForMember(cycle.dates, 4),
          },
        ];

  return {
    id: `CYCLE-${cycle.startDate}`,
    title: `รอบกะ 15–15 (${cycle.startDate} ถึง ${cycle.endDate})`,
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    dates: cycle.dates,
    department,
    members: seedMembers,
    createdAt: new Date().toISOString(),
    createdBy: actorName,
  };
}

interface ShiftRoster1515BoardProps {
  department: string;
  employees: Employee[];
  canManageRoster: boolean;
  actorName: string;
  onAppendShiftAudit: (entry: RosterAuditEntryInput) => void;
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

interface ActiveTimeEditorTarget {
  memberId: string;
  memberName: string;
  date: string;
  code: RosterShiftCode;
  startTime: string;
  endTime: string;
}

export const ShiftRoster1515Board: React.FC<ShiftRoster1515BoardProps> = ({
  department,
  employees,
  canManageRoster,
  actorName,
  onAppendShiftAudit,
  onNotify,
}) => {
  const [roster, setRoster] = useState<RosterCycleData>(() =>
    readStoredRoster(department, employees, actorName)
  );
  const [editReason, setEditReason] = useState('');
  const [showNewCycleForm, setShowNewCycleForm] = useState(false);
  const [newStartDate, setNewStartDate] = useState(() => buildCycle1515Dates().startDate);
  const [newCycleTitle, setNewCycleTitle] = useState('');

  // Add technician to roster state (including optional default startTime/endTime)
  const [showAddMember, setShowAddMember] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [customMemberName, setCustomMemberName] = useState('');
  const [customMemberRole, setCustomMemberRole] = useState('ช่างอาคาร');
  const [defaultNewCode, setDefaultNewCode] = useState<RosterShiftCode>('M');
  const [newMemberStartTime, setNewMemberStartTime] = useState(
    DEFAULT_ROSTER_SHIFT_TIMES.M.startTime || '08:30'
  );
  const [newMemberEndTime, setNewMemberEndTime] = useState(
    DEFAULT_ROSTER_SHIFT_TIMES.M.endTime || '17:30'
  );

  // Per-cell time editor modal state
  const [timeEditor, setTimeEditor] = useState<ActiveTimeEditorTarget | null>(null);
  const [timeEditorError, setTimeEditorError] = useState('');

  // Mobile-first view mode + fullscreen modal
  const [viewMode, setViewMode] = useState<'card' | 'table'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'card' : 'table'
  );
  const [cardGroupBy, setCardGroupBy] = useState<'date' | 'member'>('date');
  const [selectedCardDate, setSelectedCardDate] = useState<string>(() => {
    const todayIso = formatIsoDate(new Date());
    return roster.dates.includes(todayIso) ? todayIso : roster.dates[0] || '';
  });
  const [selectedCardMemberId, setSelectedCardMemberId] = useState<string>(
    () => roster.members[0]?.id || ''
  );
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  useEffect(() => {
    if (roster.dates.length === 0) return;
    setSelectedCardDate((prev) => {
      if (prev && roster.dates.includes(prev)) return prev;
      const todayIso = formatIsoDate(new Date());
      return roster.dates.includes(todayIso) ? todayIso : roster.dates[0];
    });
  }, [roster.dates]);

  useEffect(() => {
    if (roster.members.length === 0) {
      setSelectedCardMemberId('');
      return;
    }
    setSelectedCardMemberId((prev) =>
      prev && roster.members.some((m) => m.id === prev) ? prev : roster.members[0].id
    );
  }, [roster.members]);

  useEffect(() => {
    safeStorageSet(ROSTER_STORAGE_KEY, roster);
  }, [roster]);

  const availableEmployeesToAdd = useMemo(() => {
    const existingIds = new Set(roster.members.map((m) => m.employeeId));
    return employees.filter((e) => !existingIds.has(e.id));
  }, [employees, roster.members]);

  const handleDefaultNewCodeChange = (nextCode: RosterShiftCode) => {
    setDefaultNewCode(nextCode);
    const spec = DEFAULT_ROSTER_SHIFT_TIMES[nextCode];
    setNewMemberStartTime(spec?.startTime || '');
    setNewMemberEndTime(spec?.endTime || '');
  };

  const handleCreateNewCycle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageRoster) {
      onNotify?.('บทบาทนี้ไม่มีสิทธิ์สร้างตารางกะใหม่', 'error');
      return;
    }
    const cycle = buildCycle1515Dates(newStartDate);
    const title =
      newCycleTitle.trim() || `รอบกะ 15–15 (${cycle.startDate} ถึง ${cycle.endDate})`;
    const nextMembers = roster.members.map((m, idx) => ({
      ...m,
      shifts: buildDefaultShiftsForMember(cycle.dates, idx),
      shiftTimes: undefined,
    }));
    const created: RosterCycleData = {
      id: `CYCLE-${Date.now()}`,
      title,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      dates: cycle.dates,
      department,
      members: nextMembers,
      createdAt: new Date().toISOString(),
      createdBy: actorName,
    };
    setRoster(created);
    onAppendShiftAudit({
      date: cycle.startDate,
      targetName: `ทั้งแผนก (${(Number(nextMembers.length) || 0).toLocaleString('th-TH')} คน)`,
      beforeCode: roster.title,
      afterCode: title,
      reason: editReason.trim() || `สร้างตารางกะ 15–15 ใหม่โดย ${actorName}`,
    });
    setShowNewCycleForm(false);
    setNewCycleTitle('');
    onNotify?.(`สร้างตารางกะใหม่ "${title}" เรียบร้อยแล้ว`, 'success');
  };

  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageRoster) {
      onNotify?.('บทบาทนี้ไม่มีสิทธิ์เพิ่มรายชื่อช่างลงตารางกะ', 'error');
      return;
    }

    let name = customMemberName.trim();
    let roleLabel = customMemberRole.trim() || 'ช่างอาคาร';
    let employeeId = `STAFF-${Date.now().toString(36).toUpperCase()}`;

    if (selectedEmployeeId) {
      const emp = employees.find((item) => item.id === selectedEmployeeId);
      if (emp) {
        name = emp.name;
        roleLabel = emp.role || 'ช่างอาคาร';
        employeeId = emp.id;
      }
    }

    if (!name) {
      onNotify?.('กรุณาเลือกพนักงานหรือพิมพ์ชื่อช่างที่ต้องการเพิ่ม', 'error');
      return;
    }

    const startTrimmed = newMemberStartTime.trim();
    const endTrimmed = newMemberEndTime.trim();
    const hasCustomTimes = Boolean(startTrimmed || endTrimmed);
    if (hasCustomTimes && (!isValidHHmm(startTrimmed) || !isValidHHmm(endTrimmed))) {
      onNotify?.('กรุณาระบุเวลาเริ่ม-เลิกกะให้ครบทั้ง 2 ช่องในรูปแบบ HH:mm (เช่น 08:30–17:30)', 'error');
      return;
    }

    const shifts: Record<string, RosterShiftCode> = {};
    const shiftTimes: Record<string, RosterShiftTimeSlot> = {};
    const defaultSpec = DEFAULT_ROSTER_SHIFT_TIMES[defaultNewCode];
    const resolvedStart = hasCustomTimes ? startTrimmed : defaultSpec.startTime;
    const resolvedEnd = hasCustomTimes ? endTrimmed : defaultSpec.endTime;

    for (const d of roster.dates) {
      shifts[d] = defaultNewCode;
      if (resolvedStart && resolvedEnd) {
        shiftTimes[d] = { startTime: resolvedStart, endTime: resolvedEnd };
      }
    }

    const newRow: RosterMemberRow = {
      id: `RM-${Date.now()}`,
      employeeId,
      name,
      roleLabel,
      department,
      shifts,
      ...(resolvedStart && resolvedEnd
        ? {
            startTime: resolvedStart,
            endTime: resolvedEnd,
            shiftTimes,
          }
        : {}),
    };

    setRoster((prev) => ({
      ...prev,
      members: [...prev.members, newRow],
    }));

    const timeNote =
      resolvedStart && resolvedEnd
        ? ` ${formatRosterShiftTimeRange(resolvedStart, resolvedEnd)}`
        : '';

    onAppendShiftAudit({
      date: roster.startDate,
      targetName: name,
      beforeCode: 'ยังไม่มีในตารางกะ',
      afterCode: `เพิ่มเข้าตาราง (กะเริ่มต้น ${defaultNewCode}${timeNote})`,
      startTime: resolvedStart,
      endTime: resolvedEnd,
      reason: editReason.trim() || `เพิ่มรายชื่อช่าง "${name}" ลงตารางกะ 15–15`,
    });

    setSelectedEmployeeId('');
    setCustomMemberName('');
    setShowAddMember(false);
    onNotify?.(`เพิ่ม "${name}" ลงตารางกะ 15–15 เรียบร้อยแล้ว`, 'success');
  };

  const handleChangeMemberShift = (
    member: RosterMemberRow,
    date: string,
    nextCode: RosterShiftCode
  ) => {
    if (!canManageRoster) {
      onNotify?.('บทบาทนี้ไม่มีสิทธิ์แก้ไขรหัสกะ 15–15', 'error');
      return;
    }
    const prevCode = member.shifts[date] || 'M';
    if (prevCode === nextCode) return;

    const prevResolved = resolveRosterShiftTimeRange(
      prevCode,
      member.shiftTimes?.[date],
      { startTime: member.startTime, endTime: member.endTime }
    );
    const nextSpec = DEFAULT_ROSTER_SHIFT_TIMES[nextCode];
    const nextTimeSlot: RosterShiftTimeSlot | undefined =
      nextSpec.startTime && nextSpec.endTime
        ? { startTime: nextSpec.startTime, endTime: nextSpec.endTime }
        : undefined;

    setRoster((prev) => ({
      ...prev,
      members: prev.members.map((m) => {
        if (m.id !== member.id) return m;
        const nextTimes = { ...(m.shiftTimes || {}) };
        if (nextTimeSlot) {
          nextTimes[date] = nextTimeSlot;
        } else {
          delete nextTimes[date];
        }
        return {
          ...m,
          shifts: { ...m.shifts, [date]: nextCode },
          shiftTimes: Object.keys(nextTimes).length > 0 ? nextTimes : undefined,
        };
      }),
    }));

    const beforeLabel = prevResolved.startTime
      ? `${prevCode} (${formatRosterShiftTimeRange(prevResolved.startTime, prevResolved.endTime, true)})`
      : prevCode;
    const afterLabel = nextTimeSlot
      ? `${nextCode} (${formatRosterShiftTimeRange(nextTimeSlot.startTime, nextTimeSlot.endTime, true)})`
      : nextCode;

    onAppendShiftAudit({
      date,
      targetName: member.name,
      beforeCode: beforeLabel,
      afterCode: afterLabel,
      startTime: nextTimeSlot?.startTime,
      endTime: nextTimeSlot?.endTime,
      reason:
        editReason.trim() ||
        `ปรับรหัสกะของ ${member.name} วันที่ ${date} (${beforeLabel} → ${afterLabel}) โดย ${actorName}`,
    });

    onNotify?.(
      `อัปเดตกะของ ${member.name} (${date}): ${beforeLabel} → ${afterLabel} พร้อมบันทึก Audit Log แล้ว`,
      'success'
    );
  };

  const openCellTimeEditor = (member: RosterMemberRow, date: string) => {
    if (!canManageRoster) return;
    const code = member.shifts[date] || 'M';
    const resolved = resolveRosterShiftTimeRange(code, member.shiftTimes?.[date], {
      startTime: member.startTime,
      endTime: member.endTime,
    });
    const fallbackSpec = DEFAULT_ROSTER_SHIFT_TIMES[code];
    setTimeEditorError('');
    setTimeEditor({
      memberId: member.id,
      memberName: member.name,
      date,
      code,
      startTime: resolved.startTime || fallbackSpec.startTime || '08:30',
      endTime: resolved.endTime || fallbackSpec.endTime || '17:30',
    });
  };

  const handleSaveCellTime = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageRoster) {
      reportRbacDenied(
        'แก้ไขเวลากะ 15-15',
        'STAFF (อ่านอย่างเดียว)',
        'เฉพาะหัวหน้าช่าง / ผู้จัดการอาคาร / ผู้ดูแลระบบเท่านั้น'
      );
      return;
    }
    if (!timeEditor) return;
    setTimeEditorError('');

    const startTrimmed = timeEditor.startTime.trim();
    const endTrimmed = timeEditor.endTime.trim();
    if (!isValidHHmm(startTrimmed) || !isValidHHmm(endTrimmed)) {
      const msg = 'กรุณาระบุเวลาเริ่มและเวลาเลิกกะให้ถูกต้องในรูปแบบ HH:mm (เช่น 08:30 และ 17:30)';
      setTimeEditorError(msg);
      reportValidationError('แก้ไขเวลากะ 15-15', ['เวลาเริ่มกะ (HH:mm)', 'เวลาเลิกกะ (HH:mm)'], msg);
      return;
    }

    const member = roster.members.find((m) => m.id === timeEditor.memberId);
    if (!member) {
      setTimeEditor(null);
      return;
    }

    const prevResolved = resolveRosterShiftTimeRange(
      timeEditor.code,
      member.shiftTimes?.[timeEditor.date],
      { startTime: member.startTime, endTime: member.endTime }
    );

    setRoster((prev) => ({
      ...prev,
      members: prev.members.map((m) => {
        if (m.id !== member.id) return m;
        return {
          ...m,
          shiftTimes: {
            ...(m.shiftTimes || {}),
            [timeEditor.date]: {
              startTime: startTrimmed,
              endTime: endTrimmed,
            },
          },
        };
      }),
    }));

    const beforeText = `${timeEditor.code} (${prevResolved.label})`;
    const afterRange = formatRosterShiftTimeRange(startTrimmed, endTrimmed);
    const afterText = `${timeEditor.code} (${afterRange})`;

    onAppendShiftAudit({
      date: timeEditor.date,
      targetName: member.name,
      beforeCode: beforeText,
      afterCode: afterText,
      startTime: startTrimmed,
      endTime: endTrimmed,
      reason:
        editReason.trim() ||
        `ปรับช่วงเวลากะของ ${member.name} วันที่ ${timeEditor.date} (${beforeText} → ${afterText}) โดย ${actorName}`,
    });

    setTimeEditor(null);
    onNotify?.(
      `อัปเดตช่วงเวลากะ ${member.name} (${timeEditor.date}) เป็น ${afterRange} เรียบร้อยแล้ว`,
      'success'
    );
  };

  const handleResetCellTimeToDefault = () => {
    if (!canManageRoster) {
      reportRbacDenied(
        'รีเซ็ตเวลากะ 15-15',
        'STAFF (อ่านอย่างเดียว)',
        'เฉพาะหัวหน้าช่าง / ผู้จัดการอาคาร / ผู้ดูแลระบบเท่านั้น'
      );
      return;
    }
    if (!timeEditor) return;
    const member = roster.members.find((m) => m.id === timeEditor.memberId);
    if (!member) {
      setTimeEditor(null);
      return;
    }
    const spec = DEFAULT_ROSTER_SHIFT_TIMES[timeEditor.code];
    setRoster((prev) => ({
      ...prev,
      members: prev.members.map((m) => {
        if (m.id !== member.id || !m.shiftTimes) return m;
        const nextTimes = { ...m.shiftTimes };
        delete nextTimes[timeEditor.date];
        return {
          ...m,
          shiftTimes: Object.keys(nextTimes).length > 0 ? nextTimes : undefined,
        };
      }),
    }));
    const defaultRange = formatRosterShiftTimeRange(spec.startTime, spec.endTime);
    onAppendShiftAudit({
      date: timeEditor.date,
      targetName: member.name,
      beforeCode: `${timeEditor.code} (${formatRosterShiftTimeRange(timeEditor.startTime, timeEditor.endTime)})`,
      afterCode: `${timeEditor.code} (ค่าเริ่มต้น ${defaultRange})`,
      startTime: spec.startTime,
      endTime: spec.endTime,
      reason:
        editReason.trim() ||
        `รีเซ็ตช่วงเวลากะของ ${member.name} วันที่ ${timeEditor.date} กลับเป็นค่าเริ่มต้น (${defaultRange})`,
    });
    setTimeEditor(null);
    onNotify?.(`รีเซ็ตช่วงเวลากะเป็นค่าเริ่มต้น (${defaultRange}) เรียบร้อยแล้ว`, 'success');
  };

  const handleRemoveMember = (member: RosterMemberRow) => {
    if (!canManageRoster) {
      reportRbacDenied(
        'นำรายชื่อออกจากตารางกะ 15-15',
        'STAFF (อ่านอย่างเดียว)',
        'เฉพาะหัวหน้าช่าง / ผู้จัดการอาคาร / ผู้ดูแลระบบเท่านั้น'
      );
      return;
    }
    setRoster((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.id !== member.id),
    }));
    onAppendShiftAudit({
      date: roster.startDate,
      targetName: member.name,
      beforeCode: 'อยู่ในตารางกะ 15–15',
      afterCode: 'นำออกจากตาราง',
      reason: editReason.trim() || `นำรายชื่อ ${member.name} ออกจากตารางกะ 15–15`,
    });
    onNotify?.(`นำ "${member.name}" ออกจากตารางกะแล้ว`, 'success');
  };

  const newMemberOvernight = isOvernightShiftRange(newMemberStartTime, newMemberEndTime);
  const newMemberMinutes = computeShiftRangeMinutes(newMemberStartTime, newMemberEndTime);

  return (
    <div className="rounded-2xl border border-blue-200 bg-white p-4 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Users className="h-4 w-4 text-[#0B3D91]" />
            <h3 className="text-sm font-bold text-slate-900">
              ตารางจัดกะทีมงาน รอบ 15–15 ({roster.title})
            </h3>
            {canManageRoster ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                <ShieldCheck className="h-3 w-3" />
                ปลดล็อกสิทธิ์จัดกะ (CHIEF_ENG / MANAGER / ADMIN)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600">
                <Lock className="h-3 w-3" />
                อ่านอย่างเดียว (เฉพาะหัวหน้าช่าง/ผู้จัดการ)
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            เปลี่ยนรหัสกะและช่วงเวลาเข้า–ออก (`startTime`–`endTime`, รองรับกะข้ามคืน) พร้อมบันทึก Audit Log (`before → after`) · ข้อมูลกะเดิมที่ไม่มีเวลาระบบเติมค่าเริ่มต้นให้อัตโนมัติ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Toggle + Fullscreen */}
          <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('card')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                viewMode === 'card'
                  ? 'bg-[#0B3D91] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              โหมดมือถือ (การ์ด)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                viewMode === 'table'
                  ? 'bg-[#0B3D91] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              โหมดตารางเต็ม
            </button>
          </div>
          <button
            type="button"
            onClick={() => setFullscreenOpen(true)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            ขยายเต็มจอ
          </button>

          {canManageRoster && (
            <>
              <button
                type="button"
                onClick={() => {
                  setShowNewCycleForm((v) => !v);
                  setShowAddMember(false);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <CalendarPlus className="h-3.5 w-3.5 text-[#0B3D91]" />
                สร้างตารางกะ 15–15 ใหม่
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAddMember((v) => !v);
                  setShowNewCycleForm(false);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3 text-xs font-bold text-white hover:bg-[#1565C0]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                เพิ่มช่างลงตาราง
              </button>
            </>
          )}
        </div>
      </div>

      {/* Shift Code & Default Time Legend */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-[10px]">
        <span className="inline-flex items-center gap-1 font-bold text-slate-600 mr-1">
          <Clock className="h-3 w-3 text-[#0B3D91]" />
          เวลามาตรฐานตามกะ:
        </span>
        {ROSTER_SHIFT_CODES.map((code) => {
          const spec = DEFAULT_ROSTER_SHIFT_TIMES[code];
          return (
            <span
              key={code}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${SHIFT_BADGE_STYLES[code]}`}
            >
              <strong className="font-mono">{code}</strong>
              <span>
                {spec.startTime && spec.endTime
                  ? `${spec.startTime}–${spec.endTime}`
                  : spec.label}
              </span>
              {spec.isOvernight && (
                <Moon className="h-2.5 w-2.5 shrink-0" aria-label="กะข้ามคืน" />
              )}
            </span>
          );
        })}
      </div>

      {/* Reason input for Shift Roster Audit Trail */}
      {canManageRoster && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl bg-slate-50 p-3 border border-slate-200">
          <label className="text-xs font-bold text-slate-700 shrink-0">
            เหตุผลการปรับกะ (บันทึกลง Audit Log):
          </label>
          <input
            type="text"
            value={editReason}
            onChange={(e) => setEditReason(e.target.value)}
            placeholder="เช่น สลับกะแทนช่างลาป่วย / จัดกำลังคนวันตรวจ Fire Pump (เว้นว่างจะใช้ข้อความอัตโนมัติ)"
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs focus:border-[#0B3D91] focus:outline-none"
          />
        </div>
      )}

      {/* Create New 15-15 Cycle Form */}
      {canManageRoster && showNewCycleForm && (
        <form
          onSubmit={handleCreateNewCycle}
          className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-3"
        >
          <div className="text-xs font-bold text-slate-900">สร้างรอบตารางกะ 15–15 ใหม่</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                วันเริ่มต้นรอบ (แนะนำวันที่ 15)
              </label>
              <input
                type="date"
                value={newStartDate}
                onChange={(e) => setNewStartDate(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                ชื่อรอบตารางกะ (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={newCycleTitle}
                onChange={(e) => setNewCycleTitle(e.target.value)}
                placeholder="เช่น รอบกะ 15 ธ.ค. – 15 ม.ค. ทีมช่างอาคาร"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewCycleForm(false)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#0B3D91] px-4 py-1.5 text-xs font-bold text-white"
            >
              ยืนยันสร้างตารางกะใหม่
            </button>
          </div>
        </form>
      )}

      {/* Add Member to Roster Form */}
      {canManageRoster && showAddMember && (
        <form
          onSubmit={handleAddMember}
          className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-3"
        >
          <div className="text-xs font-bold text-slate-900">
            เพิ่มรายชื่อช่าง / พนักงานลงตารางกะ 15–15
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                เลือกจากรายชื่อพนักงาน
              </label>
              <select
                value={selectedEmployeeId}
                onChange={(e) => setSelectedEmployeeId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
              >
                <option value="">-- หรือพิมพ์ชื่อใหม่ด้านขวา --</option>
                {availableEmployeesToAdd.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.role})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                หรือพิมพ์ชื่อช่างใหม่
              </label>
              <input
                type="text"
                value={customMemberName}
                onChange={(e) => setCustomMemberName(e.target.value)}
                disabled={Boolean(selectedEmployeeId)}
                placeholder="เช่น ช่างเอกชัย"
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">ตำแหน่ง</label>
              <input
                type="text"
                value={customMemberRole}
                onChange={(e) => setCustomMemberRole(e.target.value)}
                disabled={Boolean(selectedEmployeeId)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">กะเริ่มต้น</label>
              <select
                value={defaultNewCode}
                onChange={(e) => handleDefaultNewCodeChange(e.target.value as RosterShiftCode)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
              >
                {ROSTER_SHIFT_CODES.map((c) => {
                  const spec = DEFAULT_ROSTER_SHIFT_TIMES[c];
                  return (
                    <option key={c} value={c}>
                      กะ {c} {spec.startTime && spec.endTime ? `(${spec.startTime}–${spec.endTime})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                เวลาเริ่มกะ (ไม่บังคับ)
              </label>
              <input
                type="time"
                value={newMemberStartTime}
                onChange={(e) => setNewMemberStartTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                เวลาเลิกกะ (ไม่บังคับ)
              </label>
              <input
                type="time"
                value={newMemberEndTime}
                onChange={(e) => setNewMemberEndTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs"
              />
            </div>
          </div>

          {newMemberStartTime && newMemberEndTime && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 border border-slate-200 font-mono font-semibold">
                <Clock className="h-3 w-3 text-[#0B3D91]" />
                {formatRosterShiftTimeRange(newMemberStartTime, newMemberEndTime)}
              </span>
              <span>ระยะเวลา {formatDurationHours(newMemberMinutes)}</span>
              {newMemberOvernight && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                  <Moon className="h-3 w-3" />
                  กะข้ามคืน (+1 วัน)
                </span>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddMember(false)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              เพิ่มลงตารางกะ
            </button>
          </div>
        </form>
      )}

      {/* Mobile Card View */}
      {viewMode === 'card' && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-white p-1 border border-slate-200">
              <button
                type="button"
                onClick={() => setCardGroupBy('date')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  cardGroupBy === 'date' ? 'bg-[#0B3D91] text-white' : 'text-slate-600'
                }`}
              >
                ดูตามวัน
              </button>
              <button
                type="button"
                onClick={() => setCardGroupBy('member')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  cardGroupBy === 'member' ? 'bg-[#0B3D91] text-white' : 'text-slate-600'
                }`}
              >
                ดูตามรายชื่อช่าง
              </button>
            </div>
            <span className="text-[11px] text-slate-500">
              เปลี่ยนกะหรือแก้เวลาได้เต็มจอโดยไม่ต้องปัดซ้าย-ขวา
            </span>
          </div>

          {cardGroupBy === 'date' ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const idx = roster.dates.indexOf(selectedCardDate);
                    if (idx > 0) setSelectedCardDate(roster.dates[idx - 1]);
                  }}
                  disabled={roster.dates.indexOf(selectedCardDate) <= 0}
                  className="p-2 rounded-xl border border-slate-200 bg-white text-slate-700 disabled:opacity-40"
                  aria-label="วันก่อนหน้า"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <select
                  value={selectedCardDate}
                  onChange={(e) => setSelectedCardDate(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#0B3D91]"
                >
                  {roster.dates.map((d) => (
                    <option key={d} value={d}>
                      วันที่ {d}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const idx = roster.dates.indexOf(selectedCardDate);
                    if (idx >= 0 && idx < roster.dates.length - 1) {
                      setSelectedCardDate(roster.dates[idx + 1]);
                    }
                  }}
                  disabled={roster.dates.indexOf(selectedCardDate) >= roster.dates.length - 1}
                  className="p-2 rounded-xl border border-slate-200 bg-white text-slate-700 disabled:opacity-40"
                  aria-label="วันถัดไป"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {roster.members.map((member) => {
                  const code = member.shifts[selectedCardDate] || 'M';
                  const resolved = resolveRosterShiftTimeRange(
                    code,
                    member.shiftTimes?.[selectedCardDate],
                    { startTime: member.startTime, endTime: member.endTime }
                  );
                  return (
                    <div
                      key={member.id}
                      className="rounded-xl border border-slate-200 bg-white p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 line-clamp-2">
                            {member.name}
                          </div>
                          <div className="text-[11px] text-slate-500">{member.roleLabel}</div>
                        </div>
                        <span
                          className={`shrink-0 rounded-lg border px-2 py-0.5 text-xs font-extrabold ${SHIFT_BADGE_STYLES[code]}`}
                        >
                          {code}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
                        {canManageRoster ? (
                          <select
                            aria-label={`กะของ ${member.name} วันที่ ${selectedCardDate}`}
                            value={code}
                            onChange={(e) =>
                              handleChangeMemberShift(
                                member,
                                selectedCardDate,
                                e.target.value as RosterShiftCode
                              )
                            }
                            className={`min-h-[36px] flex-1 rounded-lg border px-2 text-xs font-extrabold ${SHIFT_BADGE_STYLES[code]}`}
                          >
                            {ROSTER_SHIFT_CODES.map((c) => (
                              <option key={c} value={c}>
                                กะ {c}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs font-semibold text-slate-600">กะ {code}</span>
                        )}

                        {canManageRoster ? (
                          <button
                            type="button"
                            onClick={() => openCellTimeEditor(member, selectedCardDate)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-mono font-semibold text-slate-700 hover:bg-blue-50 hover:text-[#0B3D91]"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            <span>
                              {resolved.startTime && resolved.endTime
                                ? `${resolved.startTime}-${resolved.endTime}`
                                : 'ตั้งเวลา'}
                            </span>
                            {resolved.isOvernight && <Moon className="h-3 w-3 text-indigo-700" />}
                          </button>
                        ) : (
                          <span className="text-[11px] font-mono text-slate-500">
                            {resolved.startTime && resolved.endTime
                              ? `${resolved.startTime}-${resolved.endTime}`
                              : '-'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <select
                value={selectedCardMemberId}
                onChange={(e) => setSelectedCardMemberId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#0B3D91]"
              >
                {roster.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.roleLabel})
                  </option>
                ))}
              </select>

              {(() => {
                const activeMember =
                  roster.members.find((m) => m.id === selectedCardMemberId) || roster.members[0];
                if (!activeMember) return null;
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {roster.dates.map((d) => {
                      const code = activeMember.shifts[d] || 'M';
                      const resolved = resolveRosterShiftTimeRange(
                        code,
                        activeMember.shiftTimes?.[d],
                        { startTime: activeMember.startTime, endTime: activeMember.endTime }
                      );
                      return (
                        <div
                          key={d}
                          className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-bold text-slate-700">
                              {d.slice(8, 10)}/{d.slice(5, 7)}
                            </span>
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-extrabold ${SHIFT_BADGE_STYLES[code]}`}
                            >
                              {code}
                            </span>
                          </div>
                          {canManageRoster && (
                            <select
                              value={code}
                              onChange={(e) =>
                                handleChangeMemberShift(
                                  activeMember,
                                  d,
                                  e.target.value as RosterShiftCode
                                )
                              }
                              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold"
                            >
                              {ROSTER_SHIFT_CODES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          )}
                          {canManageRoster ? (
                            <button
                              type="button"
                              onClick={() => openCellTimeEditor(activeMember, d)}
                              className="w-full inline-flex items-center justify-center gap-1 rounded bg-slate-50 px-1.5 py-1 font-mono text-[10px] text-slate-600 hover:bg-blue-50 hover:text-[#0B3D91]"
                            >
                              <span>
                                {resolved.startTime && resolved.endTime
                                  ? `${resolved.startTime}-${resolved.endTime}`
                                  : '-'}
                              </span>
                              {resolved.isOvernight && <Moon className="h-2.5 w-2.5 text-indigo-700" />}
                            </button>
                          ) : (
                            <div className="text-center font-mono text-[10px] text-slate-500">
                              {resolved.startTime && resolved.endTime
                                ? `${resolved.startTime}-${resolved.endTime}`
                                : '-'}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* 15-15 Shift Matrix Table */}
      {viewMode === 'table' && (
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <div className="sm:hidden flex items-center justify-center gap-2 bg-blue-50/80 border-b border-blue-100 px-3 py-1.5 text-[11px] font-semibold text-[#0B3D91]">
            <span>← ปัดซ้าย-ขวาเพื่อดูวันอื่น →</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-600">
                  <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-2 sm:px-3 py-2 text-left w-[115px] max-w-[125px] sm:w-auto sm:max-w-none sm:min-w-[165px] text-xs">
                    รายชื่อช่าง ({(Number(roster.members.length) || 0).toLocaleString('th-TH')} คน)
                  </th>
                  {roster.dates.map((d) => (
                    <th
                      key={d}
                      className="border-b border-r border-slate-200 px-1 py-2 text-center font-mono text-[11px] min-w-[66px] sm:min-w-[78px]"
                    >
                      <div>{d.slice(8, 10)}</div>
                      <div className="text-[9px] text-slate-400">{d.slice(5, 7)}</div>
                    </th>
                  ))}
                  {canManageRoster && (
                    <th className="border-b border-slate-200 px-2 py-2 text-center">ลบ</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roster.members.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50/70">
                    <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-2 sm:px-3 py-2 w-[115px] max-w-[125px] sm:w-auto sm:max-w-none">
                      <div className="text-xs font-bold text-slate-900 line-clamp-2">{member.name}</div>
                      <div className="text-[10px] text-slate-500 truncate">{member.roleLabel}</div>
                    </td>
                {roster.dates.map((d) => {
                  const code = member.shifts[d] || 'M';
                  const resolved = resolveRosterShiftTimeRange(code, member.shiftTimes?.[d], {
                    startTime: member.startTime,
                    endTime: member.endTime,
                  });
                  const compactTime =
                    resolved.startTime && resolved.endTime
                      ? `${resolved.startTime}-${resolved.endTime}`
                      : '-';

                  return (
                    <td key={d} className="border-r border-slate-100 p-1 text-center align-top">
                      <div className="flex flex-col items-center gap-0.5">
                        {canManageRoster ? (
                          <select
                            aria-label={`กะของ ${member.name} วันที่ ${d}`}
                            value={code}
                            onChange={(e) =>
                              handleChangeMemberShift(member, d, e.target.value as RosterShiftCode)
                            }
                            className={`min-h-[30px] w-full rounded-lg border px-1 py-0.5 text-center text-[11px] font-extrabold cursor-pointer ${SHIFT_BADGE_STYLES[code]}`}
                          >
                            {ROSTER_SHIFT_CODES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={`inline-flex min-h-[26px] min-w-[34px] items-center justify-center rounded-lg border px-1.5 text-[11px] font-extrabold ${SHIFT_BADGE_STYLES[code]}`}
                          >
                            {code}
                          </span>
                        )}

                        {canManageRoster ? (
                          <button
                            type="button"
                            onClick={() => openCellTimeEditor(member, d)}
                            title={
                              resolved.startTime
                                ? `แก้ช่วงเวลากะ (${resolved.label})`
                                : 'กำหนดช่วงเวลาเริ่ม–เลิกกะ'
                            }
                            className={`inline-flex w-full items-center justify-center gap-0.5 rounded px-1 py-0.5 font-mono text-[9px] leading-tight transition cursor-pointer ${
                              resolved.isOvernight
                                ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-bold'
                                : resolved.isCustom
                                  ? 'bg-blue-50 text-[#0B3D91] hover:bg-blue-100 font-bold'
                                  : 'text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            <span>{compactTime}</span>
                            {resolved.isOvernight && (
                              <Moon className="h-2.5 w-2.5 shrink-0" aria-label="กะข้ามคืน" />
                            )}
                          </button>
                        ) : (
                          <span
                            title={resolved.label}
                            className={`inline-flex items-center justify-center gap-0.5 font-mono text-[9px] leading-tight ${
                              resolved.isOvernight ? 'font-bold text-indigo-700' : 'text-slate-500'
                            }`}
                          >
                            <span>{compactTime}</span>
                            {resolved.isOvernight && (
                              <Moon className="h-2.5 w-2.5 shrink-0" aria-label="กะข้ามคืน" />
                            )}
                          </span>
                        )}
                      </div>
                    </td>
                  );
                })}
                {canManageRoster && (
                  <td className="px-2 py-1 text-center">
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(member)}
                      title="นำออกจากตารางกะ"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
          </div>
        </div>
      )}

      {/* Fullscreen Matrix Modal */}
      {fullscreenOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ตารางจัดกะทีมงาน 15–15 แบบเต็มจอ"
          className="fixed inset-0 z-50 bg-white flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-[#0B3D91] text-white shrink-0">
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{roster.title}</div>
              <div className="text-[11px] text-blue-100">← ปัดซ้าย-ขวาเพื่อดูวันอื่น →</div>
            </div>
            <button
              type="button"
              onClick={() => setFullscreenOpen(false)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25 shrink-0"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              ปิดเต็มจอ
            </button>
          </div>
          <div className="flex-1 overflow-auto">
            <table className="w-max min-w-full border-collapse text-xs">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-50 text-slate-600">
                  <th className="sticky left-0 z-30 border-b border-r border-slate-200 bg-slate-50 px-2 sm:px-3 py-2 text-left w-[115px] max-w-[125px] sm:w-auto sm:max-w-none sm:min-w-[165px] text-xs">
                    รายชื่อช่าง ({(Number(roster.members.length) || 0).toLocaleString('th-TH')} คน)
                  </th>
                  {roster.dates.map((d) => (
                    <th
                      key={d}
                      className="border-b border-r border-slate-200 px-1 py-2 text-center font-mono text-[11px] min-w-[66px]"
                    >
                      <div>{d.slice(8, 10)}</div>
                      <div className="text-[9px] text-slate-400">{d.slice(5, 7)}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roster.members.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50/70">
                    <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-2 sm:px-3 py-2 w-[115px] max-w-[125px] sm:w-auto sm:max-w-none">
                      <div className="text-xs font-bold text-slate-900 line-clamp-2">{member.name}</div>
                      <div className="text-[10px] text-slate-500 truncate">{member.roleLabel}</div>
                    </td>
                    {roster.dates.map((d) => {
                      const code = member.shifts[d] || 'M';
                      const resolved = resolveRosterShiftTimeRange(code, member.shiftTimes?.[d], {
                        startTime: member.startTime,
                        endTime: member.endTime,
                      });
                      const compactTime =
                        resolved.startTime && resolved.endTime
                          ? `${resolved.startTime}-${resolved.endTime}`
                          : '-';
                      return (
                        <td key={d} className="border-r border-slate-100 p-1 text-center align-top">
                          <div className="flex flex-col items-center gap-0.5">
                            {canManageRoster ? (
                              <select
                                value={code}
                                onChange={(e) =>
                                  handleChangeMemberShift(
                                    member,
                                    d,
                                    e.target.value as RosterShiftCode
                                  )
                                }
                                className={`min-h-[28px] w-full rounded-lg border px-1 py-0.5 text-center text-[11px] font-extrabold ${SHIFT_BADGE_STYLES[code]}`}
                              >
                                {ROSTER_SHIFT_CODES.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span
                                className={`inline-flex min-h-[26px] min-w-[34px] items-center justify-center rounded-lg border px-1.5 text-[11px] font-extrabold ${SHIFT_BADGE_STYLES[code]}`}
                              >
                                {code}
                              </span>
                            )}
                            <span className="font-mono text-[9px] text-slate-500">{compactTime}</span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cell Shift Time Range Editor Modal */}
      {canManageRoster && timeEditor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="กำหนดช่วงเวลากะทำงาน"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
        >
          <form
            onSubmit={handleSaveCellTime}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  กำหนดช่วงเวลากะ ({timeEditor.code}) · {timeEditor.date}
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">{timeEditor.memberName}</p>
              </div>
              <button
                type="button"
                onClick={() => setTimeEditor(null)}
                aria-label="ปิดหน้าต่างแก้เวลากะ"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="roster-start-time" className="block text-xs font-semibold text-slate-700">
                  เวลาเริ่มกะ (startTime)
                </label>
                <input
                  id="roster-start-time"
                  type="time"
                  value={timeEditor.startTime}
                  onChange={(e) =>
                    setTimeEditor((prev) => (prev ? { ...prev, startTime: e.target.value } : null))
                  }
                  required
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm"
                />
              </div>
              <div>
                <label htmlFor="roster-end-time" className="block text-xs font-semibold text-slate-700">
                  เวลาเลิกกะ (endTime)
                </label>
                <input
                  id="roster-end-time"
                  type="time"
                  value={timeEditor.endTime}
                  onChange={(e) =>
                    setTimeEditor((prev) => (prev ? { ...prev, endTime: e.target.value } : null))
                  }
                  required
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm"
                />
              </div>
            </div>

            {isValidHHmm(timeEditor.startTime) && isValidHHmm(timeEditor.endTime) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <span className="font-mono font-bold text-slate-800">
                  {formatRosterShiftTimeRange(timeEditor.startTime, timeEditor.endTime)}
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-600">
                    รวม {formatDurationHours(computeShiftRangeMinutes(timeEditor.startTime, timeEditor.endTime))}
                  </span>
                  {isOvernightShiftRange(timeEditor.startTime, timeEditor.endTime) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                      <Moon className="h-3 w-3" />
                      กะข้ามคืน
                    </span>
                  )}
                </div>
              </div>
            )}

            {timeEditorError && (
              <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {timeEditorError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleResetCellTimeToDefault}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                ค่าเริ่มต้นของกะ {timeEditor.code}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTimeEditor(null)}
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-[#0B3D91] px-4 text-xs font-bold text-white hover:bg-[#1565C0]"
                >
                  บันทึกช่วงเวลากะ
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

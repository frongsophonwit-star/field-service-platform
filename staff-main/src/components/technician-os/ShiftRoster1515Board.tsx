import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { Employee } from '../../types';

export type RosterShiftCode = 'M' | 'A' | 'A1' | 'B' | 'B1' | 'O' | 'HD' | 'PL' | 'SL';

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
}

export interface RosterCycleData {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD (typically 15th)
  endDate: string;   // YYYY-MM-DD (typically 15th next month)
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

function readStoredRoster(department: string, employees: Employee[], actorName: string): RosterCycleData {
  try {
    const raw = localStorage.getItem(ROSTER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RosterCycleData;
      if (parsed && Array.isArray(parsed.dates) && Array.isArray(parsed.members)) {
        return parsed;
      }
    }
  } catch {
    // fallback to seed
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

  // Add technician to roster state
  const [showAddMember, setShowAddMember] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [customMemberName, setCustomMemberName] = useState('');
  const [customMemberRole, setCustomMemberRole] = useState('ช่างอาคาร');
  const [defaultNewCode, setDefaultNewCode] = useState<RosterShiftCode>('M');

  useEffect(() => {
    try {
      localStorage.setItem(ROSTER_STORAGE_KEY, JSON.stringify(roster));
    } catch {
      // ignore quota error
    }
  }, [roster]);

  const availableEmployeesToAdd = useMemo(() => {
    const existingIds = new Set(roster.members.map((m) => m.employeeId));
    return employees.filter((e) => !existingIds.has(e.id));
  }, [employees, roster.members]);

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
      targetName: `ทั้งแผนก (${nextMembers.length} คน)`,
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

    const shifts: Record<string, RosterShiftCode> = {};
    for (const d of roster.dates) {
      shifts[d] = defaultNewCode;
    }

    const newRow: RosterMemberRow = {
      id: `RM-${Date.now()}`,
      employeeId,
      name,
      roleLabel,
      department,
      shifts,
    };

    setRoster((prev) => ({
      ...prev,
      members: [...prev.members, newRow],
    }));

    onAppendShiftAudit({
      date: roster.startDate,
      targetName: name,
      beforeCode: 'ยังไม่มีในตารางกะ',
      afterCode: `เพิ่มเข้าตาราง (กะเริ่มต้น ${defaultNewCode})`,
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

    setRoster((prev) => ({
      ...prev,
      members: prev.members.map((m) =>
        m.id === member.id ? { ...m, shifts: { ...m.shifts, [date]: nextCode } } : m
      ),
    }));

    onAppendShiftAudit({
      date,
      targetName: member.name,
      beforeCode: prevCode,
      afterCode: nextCode,
      reason:
        editReason.trim() ||
        `ปรับรหัสกะของ ${member.name} วันที่ ${date} (${prevCode} → ${nextCode}) โดย ${actorName}`,
    });

    onNotify?.(
      `อัปเดตกะของ ${member.name} (${date}): ${prevCode} → ${nextCode} พร้อมบันทึก Audit Log แล้ว`,
      'success'
    );
  };

  const handleRemoveMember = (member: RosterMemberRow) => {
    if (!canManageRoster) return;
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
            เปลี่ยนรหัสกะ (M/A/A1/B/B1/O/HD/PL/SL) ได้ทันทีพร้อมบันทึก Audit Log (`before → after`) · เวลาเข้า-ออกดิบยังคงล็อกตาม Guardrail
          </p>
        </div>

        {canManageRoster && (
          <div className="flex flex-wrap items-center gap-2">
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
          </div>
        )}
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
          <div className="text-xs font-bold text-slate-900">เพิ่มรายชื่อช่าง / พนักงานลงตารางกะ 15–15</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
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
                onChange={(e) => setDefaultNewCode(e.target.value as RosterShiftCode)}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
              >
                {ROSTER_SHIFT_CODES.map((c) => (
                  <option key={c} value={c}>
                    กะ {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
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

      {/* 15-15 Shift Matrix Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-max min-w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 text-slate-600">
              <th className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-50 px-3 py-2 text-left min-w-[165px]">
                รายชื่อช่าง ({(Number(roster.members.length) || 0).toLocaleString('th-TH')} คน)
              </th>
              {roster.dates.map((d) => (
                <th
                  key={d}
                  className="border-b border-r border-slate-200 px-1.5 py-2 text-center font-mono text-[11px] min-w-[54px]"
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
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2">
                  <div className="font-bold text-slate-900">{member.name}</div>
                  <div className="text-[10px] text-slate-500">{member.roleLabel}</div>
                </td>
                {roster.dates.map((d) => {
                  const code = member.shifts[d] || 'M';
                  return (
                    <td key={d} className="border-r border-slate-100 p-1 text-center">
                      {canManageRoster ? (
                        <select
                          aria-label={`กะของ ${member.name} วันที่ ${d}`}
                          value={code}
                          onChange={(e) =>
                            handleChangeMemberShift(member, d, e.target.value as RosterShiftCode)
                          }
                          className={`min-h-[34px] w-full rounded-lg border px-1 py-1 text-center text-[11px] font-extrabold cursor-pointer ${SHIFT_BADGE_STYLES[code]}`}
                        >
                          {ROSTER_SHIFT_CODES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          className={`inline-flex min-h-[30px] min-w-[34px] items-center justify-center rounded-lg border px-1.5 text-[11px] font-extrabold ${SHIFT_BADGE_STYLES[code]}`}
                        >
                          {code}
                        </span>
                      )}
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
  );
};

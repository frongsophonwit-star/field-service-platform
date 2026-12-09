import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  UserCheck,
} from 'lucide-react';
import type { Employee, RepairStatus, RepairTicket } from '../types';
import { cleanSiteLabel, getTodayBangkokDateKey } from '../utils/repairLogic';

interface DispatchCalendarPanelProps {
  repairs: RepairTicket[];
  employees: Employee[];
  onSelectJob: (jobId: string) => void;
  onUpdateJobSchedule: (
    job: RepairTicket,
    patch: { scheduledDate?: string; scheduledTime?: string; technician?: string }
  ) => Promise<void>;
}

function addDays(dateKey: string, delta: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  const base = m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0))
    : new Date();
  const next = new Date(base.getTime() + delta * 86_400_000);
  const y = next.getUTCFullYear();
  const mo = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

function formatThaiShortDate(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00+07:00`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return new Intl.DateTimeFormat('th-TH', {
    timeZone: 'Asia/Bangkok',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(d);
}

export const DispatchCalendarPanel: React.FC<DispatchCalendarPanelProps> = ({
  repairs,
  employees,
  onSelectJob,
  onUpdateJobSchedule,
}) => {
  const todayKey = useMemo(() => getTodayBangkokDateKey(), []);
  const [viewMode, setViewMode] = useState<'week' | 'day'>('week');
  const [anchorDate, setAnchorDate] = useState<string>(todayKey);
  const [techFilter, setTechFilter] = useState<string>('ALL');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [quickDrafts, setQuickDrafts] = useState<
    Record<string, { date: string; time: string; tech: string }>
  >({});

  const visibleDates = useMemo(() => {
    if (viewMode === 'day') return [anchorDate];
    return Array.from({ length: 7 }, (_, i) => addDays(anchorDate, i));
  }, [anchorDate, viewMode]);

  const scheduledTickets = useMemo(() => {
    return repairs
      .filter((r) => Boolean(r.scheduledDate))
      .filter((r) => {
        if (techFilter === 'ALL') return true;
        if (techFilter === 'UNASSIGNED') return !r.technician.trim();
        return r.technician.toLowerCase().includes(techFilter.toLowerCase());
      })
      .sort((a, b) => {
        const dCmp = (a.scheduledDate || '').localeCompare(b.scheduledDate || '');
        if (dCmp !== 0) return dCmp;
        return (a.scheduledTime || '99:99').localeCompare(b.scheduledTime || '99:99');
      });
  }, [repairs, techFilter]);

  // Conflict detection: same technician, same date & same time on active jobs
  const conflictTicketIds = useMemo(() => {
    const slotMap = new Map<string, string[]>();
    for (const r of repairs) {
      if (r.status === 'ดำเนินการเสร็จสิ้น') continue;
      if (!r.scheduledDate || !r.scheduledTime || !r.technician.trim()) continue;
      const techs = r.technician
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      for (const t of techs) {
        const key = `${t}::${r.scheduledDate}::${r.scheduledTime}`;
        const list = slotMap.get(key) || [];
        list.push(r.id);
        slotMap.set(key, list);
      }
    }
    const conflicts = new Set<string>();
    for (const ids of slotMap.values()) {
      if (ids.length > 1) {
        ids.forEach((id) => conflicts.add(id));
      }
    }
    return conflicts;
  }, [repairs]);

  const unscheduledOpenJobs = useMemo(() => {
    return repairs.filter(
      (r) => r.status !== 'ดำเนินการเสร็จสิ้น' && !r.scheduledDate
    );
  }, [repairs]);

  const getDraft = (job: RepairTicket) => {
    return (
      quickDrafts[job.id] || {
        date: job.scheduledDate || todayKey,
        time: job.scheduledTime || '09:00',
        tech: job.technician || '',
      }
    );
  };

  const handleSaveQuickSchedule = async (job: RepairTicket) => {
    const draft = getDraft(job);
    if (!draft.date) return;
    setSavingId(job.id);
    try {
      await onUpdateJobSchedule(job, {
        scheduledDate: draft.date,
        scheduledTime: draft.time || undefined,
        technician: draft.tech,
      });
    } finally {
      setSavingId(null);
    }
  };

  const statusBadge = (status: RepairStatus) => {
    if (status === 'ดำเนินการเสร็จสิ้น') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (status === 'กำลังดำเนินการ') return 'bg-amber-50 text-amber-800 border-amber-200';
    return 'bg-blue-50 text-[#0B3D91] border-blue-200';
  };

  return (
    <div className="space-y-4">
      {/* Calendar Header Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-[#0B3D91]" />
              ปฏิทินตารางนัดหมายช่าง (Technician Dispatch Calendar)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              วางตารางออกหน้างานรายวัน/รายสัปดาห์ ตรวจสอบคิวงานซ้ำซ้อนของช่างแต่ละคนได้ทันที
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('day')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  viewMode === 'day' ? 'bg-white text-[#0B3D91] shadow-xs' : 'text-slate-600'
                }`}
              >
                รายวัน
              </button>
              <button
                type="button"
                onClick={() => setViewMode('week')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  viewMode === 'week' ? 'bg-white text-[#0B3D91] shadow-xs' : 'text-slate-600'
                }`}
              >
                7 วัน
              </button>
            </div>

            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setAnchorDate((d) => addDays(d, viewMode === 'day' ? -1 : -7))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                aria-label="ช่วงก่อนหน้า"
              >
                <ChevronLeft className="w-4 h-4 text-slate-600" />
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate(todayKey)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                วันนี้
              </button>
              <button
                type="button"
                onClick={() => setAnchorDate((d) => addDays(d, viewMode === 'day' ? 1 : 7))}
                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                aria-label="ช่วงถัดไป"
              >
                <ChevronRight className="w-4 h-4 text-slate-600" />
              </button>
            </div>

            <select
              value={techFilter}
              onChange={(e) => setTechFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              <option value="ALL">ช่างทั้งหมด</option>
              <option value="UNASSIGNED">ยังไม่ระบุช่าง</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.name}>
                  {emp.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {conflictTicketIds.size > 0 && (
          <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800 font-medium">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            พบตารางนัดหมายซ้ำซ้อน {conflictTicketIds.size} งาน (ช่างคนเดียวกันถูกนัดวันและเวลาเดียวกัน) กรุณาตรวจสอบและปรับเวลา
          </div>
        )}
      </div>

      {/* Calendar Columns */}
      <div className={`grid gap-3 ${viewMode === 'day' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-7'}`}>
        {visibleDates.map((dateKey) => {
          const dayJobs = scheduledTickets.filter((r) => r.scheduledDate === dateKey);
          const isToday = dateKey === todayKey;

          return (
            <div
              key={dateKey}
              className={`bg-white rounded-2xl border p-3 flex flex-col gap-2.5 min-h-[160px] ${
                isToday ? 'border-[#1565C0] ring-1 ring-blue-100' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div>
                  <div className={`text-xs font-bold ${isToday ? 'text-[#0B3D91]' : 'text-slate-800'}`}>
                    {formatThaiShortDate(dateKey)}
                  </div>
                  <div className="text-[10px] text-slate-400 tabular-nums">{dateKey}</div>
                </div>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 tabular-nums">
                  {dayJobs.length} งาน
                </span>
              </div>

              {dayJobs.length === 0 ? (
                <div className="text-[11px] text-slate-400 text-center py-6">ไม่มีคิวนัดหมาย</div>
              ) : (
                <div className="space-y-2">
                  {dayJobs.map((job) => {
                    const hasConflict = conflictTicketIds.has(job.id);
                    return (
                      <button
                        key={job.id}
                        type="button"
                        onClick={() => onSelectJob(job.id)}
                        className={`w-full text-left rounded-xl border p-2.5 transition-colors cursor-pointer space-y-1 ${
                          hasConflict
                            ? 'bg-rose-50/70 border-rose-300 hover:bg-rose-50'
                            : 'bg-slate-50/70 border-slate-200 hover:bg-blue-50/50 hover:border-blue-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold text-[#0B3D91] inline-flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" />
                            {job.scheduledTime ? `${job.scheduledTime} น.` : 'ไม่ระบุเวลา'}
                          </span>
                          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${statusBadge(job.status)}`}>
                            {job.status === 'ดำเนินการเสร็จสิ้น' ? 'เสร็จสิ้น' : job.status === 'กำลังดำเนินการ' ? 'กำลังซ่อม' : 'รอคิว'}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 line-clamp-1">
                          {job.id} · {job.issueGroup}
                        </div>
                        <div className="text-[11px] text-slate-600 line-clamp-1 flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          {cleanSiteLabel(job.department)}
                        </div>
                        <div className="text-[11px] font-medium text-slate-700 flex items-center gap-1">
                          <UserCheck className="w-3 h-3 text-[#1565C0] shrink-0" />
                          <span className="truncate">{job.technician || 'ยังไม่ระบุช่าง'}</span>
                        </div>
                        {(job.gpsCheckIn || job.gpsCheckOut) && (
                          <div className="text-[10px] font-semibold text-emerald-700 font-mono tabular-nums">
                            {job.gpsCheckOut
                              ? `GPS เช็กเอาต์แล้ว`
                              : `GPS เช็กอินแล้ว`}
                            {job.gpsCheckIn?.at ? ` · ${job.gpsCheckIn.at.split(' ').pop()}` : ''}
                          </div>
                        )}
                        {hasConflict && (
                          <div className="text-[10px] font-bold text-rose-700 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> คิวเวลาชนกัน
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Unscheduled Open Jobs Queue */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              งานค้างที่ยังไม่ได้ลงตารางนัดหมาย ({unscheduledOpenJobs.length} งาน)
            </h3>
            <p className="text-xs text-slate-500">เลือกวัน เวลา และช่างที่รับผิดชอบแล้วกดบันทึกเพื่อขึ้นปฏิทินทันที</p>
          </div>
        </div>

        {unscheduledOpenJobs.length === 0 ? (
          <div className="text-xs text-slate-500 py-4 text-center">
            งานซ่อมที่เปิดอยู่ทั้งหมดถูกจัดลงตารางนัดหมายเรียบร้อยแล้ว
          </div>
        ) : (
          <div className="space-y-2.5">
            {unscheduledOpenJobs.slice(0, 12).map((job) => {
              const draft = getDraft(job);
              return (
                <div
                  key={job.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectJob(job.id)}
                        className="text-xs font-bold text-[#0B3D91] hover:underline cursor-pointer tabular-nums"
                      >
                        {job.id}
                      </button>
                      <span className="text-xs font-semibold text-slate-800 truncate">{job.issueGroup}</span>
                    </div>
                    <div className="text-[11px] text-slate-600 truncate mt-0.5">
                      {cleanSiteLabel(job.department)} · {job.description}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <input
                      type="date"
                      value={draft.date}
                      onChange={(e) =>
                        setQuickDrafts((prev) => ({
                          ...prev,
                          [job.id]: { ...draft, date: e.target.value },
                        }))
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                    />
                    <input
                      type="time"
                      value={draft.time}
                      onChange={(e) =>
                        setQuickDrafts((prev) => ({
                          ...prev,
                          [job.id]: { ...draft, time: e.target.value },
                        }))
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                    />
                    <select
                      value={draft.tech}
                      onChange={(e) =>
                        setQuickDrafts((prev) => ({
                          ...prev,
                          [job.id]: { ...draft, tech: e.target.value },
                        }))
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs max-w-[160px]"
                    >
                      <option value="">-- เลือกช่าง --</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.name}>
                          {emp.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={savingId === job.id || !draft.date}
                      onClick={() => handleSaveQuickSchedule(job)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0B3D91] text-white hover:bg-[#1565C0] disabled:opacity-50 cursor-pointer"
                    >
                      {savingId === job.id ? 'กำลังลงคิว...' : 'ลงตารางนัด'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

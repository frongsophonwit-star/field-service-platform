import React, { useMemo, useState } from 'react';
import { Award, Briefcase, CheckCircle2, Clock, Download, Star, TrendingUp } from 'lucide-react';
import type { AttendanceLog, AttendancePolicy, Employee, RepairTicket } from '../types';
import {
  computeMonthlyAttendanceSummary,
  formatDecimalHoursThai,
  formatEmployeeRoles,
  parseRepairTimestampMs,
} from '../utils/repairLogic';

export interface EmployeeKpiRow {
  employee: Employee;
  activeJobs: number;
  doneJobs: number;
  totalJobs: number;
  completionRatePct: number;
  avgRating: number | null;
  ratingCount: number;
  avgTurnaroundHours: number | null;
  workDays: number;
  completedMinutes: number;
  lateCount: number;
}

interface EmployeePerformancePanelProps {
  employees: Employee[];
  repairs: RepairTicket[];
  attendanceLogs: AttendanceLog[];
  attendancePolicy: AttendancePolicy;
  onInspectEmployee: (emp: Employee) => void;
}

function csvCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<unknown>>) {
  const lines = [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))];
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

function matchesEmployeeTicket(emp: Employee, ticket: RepairTicket): boolean {
  const tech = String(ticket.technician || '').trim().toLowerCase();
  if (!tech) return false;
  const empName = emp.name.trim().toLowerCase();
  const empCode = emp.code.trim().toLowerCase();
  return tech === empName || tech.includes(empName) || (empCode.length >= 3 && tech.includes(empCode));
}

function ticketMatchesMonth(ticket: RepairTicket, monthFilter: string): boolean {
  if (monthFilter === 'ALL') return true;
  const ms = parseRepairTimestampMs(ticket.completedAt || ticket.timestamp);
  if (ms === null) return false;
  const d = new Date(ms);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value || '';
  const m = parts.find((p) => p.type === 'month')?.value || '';
  return `${y}-${m}` === monthFilter;
}

export const EmployeePerformancePanel: React.FC<EmployeePerformancePanelProps> = ({
  employees,
  repairs,
  attendanceLogs,
  attendancePolicy,
  onInspectEmployee,
}) => {
  const currentMonth = useMemo(() => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const m = parts.find((p) => p.type === 'month')?.value || '12';
    return `${y}-${m}`;
  }, []);

  const [periodMode, setPeriodMode] = useState<'all' | 'month'>('all');
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [deptFilter, setDeptFilter] = useState('ALL');

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const emp of employees) {
      if (emp.department?.trim()) set.add(emp.department.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [employees]);

  const kpiRows = useMemo<EmployeeKpiRow[]>(() => {
    const monthKey = periodMode === 'month' ? selectedMonth : 'ALL';
    const attSummary = computeMonthlyAttendanceSummary(
      attendanceLogs,
      periodMode === 'month' ? selectedMonth : currentMonth,
      attendancePolicy
    );
    const attByEmp = new Map<string, (typeof attSummary)[number]>();
    for (const row of attSummary) {
      if (row.employeeId) attByEmp.set(row.employeeId.trim().toLowerCase(), row);
      if (row.employeeName) attByEmp.set(row.employeeName.trim().toLowerCase(), row);
    }

    const filteredRepairs = repairs.filter((r) => ticketMatchesMonth(r, monthKey));

    return employees
      .filter((emp) => deptFilter === 'ALL' || emp.department.trim() === deptFilter)
      .map((emp) => {
        const myTickets = filteredRepairs.filter((r) => matchesEmployeeTicket(emp, r));
        let activeJobs = 0;
        let doneJobs = 0;
        let ratingSum = 0;
        let ratingCount = 0;
        let turnaroundSumHrs = 0;
        let turnaroundCount = 0;

        for (const t of myTickets) {
          if (t.status === 'ดำเนินการเสร็จสิ้น') {
            doneJobs++;
            const startMs = parseRepairTimestampMs(t.timestamp);
            const endMs = parseRepairTimestampMs(t.completedAt || '');
            if (startMs !== null && endMs !== null && endMs >= startMs) {
              const hrs = (endMs - startMs) / 3_600_000;
              if (hrs <= 24 * 60) {
                turnaroundSumHrs += hrs;
                turnaroundCount++;
              }
            }
          } else {
            activeJobs++;
          }
          if (typeof t.customerRating === 'number' && t.customerRating >= 1 && t.customerRating <= 5) {
            ratingSum += t.customerRating;
            ratingCount++;
          }
        }

        const totalJobs = activeJobs + doneJobs;
        const completionRatePct = totalJobs > 0 ? Math.round((doneJobs / totalJobs) * 100) : 0;
        const avgRating = ratingCount > 0 ? Number((ratingSum / ratingCount).toFixed(2)) : null;
        const avgTurnaroundHours =
          turnaroundCount > 0 ? Number((turnaroundSumHrs / turnaroundCount).toFixed(1)) : null;

        const att =
          attByEmp.get(emp.id.trim().toLowerCase()) ||
          attByEmp.get(emp.name.trim().toLowerCase());

        return {
          employee: emp,
          activeJobs,
          doneJobs,
          totalJobs,
          completionRatePct,
          avgRating,
          ratingCount,
          avgTurnaroundHours,
          workDays: att?.workDays || 0,
          completedMinutes: att?.completedMinutes || 0,
          lateCount: att?.lateCount || 0,
        };
      })
      .sort((a, b) => {
        if (b.doneJobs !== a.doneJobs) return b.doneJobs - a.doneJobs;
        if ((b.avgRating ?? 0) !== (a.avgRating ?? 0)) return (b.avgRating ?? 0) - (a.avgRating ?? 0);
        return b.totalJobs - a.totalJobs;
      });
  }, [employees, repairs, attendanceLogs, attendancePolicy, periodMode, selectedMonth, currentMonth, deptFilter]);

  const totals = useMemo(() => {
    let totalDone = 0;
    let totalActive = 0;
    let ratingWeightedSum = 0;
    let totalRatings = 0;
    let turnaroundSum = 0;
    let turnaroundEmpCount = 0;

    for (const r of kpiRows) {
      totalDone += r.doneJobs;
      totalActive += r.activeJobs;
      if (r.avgRating !== null && r.ratingCount > 0) {
        ratingWeightedSum += r.avgRating * r.ratingCount;
        totalRatings += r.ratingCount;
      }
      if (r.avgTurnaroundHours !== null) {
        turnaroundSum += r.avgTurnaroundHours;
        turnaroundEmpCount++;
      }
    }

    return {
      totalDone,
      totalActive,
      overallRating: totalRatings > 0 ? (ratingWeightedSum / totalRatings).toFixed(2) : '-',
      totalRatings,
      avgTurnaround: turnaroundEmpCount > 0 ? (turnaroundSum / turnaroundEmpCount).toFixed(1) : '-',
    };
  }, [kpiRows]);

  const handleExportCsv = () => {
    const suffix = periodMode === 'month' ? selectedMonth : 'all-time';
    downloadCsvFile(
      `employee-kpi-${suffix}.csv`,
      [
        'รหัสพนักงาน',
        'ชื่อ-นามสกุล',
        'ตำแหน่ง',
        'แผนก',
        'งานเสร็จสิ้น',
        'งานกำลังทำ',
        'รวมงานรับผิดชอบ',
        'อัตราปิดงาน (%)',
        'คะแนนเฉลี่ยลูกค้า',
        'จำนวนรีวิว',
        'เวลาปิดงานเฉลี่ย (ชม.)',
        'วันเข้างานในเดือน',
        'ชั่วโมงทำงานสะสม',
        'มาสาย (ครั้ง)',
      ],
      kpiRows.map((r) => [
        r.employee.code,
        r.employee.name,
        formatEmployeeRoles(r.employee),
        r.employee.department,
        r.doneJobs,
        r.activeJobs,
        r.totalJobs,
        r.completionRatePct,
        r.avgRating ?? '-',
        r.ratingCount,
        r.avgTurnaroundHours ?? '-',
        r.workDays,
        formatDecimalHoursThai(r.completedMinutes),
        r.lateCount,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI Overview Strip */}
      <section aria-label="สรุปภาพรวมผลงานทีมช่าง" className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">งานปิดสำเร็จรวม</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {totals.totalDone}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">กำลังทำ {totals.totalActive} งาน</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">คะแนนความพึงพอใจเฉลี่ย</p>
          <p className="mt-1.5 flex items-center gap-1 font-mono text-2xl font-bold text-amber-600 tabular-nums">
            <Star className="h-5 w-5 fill-amber-400 text-amber-500" />
            {totals.overallRating}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">จาก {totals.totalRatings} รีวิวลูกค้า</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">เวลาปิดงานเฉลี่ย</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-[#0B3D91] tabular-nums">
            {totals.avgTurnaround === '-' ? '-' : `${totals.avgTurnaround} ชม.`}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">นับจากรับแจ้งถึงปิดงาน</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold text-slate-500">พนักงานที่ประเมิน</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {kpiRows.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {periodMode === 'month' ? `รอบเดือน ${selectedMonth}` : 'สะสมทุกช่วงเวลา'}
          </p>
        </div>
      </section>

      {/* Filter & Export Toolbar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Award className="h-5 w-5 text-[#1565C0]" />
              รายงานผลงานและประสิทธิภาพพนักงาน (Technician KPI)
            </h2>
            <p className="text-xs text-slate-500">
              จัดอันดับจำนวนงานซ่อม คะแนนประเมินจากลูกค้า เวลาเฉลี่ยการปิดงาน และวินัยการเข้างาน
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={periodMode === 'all'}
                onClick={() => setPeriodMode('all')}
                className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition ${
                  periodMode === 'all' ? 'bg-[#0B3D91] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                สะสมทั้งหมด
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={periodMode === 'month'}
                onClick={() => setPeriodMode('month')}
                className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-bold transition ${
                  periodMode === 'month' ? 'bg-[#0B3D91] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                รายเดือน
              </button>
            </div>

            {periodMode === 'month' && (
              <input
                type="month"
                aria-label="เลือกเดือนรายงานผลงาน"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none"
              />
            )}

            <select
              aria-label="กรองตามแผนก"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:border-[#1565C0] focus:outline-none"
            >
              <option value="ALL">ทุกแผนก</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-[#1565C0]" />
              ส่งออก CSV
            </button>
          </div>
        </div>
      </section>

      {/* Desktop Table */}
      <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
              <th className="px-4 py-3 text-center w-12">อันดับ</th>
              <th className="px-4 py-3">พนักงาน / แผนก</th>
              <th className="px-4 py-3 text-right">ปิดงาน / กำลังทำ</th>
              <th className="px-4 py-3 text-right">อัตราปิดงาน</th>
              <th className="px-4 py-3 text-center">คะแนนลูกค้า</th>
              <th className="px-4 py-3 text-right">เวลาเฉลี่ยปิดงาน</th>
              <th className="px-4 py-3 text-right">เข้างานเดือนนี้</th>
              <th className="px-4 py-3 text-right">โปรไฟล์ & งาน</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {kpiRows.map((row, idx) => (
              <tr key={row.employee.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 text-center font-mono font-bold text-slate-700">
                  #{idx + 1}
                </td>
                <td className="px-4 py-3">
                  <div className="font-bold text-slate-900">{row.employee.name}</div>
                  <div className="text-[11px] text-slate-500">
                    <span className="font-mono">{row.employee.code}</span> · {formatEmployeeRoles(row.employee)} · {row.employee.department}
                  </div>
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  <span className="font-bold text-emerald-700">{row.doneJobs}</span>
                  <span className="mx-1 text-slate-300">/</span>
                  <span className="font-semibold text-amber-700">{row.activeJobs}</span>
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  <span className="font-bold text-slate-900">{row.completionRatePct}%</span>
                  <div className="mt-1 h-1.5 w-20 ml-auto overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-[#0B3D91]"
                      style={{ width: `${Math.min(100, row.completionRatePct)}%` }}
                    />
                  </div>
                </td>
                <td className="px-4 py-3 text-center font-mono tabular-nums">
                  {row.avgRating !== null ? (
                    <span className="inline-flex items-center gap-1 font-bold text-amber-700">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                      {row.avgRating.toFixed(1)}
                      <span className="text-[11px] font-normal text-slate-500">({row.ratingCount})</span>
                    </span>
                  ) : (
                    <span className="text-slate-400">-</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                  {row.avgTurnaroundHours !== null ? `${row.avgTurnaroundHours} ชม.` : '-'}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  <div className="font-semibold text-slate-800">{row.workDays} วัน</div>
                  <div className="text-[11px] text-slate-500">
                    {formatDecimalHoursThai(row.completedMinutes)}
                    {row.lateCount > 0 ? ` · สาย ${row.lateCount}` : ''}
                  </div>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onInspectEmployee(row.employee)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#0B3D91] hover:bg-blue-50"
                  >
                    <Briefcase className="h-3.5 w-3.5" />
                    ดูงาน ({row.totalJobs})
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {kpiRows.map((row, idx) => (
          <article key={row.employee.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span className="font-mono font-bold text-[#0B3D91]">#{idx + 1}</span>
                  <span>·</span>
                  <span className="font-mono">{row.employee.code}</span>
                  <span>·</span>
                  <span>{row.employee.department}</span>
                </div>
                <h3 className="mt-0.5 text-sm font-bold text-slate-900">{row.employee.name}</h3>
                <p className="text-[11px] text-slate-500">{formatEmployeeRoles(row.employee)}</p>
              </div>
              <button
                type="button"
                onClick={() => onInspectEmployee(row.employee)}
                className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-[#0B3D91]"
              >
                ดูงาน ({row.totalJobs})
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs font-mono tabular-nums">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                <span>เสร็จ {row.doneJobs} · ค้าง {row.activeJobs}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <TrendingUp className="h-3.5 w-3.5 text-[#0B3D91] shrink-0" />
                <span>ปิดงาน {row.completionRatePct}%</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500 shrink-0" />
                <span>{row.avgRating !== null ? `${row.avgRating.toFixed(1)} (${row.ratingCount})` : 'ยังไม่มีรีวิว'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <span>{row.avgTurnaroundHours !== null ? `เฉลี่ย ${row.avgTurnaroundHours} ชม.` : '-'}</span>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Droplets,
  FileText,
  Printer,
  TrendingDown,
  TrendingUp,
  Wrench,
  Zap,
} from 'lucide-react';
import type {
  CompanyBranding,
  PMSchedule,
  RepairTicket,
  StockProduct,
  UtilityMeter,
  UtilityMeterReading,
} from '../types';
import { getTodayBangkokDateKey } from '../utils/repairLogic';
import {
  computeExecutiveSummary,
  formatThaiMonthLabel,
  getPreviousMonthKey,
} from '../utils/utilityPmLogic';

interface ExecutiveSummaryPanelProps {
  repairs: RepairTicket[];
  pmSchedules: PMSchedule[];
  meters: UtilityMeter[];
  readings: UtilityMeterReading[];
  products: StockProduct[];
  branding?: CompanyBranding;
  onSendExecutiveLineSummary?: (monthKey: string) => Promise<boolean>;
}

export const ExecutiveSummaryPanel: React.FC<ExecutiveSummaryPanelProps> = ({
  repairs,
  pmSchedules,
  meters,
  readings,
  products,
  branding,
  onSendExecutiveLineSummary,
}) => {
  const todayKey = useMemo(() => getTodayBangkokDateKey(), []);
  const currentMonthKey = todayKey.slice(0, 7);

  const monthOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [];
    let cursor = currentMonthKey;
    for (let i = 0; i < 6; i += 1) {
      opts.push({ value: cursor, label: formatThaiMonthLabel(cursor) });
      cursor = getPreviousMonthKey(cursor);
    }
    opts.push({ value: 'ALL', label: 'ภาพรวมทั้งหมด' });
    return opts;
  }, [currentMonthKey]);

  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [sendingLine, setSendingLine] = useState(false);

  const summary = useMemo(
    () =>
      computeExecutiveSummary({
        monthKey: selectedMonth,
        repairs,
        pmSchedules,
        meters,
        readings,
        products,
        todayKey,
      }),
    [selectedMonth, repairs, pmSchedules, meters, readings, products, todayKey]
  );

  const urgentPmRows = useMemo(() => {
    return pmSchedules
      .filter((p) => p.status === 'ACTIVE')
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
      .slice(0, 6);
  }, [pmSchedules]);

  const maxMeterCost = useMemo(
    () => summary.meterBreakdown.reduce((max, item) => Math.max(max, item.cost), 1),
    [summary.meterBreakdown]
  );

  const handleSendLine = async () => {
    if (!onSendExecutiveLineSummary) return;
    setSendingLine(true);
    try {
      await onSendExecutiveLineSummary(selectedMonth);
    } finally {
      setSendingLine(false);
    }
  };

  const renderDeltaBadge = (deltaPct: number | null) => {
    if (deltaPct === null) return <span className="text-[10px] text-slate-400">ยังไม่มีข้อมูลเดือนก่อน</span>;
    if (deltaPct === 0) return <span className="text-[10px] font-semibold text-slate-500">เท่าเดือนก่อน (0%)</span>;
    const up = deltaPct > 0;
    return (
      <span
        className={`inline-flex items-center gap-0.5 text-[10px] font-bold ${
          up ? 'text-rose-600' : 'text-emerald-700'
        }`}
      >
        {up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
        {up ? `+${deltaPct}%` : `${deltaPct}%`} เทียบเดือนก่อน
      </span>
    );
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-5 print:border-0 print:p-0 print:shadow-none">
      {/* Printable Official Company Letterhead (visible cleanly in Print / PDF) */}
      <div className="hidden border-b-2 border-[#0B3D91] pb-3 print:block">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-lg font-extrabold text-[#0B3D91]">
              {branding?.companyName || 'TechFlow Service'}
            </div>
            {branding?.companySubtitle && (
              <div className="text-xs text-slate-600">{branding.companySubtitle}</div>
            )}
            {branding?.companyAddress && (
              <div className="text-[11px] text-slate-500">{branding.companyAddress}</div>
            )}
          </div>
          <div className="text-right">
            <div className="text-sm font-bold text-slate-900">รายงานสรุปผู้บริหาร (Executive Report)</div>
            <div className="text-xs text-slate-600">รอบรายงาน: {summary.monthLabelThai}</div>
            <div className="text-[11px] text-slate-400">วันที่พิมพ์: {todayKey}</div>
          </div>
        </div>
      </div>

      {/* Interactive Screen Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between no-print">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0B3D91] text-white">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              รายงานสรุปส่งผู้บริหาร (Executive Summary)
            </h2>
            <p className="text-xs text-slate-500">
              รวมตัวชี้วัดงานซ่อมบำรุง แผน PM ดิจิทัล และค่าน้ำ-ค่าไฟรายเดือน พร้อมพิมพ์ A4 และส่ง LINE ผู้บริหารในคลิกเดียว
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="เลือกรอบเดือนรายงานผู้บริหาร"
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800 focus:border-[#0B3D91] focus:bg-white focus:outline-none"
          >
            {monthOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                รอบ: {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 transition cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            พิมพ์ / PDF (A4)
          </button>

          {onSendExecutiveLineSummary && (
            <button
              type="button"
              disabled={sendingLine}
              onClick={handleSendLine}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 transition cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5" />
              {sendingLine ? 'กำลังส่ง LINE...' : 'ส่งสรุปผู้บริหารเข้า LINE'}
            </button>
          )}
        </div>
      </div>

      {/* 4 Executive KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* KPI 1: Repairs */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between text-xs font-bold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Wrench className="h-3.5 w-3.5 text-[#0B3D91]" /> งานซ่อมบำรุง
            </span>
            <span className="font-mono text-[#0B3D91]">{summary.repairsCompletionPct}% ปิดงาน</span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-slate-900 tabular-nums">{summary.repairsDone}</span>
            <span className="text-xs font-semibold text-slate-500">/ {summary.repairsTotal} ใบงาน</span>
          </div>
          <div className="mt-1.5 text-[11px] text-slate-600">
            รอทำ {summary.repairsWait} · กำลังทำ {summary.repairsDoing}
            {summary.overdue48hCount > 0 && (
              <span className="ml-1 font-bold text-rose-600">· ค้าง &gt;48ชม. ({summary.overdue48hCount})</span>
            )}
          </div>
        </div>

        {/* KPI 2: PM Compliance */}
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-800">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5" /> แผน PM ดิจิทัล
            </span>
            <span className="font-mono">{summary.pmActiveCount} แผน</span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-emerald-900 tabular-nums">{summary.pmCompliancePct}%</span>
            <span className="text-xs font-semibold text-emerald-700">ตรงตามรอบ</span>
          </div>
          <div className="mt-1.5 text-[11px] text-emerald-900">
            ตรวจแล้วรอบนี้ {summary.pmCompletedInMonth} · ใกล้ครบ {summary.pmDueSoonCount}
            {summary.pmOverdueCount > 0 && (
              <span className="ml-1 font-bold text-rose-700">· เลยกำหนด {summary.pmOverdueCount}</span>
            )}
          </div>
        </div>

        {/* KPI 3: Electricity */}
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
          <div className="flex items-center justify-between text-xs font-bold text-amber-900">
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-amber-600" /> การใช้ไฟฟ้า
            </span>
            <span className="font-mono text-amber-950">฿{Math.round(Number(summary.electricCost) || 0).toLocaleString('th-TH')}</span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-amber-950 tabular-nums">
              {(Number(summary.electricUsage) || 0).toLocaleString('th-TH')}
            </span>
            <span className="text-xs font-semibold text-amber-800">kWh</span>
          </div>
          <div className="mt-1.5">{renderDeltaBadge(summary.electricDeltaPct)}</div>
        </div>

        {/* KPI 4: Water */}
        <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4">
          <div className="flex items-center justify-between text-xs font-bold text-sky-900">
            <span className="inline-flex items-center gap-1.5">
              <Droplets className="h-3.5 w-3.5 text-sky-600" /> การใช้น้ำประปา
            </span>
            <span className="font-mono text-sky-950">฿{Math.round(Number(summary.waterCost) || 0).toLocaleString('th-TH')}</span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-sky-950 tabular-nums">
              {(Number(summary.waterUsage) || 0).toLocaleString('th-TH')}
            </span>
            <span className="text-xs font-semibold text-sky-800">ลบ.ม.</span>
          </div>
          <div className="mt-1.5">{renderDeltaBadge(summary.waterDeltaPct)}</div>
        </div>
      </div>

      {/* Anomaly Alert Banner for Management */}
      {summary.anomalyReadings.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-rose-800">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            ตรวจพบจุดที่ยอดใช้น้ำ/ไฟพุ่งสูงผิดปกติ ({summary.anomalyReadings.length} รายการในรอบ {summary.monthLabelThai})
          </div>
          <ul className="mt-1.5 space-y-1 text-[11px] text-rose-900">
            {summary.anomalyReadings.slice(0, 4).map((r) => (
              <li key={r.id}>
                • <strong>{r.meterName}</strong> ({r.location}) วันที่ {r.readingDate}: ใช้ไป{' '}
                <strong>
                  +{(Number(r.usage) || 0).toLocaleString('th-TH')} {r.unit}
                </strong>{' '}
                (~฿{Math.round(Number(r.estimatedCost) || 0).toLocaleString('th-TH')}){r.note ? ` — ${r.note}` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Two-Column Breakdown: Utility Cost by Meter + Upcoming PM Status */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Utility Breakdown by Meter */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900">
              สรุปการใช้น้ำ-ไฟแยกตามจุดมิเตอร์ ({summary.monthLabelThai})
            </h3>
            <span className="font-mono text-xs font-bold text-[#0B3D91] tabular-nums">
              รวมประมาณ ฿{Math.round(Number(summary.totalUtilityCost) || 0).toLocaleString('th-TH')}
            </span>
          </div>

          {summary.meterBreakdown.length === 0 ? (
            <p className="mt-4 py-4 text-center text-xs text-slate-400">
              ยังไม่มีการจดมิเตอร์น้ำ-ไฟในรอบเดือนนี้
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {summary.meterBreakdown.slice(0, 6).map((item) => {
                const widthPct = Math.max(8, Math.round((item.cost / maxMeterCost) * 100));
                const isElec = item.meterType === 'ELECTRIC';
                return (
                  <div key={item.meterId} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="truncate font-semibold text-slate-800">
                        {isElec ? '⚡' : '💧'} {item.meterName}{' '}
                        <span className="font-normal text-slate-400">({item.location})</span>
                      </span>
                      <span className="shrink-0 font-mono font-bold text-slate-900 tabular-nums">
                        {(Number(item.usage) || 0).toLocaleString('th-TH')} {item.unit} · ฿{Math.round(Number(item.cost) || 0).toLocaleString('th-TH')}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          item.hasAnomaly
                            ? 'bg-rose-500'
                            : isElec
                              ? 'bg-amber-500'
                              : 'bg-sky-500'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Upcoming PM Schedule Digest */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900">สถานะแผน PM ที่ต้องติดตาม</h3>
            <span className="text-[11px] font-semibold text-slate-500">
              คลังอะไหล่เตือน {summary.stockOutCount + summary.stockLowCount} รายการ
            </span>
          </div>

          {urgentPmRows.length === 0 ? (
            <div className="mt-4 flex flex-col items-center justify-center py-4 text-center text-xs text-slate-400">
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              <p className="mt-1">ยังไม่มีแผน PM ที่เปิดใช้งาน</p>
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-slate-100 text-slate-500">
                  <tr>
                    <th className="py-1.5 pr-2 font-semibold">แผนบำรุงรักษา</th>
                    <th className="py-1.5 pr-2 font-semibold">กำหนดถัดไป</th>
                    <th className="py-1.5 text-right font-semibold">สถานะ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {urgentPmRows.map((pm) => {
                    const overdue = pm.nextDueDate < todayKey;
                    const dueToday = pm.nextDueDate === todayKey;
                    return (
                      <tr key={pm.id}>
                        <td className="py-1.5 pr-2">
                          <div className="font-bold text-slate-800">{pm.title}</div>
                          <div className="text-[10px] text-slate-500">
                            {pm.department} · {pm.assignedTechnician || 'ยังไม่ระบุช่าง'}
                          </div>
                        </td>
                        <td className="whitespace-nowrap py-1.5 pr-2 font-mono text-slate-700">
                          {pm.nextDueDate}
                        </td>
                        <td className="whitespace-nowrap py-1.5 text-right">
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                              overdue
                                ? 'bg-rose-50 text-rose-700'
                                : dueToday
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {overdue ? 'เลยกำหนด' : dueToday ? 'วันนี้' : 'ตามแผน'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Print-Only Signature Block for Executive Sign-off */}
      <div className="hidden grid-cols-2 gap-8 pt-8 text-center text-xs text-slate-700 print:grid">
        <div>
          <div className="mx-auto mb-2 w-48 border-b border-slate-400 pt-8" />
          <div className="font-bold">ผู้จัดทำรายงาน (หัวหน้าช่าง / ฝ่ายอาคาร)</div>
          <div className="text-[10px] text-slate-500">วันที่ ......../......../........</div>
        </div>
        <div>
          <div className="mx-auto mb-2 w-48 border-b border-slate-400 pt-8" />
          <div className="font-bold">ผู้บริหารรับทราบ / อนุมัติ</div>
          <div className="text-[10px] text-slate-500">วันที่ ......../......../........</div>
        </div>
      </div>
    </section>
  );
};

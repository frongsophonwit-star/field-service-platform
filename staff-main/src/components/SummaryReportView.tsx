import React, { useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, Package, PieChart, Star } from 'lucide-react';
import type {
  AssetRecord,
  CompanyBranding,
  ImpactBaselineConfig,
  JobExpense,
  JobExpenseCategory,
  PMSchedule,
  PivotRowStats,
  PredictiveAiSummary,
  PredictiveAssetRisk,
  ProfitSummaryReport,
  Quotation,
  RepairTicket,
  StockProduct,
  StockTransaction,
  UtilityForecastItem,
  UtilityMeter,
  UtilityMeterReading,
} from '../types';
import {
  computeDashboardSummary,
  computeIssueGroupChartSummary,
  computePivotSummary,
  computeStockStatus,
} from '../utils/repairLogic';
import { FinanceProfitSection } from './FinanceProfitSection';
import { ExecutiveSummaryPanel } from './ExecutiveSummaryPanel';
import { PredictiveInsightsPanel } from './PredictiveInsightsPanel';
import { BeforeAfterImpactPanel } from './BeforeAfterImpactPanel';

interface SummaryReportViewProps {
  repairs: RepairTicket[];
  quotations?: Quotation[];
  products?: StockProduct[];
  transactions?: StockTransaction[];
  assets?: AssetRecord[];
  pmSchedules?: PMSchedule[];
  utilityMeters?: UtilityMeter[];
  utilityReadings?: UtilityMeterReading[];
  branding?: CompanyBranding;
  isAdmin?: boolean;
  isDeptHead?: boolean;
  impactBaseline?: ImpactBaselineConfig;
  onSaveImpactBaseline?: (
    next: ImpactBaselineConfig
  ) => Promise<ImpactBaselineConfig | void>;
  profitReport?: ProfitSummaryReport | null;
  expenses?: JobExpense[];
  loadingProfit?: boolean;
  onRefreshProfitReport?: (range: { from?: string; to?: string }) => Promise<void>;
  onCreateExpense?: (payload: {
    jobId: string;
    category: JobExpenseCategory;
    description: string;
    amount: number;
  }) => Promise<void>;
  onVoidExpense?: (id: string) => Promise<void>;
  onSendExecutiveLineSummary?: (monthKey: string) => Promise<boolean>;
  onRequestAiPredictiveInsights?: (runAi: boolean) => Promise<{
    assetRisks: PredictiveAssetRisk[];
    utilityForecasts: UtilityForecastItem[];
    aiSummary?: PredictiveAiSummary | null;
    aiError?: string;
    generatedAt?: string;
  }>;
  onNavigateStock?: () => void;
}

type DistributionTab = 'issue' | 'site' | 'quotation';

export const SummaryReportView: React.FC<SummaryReportViewProps> = ({
  repairs,
  quotations = [],
  products = [],
  transactions = [],
  assets = [],
  pmSchedules = [],
  utilityMeters = [],
  utilityReadings = [],
  branding,
  isAdmin = false,
  isDeptHead = false,
  impactBaseline,
  onSaveImpactBaseline,
  profitReport = null,
  expenses = [],
  loadingProfit = false,
  onRefreshProfitReport,
  onCreateExpense,
  onVoidExpense,
  onSendExecutiveLineSummary,
  onRequestAiPredictiveInsights,
  onNavigateStock,
}) => {
  const [distTab, setDistTab] = useState<DistributionTab>('issue');

  const dash = computeDashboardSummary(repairs);
  const pivot = computePivotSummary(repairs);
  const issueStats = useMemo(() => computeIssueGroupChartSummary(repairs), [repairs]);
  const stockSummary = useMemo(() => {
    const out: StockProduct[] = [];
    const low: StockProduct[] = [];
    for (const p of products) {
      const st = p.stockStatus || computeStockStatus(p.qty, p.min);
      if (st === 'OUT_OF_STOCK') out.push(p);
      else if (st === 'LOW_STOCK') low.push(p);
    }
    return { out, low, totalAlert: out.length + low.length };
  }, [products]);

  const sumRows = (entries: Array<[string, PivotRowStats]>): PivotRowStats => {
    return entries.reduce(
      (acc, [, row]) => ({
        pending: acc.pending + row.pending,
        doing: acc.doing + row.doing,
        done: acc.done + row.done,
        total: acc.total + row.total,
      }),
      { pending: 0, doing: 0, done: 0, total: 0 }
    );
  };

  const techEntries = Object.entries(pivot.byTechnician).sort((a, b) => b[1].total - a[1].total);
  const siteEntries = Object.entries(pivot.bySite).sort((a, b) => b[1].total - a[1].total);
  const techTotal = sumRows(techEntries);
  const siteTotal = sumRows(siteEntries);

  const quotationSummary = useMemo(() => {
    const groups: Array<{ label: string; count: number; amount: number; color: string }> = [
      { label: 'อนุมัติแล้ว', count: 0, amount: 0, color: '#059669' },
      { label: 'ส่งเสนอแล้ว', count: 0, amount: 0, color: '#0B3D91' },
      { label: 'ร่าง', count: 0, amount: 0, color: '#D97706' },
      { label: 'ไม่อนุมัติ / ยกเลิก', count: 0, amount: 0, color: '#DC2626' },
    ];
    let totalAmount = 0;
    for (const q of quotations) {
      totalAmount += q.grandTotal;
      const g = groups.find((x) => x.label === q.status);
      if (g) {
        g.count++;
        g.amount += q.grandTotal;
      }
    }
    return { groups, totalAmount };
  }, [quotations]);

  const satisfactionStats = useMemo(() => {
    const rated = repairs.filter(
      (r) => typeof r.customerRating === 'number' && r.customerRating >= 1 && r.customerRating <= 5
    );
    const counts: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let sum = 0;
    for (const r of rated) {
      const score = Math.round(r.customerRating!);
      counts[score] = (counts[score] || 0) + 1;
      sum += score;
    }
    const avg = rated.length > 0 ? sum / rated.length : 0;
    const recentFeedbacks = rated
      .filter((r) => Boolean(r.customerFeedback))
      .slice(0, 4);
    return { total: rated.length, avg, counts, recentFeedbacks };
  }, [repairs]);

  // SVG Donut Calculations (viewBox 160x160, r=56 -> circumference ~ 351.86)
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const totalJobs = Math.max(0, dash.total);
  const completionPct = totalJobs > 0 ? Math.round((dash.done / totalJobs) * 100) : 0;

  const doneLen = totalJobs > 0 ? (dash.done / totalJobs) * circumference : 0;
  const doingLen = totalJobs > 0 ? (dash.doing / totalJobs) * circumference : 0;
  const waitLen = totalJobs > 0 ? (dash.wait / totalJobs) * circumference : 0;

  const maxTechTotal = techEntries.reduce((max, [, s]) => Math.max(max, s.total), 1);

  return (
    <div className="space-y-6">
      {/* Phase 2: Before vs After Impact Analytics, PDPA Anonymized Export & 3 Interactive Sandbox Demo Scenarios */}
      <BeforeAfterImpactPanel
        repairs={repairs}
        transactions={transactions}
        branding={branding}
        impactBaseline={impactBaseline}
        canManageImpact={isAdmin || isDeptHead}
        onSaveImpactBaseline={onSaveImpactBaseline}
      />

      {/* Executive Summary Report (Repairs + Digital PM + Water & Electric Utilities + A4 Print & LINE Push) */}
      <ExecutiveSummaryPanel
        repairs={repairs}
        pmSchedules={pmSchedules}
        meters={utilityMeters}
        readings={utilityReadings}
        products={products}
        branding={branding}
        onSendExecutiveLineSummary={onSendExecutiveLineSummary}
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 no-print">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="h-5 w-5 text-[#1565C0]" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                สรุปกราฟวิเคราะห์และรายงาน Pivot
              </h2>
              <p className="text-xs text-slate-500">
                ภาพรวมสถานะงานซ่อม ภาระงานทีมช่าง กลุ่มปัญหา และมูลค่าใบเสนอราคา (ซิงก์ตรง Google Sheets)
              </p>
            </div>
          </div>
          <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
            งานซ่อมทั้งหมด {pivot.totalJobs} รายการ
          </div>
        </div>
      </section>

      {/* Phase 3: Admin-Only Revenue, Cost & Net Profit Dashboard (Completely Hidden for Staff) */}
      {isAdmin && onRefreshProfitReport && onCreateExpense && onVoidExpense && (
        <FinanceProfitSection
          report={profitReport}
          expenses={expenses}
          repairs={repairs}
          loading={loadingProfit}
          onRefreshReport={onRefreshProfitReport}
          onCreateExpense={onCreateExpense}
          onVoidExpense={onVoidExpense}
        />
      )}

      {stockSummary.totalAlert > 0 && (
        <section
          aria-label="สรุปอะไหล่หมดสต็อกและใกล้หมด"
          className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  รายการอะไหล่ต้องสั่งซื้อด่วน — หมดสต็อก{' '}
                  <span className="font-mono text-red-700 tabular-nums">{stockSummary.out.length}</span>{' '}
                  · ต่ำกว่าจุดสั่งซื้อ{' '}
                  <span className="font-mono text-amber-800 tabular-nums">{stockSummary.low.length}</span> รายการ
                </h3>
                <p className="mt-0.5 text-xs text-slate-700">
                  {[...stockSummary.out, ...stockSummary.low]
                    .slice(0, 5)
                    .map(
                      (p) =>
                        `${p.sku} ${p.name} (${p.qty}/${p.min} ${p.unit || 'ชิ้น'}, แนะนำสั่ง ${p.reorderQty ?? Math.max(p.min * 2, 5)})`
                    )
                    .join(' · ')}
                </p>
              </div>
            </div>
            {onNavigateStock && (
              <button
                type="button"
                onClick={onNavigateStock}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3.5 text-xs font-bold text-white hover:bg-[#1565C0] whitespace-nowrap"
              >
                <Package className="h-3.5 w-3.5" />
                เปิดคลังอะไหล่
              </button>
            )}
          </div>
        </section>
      )}

      {/* Item 5: Customer Satisfaction 1–5 Star Summary */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-2 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Star className="h-4.5 w-4.5 fill-amber-400 text-amber-500" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                สรุปคะแนนความพึงพอใจลูกค้า (Customer Satisfaction)
              </h3>
              <p className="text-xs text-slate-500">
                รวบรวมคะแนนประเมิน 1–5 ดาวหลังเซ็นรับมอบงานและจากหน้าติดตามสถานะลูกค้า
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-2xl font-extrabold text-amber-600 tabular-nums">
              {satisfactionStats.total > 0 ? satisfactionStats.avg.toFixed(1) : '—'}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              / 5.0 ({satisfactionStats.total} รีวิว)
            </span>
          </div>
        </div>

        {satisfactionStats.total === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">
            ยังไม่มีคะแนนประเมินความพึงพอใจจากลูกค้า — คะแนนจะอัปเดตอัตโนมัติเมื่อลูกค้าเซ็นรับมอบงานหรือให้ดาวในหน้าติดตามสถานะ
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="space-y-2">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = satisfactionStats.counts[star] || 0;
                const pct =
                  satisfactionStats.total > 0 ? Math.round((count / satisfactionStats.total) * 100) : 0;
                return (
                  <div key={star} className="flex items-center gap-2.5 text-xs">
                    <span className="w-10 shrink-0 font-bold text-amber-700 tabular-nums">{star} ★</span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-amber-400"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-16 shrink-0 text-right font-mono text-[11px] text-slate-600 tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700">ความคิดเห็นล่าสุดจากลูกค้า</div>
              {satisfactionStats.recentFeedbacks.length === 0 ? (
                <p className="text-xs text-slate-400">ยังไม่มีข้อความข้อเสนอแนะเพิ่มเติม</p>
              ) : (
                satisfactionStats.recentFeedbacks.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#0B3D91]">{r.id}</span>
                      <span className="font-bold text-amber-600 tabular-nums">
                        {'★'.repeat(r.customerRating || 0)} ({r.customerRating}/5)
                      </span>
                    </div>
                    <p className="mt-1 text-slate-700">&ldquo;{r.customerFeedback}&rdquo;</p>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {r.department} · ช่าง: {r.technician || '-'}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </section>

      {/* Visual Charts Section */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Chart 1: Status Breakdown Donut */}
        <section
          aria-label="กราฟสัดส่วนสถานะงานซ่อม"
          className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <PieChart className="h-4 w-4 text-[#1565C0]" />
            <h3 className="text-sm font-bold text-slate-900">สัดส่วนสถานะงานซ่อม</h3>
          </div>

          <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:justify-around">
            <div className="relative flex items-center justify-center">
              <svg
                viewBox="0 0 160 160"
                className="h-36 w-36 sm:h-44 sm:w-44"
                role="img"
                aria-label={`กราฟโดนัทสถานะงาน: เสร็จสิ้น ${completionPct}%`}
              >
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke="#E2E8F0"
                  strokeWidth="18"
                />
                {totalJobs > 0 && (
                  <>
                    <circle
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke="#059669"
                      strokeWidth="18"
                      strokeDasharray={`${doneLen} ${circumference}`}
                      strokeDashoffset={0}
                      transform="rotate(-90 80 80)"
                    />
                    <circle
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke="#D97706"
                      strokeWidth="18"
                      strokeDasharray={`${doingLen} ${circumference}`}
                      strokeDashoffset={-doneLen}
                      transform="rotate(-90 80 80)"
                    />
                    <circle
                      cx="80"
                      cy="80"
                      r={radius}
                      fill="none"
                      stroke="#DC2626"
                      strokeWidth="18"
                      strokeDasharray={`${waitLen} ${circumference}`}
                      strokeDashoffset={-(doneLen + doingLen)}
                      transform="rotate(-90 80 80)"
                    />
                  </>
                )}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                  {completionPct}%
                </span>
                <span className="text-[11px] font-semibold text-slate-500">เสร็จสิ้น</span>
              </div>
            </div>

            <div className="w-full max-w-[200px] space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
                  ดำเนินการเสร็จสิ้น
                </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {dash.done}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-xs bg-amber-600" />
                  กำลังดำเนินการ
                </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {dash.doing}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-xs bg-red-600" />
                  รอดำเนินการ
                </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {dash.wait}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-100 pt-2 font-bold text-slate-900">
                <span>รวมทั้งหมด</span>
                <span className="font-mono tabular-nums">{dash.total}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Chart 2: Technician Stacked Horizontal Bar Chart */}
        <section
          aria-label="กราฟภาระงานแยกตามช่างผู้รับผิดชอบ"
          className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">กราฟภาระงานแยกตามทีมช่าง</h3>
            <div className="flex items-center gap-3 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-emerald-600" /> เสร็จ
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-amber-500" /> กำลังทำ
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-xs bg-red-500" /> รอทำ
              </span>
            </div>
          </div>

          {techEntries.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">ยังไม่มีข้อมูลผู้รับผิดชอบ</p>
          ) : (
            <div className="mt-4 space-y-3">
              {techEntries.slice(0, 7).map(([name, stats]) => {
                const barWidth = Math.max(8, Math.round((stats.total / maxTechTotal) * 100));
                const donePct = stats.total > 0 ? (stats.done / stats.total) * 100 : 0;
                const doingPct = stats.total > 0 ? (stats.doing / stats.total) * 100 : 0;
                const waitPct = stats.total > 0 ? (stats.pending / stats.total) * 100 : 0;
                return (
                  <div key={name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-semibold text-slate-800">{name}</span>
                      <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums">
                        {stats.done}/{stats.total} งาน
                      </span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${barWidth}%` }}>
                        {donePct > 0 && (
                          <div className="h-full bg-emerald-600" style={{ width: `${donePct}%` }} />
                        )}
                        {doingPct > 0 && (
                          <div className="h-full bg-amber-500" style={{ width: `${doingPct}%` }} />
                        )}
                        {waitPct > 0 && (
                          <div className="h-full bg-red-500" style={{ width: `${waitPct}%` }} />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Chart 3: Interactive Tab-Switched Distribution Chart */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 sm:text-base">
              กราฟวิเคราะห์การกระจายตัวของงานและใบเสนอราคา
            </h3>
            <p className="text-xs text-slate-500">
              สลับมุมมองเพื่อดูสัดส่วนตามกลุ่มปัญหา สถานที่หน้างาน หรือมูลค่าใบเสนอราคา
            </p>
          </div>

          <div
            role="tablist"
            aria-label="เลือกมุมมองกราฟสรุป"
            className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1"
          >
            {[
              { id: 'issue' as const, label: 'กลุ่มปัญหา' },
              { id: 'site' as const, label: 'สถานที่หน้างาน' },
              ...(isAdmin ? [{ id: 'quotation' as const, label: 'มูลค่าใบเสนอราคา' }] : []),
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={distTab === tab.id}
                onClick={() => setDistTab(tab.id)}
                className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-semibold transition whitespace-nowrap ${
                  distTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4">
          {distTab === 'issue' && (
            <div className="space-y-3">
              {issueStats.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">ไม่มีข้อมูลกลุ่มปัญหา</p>
              ) : (
                issueStats.map((row) => {
                  const maxIssue = Math.max(...issueStats.map((x) => x.total), 1);
                  const w = Math.max(6, Math.round((row.total / maxIssue) * 100));
                  return (
                    <div key={row.issueGroup} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-semibold text-slate-800">
                          {row.issueGroup}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums">
                          {row.total} งาน (เสร็จ {row.done} / ทำอยู่ {row.doing} / รอ {row.pending})
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#0B3D91]"
                          style={{ width: `${w}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {distTab === 'site' && (
            <div className="space-y-3">
              {siteEntries.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">ไม่มีข้อมูลสถานที่</p>
              ) : (
                siteEntries.map(([site, st]) => {
                  const maxSite = Math.max(...siteEntries.map(([, x]) => x.total), 1);
                  const w = Math.max(6, Math.round((st.total / maxSite) * 100));
                  return (
                    <div key={site} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-semibold text-slate-800">{site}</span>
                        <span className="shrink-0 font-mono text-[11px] text-slate-600 tabular-nums">
                          {st.total} งาน (เสร็จ {st.done} / รอ {st.pending + st.doing})
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#1565C0]"
                          style={{ width: `${w}%` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {isAdmin && distTab === 'quotation' && (
            <div className="space-y-3">
              {quotations.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  ยังไม่มีข้อมูลใบเสนอราคาในระบบ
                </p>
              ) : (
                <>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-slate-600">
                      มูลค่าใบเสนอราคาทั้งหมด ({quotations.length} ฉบับ)
                    </span>
                    <span className="font-mono text-sm font-extrabold text-[#0B3D91] tabular-nums">
                      ฿{(Number(quotationSummary.totalAmount) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  {quotationSummary.groups.map((grp) => {
                    const maxAmt = Math.max(...quotationSummary.groups.map((g) => g.amount), 1);
                    const w = grp.amount > 0 ? Math.max(6, Math.round((grp.amount / maxAmt) * 100)) : 0;
                    return (
                      <div key={grp.label} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-800">
                            {grp.label} ({grp.count} ฉบับ)
                          </span>
                          <span className="font-mono text-[11px] font-bold text-slate-700 tabular-nums">
                            ฿{(Number(grp.amount) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${w}%`, backgroundColor: grp.color }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 1. By Technician */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="text-base font-bold text-slate-900">
            1. สรุปแยกตามผู้รับผิดชอบ (Pivot_Report)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-3">ผู้รับผิดชอบ</th>
                <th className="px-5 py-3 text-right">รอดำเนินการ</th>
                <th className="px-5 py-3 text-right">กำลังดำเนินการ</th>
                <th className="px-5 py-3 text-right">ดำเนินการเสร็จสิ้น</th>
                <th className="px-5 py-3 text-right">รวมทั้งหมด</th>
                <th className="px-5 py-3">ความคืบหน้า</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {techEntries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-slate-500">
                    ไม่มีข้อมูลผู้รับผิดชอบ
                  </td>
                </tr>
              ) : (
                techEntries.map(([name, stats]) => {
                  const pct = stats.total > 0 ? Math.round((stats.done / stats.total) * 100) : 0;
                  return (
                    <tr key={name}>
                      <td className="px-5 py-3 font-semibold text-slate-900">{name}</td>
                      <td className="px-5 py-3 text-right font-mono text-red-700 tabular-nums">
                        {stats.pending}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-amber-700 tabular-nums">
                        {stats.doing}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-emerald-700 tabular-nums">
                        {stats.done}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                        {stats.total}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full bg-emerald-600"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-xs text-slate-600 tabular-nums">
                            {pct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
              {techEntries.length > 0 && (
                <tr className="bg-blue-50/60 font-bold text-slate-900">
                  <td className="px-5 py-3">รวมทั้งหมด</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums">{techTotal.pending}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums">{techTotal.doing}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums">{techTotal.done}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums">{techTotal.total}</td>
                  <td className="px-5 py-3" />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. By Site */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="text-base font-bold text-slate-900">
            2. สรุปแยกตามสถานที่ / หน้างานจริง (Outstanding Task)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-5 py-3">สถานที่ / หน้างานจริง</th>
                <th className="px-5 py-3 text-right">รอดำเนินการ</th>
                <th className="px-5 py-3 text-right">กำลังดำเนินการ</th>
                <th className="px-5 py-3 text-right">ดำเนินการเสร็จสิ้น</th>
                <th className="px-5 py-3 text-right">รวมทั้งหมด</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {siteEntries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-6 text-center text-slate-500">
                    ไม่มีข้อมูลสถานที่
                  </td>
                </tr>
              ) : (
                siteEntries.map(([site, stats]) => (
                  <tr key={site}>
                    <td className="px-5 py-3 font-semibold text-slate-900">{site}</td>
                    <td className="px-5 py-3 text-right font-mono text-red-700 tabular-nums">
                      {stats.pending}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-amber-700 tabular-nums">
                      {stats.doing}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-emerald-700 tabular-nums">
                      {stats.done}
                    </td>
                    <td className="px-5 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                      {stats.total}
                    </td>
                  </tr>
                ))
              )}
              {siteEntries.length > 0 && (
                <tr className="bg-blue-50/60 font-bold text-slate-900">
                  <td className="px-5 py-3">รวมทั้งหมด</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums">{siteTotal.pending}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums">{siteTotal.doing}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums">{siteTotal.done}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums">{siteTotal.total}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {onRequestAiPredictiveInsights && (
        <PredictiveInsightsPanel
          assets={assets}
          repairs={repairs}
          transactions={transactions}
          utilityMeters={utilityMeters}
          utilityReadings={utilityReadings}
          onRequestAiInsights={onRequestAiPredictiveInsights}
        />
      )}
    </div>
  );
};


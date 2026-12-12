import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  DollarSign,
  Plus,
  Receipt,
  RefreshCw,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {
  JobExpense,
  JobExpenseCategory,
  ProfitSummaryReport,
  RepairTicket,
} from '../types';

interface FinanceProfitSectionProps {
  report: ProfitSummaryReport | null;
  expenses: JobExpense[];
  repairs: RepairTicket[];
  loading?: boolean;
  onRefreshReport: (range: { from?: string; to?: string }) => Promise<void>;
  onCreateExpense: (payload: {
    jobId: string;
    category: JobExpenseCategory;
    description: string;
    amount: number;
  }) => Promise<void>;
  onVoidExpense: (id: string) => Promise<void>;
}

const formatBaht = (val: number) =>
  (Number(val) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const CATEGORY_LABELS: Record<JobExpenseCategory, string> = {
  LABOR: 'ค่าแรงช่างเพิ่มเติม',
  TRAVEL: 'ค่าเดินทาง / น้ำมัน',
  OUTSOURCE: 'จ้างงานภายนอก',
  CONSUMABLE: 'วัสดุสิ้นเปลือง',
  OTHER: 'ค่าใช้จ่ายอื่นๆ',
};

export const FinanceProfitSection: React.FC<FinanceProfitSectionProps> = ({
  report,
  expenses,
  repairs,
  loading = false,
  onRefreshReport,
  onCreateExpense,
  onVoidExpense,
}) => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [jobId, setJobId] = useState(repairs[0]?.id || '');
  const [category, setCategory] = useState<JobExpenseCategory>('TRAVEL');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  const activeExpenses = useMemo(
    () => expenses.filter((e) => e.status === 'ACTIVE'),
    [expenses]
  );

  const handleApplyFilter = async (preset?: 'all' | 'month' | '30d') => {
    let nextFrom = fromDate;
    let nextTo = toDate;
    const now = new Date();
    const toIso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (preset === 'all') {
      nextFrom = '';
      nextTo = '';
    } else if (preset === 'month') {
      nextFrom = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
      nextTo = toIso(now);
    } else if (preset === '30d') {
      const start = new Date(now.getTime() - 29 * 86_400_000);
      nextFrom = toIso(start);
      nextTo = toIso(now);
    }
    setFromDate(nextFrom);
    setToDate(nextTo);
    await onRefreshReport({ from: nextFrom, to: nextTo });
  };

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const numAmt = Number(amount);
    if (!jobId.trim() || !description.trim() || !Number.isFinite(numAmt) || numAmt <= 0) {
      setFeedback({ text: 'กรุณาระบุรหัสใบงาน รายละเอียด และจำนวนเงินให้ถูกต้อง', isError: true });
      return;
    }
    setBusy(true);
    try {
      await onCreateExpense({
        jobId: jobId.trim(),
        category,
        description: description.trim(),
        amount: numAmt,
      });
      setDescription('');
      setAmount('');
      setFormOpen(false);
      setFeedback({ text: 'บันทึกค่าใช้จ่ายใบงานและอัปเดตกำไรสุทธิแล้ว' });
      await onRefreshReport({ from: fromDate, to: toDate });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : 'บันทึกค่าใช้จ่ายไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleVoid = async (id: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      await onVoidExpense(id);
      setFeedback({ text: `ยกเลิกรายการค่าใช้จ่าย ${id} (VOID) แล้ว` });
      await onRefreshReport({ from: fromDate, to: toDate });
    } catch (err) {
      setFeedback({
        text: err instanceof Error ? err.message : 'ยกเลิกรายการไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const totals = report?.totals || {
    jobCount: 0,
    quotedTotal: 0,
    revenue: 0,
    receivables: 0,
    partsCost: 0,
    otherExpenses: 0,
    totalCost: 0,
    grossProfit: 0,
    netProfit: 0,
    marginPct: 0,
  };

  return (
    <div className="space-y-5">
      {/* Header & Filter Bar */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0B3D91] text-white">
              <TrendingUp className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                แดชบอร์ดรายรับ – ต้นทุน – กำไรสุทธิต่อใบงาน (Admin)
              </h3>
              <p className="text-xs text-slate-500">
                คำนวณอัตโนมัติจากยอดรับชำระจริง (Payments) หักต้นทุนอะไหล่ที่เบิก (Stock OUT) และค่าใช้จ่ายใบงาน
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleApplyFilter('all')}
              className="min-h-[36px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              ทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => void handleApplyFilter('month')}
              className="min-h-[36px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              เดือนนี้
            </button>
            <button
              type="button"
              onClick={() => void handleApplyFilter('30d')}
              className="min-h-[36px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              30 วันล่าสุด
            </button>
            <button
              type="button"
              onClick={() => void handleApplyFilter()}
              disabled={loading}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3.5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              อัปเดตตัวเลข
            </button>
          </div>
        </div>

        {/* 4 Financial KPI Cards */}
        <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl bg-gradient-to-br from-[#0B3D91] to-[#1565C0] p-4 text-white">
            <div className="flex items-center justify-between text-xs text-blue-100">
              <span>รายรับจริง (POSTED)</span>
              <DollarSign className="h-4 w-4" />
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold tabular-nums">
              ฿{formatBaht(totals.revenue)}
            </div>
            <div className="mt-1 text-[11px] text-blue-100/90">
              ยอดเสนอราคารวม ฿{formatBaht(totals.quotedTotal)}
            </div>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
              <span>ยอดค้างรับ (AR)</span>
              <Wallet className="h-4 w-4" />
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-amber-900 tabular-nums">
              ฿{formatBaht(totals.receivables)}
            </div>
            <div className="mt-1 text-[11px] text-amber-700">
              จากใบเสนอราคาที่ยังไม่ชำระครบ
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>ต้นทุนรวมทั้งหมด</span>
              <Receipt className="h-4 w-4 text-slate-500" />
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
              ฿{formatBaht(totals.totalCost)}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              อะไหล่ ฿{formatBaht(totals.partsCost)} · ค่าใช้จ่ายอื่น ฿{formatBaht(totals.otherExpenses)}
            </div>
          </div>

          <div
            className={`rounded-2xl border p-4 ${
              totals.netProfit >= 0
                ? 'border-emerald-200 bg-emerald-50/70'
                : 'border-red-200 bg-red-50/70'
            }`}
          >
            <div
              className={`flex items-center justify-between text-xs font-semibold ${
                totals.netProfit >= 0 ? 'text-emerald-800' : 'text-red-800'
              }`}
            >
              <span>กำไรสุทธิ (Net Profit)</span>
              <span className="font-mono font-bold tabular-nums">{totals.marginPct}%</span>
            </div>
            <div
              className={`mt-2 font-mono text-2xl font-extrabold tabular-nums ${
                totals.netProfit >= 0 ? 'text-emerald-900' : 'text-red-900'
              }`}
            >
              ฿{formatBaht(totals.netProfit)}
            </div>
            <div className="mt-1 text-[11px] text-slate-600">
              กำไรขั้นต้น (หลังหักอะไหล่) ฿{formatBaht(totals.grossProfit)}
            </div>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-semibold ${
            feedback.isError
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Job Expenses Quick Entry & Active List */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
          <div>
            <h4 className="text-sm font-bold text-slate-900">
              บันทึกค่าใช้จ่ายนอกสต็อกต่อใบงาน (Job_Expenses)
            </h4>
            <p className="text-xs text-slate-500">
              ค่าเดินทาง ค่าแรงช่างนอก วัสดุสิ้นเปลือง เพื่อหักคำนวณกำไรสุทธิจริง
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFormOpen((v) => !v)}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3.5 text-xs font-bold text-white hover:bg-[#1565C0]"
          >
            <Plus className="h-4 w-4" />
            {formOpen ? 'ซ่อนฟอร์ม' : 'บันทึกค่าใช้จ่าย'}
          </button>
        </div>

        {formOpen && (
          <form
            onSubmit={handleSubmitExpense}
            className="mt-4 grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div>
              <label className="block text-[11px] font-bold text-slate-700">รหัสใบงาน (Job ID) *</label>
              <input
                type="text"
                list="expense-job-ids"
                value={jobId}
                onChange={(e) => setJobId(e.target.value)}
                placeholder="เช่น REP-2016 หรือ QT-..."
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-mono"
              />
              <datalist id="expense-job-ids">
                {repairs.slice(0, 30).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} - {r.department}
                  </option>
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700">หมวดหมู่</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as JobExpenseCategory)}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
              >
                {(Object.keys(CATEGORY_LABELS) as JobExpenseCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700">รายละเอียด *</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="เช่น ค่าน้ำมันออกหน้างาน"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
              />
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-[11px] font-bold text-slate-700">จำนวนเงิน (บาท) *</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[40px] rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                บันทึก
              </button>
            </div>
          </form>
        )}

        {activeExpenses.length > 0 && (
          <div className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200">
            {activeExpenses.slice(0, 8).map((ex) => (
              <div
                key={ex.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
              >
                <div>
                  <span className="font-mono font-bold text-[#0B3D91]">{ex.jobId}</span> ·{' '}
                  <span className="font-semibold text-slate-900">{ex.description}</span>
                  <div className="text-[11px] text-slate-500">
                    {CATEGORY_LABELS[ex.category]} · {ex.timestamp} · {ex.recordedBy}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-red-700 tabular-nums">
                    -฿{formatBaht(ex.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleVoid(ex.id)}
                    disabled={busy}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                  >
                    <Ban className="h-3 w-3" />
                    VOID
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Per-Job P&L Table */}
      <section className="rounded-3xl border border-slate-200/80 bg-white">
        <div className="border-b border-slate-100 px-5 py-4">
          <h4 className="text-sm font-bold text-slate-900">
            ตารางสรุปกำไร / ขาดทุนแยกตามใบงาน ({report?.jobs.length || 0} งาน)
          </h4>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-bold text-slate-600">
              <tr>
                <th className="px-4 py-3">รหัสงาน / ลูกค้า</th>
                <th className="px-4 py-3 text-right">รายรับจริง</th>
                <th className="px-4 py-3 text-right">ค้างรับ</th>
                <th className="px-4 py-3 text-right">ต้นทุนอะไหล่</th>
                <th className="px-4 py-3 text-right">ค่าใช้จ่ายอื่น</th>
                <th className="px-4 py-3 text-right">กำไรสุทธิ</th>
                <th className="px-4 py-3 text-right">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!report || report.jobs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                    ยังไม่มีข้อมูลการเงินรายใบงานในช่วงเวลานี้
                  </td>
                </tr>
              ) : (
                report.jobs.map((row) => (
                  <tr key={row.jobId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-slate-900">{row.jobId}</div>
                      <div className="truncate text-[11px] text-slate-500">
                        {row.customerName} · {row.department}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-[#0B3D91] tabular-nums">
                      ฿{formatBaht(row.revenue)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-amber-700 tabular-nums">
                      ฿{formatBaht(row.balanceDue)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                      ฿{formatBaht(row.partsCost)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                      ฿{formatBaht(row.otherExpenses)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono font-extrabold tabular-nums ${
                        row.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      ฿{formatBaht(row.netProfit)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-700 tabular-nums">
                      {row.marginPct}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

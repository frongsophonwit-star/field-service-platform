import { FormEvent, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowRight,
  ArrowUpCircle,
  ClipboardList,
  Database,
  Plus,
  RefreshCw,
  ShoppingBag,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  Wrench,
} from 'lucide-react';
import type {
  RepairJob,
  SurplusOrder,
  SurplusProduct,
} from '../utils/commerceHubLogic';
import {
  ORDER_STATUS_LABELS,
  REPAIR_STATUS_LABELS,
} from '../utils/commerceHubLogic';
import { AsyncStateView } from './ui/SystemStates';

export type LedgerEntryType = 'INCOME' | 'EXPENSE';

export interface CompanyLedgerEntry {
  id: string;
  date: string;
  type: LedgerEntryType;
  category: string;
  description: string;
  amountThb: number;
  createdAt: string;
}

export interface OwnerBusinessDashboardProps {
  orders: SurplusOrder[];
  products: SurplusProduct[];
  repairJobs: RepairJob[];
  ledgerEntries: CompanyLedgerEntry[];
  isSyncing?: boolean;
  syncError?: string | null;
  lastBackupAt?: string;
  onAddLedgerEntry: (draft: {
    date: string;
    type: LedgerEntryType;
    category: string;
    description: string;
    amountThb: number;
  }) => { ok: boolean; error?: string };
  onDeleteLedgerEntry: (id: string) => void;
  onRetrySync?: () => void;
  onGoCommerce: () => void;
  onGoRepairs: () => void;
  onGoSettings: () => void;
}

const EXPENSE_CATEGORIES = [
  'ต้นทุนอะไหล่ / IC / มอสเฟต',
  'วัสดุสิ้นเปลือง / ตะกั่ว / ฟลักซ์',
  'ค่าขนส่ง / กล่องพัสดุ',
  'ค่าเช่า / ค่าไฟ / สาธารณูปโภค',
  'ค่าการตลาด / โฆษณา',
  'รายจ่ายบริษัทอื่นๆ',
];

const INCOME_CATEGORIES = [
  'ค่าซ่อมหน้าร้าน / นอกระบบ',
  'ขายอะไหล่ / อุปกรณ์หน้าร้าน',
  'ค่าคอมมิชชัน Affiliate',
  'รายรับบริษัทอื่นๆ',
];

function formatThb(value: number): string {
  return `฿${(Number(value) || 0).toLocaleString('th-TH')}`;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function OwnerBusinessDashboard({
  orders,
  products,
  repairJobs,
  ledgerEntries,
  isSyncing = false,
  syncError = null,
  lastBackupAt,
  onAddLedgerEntry,
  onDeleteLedgerEntry,
  onRetrySync,
  onGoCommerce,
  onGoRepairs,
  onGoSettings,
}: OwnerBusinessDashboardProps) {
  const [entryType, setEntryType] = useState<LedgerEntryType>('EXPENSE');
  const [entryDate, setEntryDate] = useState<string>(getTodayIso);
  const [entryCategory, setEntryCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [entryDescription, setEntryDescription] = useState<string>('');
  const [entryAmount, setEntryAmount] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);

  const confirmedOrders = orders.filter(
    (o) => o.status === 'PACKING' || o.status === 'SHIPPED'
  );
  const orderRevenueThb = confirmedOrders.reduce(
    (sum, o) => sum + (Number(o.totalThb) || 0),
    0
  );
  const paidRepairRevenueThb = repairJobs
    .filter((j) => j.isPaid && j.status !== 'CANCELLED')
    .reduce(
      (sum, j) =>
        sum + (Number(j.repairFeeThb) || 0) + (Number(j.returnShippingFeeThb) || 0),
      0
    );
  const manualIncomeThb = ledgerEntries
    .filter((e) => e.type === 'INCOME')
    .reduce((sum, e) => sum + (Number(e.amountThb) || 0), 0);
  const totalRevenueThb = orderRevenueThb + paidRepairRevenueThb + manualIncomeThb;

  const totalExpenseThb = ledgerEntries
    .filter((e) => e.type === 'EXPENSE')
    .reduce((sum, e) => sum + (Number(e.amountThb) || 0), 0);

  const netProfitThb = totalRevenueThb - totalExpenseThb;

  const pendingOrders = orders.filter((o) => o.status === 'PENDING_SLIP');
  const activeRepairs = repairJobs.filter(
    (j) =>
      j.status === 'WAITING_PARCEL' ||
      j.status === 'RECEIVED_REPAIRING' ||
      j.status === 'REPAIRED_UNPAID'
  );
  const availableProductsCount = products.filter(
    (p) => p.status === 'AVAILABLE' && (Number(p.quantity) || 0) > 0
  ).length;

  const recentOrders = [...orders].slice(0, 5);
  const recentRepairs = [...activeRepairs].slice(0, 5);

  const handleTypeSwitch = (nextType: LedgerEntryType) => {
    setEntryType(nextType);
    setEntryCategory(
      nextType === 'EXPENSE' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]
    );
    setFormError(null);
  };

  const handleSubmitLedger = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormNotice(null);
    const amount = Number(entryAmount);
    if (!entryDescription.trim()) {
      setFormError('กรุณาระบุรายละเอียดรายการ');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('กรุณาระบุจำนวนเงินมากกว่า 0 บาท');
      return;
    }
    const res = onAddLedgerEntry({
      date: entryDate || getTodayIso(),
      type: entryType,
      category: entryCategory,
      description: entryDescription.trim(),
      amountThb: Math.round(amount),
    });
    if (!res.ok) {
      setFormError(res.error || 'บันทึกรายการไม่สำเร็จ');
      return;
    }
    setEntryDescription('');
    setEntryAmount('');
    setFormNotice(
      entryType === 'INCOME'
        ? 'บันทึกรายรับบริษัทเรียบร้อยแล้ว'
        : 'บันทึกรายจ่าย/ต้นทุนอะไหล่เรียบร้อยแล้ว'
    );
  };

  const categoryChoices =
    entryType === 'EXPENSE' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  return (
    <section
      data-testid="owner-business-dashboard"
      className="space-y-6"
      aria-label="ภาพรวมและบัญชีบริษัท"
    >
      {/* Hero Navy Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] p-5 sm:p-6 text-white shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-bold tracking-[0.14em] text-blue-200 uppercase">
              TECHFLOW COMPANY OS · REAL-TIME LEDGER
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">
              1. ภาพรวม &amp; บัญชีบริษัท
            </h2>
            <p className="text-xs sm:text-sm text-blue-100/90">
              ตัวเลขจริงเริ่มจาก 0 คำนวณจากออเดอร์จริง ค่าซ่อมจริง และบัญชีรายรับ-รายจ่ายบริษัท
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onRetrySync && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={onRetrySync}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3.5 text-xs font-bold text-white transition disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isSyncing ? 'กำลังซิงก์...' : 'ซิงก์ฐานข้อมูล'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onGoSettings}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 text-xs font-bold text-white shadow-xs transition cursor-pointer"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>ตั้งค่าฐานข้อมูล &amp; สำรอง .json</span>
            </button>
          </div>
        </div>
      </div>

      {/* 5 Core KPI Cards */}
      <AsyncStateView
        loading={isSyncing && orders.length === 0 && repairJobs.length === 0}
        error={syncError}
        onRetry={onRetrySync}
        loadingVariant="stats"
        loadingCount={4}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3.5">
          {/* KPI 1: รายรับรวม */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">รายรับรวม</span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-[#0F244A] tabular-nums">
              {formatThb(totalRevenueThb)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              ออเดอร์ {formatThb(orderRevenueThb)} · ซ่อม {formatThb(paidRepairRevenueThb)}
            </p>
          </div>

          {/* KPI 2: รายจ่าย / ต้นทุนอะไหล่ */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">
                รายจ่าย / ต้นทุนอะไหล่
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-700">
                <TrendingDown className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-rose-700 tabular-nums">
              {formatThb(totalExpenseThb)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              บันทึกไว้ {(Number(ledgerEntries.filter((e) => e.type === 'EXPENSE').length) || 0).toLocaleString('th-TH')} รายการ
            </p>
          </div>

          {/* KPI 3: กำไรสุทธิ */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">กำไรสุทธิ</span>
              <span
                className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
                  netProfitThb >= 0
                    ? 'bg-blue-50 text-blue-700'
                    : 'bg-rose-50 text-rose-700'
                }`}
              >
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p
              className={`mt-2 font-display text-2xl font-extrabold tabular-nums ${
                netProfitThb >= 0 ? 'text-[#0F244A]' : 'text-rose-700'
              }`}
            >
              {netProfitThb < 0 ? `-${formatThb(Math.abs(netProfitThb))}` : formatThb(netProfitThb)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {lastBackupAt ? `สำรองล่าสุด ${lastBackupAt.slice(0, 10)}` : 'รายรับรวม - รายจ่ายรวม'}
            </p>
          </div>

          {/* KPI 4: ออเดอร์รอตรวจสลิป */}
          <button
            type="button"
            onClick={onGoCommerce}
            className="text-left rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs hover:border-blue-300 transition cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">
                ออเดอร์รอตรวจสลิป
              </span>
              <span
                className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
                  pendingOrders.length > 0
                    ? 'bg-amber-50 text-amber-700'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-[#0F244A] tabular-nums">
              {(Number(pendingOrders.length) || 0).toLocaleString('th-TH')}{' '}
              <span className="text-xs font-semibold text-slate-500">รายการ</span>
            </p>
            <p className="mt-1 text-[11px] text-blue-700 font-semibold inline-flex items-center gap-1">
              <span>พร้อมขาย {(Number(availableProductsCount) || 0).toLocaleString('th-TH')} ชิ้น</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </p>
          </button>

          {/* KPI 5: งานซ่อมค้าง */}
          <button
            type="button"
            onClick={onGoRepairs}
            className="text-left rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs hover:border-blue-300 transition cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">งานซ่อมค้าง</span>
              <span
                className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${
                  activeRepairs.length > 0
                    ? 'bg-blue-50 text-blue-700'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                <Wrench className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-[#0F244A] tabular-nums">
              {(Number(activeRepairs.length) || 0).toLocaleString('th-TH')}{' '}
              <span className="text-xs font-semibold text-slate-500">ใบงาน</span>
            </p>
            <p className="mt-1 text-[11px] text-blue-700 font-semibold inline-flex items-center gap-1">
              <span>ทั้งหมด {(Number(repairJobs.length) || 0).toLocaleString('th-TH')} ใบงาน</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </p>
          </button>
        </div>
      </AsyncStateView>

      {/* Company Income / Expense Form + Ledger Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <form
          onSubmit={handleSubmitLedger}
          data-testid="company-ledger-form"
          className="lg:col-span-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4"
        >
          <div>
            <h3 className="font-display text-base font-bold text-[#0F244A]">
              บันทึกรายรับ-รายจ่ายบริษัท
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              บันทึกต้นทุนอะไหล่ ค่าขนส่ง หรือรายรับหน้าร้านเพื่อคำนวณกำไรสุทธิทันที
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleTypeSwitch('EXPENSE')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                entryType === 'EXPENSE'
                  ? 'border-rose-600 bg-rose-600 text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <ArrowDownCircle className="h-4 w-4" aria-hidden="true" />
              <span>รายจ่าย / ต้นทุน</span>
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch('INCOME')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition cursor-pointer ${
                entryType === 'INCOME'
                  ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <ArrowUpCircle className="h-4 w-4" aria-hidden="true" />
              <span>รายรับเพิ่มเติม</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-700 space-y-1">
              <span>วันที่</span>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
              />
            </label>
            <label className="text-xs font-semibold text-slate-700 space-y-1">
              <span>จำนวนเงิน (บาท)</span>
              <input
                type="number"
                min="1"
                step="1"
                value={entryAmount}
                onChange={(e) => setEntryAmount(e.target.value)}
                placeholder="เช่น 450"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
              />
            </label>
          </div>

          <label className="block text-xs font-semibold text-slate-700 space-y-1">
            <span>หมวดหมู่</span>
            <select
              value={entryCategory}
              onChange={(e) => setEntryCategory(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
            >
              {categoryChoices.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-semibold text-slate-700 space-y-1">
            <span>รายละเอียด</span>
            <input
              type="text"
              value={entryDescription}
              onChange={(e) => setEntryDescription(e.target.value)}
              placeholder={
                entryType === 'EXPENSE'
                  ? 'เช่น ซื้อ MOSFET + Capacitor ซ่อม Power Supply 24V'
                  : 'เช่น รับค่าซ่อมบอร์ดหน้าร้าน เงินสด'
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-sm text-slate-900 focus:bg-white focus:border-blue-500 focus:outline-none"
            />
          </label>

          {formError && <p className="text-xs font-semibold text-rose-700">{formError}</p>}
          {formNotice && <p className="text-xs font-semibold text-emerald-700">{formNotice}</p>}

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>บันทึกลงบัญชีบริษัท</span>
          </button>
        </form>

        {/* Ledger History List */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-[#0F244A]">
                สมุดบัญชีรายรับ-รายจ่ายล่าสุด
              </h3>
              <p className="text-xs text-slate-500">
                ทั้งหมด {(Number(ledgerEntries.length) || 0).toLocaleString('th-TH')} รายการ
              </p>
            </div>
          </div>

          {ledgerEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-6 text-center text-xs text-slate-500">
              ยังไม่มีรายการรายรับ-รายจ่ายที่บันทึกไว้ (เริ่มต้นจาก 0 บาท)
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto pr-1">
              {ledgerEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          entry.type === 'INCOME'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {entry.type === 'INCOME' ? 'รายรับ' : 'รายจ่าย'}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {entry.date}
                      </span>
                      <span className="text-[11px] text-slate-500 truncate">
                        · {entry.category}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-semibold text-[#0F244A] truncate">
                      {entry.description}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`font-mono text-xs font-bold tabular-nums ${
                        entry.type === 'INCOME' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {entry.type === 'INCOME' ? '+' : '-'}
                      {formatThb(entry.amountThb)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteLedgerEntry(entry.id)}
                      aria-label={`ลบรายการ ${entry.description}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Two-Column Quick Queues (Orders & Repairs) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <h3 className="font-display text-sm sm:text-base font-bold text-[#0F244A]">
                ออเดอร์ล่าสุด
              </h3>
            </div>
            <button
              type="button"
              onClick={onGoCommerce}
              className="text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              จัดการทั้งหมด →
            </button>
          </div>

          <AsyncStateView
            loading={isSyncing && recentOrders.length === 0}
            empty={recentOrders.length === 0}
            loadingVariant="rows"
            loadingCount={3}
            emptyIcon={ShoppingBag}
            emptyTitle="ยังไม่มีออเดอร์จริงในระบบ"
            emptyDescription="เมื่อลูกค้าสั่งซื้อผ่านหน้าร้าน รายการจะแสดงที่นี่ทันที"
            emptyActionLabel="ไปที่จัดการออเดอร์ & คลังสินค้า"
            onEmptyAction={onGoCommerce}
          >
            <div className="divide-y divide-slate-100">
              {recentOrders.map((order) => (
                <div
                  key={order.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0F244A]">
                        {order.orderNo}
                      </span>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          order.status === 'PENDING_SLIP'
                            ? 'bg-amber-100 text-amber-800'
                            : order.status === 'SHIPPED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : order.status === 'CANCELLED'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-600">
                      {order.customerName} · {order.productTitle}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-bold text-[#0F244A] tabular-nums">
                    {formatThb(order.totalThb)}
                  </span>
                </div>
              ))}
            </div>
          </AsyncStateView>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-blue-600" aria-hidden="true" />
              <h3 className="font-display text-sm sm:text-base font-bold text-[#0F244A]">
                งานซ่อมค้างดำเนินการ
              </h3>
            </div>
            <button
              type="button"
              onClick={onGoRepairs}
              className="text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              จัดการใบงานซ่อม →
            </button>
          </div>

          <AsyncStateView
            loading={isSyncing && recentRepairs.length === 0}
            empty={recentRepairs.length === 0}
            loadingVariant="rows"
            loadingCount={3}
            emptyIcon={Wrench}
            emptyTitle="ไม่มีงานซ่อมค้างในคิว"
            emptyDescription="เมื่อลูกค้าแจ้งซ่อม REP-XXXX รายการที่ต้องดำเนินการจะแสดงที่นี่"
            emptyActionLabel="ไปที่จัดการใบงานซ่อม"
            onEmptyAction={onGoRepairs}
          >
            <div className="divide-y divide-slate-100">
              {recentRepairs.map((job) => (
                <div
                  key={job.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#0F244A]">
                        {job.jobNo}
                      </span>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          job.status === 'WAITING_PARCEL'
                            ? 'bg-amber-100 text-amber-800'
                            : job.status === 'REPAIRED_UNPAID'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {REPAIR_STATUS_LABELS[job.status]}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-600">
                      {job.customerName} · {job.deviceName}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs font-bold text-[#0F244A] tabular-nums">
                    {formatThb(
                      (Number(job.repairFeeThb) || 0) +
                        (Number(job.returnShippingFeeThb) || 0)
                    )}
                  </span>
                </div>
              ))}
            </div>
          </AsyncStateView>
        </div>
      </div>
    </section>
  );
}

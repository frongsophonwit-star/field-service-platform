import {
  ArrowRight,
  Building2,
  ClipboardList,
  Database,
  Package,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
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
import type { BillingRecord } from '../utils/ownerWorkspaceLogic';
import { AsyncStateView } from './ui/SystemStates';

export interface OwnerBusinessDashboardProps {
  orders: SurplusOrder[];
  products: SurplusProduct[];
  repairJobs: RepairJob[];
  billingHistory: BillingRecord[];
  isSyncing?: boolean;
  syncError?: string | null;
  lastBackupAt?: string;
  unsavedChanges?: number;
  onRetrySync?: () => void;
  onGoSales: () => void;
  onGoRepairs: () => void;
  onGoClientPortal: () => void;
  onGoBackup: () => void;
}

function formatThb(value: number): string {
  return `฿${(Number(value) || 0).toLocaleString('th-TH')}`;
}

export function OwnerBusinessDashboard({
  orders,
  products,
  repairJobs,
  billingHistory,
  isSyncing = false,
  syncError = null,
  lastBackupAt,
  unsavedChanges = 0,
  onRetrySync,
  onGoSales,
  onGoRepairs,
  onGoClientPortal,
  onGoBackup,
}: OwnerBusinessDashboardProps) {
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
  const collectedBillingThb = billingHistory
    .filter((b) => b.status === 'PAID')
    .reduce((sum, b) => sum + (Number(b.amountThb) || 0), 0);

  const totalRealRevenueThb =
    orderRevenueThb + paidRepairRevenueThb + collectedBillingThb;

  const pendingOrders = orders.filter((o) => o.status === 'PENDING_SLIP');
  const activeRepairs = repairJobs.filter(
    (j) =>
      j.status === 'WAITING_PARCEL' ||
      j.status === 'RECEIVED_REPAIRING' ||
      j.status === 'REPAIRED_UNPAID'
  );
  const availableProducts = products.filter(
    (p) => p.status === 'AVAILABLE' && (Number(p.quantity) || 0) > 0
  );
  const lowStockCount = availableProducts.filter(
    (p) => (Number(p.quantity) || 0) <= 1
  ).length;

  const recentOrders = [...orders].slice(0, 5);
  const recentRepairs = [...activeRepairs].slice(0, 5);

  return (
    <section
      data-testid="owner-business-dashboard"
      className="space-y-6"
      aria-label="Dashboard ภาพรวมธุรกิจ"
    >
      {/* Hero Navy Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] p-5 sm:p-6 text-white shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-[11px] font-bold tracking-[0.14em] text-blue-200 uppercase">
              TECHFLOW CENTER · REAL-TIME METRICS
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight">
              Dashboard ภาพรวมธุรกิจจริง
            </h2>
            <p className="text-xs sm:text-sm text-blue-100/90">
              แสดงตัวเลขจากออเดอร์จริง ใบงานซ่อมจริง และบิลที่เก็บเงินแล้วในระบบเท่านั้น (ไม่มีข้อมูลตัวอย่างปลอม)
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
                <span>{isSyncing ? 'กำลังซิงก์...' : 'ซิงก์ข้อมูลล่าสุด'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onGoBackup}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 text-xs font-bold text-white shadow-xs transition cursor-pointer"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>สำรอง .json &amp; LINE</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Grid wrapped in AsyncStateView for Loading / Error */}
      <AsyncStateView
        loading={isSyncing && orders.length === 0 && repairJobs.length === 0}
        error={syncError}
        onRetry={onRetrySync}
        loadingVariant="stats"
        loadingCount={4}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {/* KPI 1: Real Sales */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">
                ยอดขายจริงสะสม
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <TrendingUp className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-[#0F244A] tabular-nums">
              {formatThb(totalRealRevenueThb)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              ออเดอร์ {formatThb(orderRevenueThb)} · ซ่อม {formatThb(paidRepairRevenueThb)} · บิล {formatThb(collectedBillingThb)}
            </p>
          </div>

          {/* KPI 2: Pending Slip Orders */}
          <button
            type="button"
            onClick={onGoSales}
            className="text-left rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs hover:border-blue-300 transition cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">
                ออเดอร์รอตรวจสลิป
              </span>
              <span
                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${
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
              <span>ทั้งหมด {(Number(orders.length) || 0).toLocaleString('th-TH')} ออเดอร์</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </p>
          </button>

          {/* KPI 3: Active Repairs */}
          <button
            type="button"
            onClick={onGoRepairs}
            className="text-left rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs hover:border-blue-300 transition cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">
                งานซ่อมค้างดำเนินการ
              </span>
              <span
                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${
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
              <span>ทั้งหมด {(Number(repairJobs.length) || 0).toLocaleString('th-TH')} งานซ่อม</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </p>
          </button>

          {/* KPI 4: Products & Backup Health */}
          <button
            type="button"
            onClick={onGoSales}
            className="text-left rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs hover:border-blue-300 transition cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">
                อะไหล่พร้อมขายในคลัง
              </span>
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Package className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-extrabold text-[#0F244A] tabular-nums">
              {(Number(availableProducts.length) || 0).toLocaleString('th-TH')}{' '}
              <span className="text-xs font-semibold text-slate-500">รายการ</span>
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {lowStockCount > 0
                ? `ใกล้หมดสต็อก ${(Number(lowStockCount) || 0).toLocaleString('th-TH')} รายการ`
                : lastBackupAt
                  ? `สำรองล่าสุด: ${lastBackupAt.slice(0, 10)}`
                  : `รอสำรอง ${(Number(unsavedChanges) || 0).toLocaleString('th-TH')} รายการ`}
            </p>
          </button>
        </div>
      </AsyncStateView>

      {/* Two-Column Real Data Lists (Orders & Active Repairs) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Recent Real Orders */}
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
              onClick={onGoSales}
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
            emptyDescription="เมื่อลูกค้าสั่งซื้อผ่านหน้าร้านหรือคุณบันทึกออเดอร์ใหม่ รายการจะแสดงที่นี่ทันที"
            emptyActionLabel="ไปที่จัดการร้าน & ออเดอร์"
            onEmptyAction={onGoSales}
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

        {/* Active Real Repair Jobs */}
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
              จัดการงานซ่อม →
            </button>
          </div>

          <AsyncStateView
            loading={isSyncing && recentRepairs.length === 0}
            empty={recentRepairs.length === 0}
            loadingVariant="rows"
            loadingCount={3}
            emptyIcon={Wrench}
            emptyTitle="ไม่มีงานซ่อมค้างในคิว"
            emptyDescription="เมื่อลูกค้าแจ้งซ่อม REP-XXXX หรือคุณเปิดใบงานใหม่ รายการที่ต้องติดตามจะแสดงที่นี่"
            emptyActionLabel="ไปที่จัดการงานซ่อมพัสดุ"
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

      {/* Quick Shortcut Strip to Enterprise Client Portal & Backup */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={onGoClientPortal}
          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-blue-300 transition cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0F244A] truncate">
                พอร์ทัลลูกค้าองค์กร (Client Portal)
              </p>
              <p className="text-xs text-slate-500 truncate">
                เปิด Ticket แจ้งซ่อมและเซ็นรับมอบงานแยกรายไซต์ลูกค้า
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onGoBackup}
          className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-blue-300 transition cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-900/10 text-[#0F244A]">
              <Database className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0F244A] truncate">
                สำรองข้อมูล .json, Code.gs &amp; ทดสอบ LINE
              </p>
              <p className="text-xs text-slate-500 truncate">
                จัดการความปลอดภัย PIN 6 หลัก, Hybrid Sync และแจ้งเตือน LINE
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

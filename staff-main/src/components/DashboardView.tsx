import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cloud,
  Download,
  Lock,
  Package,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_COMPANY_BRANDING,
  type AppView,
  type CloudBackupConfig,
  type CompanyBranding,
  type DashboardSummary,
  type LineNotificationLog,
  type RepairTicket,
  type StockProduct,
  type StockTransaction,
} from '../types';
import {
  cleanSiteLabel,
  computeDashboardSummary,
  computeStockStatus,
  extractDriveImagePreviewUrl,
  formatOverdueDurationThai,
  getOverduePendingTickets,
  OVERDUE_PENDING_HOURS,
  parseRepairTimestampMs,
} from '../utils/repairLogic';
import { CustomerQrPosterCard } from './CustomerQrPosterCard';
import { QuickSetupChecklistCard } from './QuickSetupChecklistCard';

interface DashboardViewProps {
  repairs: RepairTicket[];
  products?: StockProduct[];
  transactions?: StockTransaction[];
  lineLogs: LineNotificationLog[];
  backupConfig: CloudBackupConfig;
  branding?: CompanyBranding;
  gasConnected: boolean;
  isOnline: boolean;
  pendingOfflineCount: number;
  isSyncing: boolean;
  hasBiometric: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  activeEmployeeName?: string;
  onRenameDisplayName?: (nextName: string) => void;
  employeesCount?: number;
  departmentsCount?: number;
  assetsCount?: number;
  quotationsCount?: number;
  isAdminOrHead?: boolean;
  canAccessView?: (view: AppView) => boolean;
  onNavigate: (view: AppView) => void;
  onOpenQuickGuide?: () => void;
  onPullFromGas: () => Promise<void>;
  onSyncBackup: () => void;
  onInstallApp: () => void;
  onSelectTicketHistory: (ticket: RepairTicket) => void;
}

type TrendRange = 7 | 14 | 30;

export const DashboardView: React.FC<DashboardViewProps> = React.memo(({
  repairs,
  products = [],
  transactions = [],
  backupConfig,
  branding = DEFAULT_COMPANY_BRANDING,
  gasConnected,
  isOnline,
  pendingOfflineCount,
  isSyncing,
  hasBiometric,
  isInstallable,
  isInstalled,
  isIOS,
  activeEmployeeName,
  onRenameDisplayName,
  employeesCount = 0,
  departmentsCount = 0,
  assetsCount = 0,
  isAdminOrHead = false,
  canAccessView,
  onNavigate,
  onOpenQuickGuide,
  onPullFromGas,
  onSyncBackup,
  onInstallApp,
  onSelectTicketHistory,
}) => {
  const canAccess = (view: AppView) => (canAccessView ? canAccessView(view) : true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showAllOverdue, setShowAllOverdue] = useState(false);
  const [gasActionError, setGasActionError] = useState<string | null>(null);
  const [trendRange, setTrendRange] = useState<TrendRange>(7);
  const [showQrSheet, setShowQrSheet] = useState(false);

  const handleDashboardPull = async () => {
    setGasActionError(null);
    try {
      await onPullFromGas();
    } catch (err) {
      setGasActionError(err instanceof Error ? err.message : 'ดึงข้อมูลจาก Apps Script ไม่สำเร็จ');
    }
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const summary: DashboardSummary = useMemo(() => computeDashboardSummary(repairs), [repairs]);
  const overduePending = useMemo(
    () => getOverduePendingTickets(repairs, nowMs, OVERDUE_PENDING_HOURS),
    [repairs, nowMs]
  );
  const overdueHoursById = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of overduePending) {
      map.set(item.ticket.id, item.pendingHours);
    }
    return map;
  }, [overduePending]);
  const visibleOverdue = showAllOverdue ? overduePending : overduePending.slice(0, 3);

  const stockStats = useMemo(() => {
    const out: StockProduct[] = [];
    const low: StockProduct[] = [];
    let totalUnits = 0;
    for (const p of products) {
      totalUnits += Number(p.qty) || 0;
      const st = p.stockStatus || computeStockStatus(p.qty, p.min);
      if (st === 'OUT_OF_STOCK') out.push(p);
      else if (st === 'LOW_STOCK') low.push(p);
    }
    let totalOut = 0;
    for (const tx of transactions) {
      if (tx.status === 'VOID') continue;
      if (tx.type === 'OUT') totalOut += Number(tx.qty) || 0;
    }
    return {
      skuCount: products.length,
      totalUnits,
      totalOut,
      out,
      low,
      totalAlert: out.length + low.length,
    };
  }, [products, transactions]);

  const trendSeries = useMemo(() => {
    const dayMs = 24 * 60 * 60 * 1000;
    const todayStart = new Date(nowMs);
    todayStart.setHours(0, 0, 0, 0);
    const startMs = todayStart.getTime() - (trendRange - 1) * dayMs;

    const buckets: Array<{ label: string; count: number }> = [];
    for (let i = 0; i < trendRange; i++) {
      const d = new Date(startMs + i * dayMs);
      buckets.push({ label: `${d.getDate()}/${d.getMonth() + 1}`, count: 0 });
    }

    for (const r of repairs) {
      const ts = parseRepairTimestampMs(r.timestamp || r.updatedAt || '');
      if (ts === null) continue;
      const idx = Math.floor((ts - startMs) / dayMs);
      if (idx >= 0 && idx < trendRange) {
        buckets[idx].count += 1;
      }
    }

    const totalInRange = buckets.reduce((acc, b) => acc + b.count, 0);
    const maxVal = Math.max(1, ...buckets.map((b) => b.count));
    return { buckets, totalInRange, maxVal };
  }, [repairs, trendRange, nowMs]);

  const activeQueue = useMemo(() => {
    const active = repairs.filter((r) => r.status !== 'ดำเนินการเสร็จสิ้น');
    return (active.length > 0 ? active : repairs).slice(0, 6);
  }, [repairs]);

  const statusMeta = (status: RepairTicket['status']) => {
    if (status === 'ดำเนินการเสร็จสิ้น') {
      return { label: 'เสร็จสิ้น', colorClass: 'text-emerald-700', Icon: CheckCircle2 };
    }
    if (status === 'กำลังดำเนินการ') {
      return { label: 'กำลังทำ', colorClass: 'text-amber-700', Icon: Clock };
    }
    return { label: 'รอรับงาน', colorClass: 'text-red-700', Icon: AlertCircle };
  };

  const chartPath = useMemo(() => {
    const w = 320;
    const h = 76;
    const padX = 8;
    const padTop = 8;
    const padBottom = 8;
    const usableW = w - padX * 2;
    const usableH = h - padTop - padBottom;
    const pts = trendSeries.buckets.map((b, i) => {
      const x =
        trendSeries.buckets.length > 1
          ? padX + (i / (trendSeries.buckets.length - 1)) * usableW
          : w / 2;
      const y = padTop + usableH - (b.count / trendSeries.maxVal) * usableH;
      return { x, y, count: b.count, label: b.label };
    });

    const lineD = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const lastPt = pts[pts.length - 1];
    const firstPt = pts[0];
    const areaD =
      pts.length > 0
        ? `${lineD} L ${lastPt.x.toFixed(1)} ${(h - padBottom).toFixed(1)} L ${firstPt.x.toFixed(1)} ${(h - padBottom).toFixed(1)} Z`
        : '';

    return { pts, lineD, areaD, w, h };
  }, [trendSeries]);

  return (
    <div className="space-y-5">
      {/* 1. Calm Open Header Row (No heavy card wrapper, clean focus) */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h2 className="truncate text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            สวัสดี, {activeEmployeeName || 'Admin'}{' '}
              <button
                type="button"
                onClick={() => {
                  const cur = activeEmployeeName || 'Admin';
                  const next = window.prompt('กรอกชื่อ-นามสกุล หรือชื่อเล่นใหม่ของคุณ (ตำแหน่งและสิทธิ์ยังคงเดิม):', cur);
                  if (!next || !next.trim()) return;
                  const clean = next.trim();
                  let map: Record<string, string> = {};
                  try {
                    const parsedMap = JSON.parse(localStorage.getItem('techflow_custom_names') || '{}');
                    if (parsedMap && typeof parsedMap === 'object') {
                      map = parsedMap as Record<string, string>;
                    }
                  } catch {
                    map = {};
                  }
                  let sess: { user?: { id?: string } } = {};
                  try {
                    const parsedSess = JSON.parse(
                      localStorage.getItem('techflow_staff_session') ||
                        localStorage.getItem('staff_session') ||
                        '{}'
                    );
                    if (parsedSess && typeof parsedSess === 'object') {
                      sess = parsedSess as { user?: { id?: string } };
                    }
                  } catch {
                    sess = {};
                  }
                  if (sess?.user?.id) map[sess.user.id] = clean;
                  map[cur] = clean;
                  try {
                    localStorage.setItem('techflow_custom_names', JSON.stringify(map));
                  } catch {
                    // Ignore storage write errors
                  }
                  if (onRenameDisplayName) {
                    onRenameDisplayName(clean);
                  } else {
                    window.location.reload();
                  }
                }}
                className="ml-1 inline-flex items-center rounded-md border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                title="คลิกเพื่อเปลี่ยนชื่อแสดงผล (คงตำแหน่งเดิม)"
              >
                ✏️ เปลี่ยนชื่อ
              </button>
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span className={isOnline ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
              {isOnline ? 'ออนไลน์' : 'ออฟไลน์'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">
              {gasConnected
                ? backupConfig.spreadsheetName || 'Google Sheets'
                : 'ยังไม่เชื่อมคลาวด์'}
            </span>
            {pendingOfflineCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-amber-700 tabular-nums">
                  รอซิงก์ {pendingOfflineCount}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canAccess('form') && (
            <button
              type="button"
              onClick={() => onNavigate('form')}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#0B3D91] px-4 text-xs font-bold text-white transition hover:bg-[#1565C0] active:scale-[0.98] sm:flex-none whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              แจ้งซ่อมใหม่
            </button>
          )}

          {gasConnected ? (
            <>
              <button
                type="button"
                onClick={handleDashboardPull}
                disabled={isSyncing || !isOnline}
                aria-label="ดึงข้อมูลล่าสุดจาก Google Sheets"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 text-[#1565C0] ${isSyncing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">ดึงข้อมูล</span>
              </button>
              <button
                type="button"
                onClick={onSyncBackup}
                disabled={isSyncing || !isOnline}
                aria-label="สำรองข้อมูลขึ้น Google Sheets"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-blue-200 bg-blue-50/80 px-3.5 text-xs font-semibold text-[#0B3D91] transition hover:bg-blue-100/70 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Cloud className="h-4 w-4" />
                <span>ซิงก์ชีต</span>
              </button>
            </>
          ) : canAccess('settings') ? (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Cloud className="h-4 w-4 text-[#1565C0]" />
              เชื่อมชีต
            </button>
          ) : null}
        </div>
      </section>

      {gasActionError && (
        <p
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700"
        >
          {gasActionError}
        </p>
      )}

      {/* 1.5 Quick Setup Onboarding Checklist (Admin / Dept Head only, collapsible & dismissible) */}
      {isAdminOrHead && (
        <QuickSetupChecklistCard
          branding={branding}
          departmentsCount={departmentsCount}
          employeesCount={employeesCount}
          productsCount={products.length}
          assetsCount={assetsCount}
          repairsCount={repairs.length}
          canAccessView={canAccessView}
          onNavigate={onNavigate}
          onOpenQuickGuide={onOpenQuickGuide}
        />
      )}

      {/* 2. Flat 4-Card KPI Strip (Single elevation, zero nested boxes) */}
      <section aria-label="สรุปสถานะงานซ่อม" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => canAccess('staff') && onNavigate('staff')}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-red-200 active:scale-[0.99] cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">รอดำเนินการ</span>
            <AlertCircle className="h-4 w-4 text-red-500" />
          </div>
          <p
            data-testid="kpi-wait"
            className="mt-2 font-mono text-3xl font-bold tracking-tight text-slate-900 tabular-nums"
          >
            {summary.wait}
          </p>
        </button>

        <button
          type="button"
          onClick={() => canAccess('staff') && onNavigate('staff')}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-amber-200 active:scale-[0.99] cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">กำลังดำเนินการ</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <p
            data-testid="kpi-doing"
            className="mt-2 font-mono text-3xl font-bold tracking-tight text-slate-900 tabular-nums"
          >
            {summary.doing}
          </p>
        </button>

        <button
          type="button"
          onClick={() => canAccess('staff') && onNavigate('staff')}
          className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition active:scale-[0.99] cursor-pointer ${
            overduePending.length > 0
              ? 'border-red-200 bg-red-50/50 hover:border-red-300'
              : 'border-slate-200/80 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              ค้างเกิน {OVERDUE_PENDING_HOURS} ชม.
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${overduePending.length > 0 ? 'text-red-600' : 'text-slate-400'}`}
            />
          </div>
          <p
            data-testid="kpi-wait-overdue-badge"
            className={`mt-2 font-mono text-3xl font-bold tracking-tight tabular-nums ${
              overduePending.length > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {overduePending.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => canAccess('staff') && onNavigate('staff')}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 text-left transition hover:border-emerald-200 active:scale-[0.99] cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">เสร็จสิ้นแล้ว</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p
            data-testid="kpi-done"
            className="mt-2 font-mono text-3xl font-bold tracking-tight text-slate-900 tabular-nums"
          >
            {summary.done}
          </p>
        </button>
      </section>

      {/* 3. Conditional Alerts (Only rendered when overdue jobs or low stock exist) */}
      {overduePending.length > 0 && (
        <section
          role="alert"
          aria-label="แจ้งเตือนงานรอดำเนินการเกิน 48 ชั่วโมง"
          data-testid="overdue-pending-alert"
          className="rounded-2xl border border-red-200 bg-red-50/60 p-4"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
              <h3 className="truncate text-sm font-bold text-red-900">
                งานค้างเกิน {OVERDUE_PENDING_HOURS} ชม.{' '}
                <span className="font-mono tabular-nums">({overduePending.length})</span>
              </h3>
            </div>
            {canAccess('staff') && (
              <button
                type="button"
                onClick={() => onNavigate('staff')}
                className="min-h-[36px] shrink-0 rounded-xl bg-red-700 px-3 text-xs font-bold text-white hover:bg-red-800 whitespace-nowrap cursor-pointer"
              >
                จัดการด่วน
              </button>
            )}
          </div>

          <div className="divide-y divide-red-200/60 border-t border-red-200/60">
            {visibleOverdue.map(({ ticket, pendingHours }) => (
              <div
                key={ticket.id}
                data-testid={`overdue-ticket-row-${ticket.id}`}
                className="flex items-center justify-between gap-2 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {ticket.description || ticket.issueGroup}
                  </p>
                  <p className="truncate text-xs text-slate-600">
                    <span className="font-mono font-bold text-red-800 tabular-nums">{ticket.id}</span>
                    {' · '}
                    {cleanSiteLabel(ticket.department)}
                    {' · '}
                    <span className="font-mono font-semibold text-red-700 tabular-nums">
                      {formatOverdueDurationThai(pendingHours)}
                    </span>
                  </p>
                </div>
                {canAccess('portal') && (
                  <button
                    type="button"
                    onClick={() => onSelectTicketHistory(ticket)}
                    className="min-h-[36px] shrink-0 rounded-xl border border-red-200 bg-white px-3 text-xs font-semibold text-red-800 hover:bg-red-50 whitespace-nowrap cursor-pointer"
                  >
                    ดูงาน
                  </button>
                )}
              </div>
            ))}
          </div>

          {overduePending.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAllOverdue((v) => !v)}
              className="mt-2 text-xs font-semibold text-red-800 hover:underline cursor-pointer"
            >
              {showAllOverdue ? 'ย่อรายการ' : `ดูเพิ่มอีก ${overduePending.length - 3} รายการ`}
            </button>
          )}
        </section>
      )}

      {stockStats.totalAlert > 0 && canAccess('strack') && (
        <section
          aria-label="แจ้งเตือนอะไหล่หมดสต็อกหรือใกล้หมด"
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
            stockStats.out.length > 0
              ? 'border-red-200 bg-red-50/60'
              : 'border-amber-200 bg-amber-50/60'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Package
              className={`h-4.5 w-4.5 shrink-0 ${
                stockStats.out.length > 0 ? 'text-red-700' : 'text-amber-700'
              }`}
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-slate-900">
                อะไหล่หมด <span className="font-mono text-red-700 tabular-nums">{stockStats.out.length}</span>
                {' · '}ใกล้หมด <span className="font-mono text-amber-700 tabular-nums">{stockStats.low.length}</span> รายการ
              </p>
              <p className="truncate text-[11px] text-slate-600">
                {[...stockStats.out, ...stockStats.low]
                  .slice(0, 2)
                  .map((p) => `${p.name} (${p.qty}/${p.min})`)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('strack')}
            className="min-h-[38px] shrink-0 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            ดูคลัง
          </button>
        </section>
      )}

      {/* 4. Main Content Grid: Recent Work Orders (Primary) + Compact Analytics & Quick Tools */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Clean Work Order Queue (Immediately visible on phones & desktops) */}
        <section className="rounded-2xl border border-slate-200/80 bg-white lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 sm:px-5">
            <h3 className="text-sm font-bold text-slate-900 sm:text-base">
              รายการงานซ่อมล่าสุด
              <span className="ml-2 font-mono text-xs font-medium text-slate-400 tabular-nums">
                ({summary.total})
              </span>
            </h3>
            {canAccess('staff') && (
              <button
                type="button"
                onClick={() => onNavigate('staff')}
                className="inline-flex min-h-[36px] items-center gap-0.5 text-xs font-semibold text-[#1565C0] hover:underline whitespace-nowrap cursor-pointer"
              >
                ทั้งหมด
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>

          {activeQueue.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#0B3D91]">
                <Wrench className="h-5 w-5" />
              </span>
              <h4 className="mt-3 text-sm font-bold text-slate-900">ยังไม่มีรายการแจ้งซ่อม</h4>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                เมื่อมีใบแจ้งซ่อมเข้ามา รายการและสถานะล่าสุดจะแสดงที่นี่ทันที
              </p>
              {canAccess('form') && (
                <button
                  type="button"
                  onClick={() => onNavigate('form')}
                  className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#0B3D91] px-4 text-xs font-bold text-white hover:bg-[#1565C0] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  สร้างใบแจ้งซ่อมแรก
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {activeQueue.map((ticket) => {
                const meta = statusMeta(ticket.status);
                const StatusIcon = meta.Icon;
                const overdueHours = overdueHoursById.get(ticket.id);
                const thumbRaw = ticket.imageUrls?.[0];
                const thumbMeta = thumbRaw ? extractDriveImagePreviewUrl(thumbRaw) : null;

                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() =>
                      canAccess('portal') ? onSelectTicketHistory(ticket) : onNavigate('staff')
                    }
                    className="group flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50/90 active:bg-slate-50 sm:px-5 cursor-pointer"
                  >
                    {thumbMeta?.isSafeUrl ? (
                      <img
                        src={thumbMeta.previewUrl}
                        alt={ticket.id}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                        <Wrench className="h-4 w-4" />
                      </span>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {ticket.description || ticket.issueGroup}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden text-xs text-slate-500">
                        <span className="shrink-0 font-mono font-semibold text-slate-700 tabular-nums">
                          {ticket.id}
                        </span>
                        <span aria-hidden="true" className="shrink-0">·</span>
                        <span className="truncate">{cleanSiteLabel(ticket.department)}</span>
                        {overdueHours !== undefined && (
                          <>
                            <span aria-hidden="true" className="shrink-0">·</span>
                            <span
                              data-testid={`feed-overdue-indicator-${ticket.id}`}
                              className="shrink-0 font-mono font-bold text-red-700 tabular-nums"
                            >
                              เกิน {OVERDUE_PENDING_HOURS} ชม.
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1 text-xs font-bold ${meta.colorClass} whitespace-nowrap`}>
                        <StatusIcon className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{meta.label}</span>
                      </span>
                      <ChevronRight className="h-4 w-4 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Stock Summary, Repair Trend & Clean Quick Tools */}
        <div className="space-y-5 lg:col-span-5">
          <section
            aria-label="สถิติคลังอะไหล่และแนวโน้มงานซ่อม"
            className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5"
          >
            {/* Clean 2-Metric Stock Row (Calm light surfaces, high contrast) */}
            <div className="grid grid-cols-2 divide-x divide-slate-100 pb-4">
              <button
                type="button"
                onClick={() => canAccess('strack') && onNavigate('strack')}
                className="pr-3 text-left transition hover:opacity-80 cursor-pointer"
              >
                <p className="text-xs font-medium text-slate-500">อะไหล่พร้อมใช้</p>
                <p className="mt-1 font-mono text-2xl font-bold text-[#0B3D91] tabular-nums">
                  {(Number(stockStats.totalUnits) || 0).toLocaleString('th-TH')}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                  {stockStats.skuCount} รายการ (SKU)
                </p>
              </button>

              <button
                type="button"
                onClick={() => canAccess('strack') && onNavigate('strack')}
                className="pl-4 text-left transition hover:opacity-80 cursor-pointer"
              >
                <p className="text-xs font-medium text-slate-500">เบิกใช้สะสม</p>
                <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {(Number(stockStats.totalOut) || 0).toLocaleString('th-TH')}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">ชิ้นที่ตัดสต็อกแล้ว</p>
              </button>
            </div>

            {/* Trend Area Chart */}
            <div className="border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <TrendingUp className="h-4 w-4 text-[#1565C0]" />
                  <span className="text-xs font-bold text-slate-800">
                    งานซ่อม {trendRange} วันล่าสุด:{' '}
                    <span className="font-mono text-[#0B3D91] tabular-nums">
                      {trendSeries.totalInRange}
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-0.5 rounded-xl bg-slate-100 p-0.5">
                  {([7, 14, 30] as TrendRange[]).map((days) => (
                    <button
                      key={days}
                      type="button"
                      onClick={() => setTrendRange(days)}
                      className={`min-h-[30px] rounded-lg px-2 text-[11px] font-bold transition whitespace-nowrap cursor-pointer ${
                        trendRange === days
                          ? 'bg-[#0B3D91] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {days}ว.
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-3">
                <svg
                  viewBox={`0 0 ${chartPath.w} ${chartPath.h}`}
                  className="h-20 w-full overflow-visible"
                  role="img"
                  aria-label={`กราฟปริมาณงานซ่อมย้อนหลัง ${trendRange} วัน`}
                >
                  <defs>
                    <linearGradient id="galaxyRepairArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1565C0" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#1565C0" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  <line x1="8" y1="22" x2="312" y2="22" stroke="#E2E8F0" strokeDasharray="3 3" />
                  <line x1="8" y1="68" x2="312" y2="68" stroke="#E2E8F0" />
                  {chartPath.areaD && <path d={chartPath.areaD} fill="url(#galaxyRepairArea)" />}
                  {chartPath.lineD && (
                    <path
                      d={chartPath.lineD}
                      fill="none"
                      stroke="#1565C0"
                      strokeWidth="2.25"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </svg>
                <div className="mt-1 flex items-center justify-between px-1 font-mono text-[10px] text-slate-400 tabular-nums">
                  <span>{trendSeries.buckets[0]?.label}</span>
                  <span>วันนี้ ({trendSeries.buckets[trendSeries.buckets.length - 1]?.label})</span>
                </div>
              </div>
            </div>
          </section>

          {/* Compact Utility Hub (No repetitive Sync or LINE clutter) */}
          <section className="rounded-2xl border border-slate-200/80 bg-white divide-y divide-slate-100">
            <button
              type="button"
              onClick={() => setShowQrSheet((v) => !v)}
              className="group flex min-h-[58px] w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50/80 cursor-pointer"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0B3D91]">
                <QrCode className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900">QR ฟอร์มแจ้งซ่อมลูกค้า</p>
                <p className="truncate text-xs text-slate-500">
                  {showQrSheet ? 'แตะเพื่อซ่อนการ์ด QR' : 'แสดงหรือพิมพ์ป้าย QR สำหรับสแกนแจ้งซ่อม'}
                </p>
              </div>
              <ChevronRight
                className={`h-4 w-4 shrink-0 text-slate-300 transition-transform ${
                  showQrSheet ? 'rotate-90 text-[#0B3D91]' : 'group-hover:text-slate-500'
                }`}
              />
            </button>

            {!isInstalled && (
              <button
                type="button"
                onClick={onInstallApp}
                className="group flex min-h-[58px] w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50/80 cursor-pointer"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#1565C0]">
                  <Download className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">ติดตั้งแอปลงหน้าจอมือถือ</p>
                  <p className="truncate text-xs text-slate-500">
                    {isInstallable
                      ? 'แตะเพื่อติดตั้งไอคอนลงหน้าจอทันที'
                      : isIOS
                        ? 'ดูวิธีเพิ่มลงหน้าจอโฮมบน iPhone / iPad'
                        : 'ใช้งานเต็มจอเหมือนแอปจริงบนมือถือ'}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-slate-500" />
              </button>
            )}

            {canAccess('settings') && (
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="group flex min-h-[58px] w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50/80 cursor-pointer"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                  {hasBiometric ? (
                    <ShieldCheck className="h-4.5 w-4.5 text-emerald-700" />
                  ) : (
                    <Lock className="h-4.5 w-4.5" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900">ตั้งค่าคลาวด์และการแจ้งเตือน</p>
                  <p className="truncate text-xs text-slate-500">
                    {hasBiometric
                      ? 'เปิดรหัส PIN และสแกนลายนิ้วมือแล้ว'
                      : 'Google Sheets, รหัส PIN และการแจ้งเตือนมือถือ'}
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-slate-500" />
              </button>
            )}
          </section>
        </div>
      </div>

      {showQrSheet && (
        <CustomerQrPosterCard
          variant="compact"
          companyName={branding.companyName}
          onOpenSettings={canAccess('settings') ? () => onNavigate('settings') : undefined}
        />
      )}
    </div>
  );
});

import React from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  Building2,
  CheckCircle2,
  ExternalLink,
  Layers,
  RefreshCw,
  ServerCrash,
  Wallet,
} from 'lucide-react';
import type {
  OwnerTenantRecord,
  SubscriptionEntitlement,
  SubscriptionInvoice,
} from '../../types';
import {
  SUB_APP_DEFINITIONS,
  type ServiceHealthStatus,
  type SystemHealthSnapshot,
  type TenantAppState,
} from '../../services/coreDataAdapter';
import { formatThaiBaht, formatThaiDateTime, formatThaiNumber } from './formatters';

interface OverviewTabProps {
  tenants: OwnerTenantRecord[];
  tenantApps: Record<string, TenantAppState>;
  systemHealth: SystemHealthSnapshot | null;
  subscriptionEntitlement: SubscriptionEntitlement | null;
  subscriptionInvoices: SubscriptionInvoice[];
  loading: boolean;
  refreshingHealth: boolean;
  searchQuery: string;
  onRefreshHealth: () => void;
  onNavigateTenants: () => void;
}

const STATUS_STYLE: Record<
  ServiceHealthStatus,
  { badge: string; dot: string; label: string }
> = {
  HEALTHY: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
    label: 'ปกติ (Healthy)',
  },
  DEGRADED: {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
    label: 'เฝ้าระวัง (Degraded)',
  },
  DOWN: {
    badge: 'bg-red-50 text-red-700 border-red-200',
    dot: 'bg-red-600',
    label: 'ขัดข้อง (Down)',
  },
  UNKNOWN: {
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
    dot: 'bg-slate-400',
    label: 'รอตรวจเช็ก',
  },
};

export const OverviewTab: React.FC<OverviewTabProps> = ({
  tenants,
  tenantApps,
  systemHealth,
  subscriptionEntitlement,
  subscriptionInvoices,
  loading,
  refreshingHealth,
  searchQuery,
  onRefreshHealth,
  onNavigateTenants,
}) => {
  let activeTenants = 0;
  let suspendedTenants = 0;
  let overdueTenants = 0;
  let mrr = 0;
  let totalEnabledAppInstances = 0;

  for (const t of tenants) {
    const b = t.lastBilling;
    const isSuspended = b?.systemStatus === 'SUSPENDED';
    if (isSuspended) suspendedTenants += 1;
    else activeTenants += 1;
    if (b?.paymentStatus === 'OVERDUE') overdueTenants += 1;
    if (b?.contractType === 'MONTHLY_SAAS' && !isSuspended) {
      mrr += Number(b.monthlyFee) || 0;
    }

    const appState = tenantApps[t.id];
    if (appState && !isSuspended) {
      for (const def of SUB_APP_DEFINITIONS) {
        if (appState.flags[def.key]) totalEnabledAppInstances += 1;
      }
    }
  }

  const maxPossibleApps = tenants.length * SUB_APP_DEFINITIONS.length;
  const q = searchQuery.trim().toLowerCase();
  const filteredErrors = (systemHealth?.recentErrors || []).filter((err) => {
    if (!q) return true;
    return (
      err.message.toLowerCase().includes(q) ||
      err.source.toLowerCase().includes(q) ||
      (err.tenantLabel || '').toLowerCase().includes(q) ||
      (err.tenantId || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>บริษัทลูกค้าทั้งหมด</span>
            <Building2 className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {loading ? '...' : formatThaiNumber(tenants.length)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            เปิดใช้ <span className="font-semibold text-emerald-700">{formatThaiNumber(activeTenants)}</span>
            {' · '}
            ระงับ <span className={suspendedTenants > 0 ? 'font-semibold text-red-600' : 'text-slate-600'}>{formatThaiNumber(suspendedTenants)}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>แอปย่อยที่เปิดใช้งาน</span>
            <Layers className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {loading ? '...' : formatThaiNumber(totalEnabledAppInstances)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            จากทั้งหมด {formatThaiNumber(maxPossibleApps)} สิทธิ์โมดูล (Web / Staff / Diag / OBD2)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>รายได้รายเดือน (MRR)</span>
            <Wallet className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatThaiBaht(mrr)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            ค้างชำระ (OVERDUE):{' '}
            <span className={overdueTenants > 0 ? 'font-bold text-red-600' : 'font-semibold text-slate-700'}>
              {formatThaiNumber(overdueTenants)} ราย
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>ข้อผิดพลาด / แจ้งเตือน</span>
            <AlertTriangle className={`h-4 w-4 ${filteredErrors.length > 0 ? 'text-red-600' : 'text-emerald-600'}`} />
          </div>
          <div
            className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
              filteredErrors.length > 0 ? 'text-red-600' : 'text-emerald-700'
            }`}
          >
            {formatThaiNumber(filteredErrors.length)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            API Latency:{' '}
            <span className="font-mono font-semibold text-slate-700">
              {systemHealth?.apiLatencyMs != null
                ? `${formatThaiNumber(systemHealth.apiLatencyMs)} ms`
                : '-'}
            </span>
          </div>
        </div>
      </div>

      {/* System Health Matrix: Web / Staff / Diag / OBD2 */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#0B3D91]" />
              <h4 className="text-sm font-bold text-slate-900">
                สถานะระบบและโมดูลย่อย (Web / Staff / Diag / OBD2)
              </h4>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              ตรวจสุขภาพล่าสุด: {formatThaiDateTime(systemHealth?.checkedAt)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onNavigateTenants}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              จัดการแอปย่อยรายบริษัท
            </button>
            <button
              type="button"
              onClick={onRefreshHealth}
              disabled={refreshingHealth}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingHealth ? 'animate-spin' : ''}`} />
              ตรวจสุขภาพใหม่
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 pt-4">
          {(systemHealth?.services || []).map((svc) => {
            const tone = STATUS_STYLE[svc.status] || STATUS_STYLE.UNKNOWN;
            return (
              <div
                key={svc.key}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-slate-900">{svc.name}</div>
                    <div className="text-[11px] font-mono text-slate-400 uppercase">{svc.key}</div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${tone.badge}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                    {tone.label}
                  </span>
                </div>
                <div className="text-xs text-slate-600">{svc.detail}</div>
                <div className="flex items-center justify-between text-[10px] text-slate-400 border-t border-slate-200/70 pt-2">
                  <span className="truncate max-w-[160px] font-mono" title={svc.endpoint}>
                    {svc.endpoint}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-600 shrink-0">
                    {svc.latencyMs != null ? `${formatThaiNumber(svc.latencyMs)} ms` : '-'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Errors & Alerts */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <ServerCrash className="h-4 w-4 text-red-600" />
            <h4 className="text-sm font-bold text-slate-900">Error และแจ้งเตือนล่าสุด</h4>
          </div>
          <span className="text-xs font-mono text-slate-500">
            {formatThaiNumber(filteredErrors.length)} รายการ
          </span>
        </div>

        {filteredErrors.length === 0 ? (
          <div className="py-6 text-center">
            <CheckCircle2 className="h-7 w-7 text-emerald-500 mx-auto mb-1.5" />
            <div className="text-xs font-semibold text-slate-700">ไม่พบ Error หรือบริการขัดข้องในขณะนี้</div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              ระบบหลักและชีตลูกค้าทั้งหมดทำงานได้ตามปกติ
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 pt-2">
            {filteredErrors.slice(0, 8).map((err) => (
              <div key={err.id} className="py-2.5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertOctagon
                    className={`h-4 w-4 shrink-0 mt-0.5 ${
                      err.severity === 'CRITICAL'
                        ? 'text-red-600'
                        : err.severity === 'ERROR'
                          ? 'text-red-500'
                          : 'text-amber-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          err.severity === 'WARNING'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {err.severity}
                      </span>
                      <span className="text-xs font-semibold text-slate-800">{err.source}</span>
                      {err.tenantLabel && (
                        <span className="text-xs text-slate-500">· {err.tenantLabel}</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-700 mt-0.5 break-words">{err.message}</div>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-slate-400 whitespace-nowrap shrink-0">
                  {formatThaiDateTime(err.timestamp)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Subscription & Usage Entitlement (Preserved from original console) */}
      {subscriptionEntitlement && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Subscription & Platform Quota</h4>
              <p className="text-xs text-slate-500 mt-0.5">
                แพ็กเกจ {subscriptionEntitlement.planId.toUpperCase()} · สถานะ {subscriptionEntitlement.status}
              </p>
            </div>
            <a
              href="https://web-staging-del.pages.dev/#solution-pricing"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#0B3D91]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              อัปเกรดแพ็กเกจ
            </a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
            {([
              ['Active Seats', subscriptionEntitlement.usage.activeSeats, subscriptionEntitlement.limits.activeSeats],
              ['AI calls / month', subscriptionEntitlement.usage.aiCallsThisMonth, subscriptionEntitlement.limits.aiCallsPerMonth],
              ['Storage (GB)', subscriptionEntitlement.usage.storageGb, subscriptionEntitlement.limits.storageGb],
            ] as const).map(([label, used, limit]) => {
              const safeUsed = Number(used) || 0;
              const safeLimit = Number(limit) || 0;
              const pct = safeLimit > 0 ? Math.min(100, (safeUsed / safeLimit) * 100) : 0;
              return (
                <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600">{label}</span>
                    <span className="font-mono text-slate-900">
                      {formatThaiNumber(safeUsed)} / {formatThaiNumber(safeLimit)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 mt-2 overflow-hidden">
                    <div
                      className={`h-full ${safeUsed >= safeLimit && safeLimit > 0 ? 'bg-red-500' : 'bg-blue-600'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {subscriptionInvoices.length > 0 && (
            <div className="mt-4">
              <div className="text-xs font-semibold text-slate-700 mb-2">ประวัติใบแจ้งหนี้ / ใบเสร็จล่าสุด</div>
              <div className="space-y-1.5">
                {subscriptionInvoices.slice(0, 5).map((invoice) => (
                  <div
                    key={invoice.id}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-mono text-slate-600">{invoice.id}</span>
                    <span className="text-slate-600">
                      {invoice.status} · {formatThaiBaht(invoice.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  PackageSearch,
  Users,
} from 'lucide-react';
import type {
  AssetRecord,
  EngineeringMeasurementEntry,
  InventoryMovementRecord,
  KpiFormulaMetric,
  KpiRoleView,
  PMSchedule,
  RepairTicket,
  StockProduct,
  StockTransaction,
} from '../types';
import type { WorkOrderWorkflowOverlay } from '../services/coreDataAdapter';
import {
  computeRoleKpiSummary,
  resolveKpiRoleView,
} from '../utils/roleKpiEngine';

interface RoleKpiPanelProps {
  operationalRole?: string;
  isAdmin?: boolean;
  currentUserName?: string;
  repairs: readonly RepairTicket[];
  pmSchedules?: readonly PMSchedule[];
  products?: readonly StockProduct[];
  transactions?: readonly StockTransaction[];
  assets?: readonly AssetRecord[];
  measurements?: readonly EngineeringMeasurementEntry[];
  workflows?: Record<string, WorkOrderWorkflowOverlay>;
  inventoryMovements?: readonly InventoryMovementRecord[];
}

const ROLE_TABS: ReadonlyArray<{ id: KpiRoleView; labelTh: string }> = [
  { id: 'TECHNICIAN', labelTh: 'ช่าง (Technician)' },
  { id: 'CHIEF_ENG', labelTh: 'หัวหน้าช่าง (Chief Eng)' },
  { id: 'EXECUTIVE', labelTh: 'ผู้บริหาร (Executive)' },
] as const;

const METRIC_CARD_STYLE: Record<KpiFormulaMetric['status'], string> = {
  GOOD: 'border-emerald-200 bg-emerald-50/60 text-emerald-950',
  WARN: 'border-amber-200 bg-amber-50/60 text-amber-950',
  ALERT: 'border-rose-300 bg-rose-50/70 text-rose-950',
  INSUFFICIENT_DATA: 'border-slate-300 bg-slate-100/80 text-slate-700',
  NEUTRAL: 'border-blue-200 bg-blue-50/50 text-slate-900',
};

export const RoleKpiPanel: React.FC<RoleKpiPanelProps> = ({
  operationalRole,
  isAdmin = false,
  currentUserName = '',
  repairs,
  pmSchedules = [],
  products = [],
  transactions = [],
  assets = [],
  measurements = [],
  workflows = {},
  inventoryMovements = [],
}) => {
  const defaultRoleView = useMemo(
    () => resolveKpiRoleView(operationalRole, isAdmin),
    [operationalRole, isAdmin]
  );
  const [selectedRoleView, setSelectedRoleView] = useState<KpiRoleView>(defaultRoleView);

  useEffect(() => {
    setSelectedRoleView(defaultRoleView);
  }, [defaultRoleView]);

  const allowedRoleViews: KpiRoleView[] = useMemo(() => {
    if (defaultRoleView === 'EXECUTIVE') return ['TECHNICIAN', 'CHIEF_ENG', 'EXECUTIVE'];
    if (defaultRoleView === 'CHIEF_ENG') return ['TECHNICIAN', 'CHIEF_ENG'];
    return ['TECHNICIAN'];
  }, [defaultRoleView]);

  const kpi = useMemo(
    () =>
      computeRoleKpiSummary({
        roleView: selectedRoleView,
        currentUserName,
        repairs,
        pmSchedules,
        products,
        transactions,
        assets,
        measurements,
        workflows,
        inventoryMovements,
      }),
    [
      selectedRoleView,
      currentUserName,
      repairs,
      pmSchedules,
      products,
      transactions,
      assets,
      measurements,
      workflows,
      inventoryMovements,
    ]
  );

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-[#0B3D91]" />
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
              {kpi.titleTh}
            </h2>
            <p className="text-[11px] text-slate-500">
              แสดงตัวชี้วัดตามบทบาทพร้อมสูตรคำนวณโปร่งใส (ข้อมูลไม่พอแสดง INSUFFICIENT_DATA)
            </p>
          </div>
        </div>

        {allowedRoleViews.length > 1 && (
          <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-100 p-1 gap-1">
            {ROLE_TABS.filter((tab) => allowedRoleViews.includes(tab.id)).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSelectedRoleView(tab.id)}
                className={`min-h-[36px] rounded-lg px-3 text-xs font-extrabold transition ${
                  selectedRoleView === tab.id
                    ? 'bg-[#0B3D91] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.labelTh}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {kpi.metrics.map((metric) => (
          <article
            key={metric.key}
            className={`flex flex-col justify-between rounded-2xl border p-3.5 ${METRIC_CARD_STYLE[metric.status]}`}
          >
            <div>
              <p className="text-[11px] font-bold opacity-80">{metric.labelTh}</p>
              <p className="mt-1.5 text-xl font-black tracking-tight tabular-nums">
                {metric.displayValue}
              </p>
              {metric.detail && (
                <p className="mt-1 text-[11px] font-semibold opacity-80">{metric.detail}</p>
              )}
            </div>
            <div className="mt-3 flex items-start gap-1.5 border-t border-black/10 pt-2 text-[10px] leading-snug opacity-75">
              <Calculator className="mt-0.5 h-3 w-3 shrink-0" />
              <span>สูตร: {metric.formula}</span>
            </div>
          </article>
        ))}
      </div>

      {/* Chief Engineer Team Workload Breakdown */}
      {kpi.teamWorkload && kpi.teamWorkload.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="mb-2 flex items-center gap-2 text-xs font-extrabold text-slate-800">
            <Users className="h-4 w-4 text-[#0B3D91]" />
            <span>การกระจายภาระงานรายช่าง (Team Workload)</span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {kpi.teamWorkload.slice(0, 9).map((row) => (
              <div
                key={row.technician}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <span className="truncate font-bold text-slate-800">{row.technician}</span>
                <span className="shrink-0 font-mono text-[11px] font-bold">
                  <span className="text-amber-700">
                    ค้าง {(Number(row.openCount) || 0).toLocaleString('th-TH')}
                  </span>
                  {' · '}
                  <span className="text-emerald-700">
                    เสร็จ {(Number(row.doneCount) || 0).toLocaleString('th-TH')}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Low Stock Reorder Alert Banner */}
      {kpi.lowStockItems && kpi.lowStockItems.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
          <div className="mb-1.5 flex items-center gap-2 font-extrabold text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              แจ้งเตือน Reorder จากคลังหลัก (10_billing_inventory): ต่ำกว่าจุดสั่งซื้อ{' '}
              {(Number(kpi.lowStockItems.length) || 0).toLocaleString('th-TH')} รายการ
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {kpi.lowStockItems.slice(0, 8).map((item) => (
              <span
                key={item.sku}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900"
              >
                <PackageSearch className="h-3 w-3 text-amber-600" />
                {item.sku} · {item.name} (เหลือ {(Number(item.qty) || 0).toLocaleString('th-TH')}/จุดเตือน{' '}
                {(Number(item.reorderPoint) || 0).toLocaleString('th-TH')} {item.unit})
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

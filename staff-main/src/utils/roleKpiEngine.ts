import type {
  AssetRecord,
  EngineeringMeasurementEntry,
  InventoryMovementRecord,
  KpiFormulaMetric,
  KpiRoleView,
  PMSchedule,
  RepairTicket,
  RoleKpiSummary,
  StockProduct,
  StockTransaction,
} from '../types';
import type { WorkOrderWorkflowOverlay } from '../services/coreDataAdapter';
import { computeAssetHealthFromRecords } from './engineeringMeasurement';
import { normalizeOperationalRole } from './orgRoleHelper';
import { mapLegacyStatusToStage } from './workOrderWorkflow';

export interface RoleKpiInput {
  roleView: KpiRoleView;
  currentUserName?: string;
  repairs: readonly RepairTicket[];
  pmSchedules?: readonly PMSchedule[];
  products?: readonly StockProduct[];
  transactions?: readonly StockTransaction[];
  assets?: readonly AssetRecord[];
  measurements?: readonly EngineeringMeasurementEntry[];
  workflows?: Record<string, WorkOrderWorkflowOverlay>;
  inventoryMovements?: readonly InventoryMovementRecord[];
  nowMs?: number;
}

export function resolveKpiRoleView(
  roleInput?: string | null,
  isAdmin = false
): KpiRoleView {
  if (isAdmin) return 'EXECUTIVE';
  const normalized = normalizeOperationalRole({ role: roleInput, isAdmin });
  if (normalized === 'MANAGER' || normalized === 'VP' || normalized === 'PRESIDENT') {
    return 'EXECUTIVE';
  }
  if (normalized === 'CHIEF_ENG') {
    return 'CHIEF_ENG';
  }
  return 'TECHNICIAN';
}

function parseTimestampMs(raw?: string): number | null {
  if (!raw || !raw.trim()) return null;
  const direct = Date.parse(raw);
  if (Number.isFinite(direct)) return direct;
  // Support Thai dd/mm/yyyy HH:mm format fallback
  const m = raw.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (m) {
    let year = Number(m[3]);
    if (year > 2400) year -= 543;
    const month = Number(m[2]) - 1;
    const day = Number(m[1]);
    const hour = Number(m[4] || 0);
    const min = Number(m[5] || 0);
    const ts = new Date(year, month, day, hour, min).getTime();
    return Number.isFinite(ts) ? ts : null;
  }
  return null;
}

function isJobClosed(
  job: RepairTicket,
  workflows?: Record<string, WorkOrderWorkflowOverlay>
): boolean {
  const stage = mapLegacyStatusToStage(
    job.status,
    workflows?.[job.id]?.workflowStage || job.workflowStage
  );
  return stage === 'DONE' || stage === 'CLOSED';
}

function isJobAssignedToUser(job: RepairTicket, userName?: string): boolean {
  const target = (userName || '').trim().toLowerCase();
  if (!target) return false;
  const shortTarget = target.split(/\s+/)[0] || target;
  const techText = (job.technician || '').trim().toLowerCase();
  const backupNames = (job.backupMembers || []).map((b) => (b.name || '').trim().toLowerCase());
  return (
    techText.includes(target) ||
    techText.includes(shortTarget) ||
    backupNames.some((n) => n.includes(target) || n.includes(shortTarget))
  );
}

function computePmCompliance(pmSchedules: readonly PMSchedule[]) {
  const activeOrScheduled = pmSchedules.filter((pm) => pm.status !== 'PAUSED');
  const total = activeOrScheduled.length;
  const completed = activeOrScheduled.filter((pm) => Boolean(pm.lastCompletedAt)).length;
  if (total === 0) {
    return { pct: null as number | null, completed: 0, total: 0 };
  }
  return {
    pct: Math.round((completed / total) * 1000) / 10,
    completed,
    total,
  };
}

export function computeRoleKpiSummary(input: RoleKpiInput): RoleKpiSummary {
  const nowMs = input.nowMs ?? Date.now();
  const generatedAt = new Date(nowMs).toISOString();
  const repairs = input.repairs || [];
  const pmSchedules = input.pmSchedules || [];
  const products = input.products || [];
  const transactions = input.transactions || [];
  const assets = input.assets || [];
  const measurements = input.measurements || [];
  const workflows = input.workflows || {};
  const inventoryMovements = input.inventoryMovements || [];

  const todayStr = new Date(nowMs).toISOString().slice(0, 10);
  const openJobs = repairs.filter((j) => !isJobClosed(j, workflows));
  const closedJobs = repairs.filter((j) => isJobClosed(j, workflows));

  // Shared safety & low-stock signals
  const lockedLotoCount = Object.values(workflows).filter(
    (wf) =>
      wf.lotoRecord?.startCheck.decision === 'REQUIRED' &&
      wf.lotoRecord.status !== 'DEISOLATED_CLOSED'
  ).length;
  const criticalMeasurements = measurements.filter(
    (m) => m.status === 'CRITICAL' || m.status === 'FAIL'
  );
  const lowStockItems = products
    .filter((p) => (Number(p.qty) || 0) <= (Number(p.min) || 0))
    .map((p) => ({
      sku: p.sku,
      name: p.name,
      qty: Number(p.qty) || 0,
      reorderPoint: Number(p.min) || 0,
      unit: p.unit || 'ชิ้น',
    }));

  const pmComp = computePmCompliance(pmSchedules);

  // --------------------------------------------------------------------------
  // 1. TECHNICIAN KPI (My Jobs / Pending / PM / Safety Alerts)
  // --------------------------------------------------------------------------
  if (input.roleView === 'TECHNICIAN') {
    const myJobs = input.currentUserName?.trim()
      ? repairs.filter((j) => isJobAssignedToUser(j, input.currentUserName))
      : repairs;
    const myPending = myJobs.filter((j) => !isJobClosed(j, workflows));
    const myPms = pmSchedules.filter((pm) => {
      if (pm.status === 'PAUSED') return false;
      if (!input.currentUserName?.trim() || !pm.assignedTechnician?.trim()) return true;
      return pm.assignedTechnician
        .toLowerCase()
        .includes(input.currentUserName.trim().toLowerCase().split(/\s+/)[0]);
    });
    const myDuePms = myPms.filter((pm) => !pm.nextDueDate || pm.nextDueDate <= todayStr).length;
    const safetyAlertTotal = lockedLotoCount + criticalMeasurements.length;

    const metrics: KpiFormulaMetric[] = [
      {
        key: 'my_jobs',
        labelTh: 'My Jobs (งานของฉัน)',
        displayValue: `${(Number(myJobs.length) || 0).toLocaleString('th-TH')} งาน`,
        numericValue: myJobs.length,
        unit: 'งาน',
        formula: 'นับใบงานทั้งหมดที่มอบหมายให้ช่างหรือเป็นทีมกำลังเสริม',
        status: 'NEUTRAL',
        detail: `ปิดแล้ว ${(Number(myJobs.length - myPending.length) || 0).toLocaleString('th-TH')} งาน`,
      },
      {
        key: 'pending_jobs',
        labelTh: 'Pending (งานค้าง)',
        displayValue: `${(Number(myPending.length) || 0).toLocaleString('th-TH')} งาน`,
        numericValue: myPending.length,
        unit: 'งาน',
        formula: 'นับใบงานของฉันที่อยู่ในสถานะ OPEN / IN_PROGRESS / WAITING',
        status: myPending.length === 0 ? 'GOOD' : myPending.length <= 3 ? 'WARN' : 'ALERT',
      },
      {
        key: 'pm_tasks',
        labelTh: 'PM (แผนบำรุงรักษา)',
        displayValue: `${(Number(myPms.length) || 0).toLocaleString('th-TH')} รายการ`,
        numericValue: myPms.length,
        unit: 'รายการ',
        formula: 'นับแผน PM สถานะ ACTIVE ที่รับผิดชอบ (ถึงกำหนดวันนี้หรือเกินกำหนด)',
        status: myDuePms > 0 ? 'WARN' : 'GOOD',
        detail: `ถึงกำหนด/เลยกำหนด ${(Number(myDuePms) || 0).toLocaleString('th-TH')} รายการ`,
      },
      {
        key: 'safety_alerts',
        labelTh: 'Safety Alerts (ความปลอดภัย)',
        displayValue: `${(Number(safetyAlertTotal) || 0).toLocaleString('th-TH')} จุด`,
        numericValue: safetyAlertTotal,
        unit: 'จุด',
        formula: 'จำนวนใบงานที่ล็อก LOTO ค้างรอถอด + ค่าตรวจวัดระดับ FAIL/CRITICAL',
        status: safetyAlertTotal === 0 ? 'GOOD' : 'ALERT',
        detail: `LOTO ค้าง ${lockedLotoCount} · ค่าตรวจวัดผิดปกติ ${criticalMeasurements.length}`,
      },
    ];

    return {
      roleView: 'TECHNICIAN',
      titleTh: 'KPI ปฏิบัติงานช่าง (Technician View)',
      generatedAt,
      metrics,
    };
  }

  // --------------------------------------------------------------------------
  // 2. CHIEF ENGINEER KPI (Team Workload / Overdue / PM Compliance / Critical Faults / Low Stock)
  // --------------------------------------------------------------------------
  if (input.roleView === 'CHIEF_ENG') {
    const workloadMap = new Map<string, { openCount: number; doneCount: number }>();
    for (const j of repairs) {
      const names = (j.technician || 'ยังไม่มอบหมาย')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const closed = isJobClosed(j, workflows);
      for (const name of names) {
        const cur = workloadMap.get(name) || { openCount: 0, doneCount: 0 };
        if (closed) cur.doneCount += 1;
        else cur.openCount += 1;
        workloadMap.set(name, cur);
      }
    }
    const teamWorkload = Array.from(workloadMap.entries())
      .map(([technician, counts]) => ({ technician, ...counts }))
      .sort((a, b) => b.openCount - a.openCount);

    const activeTechCount = Math.max(
      1,
      teamWorkload.filter((t) => t.technician !== 'ยังไม่มอบหมาย').length
    );
    const avgOpenPerTech = Math.round((openJobs.length / activeTechCount) * 10) / 10;

    const overdueJobs = openJobs.filter((j) => {
      if (j.scheduledDate && j.scheduledDate < todayStr) return true;
      const createdMs = parseTimestampMs(j.timestamp);
      return createdMs !== null && nowMs - createdMs > 48 * 60 * 60 * 1000;
    });

    const criticalOpenJobs = openJobs.filter((j) => j.priority === 'ด่วนมาก').length;
    const criticalFaultTotal = criticalOpenJobs + criticalMeasurements.length;

    const metrics: KpiFormulaMetric[] = [
      {
        key: 'team_workload',
        labelTh: 'Team Workload (งานค้าง/ช่าง)',
        displayValue: `${(Number(openJobs.length) || 0).toLocaleString('th-TH')} งาน (${(Number(avgOpenPerTech) || 0).toLocaleString('th-TH')}/คน)`,
        numericValue: openJobs.length,
        formula: 'งานเปิดทั้งหมด ÷ จำนวนช่างที่มีงานในระบบ',
        status: avgOpenPerTech <= 3 ? 'GOOD' : avgOpenPerTech <= 6 ? 'WARN' : 'ALERT',
        detail: `กำลังปฏิบัติงาน ${(Number(activeTechCount) || 0).toLocaleString('th-TH')} คน`,
      },
      {
        key: 'overdue_jobs',
        labelTh: 'Overdue (เกินกำหนด)',
        displayValue: `${(Number(overdueJobs.length) || 0).toLocaleString('th-TH')} งาน`,
        numericValue: overdueJobs.length,
        formula: 'ใบงานที่ยังไม่ปิด และเลยวันนัดหมาย หรือเปิดค้างเกิน 48 ชั่วโมง',
        status: overdueJobs.length === 0 ? 'GOOD' : overdueJobs.length <= 2 ? 'WARN' : 'ALERT',
      },
      {
        key: 'pm_compliance',
        labelTh: 'PM Compliance',
        displayValue:
          pmComp.pct === null
            ? 'INSUFFICIENT_DATA'
            : `${(Number(pmComp.pct) || 0).toLocaleString('th-TH')}%`,
        numericValue: pmComp.pct,
        unit: '%',
        formula: '(จำนวน PM ที่ทำเสร็จ ÷ จำนวน PM ตามแผนทั้งหมด) × 100%',
        status:
          pmComp.pct === null
            ? 'INSUFFICIENT_DATA'
            : pmComp.pct >= 90
              ? 'GOOD'
              : pmComp.pct >= 75
                ? 'WARN'
                : 'ALERT',
        detail:
          pmComp.total > 0
            ? `เสร็จ ${(Number(pmComp.completed) || 0).toLocaleString('th-TH')} / ${(Number(pmComp.total) || 0).toLocaleString('th-TH')} แผน`
            : 'ยังไม่มีแผน PM ที่เปิดใช้งาน',
      },
      {
        key: 'critical_faults',
        labelTh: 'Critical Faults (วิกฤต)',
        displayValue: `${(Number(criticalFaultTotal) || 0).toLocaleString('th-TH')} รายการ`,
        numericValue: criticalFaultTotal,
        formula: 'ใบงานด่วนมากที่ยังไม่ปิด + ผลตรวจวัดระดับ FAIL/CRITICAL',
        status: criticalFaultTotal === 0 ? 'GOOD' : 'ALERT',
        detail: `ใบงานด่วนมาก ${criticalOpenJobs} · ค่าตรวจวัดผิดปกติ ${criticalMeasurements.length}`,
      },
      {
        key: 'low_stock',
        labelTh: 'Low Stock (ใกล้หมดสต็อก)',
        displayValue: `${(Number(lowStockItems.length) || 0).toLocaleString('th-TH')} รายการ`,
        numericValue: lowStockItems.length,
        formula: 'นับรายการอะไหล่ในคลังหลักที่ คงเหลือ ≤ จุดเตือนสั่งซื้อ (Reorder Point)',
        status: lowStockItems.length === 0 ? 'GOOD' : 'WARN',
      },
    ];

    return {
      roleView: 'CHIEF_ENG',
      titleTh: 'KPI หัวหน้าช่าง (Chief Engineer View)',
      generatedAt,
      metrics,
      teamWorkload,
      lowStockItems,
    };
  }

  // --------------------------------------------------------------------------
  // 3. EXECUTIVE KPI (Maintenance Cost / Asset Health / MTTR / MTBF / PM Compliance)
  // --------------------------------------------------------------------------
  const costBySku = new Map<string, number>();
  for (const p of products) {
    costBySku.set(p.sku.trim().toUpperCase(), Number(p.cost ?? p.price ?? 0) || 0);
  }

  let maintenanceCostThb = 0;
  const activeStockTx = transactions.filter((t) => (t.status || 'ACTIVE') !== 'VOID');
  if (activeStockTx.length > 0) {
    for (const tx of activeStockTx) {
      const unitCost =
        Number(tx.unitCostSnapshot ?? costBySku.get(tx.sku.trim().toUpperCase()) ?? 0) || 0;
      const qty = Number(tx.qty) || 0;
      if (tx.type === 'OUT') maintenanceCostThb += unitCost * qty;
      else if (tx.type === 'IN' && tx.refType === 'JOB') maintenanceCostThb -= unitCost * qty;
    }
  } else if (inventoryMovements.length > 0) {
    for (const mv of inventoryMovements) {
      if (mv.action === 'ISSUE') maintenanceCostThb += Number(mv.total_cost_thb) || 0;
      else if (mv.action === 'RETURN') maintenanceCostThb -= Number(mv.total_cost_thb) || 0;
    }
  }
  maintenanceCostThb = Math.max(0, Math.round(maintenanceCostThb * 100) / 100);

  // Honest Asset Health across registered assets (exclude INSUFFICIENT_DATA from average!)
  const assetScores: number[] = [];
  let insufficientAssetsCount = 0;
  for (const ast of assets) {
    const snap = computeAssetHealthFromRecords({
      assetId: ast.id,
      assetCode: ast.code,
      measurements,
      repairs,
      pmSchedules,
      nowMs,
    });
    if (snap.score !== null) assetScores.push(snap.score);
    else insufficientAssetsCount += 1;
  }
  const avgAssetHealth =
    assetScores.length > 0
      ? Math.round((assetScores.reduce((a, b) => a + b, 0) / assetScores.length) * 10) / 10
      : null;

  // MTTR: average (closedAt - startedAt/createdAt) in hours across closed jobs
  const repairDurationsHrs: number[] = [];
  for (const j of closedJobs) {
    const wf = workflows[j.id];
    const startMs = parseTimestampMs(wf?.startedAt || j.startedAt || j.timestamp);
    const endMs = parseTimestampMs(wf?.closedAt || j.closedAt || j.completedAt || j.updatedAt);
    if (startMs !== null && endMs !== null && endMs >= startMs) {
      repairDurationsHrs.push((endMs - startMs) / (1000 * 60 * 60));
    }
  }
  const mttrHours =
    repairDurationsHrs.length > 0
      ? Math.round(
          (repairDurationsHrs.reduce((a, b) => a + b, 0) / repairDurationsHrs.length) * 10
        ) / 10
      : null;

  // MTBF: total observation span (hours) / number of failure events (requires >= 2 failures!)
  const failureTimestamps = repairs
    .map((r) => parseTimestampMs(r.timestamp))
    .filter((ms): ms is number => ms !== null)
    .sort((a, b) => a - b);
  let mtbfHours: number | null = null;
  if (failureTimestamps.length >= 2) {
    const spanHrs = Math.max(
      1,
      (failureTimestamps[failureTimestamps.length - 1] - failureTimestamps[0]) / (1000 * 60 * 60)
    );
    mtbfHours = Math.round((spanHrs / (failureTimestamps.length - 1)) * 10) / 10;
  }

  const metrics: KpiFormulaMetric[] = [
    {
      key: 'maintenance_cost',
      labelTh: 'Maintenance Cost (ค่าบำรุงรักษา)',
      displayValue: `฿${(Number(maintenanceCostThb) || 0).toLocaleString('th-TH', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      })}`,
      numericValue: maintenanceCostThb,
      unit: 'THB',
      formula: '∑(เบิกอะไหล่ × ต้นทุนต่อหน่วย) − ∑(คืนอะไหล่ใบงาน × ต้นทุนต่อหน่วย)',
      status: 'NEUTRAL',
    },
    {
      key: 'asset_health',
      labelTh: 'Asset Health (สุขภาพเครื่องจักร)',
      displayValue:
        avgAssetHealth === null
          ? 'INSUFFICIENT_DATA'
          : `${(Number(avgAssetHealth) || 0).toLocaleString('th-TH')}/100`,
      numericValue: avgAssetHealth,
      unit: '/100',
      formula: 'ค่าเฉลี่ย Honest Health Score เฉพาะเครื่องที่มีข้อมูลจริง (ไม่นับเครื่อง INSUFFICIENT_DATA)',
      status:
        avgAssetHealth === null
          ? 'INSUFFICIENT_DATA'
          : avgAssetHealth >= 80
            ? 'GOOD'
            : avgAssetHealth >= 60
              ? 'WARN'
              : 'ALERT',
      detail: `ประเมินได้ ${assetScores.length} เครื่อง · ข้อมูลไม่พอ ${insufficientAssetsCount} เครื่อง`,
    },
    {
      key: 'mttr',
      labelTh: 'MTTR (เวลาซ่อมเฉลี่ย)',
      displayValue:
        mttrHours === null
          ? 'INSUFFICIENT_DATA'
          : `${(Number(mttrHours) || 0).toLocaleString('th-TH')} ชม.`,
      numericValue: mttrHours,
      unit: 'ชม.',
      formula: '∑(เวลาปิดงาน − เวลาเริ่ม/เปิดใบงาน) ÷ จำนวนใบงานที่ปิดแล้ว',
      status:
        mttrHours === null
          ? 'INSUFFICIENT_DATA'
          : mttrHours <= 8
            ? 'GOOD'
            : mttrHours <= 24
              ? 'WARN'
              : 'ALERT',
      detail: `คำนวณจาก ${(Number(repairDurationsHrs.length) || 0).toLocaleString('th-TH')} ใบงานที่ปิดแล้ว`,
    },
    {
      key: 'mtbf',
      labelTh: 'MTBF (ระยะห่างระหว่างการเสีย)',
      displayValue:
        mtbfHours === null
          ? 'INSUFFICIENT_DATA'
          : `${(Number(mtbfHours) || 0).toLocaleString('th-TH')} ชม.`,
      numericValue: mtbfHours,
      unit: 'ชม.',
      formula: 'ช่วงเวลาสังเกตการณ์รวม (ชม.) ÷ (จำนวนครั้งที่เสีย − 1) [ต้องมี ≥ 2 เหตุการณ์]',
      status:
        mtbfHours === null
          ? 'INSUFFICIENT_DATA'
          : mtbfHours >= 72
            ? 'GOOD'
            : mtbfHours >= 24
              ? 'WARN'
              : 'ALERT',
    },
    {
      key: 'pm_compliance',
      labelTh: 'PM Compliance',
      displayValue:
        pmComp.pct === null
          ? 'INSUFFICIENT_DATA'
          : `${(Number(pmComp.pct) || 0).toLocaleString('th-TH')}%`,
      numericValue: pmComp.pct,
      unit: '%',
      formula: '(จำนวน PM ที่ทำเสร็จ ÷ จำนวน PM ตามแผนทั้งหมด) × 100%',
      status:
        pmComp.pct === null
          ? 'INSUFFICIENT_DATA'
          : pmComp.pct >= 90
            ? 'GOOD'
            : pmComp.pct >= 75
              ? 'WARN'
              : 'ALERT',
      detail:
        pmComp.total > 0
          ? `${(Number(pmComp.completed) || 0).toLocaleString('th-TH')} / ${(Number(pmComp.total) || 0).toLocaleString('th-TH')} แผน`
          : 'ยังไม่มีแผน PM',
    },
  ];

  return {
    roleView: 'EXECUTIVE',
    titleTh: 'KPI ผู้บริหาร (Executive Maintenance Intelligence)',
    generatedAt,
    metrics,
    lowStockItems,
  };
}

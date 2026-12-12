import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRoleKpiSummary,
  resolveKpiRoleView,
} from './roleKpiEngine';
import { buildClosedWorkOrderPdfHtml } from './workOrderPdfReport';
import {
  PostgresCoreAdapter,
  SheetsCoreAdapter,
  type KeyValueStorage,
} from '../services/coreDataAdapter';
import type {
  AssetRecord,
  EngineeringMeasurementEntry,
  PMSchedule,
  RepairTicket,
  StockProduct,
  StockTransaction,
} from '../types';

class MockStorage implements KeyValueStorage {
  private readonly store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

test('CoreDataAdapter inventory dedup prevents duplicate deduction via idempotency_key and flags Reorder', async () => {
  const storage = new MockStorage();
  const adapter = new SheetsCoreAdapter({
    authToken: '',
    envMode: 'DEV',
    storage,
  });
  const actor = { id: 'EMP-01', name: 'ช่างบี', role: 'TECH' };

  // Over-issue must be blocked
  await assert.rejects(
    () =>
      adapter.recordInventoryMovement(
        {
          jobId: 'WO-301',
          sku: 'BRK-32A',
          partName: 'Breaker 32A',
          action: 'ISSUE',
          qty: 10,
          currentStockQty: 3,
          reorderPoint: 2,
          idempotencyKey: 'idem-over-301',
        },
        actor
      ),
    /ไม่เพียงพอ/
  );

  // First ISSUE succeeds and triggers reorder_alert (3 - 2 = 1 <= 2)
  const first = await adapter.recordInventoryMovement(
    {
      jobId: 'WO-301',
      assetId: 'MDB-01',
      sku: 'BRK-32A',
      partName: '=Breaker 32A',
      action: 'ISSUE',
      qty: 2,
      unit: 'ตัว',
      unitCostThb: 450,
      currentStockQty: 3,
      reorderPoint: 2,
      idempotencyKey: 'idem-issue-301',
    },
    actor
  );
  assert.equal(first.deduplicated, false);
  assert.equal(first.movement.balance_after, 1);
  assert.equal(first.movement.reorder_alert, true);
  assert.equal(first.movement.total_cost_thb, 900);
  assert.match(first.movement.part_name, /^'=/);

  // Replay with same idempotency_key MUST deduplicate without creating a second row
  const replay = await adapter.recordInventoryMovement(
    {
      jobId: 'WO-301',
      sku: 'BRK-32A',
      partName: 'Breaker 32A',
      action: 'ISSUE',
      qty: 2,
      currentStockQty: 1,
      reorderPoint: 2,
      idempotencyKey: 'idem-issue-301',
    },
    actor
  );
  assert.equal(replay.deduplicated, true);
  assert.equal(replay.movement.id, first.movement.id);

  // RETURN increases balance cleanly
  const returned = await adapter.recordInventoryMovement(
    {
      jobId: 'WO-301',
      sku: 'BRK-32A',
      partName: 'Breaker 32A',
      action: 'RETURN',
      qty: 1,
      unit: 'ตัว',
      unitCostThb: 450,
      currentStockQty: 1,
      reorderPoint: 2,
      idempotencyKey: 'idem-return-301',
    },
    actor
  );
  assert.equal(returned.deduplicated, false);
  assert.equal(returned.movement.balance_after, 2);

  const list = await adapter.listInventoryMovements({ jobId: 'WO-301' });
  assert.equal(list.movements.length, 2);

  // PostgresCoreAdapter keeps Stub/Contract
  const pgStub = new PostgresCoreAdapter({ authToken: '', envMode: 'DEV', liveMode: false });
  await assert.rejects(() => pgStub.listInventoryMovements(), /Stub\/Placeholder/);
});

test('Role KPI Engine computes Technician, Chief Eng, and Executive KPIs with transparent formulas', () => {
  assert.equal(resolveKpiRoleView('TECH', false), 'TECHNICIAN');
  assert.equal(resolveKpiRoleView('CHIEF_ENG', false), 'CHIEF_ENG');
  assert.equal(resolveKpiRoleView('MANAGER', false), 'EXECUTIVE');
  assert.equal(resolveKpiRoleView('TECH', true), 'EXECUTIVE');

  const nowMs = Date.parse('2026-12-13T12:00:00.000Z');
  const repairs: RepairTicket[] = [
    {
      id: 'WO-1',
      timestamp: '2026-12-10T08:00:00.000Z',
      startedAt: '2026-12-10T08:00:00.000Z',
      closedAt: '2026-12-10T12:00:00.000Z',
      completedAt: '2026-12-10T12:00:00.000Z',
      description: 'MDB trip',
      imageUrls: [],
      assetId: 'MDB-01',
      name: 'Client A',
      department: 'MEP',
      issueGroup: 'ระบบไฟฟ้า',
      priority: 'ด่วนมาก',
      status: 'ดำเนินการเสร็จสิ้น',
      workflowStage: 'CLOSED',
      technician: 'ช่างเอ',
      note: 'เปลี่ยนเบรกเกอร์',
      history: [],
      updatedAt: '2026-12-10T12:00:00.000Z',
    },
    {
      id: 'WO-2',
      timestamp: '2026-12-12T08:00:00.000Z',
      description: 'Pump overload',
      imageUrls: [],
      assetId: 'PUMP-01',
      name: 'Client B',
      department: 'MEP',
      issueGroup: 'ระบบประปา',
      priority: 'ด่วนมาก',
      status: 'กำลังดำเนินการ',
      workflowStage: 'IN_PROGRESS',
      scheduledDate: '2026-12-11',
      technician: 'ช่างเอ',
      note: '',
      completedAt: '',
      history: [],
      updatedAt: '2026-12-12T08:00:00.000Z',
    },
  ];

  const pmSchedules: PMSchedule[] = [
    {
      id: 'PM-1',
      title: 'MDB Monthly PM',
      assetId: 'MDB-01',
      department: 'MEP',
      issueGroup: 'ระบบไฟฟ้า',
      frequencyDays: 30,
      nextDueDate: '2026-12-20',
      lastCompletedAt: '2026-12-01',
      assignedTechnician: 'ช่างเอ',
      status: 'ACTIVE',
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'PM-2',
      title: 'Pump Monthly PM',
      assetId: 'PUMP-01',
      department: 'MEP',
      issueGroup: 'ระบบประปา',
      frequencyDays: 30,
      nextDueDate: '2026-12-12',
      assignedTechnician: 'ช่างเอ',
      status: 'ACTIVE',
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    },
  ];

  const products: StockProduct[] = [
    {
      sku: 'BRK-32A',
      name: 'Breaker 32A',
      category: 'ไฟฟ้า',
      branch: 'สาขาหลัก',
      price: 600,
      cost: 400,
      qty: 1,
      min: 3,
      unit: 'ตัว',
    },
  ];

  const transactions: StockTransaction[] = [
    {
      id: 'TX-1',
      timestamp: '2026-12-10T10:00:00.000Z',
      type: 'OUT',
      sku: 'BRK-32A',
      productName: 'Breaker 32A',
      branch: 'สาขาหลัก',
      qty: 2,
      newQty: 1,
      user: 'ช่างเอ',
      ref: 'WO-1',
      refType: 'JOB',
      unitCostSnapshot: 400,
      status: 'ACTIVE',
    },
  ];

  const assets: AssetRecord[] = [
    {
      id: 'MDB-01',
      code: 'MDB-01',
      name: 'Main MDB',
      category: 'ระบบไฟฟ้า',
      department: 'MEP',
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    },
  ];

  const measurements: EngineeringMeasurementEntry[] = [
    {
      id: 'M-1',
      jobId: 'WO-1',
      assetId: 'MDB-01',
      group: 'ELECTRICAL',
      phase: 'AFTER_REPAIR',
      parameterKey: 'voltage_ll',
      parameterLabel: 'Voltage 3P',
      measuredValue: 400,
      unit: 'V',
      threshold: { normalMin: 380, normalMax: 415 },
      status: 'PASS',
      instrumentNameCode: 'FLUKE-87V',
      testPoint: 'L1-L2',
      recordedBy: 'ช่างเอ',
      recordedAt: '2026-12-10T11:30:00.000Z',
    },
  ];

  const techKpi = computeRoleKpiSummary({
    roleView: 'TECHNICIAN',
    currentUserName: 'ช่างเอ',
    repairs,
    pmSchedules,
    measurements,
    nowMs,
  });
  assert.equal(techKpi.metrics.length, 4);
  assert.equal(techKpi.metrics.find((m) => m.key === 'my_jobs')?.numericValue, 2);
  assert.equal(techKpi.metrics.find((m) => m.key === 'pending_jobs')?.numericValue, 1);

  const chiefKpi = computeRoleKpiSummary({
    roleView: 'CHIEF_ENG',
    repairs,
    pmSchedules,
    products,
    measurements,
    nowMs,
  });
  assert.equal(chiefKpi.metrics.length, 5);
  assert.equal(chiefKpi.metrics.find((m) => m.key === 'overdue_jobs')?.numericValue, 1);
  assert.equal(chiefKpi.metrics.find((m) => m.key === 'low_stock')?.numericValue, 1);
  assert.equal(chiefKpi.metrics.find((m) => m.key === 'pm_compliance')?.numericValue, 50);

  const execKpi = computeRoleKpiSummary({
    roleView: 'EXECUTIVE',
    repairs,
    pmSchedules,
    products,
    transactions,
    assets,
    measurements,
    nowMs,
  });
  assert.equal(execKpi.metrics.length, 5);
  assert.equal(execKpi.metrics.find((m) => m.key === 'maintenance_cost')?.numericValue, 800);
  assert.equal(execKpi.metrics.find((m) => m.key === 'mttr')?.numericValue, 4);
  assert.equal(execKpi.metrics.find((m) => m.key === 'mtbf')?.numericValue, 48);
  assert.equal(execKpi.metrics.find((m) => m.key === 'pm_compliance')?.numericValue, 50);
  for (const m of execKpi.metrics) {
    assert.ok(m.formula.length > 5, `Metric ${m.key} must include explicit formula`);
  }

  // Empty executive state must show INSUFFICIENT_DATA for MTTR/MTBF/Asset Health/PM Compliance
  const emptyExec = computeRoleKpiSummary({ roleView: 'EXECUTIVE', repairs: [], nowMs });
  assert.equal(emptyExec.metrics.find((m) => m.key === 'mttr')?.displayValue, 'INSUFFICIENT_DATA');
  assert.equal(emptyExec.metrics.find((m) => m.key === 'mtbf')?.displayValue, 'INSUFFICIENT_DATA');
  assert.equal(emptyExec.metrics.find((m) => m.key === 'asset_health')?.displayValue, 'INSUFFICIENT_DATA');
});

test('buildClosedWorkOrderPdfHtml escapes XSS and renders LOTO, measurements, and parts cleanly', () => {
  const html = buildClosedWorkOrderPdfHtml({
    companyName: 'Tech Flow',
    job: {
      id: 'WO-777',
      timestamp: '2026-12-13T01:00:00.000Z',
      description: '<script>alert("xss")</script> ตรวจซ่อมตู้ MDB',
      imageUrls: [],
      beforePhotoUrls: ['javascript:alert(1)', 'https://example.com/before.jpg'],
      assetId: 'MDB-01',
      assetName: 'MDB Main',
      name: 'ผู้จัดการอาคาร',
      department: 'MEP',
      issueGroup: 'ระบบไฟฟ้า',
      status: 'ดำเนินการเสร็จสิ้น',
      workflowStage: 'CLOSED',
      technician: 'ช่างเอ',
      note: 'ซ่อมเสร็จ',
      completedAt: '2026-12-13T03:00:00.000Z',
      history: [],
      updatedAt: '2026-12-13T03:00:00.000Z',
    },
    stockTransactions: [
      {
        id: 'TX-777',
        timestamp: '2026-12-13T02:00:00.000Z',
        type: 'OUT',
        sku: 'BRK-32A',
        productName: 'Breaker 32A',
        branch: 'สาขาหลัก',
        qty: 2,
        newQty: 4,
        user: 'ช่างเอ',
        ref: 'WO-777',
        unitCostSnapshot: 500,
        status: 'ACTIVE',
      },
    ],
  });

  assert.ok(html.includes('WO-777'));
  assert.ok(html.includes('Tech Flow'));
  assert.ok(html.includes('1,000.00'));
  assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'));
  assert.ok(!html.includes('<script>alert("xss")</script>'));
  assert.ok(!html.includes('javascript:alert(1)'));
  assert.ok(html.includes('https://example.com/before.jpg'));
});

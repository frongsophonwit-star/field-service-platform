import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceWorkOrderStatus,
  appendWorkOrderLog,
  calculateWorkHoursAndOt,
  checkInStaff,
  checkOutStaff,
  computeStaffDemoMetrics,
  createInitialStaffDemoState,
  createWorkOrder,
  loadStaffDemoState,
  recordPartTransaction,
  resetStaffDemoState,
  STAFF_DEMO_PIN,
  STAFF_DEMO_STORAGE_KEY,
  StorageLike,
  verifyDemoPin,
} from './staffLiveDemoLogic';

function createMemoryStorage(): StorageLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

test('verifyDemoPin validates PIN 1234 and rejects invalid inputs', () => {
  assert.equal(STAFF_DEMO_PIN, '1234');
  assert.equal(verifyDemoPin('1234'), true);
  assert.equal(verifyDemoPin(' 1234 '), true);
  assert.equal(verifyDemoPin('0000'), false);
  assert.equal(verifyDemoPin('123'), false);
  assert.equal(verifyDemoPin(''), false);
});

test('createInitialStaffDemoState seeds all 3 statuses, systems, logs, attendance, and normal/low stock', () => {
  const seed = createInitialStaffDemoState();

  const statuses = new Set(seed.workOrders.map((w) => w.status));
  assert.ok(statuses.has('รอดำเนินการ'));
  assert.ok(statuses.has('กำลังดำเนินการ'));
  assert.ok(statuses.has('ดำเนินการเสร็จสิ้น'));

  const systems = new Set(seed.workOrders.map((w) => w.system));
  assert.ok(systems.has('ระบบแอร์'));
  assert.ok(systems.has('ระบบไฟฟ้า'));
  assert.ok(systems.has('ซ่อมบำรุงอาคาร'));

  assert.ok(seed.workOrders.every((w) => w.logs.length >= 1));
  assert.ok(seed.staffMembers.length >= 4);
  assert.ok(seed.attendanceLogs.some((l) => l.status === 'ON_DUTY'));
  assert.ok(seed.attendanceLogs.some((l) => l.status === 'COMPLETED' && l.otHours > 0));

  const lowStock = seed.spareParts.filter((p) => p.stock <= p.minStock);
  const normalStock = seed.spareParts.filter((p) => p.stock > p.minStock);
  assert.ok(lowStock.length >= 2);
  assert.ok(normalStock.length >= 2);
});

test('calculateWorkHoursAndOt handles standard day shift, overtime, and overnight shifts', () => {
  assert.deepEqual(calculateWorkHoursAndOt('08:00', '17:00', 8), {
    grossHours: 9,
    netHours: 8,
    regularHours: 8,
    otHours: 0,
  });

  assert.deepEqual(calculateWorkHoursAndOt('08:00', '19:30', 8), {
    grossHours: 11.5,
    netHours: 10.5,
    regularHours: 8,
    otHours: 2.5,
  });

  assert.deepEqual(calculateWorkHoursAndOt('22:00', '09:00', 8), {
    grossHours: 11,
    netHours: 10,
    regularHours: 8,
    otHours: 2,
  });
});

test('work order creation, status progression, and work-update log appending work end-to-end', () => {
  let state = createInitialStaffDemoState();
  const initialCount = state.workOrders.length;

  state = createWorkOrder(state, {
    title: 'ปั๊มน้ำทิ้งแอร์ชั้น 7 ดังผิดปกติ',
    location: 'อาคาร B · ชั้น 7',
    system: 'ระบบแอร์',
    priority: 'ด่วนมาก',
    assigneeId: 'emp-02',
    reportedBy: 'ช่างสมชาย ใจดี',
  });

  assert.equal(state.workOrders.length, initialCount + 1);
  const created = state.workOrders[0];
  assert.equal(created.status, 'รอดำเนินการ');
  assert.equal(created.logs.length, 1);

  state = advanceWorkOrderStatus(state, created.id, 'ช่างณัฐพล แสงทอง');
  assert.equal(state.workOrders[0].status, 'กำลังดำเนินการ');
  assert.equal(state.workOrders[0].logs.length, 2);

  state = appendWorkOrderLog(state, created.id, 'ช่างณัฐพล แสงทอง', 'ตรวจเช็กใบพัดและทำความสะอาดลูกลอย');
  assert.equal(state.workOrders[0].logs.length, 3);

  state = advanceWorkOrderStatus(state, created.id, 'ช่างณัฐพล แสงทอง');
  assert.equal(state.workOrders[0].status, 'ดำเนินการเสร็จสิ้น');
  assert.equal(state.workOrders[0].logs.length, 4);
});

test('attendance check-in and check-out prevent duplicates and compute OT accurately', () => {
  const initial = createInitialStaffDemoState();

  // emp-01 is already ON_DUTY in initial seed -> duplicate check-in should fail
  const dup = checkInStaff(initial, 'emp-01', '08:00');
  assert.ok(dup.error);

  // emp-03 is not ON_DUTY -> check-in then check-out with 2h OT
  const checkedIn = checkInStaff(initial, 'emp-03', '13:00', 'เริ่มกะบ่าย');
  assert.equal(checkedIn.error, undefined);
  const activeLog = checkedIn.state.attendanceLogs[0];
  assert.equal(activeLog.status, 'ON_DUTY');

  const checkedOut = checkOutStaff(checkedIn.state, activeLog.id, '00:00', 'อยู่ทำ OT ตรวจสอบตู้ไฟ');
  assert.equal(checkedOut.error, undefined);
  const completedLog = checkedOut.state.attendanceLogs.find((l) => l.id === activeLog.id);
  assert.equal(completedLog?.status, 'COMPLETED');
  assert.equal(completedLog?.regularHours, 8);
  assert.equal(completedLog?.otHours, 2);
});

test('spare parts issue/receive updates stock, enforces stock limits, and computes dashboard KPIs', () => {
  const initial = createInitialStaffDemoState();

  // Over-issue rejected
  const tooMuch = recordPartTransaction(initial, {
    partCode: 'SP-PL-019',
    type: 'ISSUE',
    quantity: 99,
    actorName: 'ช่างสมชาย ใจดี',
  });
  assert.ok(tooMuch.error);

  // Valid issue triggers alert and lowers stock
  const issued = recordPartTransaction(initial, {
    partCode: 'SP-EL-205',
    type: 'ISSUE',
    quantity: 1,
    actorName: 'ช่างกิตติ พงษ์พัฒน์',
    workOrderId: 'WO-2569-106',
  });
  assert.equal(issued.error, undefined);
  const batteryAfterIssue = issued.state.spareParts.find((p) => p.code === 'SP-EL-205');
  assert.equal(batteryAfterIssue?.stock, 1);

  // Receive restores stock above minStock
  const received = recordPartTransaction(issued.state, {
    partCode: 'SP-EL-205',
    type: 'RECEIVE',
    quantity: 10,
    actorName: 'ช่างสมชาย ใจดี',
  });
  assert.equal(received.error, undefined);
  const batteryAfterReceive = received.state.spareParts.find((p) => p.code === 'SP-EL-205');
  assert.equal(batteryAfterReceive?.stock, 11);

  const metricsBefore = computeStaffDemoMetrics(initial);
  const metricsAfter = computeStaffDemoMetrics(received.state);
  assert.equal(metricsAfter.lowStockPartsCount, metricsBefore.lowStockPartsCount - 1);
});

test('loadStaffDemoState auto-seeds when empty and resetStaffDemoState restores clean seed data', () => {
  const storage = createMemoryStorage();
  const loaded = loadStaffDemoState(storage);
  assert.ok(storage.store.has(STAFF_DEMO_STORAGE_KEY));
  assert.equal(loaded.workOrders.length, 6);

  const mutated = createWorkOrder(loaded, {
    title: 'ใบงานทดสอบชั่วคราว',
    location: 'ชั้น 2',
    system: 'ระบบไฟฟ้า',
    priority: 'ปกติ',
    assigneeId: 'emp-03',
    reportedBy: 'ทดสอบ',
  });
  storage.setItem(STAFF_DEMO_STORAGE_KEY, JSON.stringify(mutated));
  assert.equal(loadStaffDemoState(storage).workOrders.length, 7);

  const restored = resetStaffDemoState(storage);
  assert.equal(restored.workOrders.length, 6);
  assert.equal(loadStaffDemoState(storage).workOrders.length, 6);
});

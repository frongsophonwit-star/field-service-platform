import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES,
  evaluateSmartLotoCloseGate,
  evaluateSmartLotoStartGate,
  matchMandatoryLotoEquipment,
  type SmartLotoRecord,
} from '@field-service/contracts/technician-os-phase52';
import {
  buildMinimalLotoRecord,
  buildRepairSubmitNotification,
  canConfigureMandatoryLotoPolicy,
  generateWorkOrderCode,
  getJobMandatoryLotoMatch,
  mapLegacyStatusToStage,
  mapStageToLegacyStatus,
  resolveNotificationRelatedTicket,
  validateWorkOrderStageTransition,
  WORK_ORDER_STAGES,
  WORK_ORDER_SUB_STATUSES,
} from './workOrderWorkflow';
import type { RepairTicket } from '../types';
import {
  PostgresCoreAdapter,
  SheetsCoreAdapter,
  type KeyValueStorage,
} from '../services/coreDataAdapter';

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

test('5-stage workflow maps cleanly to and from legacy 3 Thai statuses', () => {
  assert.equal(WORK_ORDER_STAGES.length, 5);
  assert.equal(WORK_ORDER_SUB_STATUSES.length, 5);

  assert.equal(mapStageToLegacyStatus('OPEN'), 'รอดำเนินการ');
  assert.equal(mapStageToLegacyStatus('IN_PROGRESS'), 'กำลังดำเนินการ');
  assert.equal(mapStageToLegacyStatus('WAITING'), 'กำลังดำเนินการ');
  assert.equal(mapStageToLegacyStatus('DONE'), 'ดำเนินการเสร็จสิ้น');
  assert.equal(mapStageToLegacyStatus('CLOSED'), 'ดำเนินการเสร็จสิ้น');

  assert.equal(mapLegacyStatusToStage('รอดำเนินการ'), 'OPEN');
  assert.equal(mapLegacyStatusToStage('กำลังดำเนินการ'), 'IN_PROGRESS');
  assert.equal(mapLegacyStatusToStage('ดำเนินการเสร็จสิ้น'), 'DONE');
  assert.equal(mapLegacyStatusToStage('กำลังดำเนินการ', 'WAITING'), 'WAITING');
  assert.equal(mapLegacyStatusToStage('ดำเนินการเสร็จสิ้น', 'CLOSED'), 'CLOSED');
});

test('Mandatory LOTO Policy matches default critical equipment and blocks NOT_REQUIRED choice', () => {
  for (const eq of DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES) {
    assert.equal(matchMandatoryLotoEquipment(`ตรวจซ่อม ${eq}-01 ห้องเครื่อง`), eq);
  }
  assert.equal(matchMandatoryLotoEquipment('ซ่อมลูกบิดประตูห้องประชุมชั้น 2'), null);

  const jobMatch = getJobMandatoryLotoMatch({
    assetName: 'Chiller #2 ระบบปรับอากาศหลัก',
    issueGroup: 'ระบบปรับอากาศ',
  });
  assert.equal(jobMatch, 'Chiller');

  const blocked = evaluateSmartLotoStartGate(
    {
      decision: 'NOT_REQUIRED',
      nonLotoReasonCode: 'VISUAL_INSPECTION_ONLY',
      assessorName: 'ช่างสมชาย',
    },
    jobMatch
  );
  assert.equal(blocked.allowed, false);
  assert.match(blocked.reason || '', /MANDATORY_LOTO_POLICY/);
});

test('Smart LOTO Start Gate enforces PPE, Isolation, Live-Dead-Live Test, and Permit/Photo evidence', () => {
  const missingLdl = evaluateSmartLotoStartGate(
    {
      decision: 'REQUIRED',
      ppeChecked: true,
      isolatedAndLocked: true,
      liveDeadLiveVerified: false,
      permitNumber: 'LOTO-2026-01',
      assessorName: 'ช่างสมชาย',
    },
    'MDB'
  );
  assert.equal(missingLdl.allowed, false);
  assert.match(missingLdl.reason || '', /LIVE_DEAD_LIVE/);

  const missingEvidence = evaluateSmartLotoStartGate(
    {
      decision: 'REQUIRED',
      ppeChecked: true,
      isolatedAndLocked: true,
      liveDeadLiveVerified: true,
      permitNumber: '',
      assessorName: 'ช่างสมชาย',
    },
    'MDB'
  );
  assert.equal(missingEvidence.allowed, false);
  assert.match(missingEvidence.reason || '', /LOTO_EVIDENCE_REQUIRED/);

  const passedWithPermit = evaluateSmartLotoStartGate(
    {
      decision: 'REQUIRED',
      ppeChecked: true,
      isolatedAndLocked: true,
      liveDeadLiveVerified: true,
      permitNumber: 'LOTO-2026-01',
      assessorName: 'ช่างสมชาย',
    },
    'MDB'
  );
  assert.equal(passedWithPermit.allowed, true);

  const exemptAllowed = evaluateSmartLotoStartGate(
    {
      decision: 'NOT_REQUIRED',
      nonLotoReasonCode: 'NO_HAZARDOUS_ENERGY',
      assessorName: 'ช่างสมชาย',
    },
    null
  );
  assert.equal(exemptAllowed.allowed, true);
});

test('Smart LOTO Close Gate locks DONE/CLOSED until De-isolation and Re-energize are confirmed', () => {
  const lockedRecord: SmartLotoRecord = {
    jobId: 'WO-1001',
    assetId: 'MDB-01',
    startCheck: {
      decision: 'REQUIRED',
      ppeChecked: true,
      isolatedAndLocked: true,
      liveDeadLiveVerified: true,
      permitNumber: 'LOTO-001',
      assessorName: 'ช่างสมชาย',
      assessedAt: '2026-12-13T01:00:00.000Z',
      mandatoryPolicyMatched: 'MDB',
    },
    status: 'LOCKED_IN_PROGRESS',
    updatedAt: '2026-12-13T01:00:00.000Z',
    updatedBy: 'ช่างสมชาย',
  };

  const blockedClose = evaluateSmartLotoCloseGate(lockedRecord);
  assert.equal(blockedClose.allowed, false);
  assert.match(blockedClose.reason || '', /LOTO_DEISOLATION_LOCK/);

  const transitionBlocked = validateWorkOrderStageTransition({
    currentStage: 'IN_PROGRESS',
    targetStage: 'DONE',
    lotoRecord: lockedRecord,
    mandatoryPolicyMatched: 'MDB',
  });
  assert.equal(transitionBlocked.allowed, false);
  assert.equal(transitionBlocked.requiresDeisolationModal, true);

  const deisolatedRecord: SmartLotoRecord = {
    ...lockedRecord,
    status: 'DEISOLATED_CLOSED',
    deisolationCheck: {
      areaCleared: true,
      guardsRestored: true,
      locksAndTagsRemoved: true,
      reenergizedVerified: true,
      confirmedBy: 'ช่างสมชาย',
      confirmedAt: '2026-12-13T02:00:00.000Z',
    },
  };

  const transitionAllowed = validateWorkOrderStageTransition({
    currentStage: 'IN_PROGRESS',
    targetStage: 'CLOSED',
    lotoRecord: deisolatedRecord,
    mandatoryPolicyMatched: 'MDB',
  });
  assert.equal(transitionAllowed.allowed, true);
});

test('CoreDataAdapter routes LOTO policy, workflow overlays, and 12_safety_measurements_log safely', async () => {
  assert.equal(canConfigureMandatoryLotoPolicy('CHIEF_ENG'), true);
  assert.equal(canConfigureMandatoryLotoPolicy('MANAGER'), true);
  assert.equal(canConfigureMandatoryLotoPolicy('TECH'), false);

  const storage = new MockStorage();
  const adapter = new SheetsCoreAdapter({
    authToken: '',
    envMode: 'DEV',
    storage,
  });

  const initialPolicy = await adapter.getMandatoryLotoPolicy();
  assert.deepEqual(initialPolicy.equipmentTypes, [...DEFAULT_MANDATORY_LOTO_EQUIPMENT_TYPES]);

  // TECH must be rejected from updating policy
  await assert.rejects(
    () =>
      adapter.saveMandatoryLotoPolicy(['MDB', 'Boiler'], {
        id: 'EMP-01',
        name: 'ช่างทั่วไป',
        role: 'TECH',
      }),
    /RBAC_DENIED/
  );

  // CHIEF_ENG can update policy + neutralizes formula injection
  const updatedPolicy = await adapter.saveMandatoryLotoPolicy(
    ['MDB', 'Transformer', '=Chiller', 'Boiler'],
    { id: 'ENG-01', name: 'หัวหน้าช่าง', role: 'CHIEF_ENG' }
  );
  assert.ok(updatedPolicy.equipmentTypes.includes('Boiler'));
  assert.ok(updatedPolicy.equipmentTypes.includes("'=Chiller"));

  // Idempotent append to 12_safety_measurements_log
  const log1 = await adapter.appendSafetyMeasurementLog(
    {
      jobId: 'WO-9001',
      assetId: 'MDB-01',
      recordType: 'LOTO_START',
      payload: { permitNumber: 'LOTO-99', formulaAttempt: '=SUM(A1:A5)' },
      status: 'LOCKED_IN_PROGRESS',
      idempotencyKey: 'idem-loto-9001',
    },
    { id: 'EMP-02', name: 'ช่างบี', role: 'TECH' }
  );
  const log2 = await adapter.appendSafetyMeasurementLog(
    {
      jobId: 'WO-9001',
      assetId: 'MDB-01',
      recordType: 'LOTO_START',
      payload: { permitNumber: 'LOTO-99' },
      status: 'LOCKED_IN_PROGRESS',
      idempotencyKey: 'idem-loto-9001',
    },
    { id: 'EMP-02', name: 'ช่างบี', role: 'TECH' }
  );
  assert.equal(log1.id, log2.id);
  assert.match(log1.payload_json, /'=SUM\(A1:A5\)/);

  // Workflow overlay increments syncVersion
  const wf1 = await adapter.saveWorkOrderWorkflow(
    {
      jobId: 'WO-9001',
      workflowStage: 'IN_PROGRESS',
      building: 'อาคาร A',
      floor: 'ชั้น B1',
    },
    { id: 'EMP-02', name: 'ช่างบี', role: 'TECH' }
  );
  const wf2 = await adapter.saveWorkOrderWorkflow(
    {
      jobId: 'WO-9001',
      workflowStage: 'WAITING',
      subStatus: 'WAITING_PARTS',
      building: 'อาคาร A',
      floor: 'ชั้น B1',
    },
    { id: 'EMP-02', name: 'ช่างบี', role: 'TECH' }
  );
  assert.equal(wf1.syncVersion, 1);
  assert.equal(wf2.syncVersion, 2);

  // PostgresCoreAdapter keeps matching Stub/Contract
  const pgStub = new PostgresCoreAdapter({ authToken: '', envMode: 'DEV', liveMode: false });
  await assert.rejects(() => pgStub.getMandatoryLotoPolicy(), /Stub\/Placeholder/);
});

test('generateWorkOrderCode runs WO-N-YYMM-XXXX and WO-H-YYMM-XXXX sequences cleanly', () => {
  const fixedDate = new Date('2026-12-13T08:00:00Z');
  const firstNormal = generateWorkOrderCode('NORMAL', [], fixedDate);
  assert.equal(firstNormal, 'WO-N-2612-0001');

  const nextNormal = generateWorkOrderCode(
    'NORMAL',
    ['WO-N-2612-0001', 'WO-N-2612-0004', 'WO-H-2612-0009'],
    fixedDate
  );
  assert.equal(nextNormal, 'WO-N-2612-0005');

  const nextHigh = generateWorkOrderCode(
    'HIGH',
    ['WO-N-2612-0001', 'WO-H-2612-0002'],
    fixedDate
  );
  assert.equal(nextHigh, 'WO-H-2612-0003');
});

test('buildMinimalLotoRecord supports zero-friction NORMAL jobs and LOCKED/UNLOCKED HIGH risk jobs', () => {
  const normalRec = buildMinimalLotoRecord({
    riskLevel: 'NORMAL',
    assessorName: 'ช่างสมชาย',
    nowIso: '2026-12-13T09:00:00.000Z',
  });
  assert.equal(normalRec.status, 'EXEMPT_APPROVED');
  assert.equal(normalRec.startCheck.decision, 'NOT_REQUIRED');
  assert.equal(normalRec.startCheck.assessorName, 'ช่างสมชาย');

  const lockedRec = buildMinimalLotoRecord({
    riskLevel: 'HIGH',
    wpRef: 'WP-2026-088',
    padlockCode: 'PAD-09',
    lockStatus: 'LOCKED',
    assessorName: 'ช่างสมชาย',
    nowIso: '2026-12-13T09:05:00.000Z',
  });
  assert.equal(lockedRec.status, 'LOCKED_IN_PROGRESS');
  assert.equal(lockedRec.startCheck.decision, 'REQUIRED');
  assert.match(lockedRec.startCheck.permitNumber || '', /WP-2026-088/);
  assert.match(lockedRec.startCheck.permitNumber || '', /PAD-09/);
  assert.equal(lockedRec.deisolationCheck, undefined);

  const unlockedRec = buildMinimalLotoRecord({
    riskLevel: 'HIGH',
    wpRef: 'WP-2026-088',
    padlockCode: 'PAD-09',
    lockStatus: 'UNLOCKED',
    assessorName: 'ช่างสมชาย',
    nowIso: '2026-12-13T10:00:00.000Z',
  });
  assert.equal(unlockedRec.status, 'DEISOLATED_CLOSED');
  assert.equal(unlockedRec.deisolationCheck?.confirmedBy, 'ช่างสมชาย');
});

test('buildRepairSubmitNotification attaches full relatedTicket and LOTO metadata with state fallback', () => {
  const lotoRecord = buildMinimalLotoRecord({
    jobId: 'WO-H-2612-0001',
    riskLevel: 'HIGH',
    wpRef: 'WP-2026-999',
    padlockCode: 'LOTO-PAD-07',
    lockStatus: 'LOCKED',
    assessorName: 'แม่บ้านสมหญิง',
    nowIso: '2026-12-13T11:00:00.000Z',
  });

  const lotoTicket: RepairTicket = {
    id: 'OFF-1234',
    workOrderCode: 'WO-H-2612-0001',
    riskLevel: 'HIGH',
    lotoWpRef: 'WP-2026-999',
    lotoPadlockCode: 'LOTO-PAD-07',
    lotoLockStatus: 'LOCKED',
    lotoRecord,
    timestamp: '13/12/2569 11:00',
    description: 'ตู้ MDB-01 มีกลิ่นไหม้และเบรกเกอร์ทริป',
    imageUrls: ['https://example.com/mdb-photo-1.jpg'],
    name: 'แม่บ้านสมหญิง',
    department: 'ห้องไฟฟ้าชั้น B1',
    branch: 'อาคาร A',
    issueGroup: 'ระบบไฟฟ้า',
    status: 'รอดำเนินการ',
    technician: '',
    note: '',
    completedAt: '',
    history: [],
    updatedAt: '2026-12-13T11:00:00.000Z',
  };

  const noti = buildRepairSubmitNotification(lotoTicket, '2026-12-13T11:00:05.000Z');
  assert.equal(noti.isLoto, true);
  assert.equal(noti.workOrderCode, 'WO-H-2612-0001');
  assert.equal(noti.lotoWpRef, 'WP-2026-999');
  assert.equal(noti.lotoPadlockCode, 'LOTO-PAD-07');
  assert.equal(noti.lotoLockStatus, 'LOCKED');
  assert.equal(noti.priority, 'urgent');
  assert.equal(noti.relatedTicket?.workOrderCode, 'WO-H-2612-0001');
  assert.equal(noti.relatedTicket?.lotoPadlockCode, 'LOTO-PAD-07');
  assert.deepEqual(noti.imageUrls, ['https://example.com/mdb-photo-1.jpg']);

  // Direct resolution when ticket is not yet in state
  const directResolved = resolveNotificationRelatedTicket(noti, []);
  assert.equal(directResolved?.id, 'OFF-1234');
  assert.equal(directResolved?.lotoWpRef, 'WP-2026-999');

  // Historical notification without embedded relatedTicket falls back to tickets state by workOrderCode
  const historicalNoti = {
    ...noti,
    ticketId: undefined,
    relatedTicket: undefined,
  };
  const fallbackResolved = resolveNotificationRelatedTicket(historicalNoti, [lotoTicket]);
  assert.equal(fallbackResolved?.id, 'OFF-1234');
  assert.equal(fallbackResolved?.lotoLockStatus, 'LOCKED');
});

test('SheetsCoreAdapter.claimRepairTicket enforces engineering RBAC and supports Static Host Local State Fallback', async () => {
  const storage = new MockStorage();
  const staticHostHtmlFetch = (async () =>
    new Response('<!doctype html><html><body>404 Not Found</body></html>', {
      status: 404,
      headers: { 'content-type': 'text/html' },
    })) as unknown as typeof fetch;

  const adapter = new SheetsCoreAdapter({
    authToken: 'live-token-xyz',
    envMode: 'DEV',
    storage,
    fetchImpl: staticHostHtmlFetch,
  });

  const sampleTicket: RepairTicket = {
    id: 'WO-H-2612-0002',
    workOrderCode: 'WO-H-2612-0002',
    riskLevel: 'HIGH',
    lotoWpRef: 'WP-002',
    lotoPadlockCode: 'PAD-02',
    lotoLockStatus: 'LOCKED',
    timestamp: '13/12/2569 12:00',
    description: 'ปั๊มน้ำหลักเสีย',
    imageUrls: [],
    name: 'รปภ.สมศักดิ์',
    department: 'ห้องปั๊มน้ำชั้น B1',
    issueGroup: 'ระบบประปา',
    status: 'รอดำเนินการ',
    technician: '',
    note: '',
    completedAt: '',
    history: [],
    updatedAt: '2026-12-13T12:00:00.000Z',
  };

  // Non-engineering roles must be rejected
  await assert.rejects(
    () =>
      adapter.claimRepairTicket(
        {
          ticketId: sampleTicket.id,
          ticket: sampleTicket,
          actorUser: { id: 'HK-01', name: 'แม่บ้านสมหญิง', orgRole: 'HOUSEKEEPING', department: 'แผนกแม่บ้าน (Housekeeping)' },
        },
        { id: 'HK-01', name: 'แม่บ้านสมหญิง', role: 'HOUSEKEEPING' }
      ),
    /ไม่มีสิทธิ์รับงาน/
  );

  // Authorized Deputy Chief Engineer succeeds via Local State Fallback on Static Host (404 HTML)
  const claimed = await adapter.claimRepairTicket(
    {
      ticketId: sampleTicket.id,
      ticket: sampleTicket,
      actorUser: { id: 'DEP-01', name: 'รองหัวหน้าช่างเอก', role: 'DEPUTY_CHIEF_ENG', department: 'แผนกช่างอาคาร (MEP)' },
    },
    { id: 'DEP-01', name: 'รองหัวหน้าช่างเอก', role: 'DEPUTY_CHIEF_ENG' }
  );
  assert.equal(claimed.mode, 'LOCAL_DEVICE_ONLY');
  assert.equal(claimed.ticket.status, 'กำลังดำเนินการ');
  assert.equal(claimed.ticket.technician, 'รองหัวหน้าช่างเอก');
  assert.equal(claimed.ticket.claimedByUserId, 'DEP-01');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateEngineeringMeasurement,
  evaluateHonestAssetHealth,
  validateEngineeringMeasurementSubmission,
} from '@field-service/contracts/technician-os-phase52';
import {
  computeAssetHealthFromRecords,
  ENGINEERING_MEASUREMENT_TEMPLATES,
  getTemplatesByGroup,
  MEASUREMENT_GROUPS,
} from './engineeringMeasurement';
import {
  PostgresCoreAdapter,
  SheetsCoreAdapter,
  type KeyValueStorage,
} from '../services/coreDataAdapter';
import type { PMSchedule, RepairTicket } from '../types';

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

test('Engineering measurement templates cover all 4 required discipline groups', () => {
  assert.equal(MEASUREMENT_GROUPS.length, 4);
  const groupIds = MEASUREMENT_GROUPS.map((g) => g.id);
  assert.deepEqual(groupIds, ['ELECTRICAL', 'HVAC', 'PLUMBING_PUMP', 'FIRE_PROTECTION']);

  for (const id of groupIds) {
    const tpls = getTemplatesByGroup(id);
    assert.ok(tpls.length >= 4, `Expected >= 4 templates for group ${id}`);
  }
  assert.ok(ENGINEERING_MEASUREMENT_TEMPLATES.length >= 19);
});

test('evaluateEngineeringMeasurement computes PASS, WARNING, FAIL, CRITICAL, and INSUFFICIENT_DATA accurately', () => {
  const voltageThreshold = {
    normalMin: 380,
    normalMax: 415,
    warningMin: 370,
    warningMax: 425,
    criticalMin: 360,
    criticalMax: 435,
  };

  assert.equal(evaluateEngineeringMeasurement(null, voltageThreshold), 'INSUFFICIENT_DATA');
  assert.equal(evaluateEngineeringMeasurement(Number.NaN, voltageThreshold), 'INSUFFICIENT_DATA');
  assert.equal(evaluateEngineeringMeasurement(400, voltageThreshold), 'PASS');
  assert.equal(evaluateEngineeringMeasurement(375, voltageThreshold), 'WARNING');
  assert.equal(evaluateEngineeringMeasurement(365, voltageThreshold), 'FAIL');
  assert.equal(evaluateEngineeringMeasurement(340, voltageThreshold), 'CRITICAL');
  assert.equal(evaluateEngineeringMeasurement(450, voltageThreshold), 'CRITICAL');
});

test('validateEngineeringMeasurementSubmission enforces preliminary root cause on FAIL and CRITICAL', () => {
  const threshold = { normalMin: 0, normalMax: 5, warningMin: 0, warningMax: 8, criticalMin: 0, criticalMax: 10 };

  const failWithoutCause = validateEngineeringMeasurementSubmission({
    assetId: 'MDB-01',
    parameterLabel: 'Grounding Resistance',
    measuredValue: 9.2,
    threshold,
    instrumentNameCode: 'KYORITSU-4105A',
    preliminaryRootCause: '',
  });
  assert.equal(failWithoutCause.ok, false);
  assert.equal(failWithoutCause.status, 'FAIL');
  assert.match(failWithoutCause.error || '', /FAIL_ALERT/);

  const critWithoutCause = validateEngineeringMeasurementSubmission({
    assetId: 'MDB-01',
    parameterLabel: 'Grounding Resistance',
    measuredValue: 18.5,
    threshold,
    instrumentNameCode: 'KYORITSU-4105A',
  });
  assert.equal(critWithoutCause.ok, false);
  assert.equal(critWithoutCause.status, 'CRITICAL');
  assert.match(critWithoutCause.error || '', /CRITICAL_ALERT/);

  const critWithCause = validateEngineeringMeasurementSubmission({
    assetId: 'MDB-01',
    parameterLabel: 'Grounding Resistance',
    measuredValue: 18.5,
    threshold,
    instrumentNameCode: 'KYORITSU-4105A',
    preliminaryRootCause: 'แท่งหลักดินเป็นสนิมและจุดต่อสายดินหลวม',
  });
  assert.equal(critWithCause.ok, true);
  assert.equal(critWithCause.status, 'CRITICAL');
});

test('Honest Asset Health returns INSUFFICIENT_DATA when data is missing (never fakes 100/100)', () => {
  const emptyHealth = evaluateHonestAssetHealth({
    assetId: 'CHILLER-NEW-01',
    measurements: [],
    failureCount90d: 0,
    openCriticalCount: 0,
    totalRepairHistoryCount: 0,
    pmCompletedCount: 0,
    pmScheduledCount: 0,
  });
  assert.equal(emptyHealth.status, 'INSUFFICIENT_DATA');
  assert.equal(emptyHealth.score, null);
  assert.equal(emptyHealth.dataCompletenessPct, 0);

  // Only INSUFFICIENT_DATA measurements must still return INSUFFICIENT_DATA
  const invalidOnly = evaluateHonestAssetHealth({
    assetId: 'CHILLER-NEW-01',
    measurements: [{ status: 'INSUFFICIENT_DATA', recordedAt: '2026-12-12T10:00:00.000Z' }],
    failureCount90d: 0,
    openCriticalCount: 0,
    totalRepairHistoryCount: 0,
    pmCompletedCount: 0,
    pmScheduledCount: 0,
  });
  assert.equal(invalidOnly.status, 'INSUFFICIENT_DATA');
  assert.equal(invalidOnly.score, null);

  // Real measurements + PM + repair history produce an honest numeric score
  const nowIso = '2026-12-13T00:00:00.000Z';
  const repairs: RepairTicket[] = [
    {
      id: 'WO-1',
      timestamp: nowIso,
      description: 'Pump bearing noise',
      imageUrls: [],
      assetId: 'PUMP-01',
      name: 'Customer',
      department: 'MEP',
      issueGroup: 'ระบบประปา',
      priority: 'ด่วน',
      status: 'กำลังดำเนินการ',
      technician: 'ช่างเอ',
      note: '',
      completedAt: '',
      history: [],
      updatedAt: nowIso,
    },
  ];
  const pmSchedules: PMSchedule[] = [
    {
      id: 'PM-1',
      title: 'Monthly Pump PM',
      assetId: 'PUMP-01',
      department: 'MEP',
      issueGroup: 'ระบบประปา',
      frequencyDays: 30,
      nextDueDate: '2026-12-20',
      lastCompletedAt: '2026-11-20',
      status: 'ACTIVE',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
  const healthy = computeAssetHealthFromRecords({
    assetId: 'PUMP-01',
    measurements: [
      {
        id: 'M-1',
        jobId: 'WO-1',
        assetId: 'PUMP-01',
        group: 'PLUMBING_PUMP',
        phase: 'AFTER_REPAIR',
        parameterKey: 'pump_vibration',
        parameterLabel: 'Vibration',
        measuredValue: 1.8,
        unit: 'mm/s',
        threshold: { normalMin: 0, normalMax: 2.8 },
        status: 'PASS',
        instrumentNameCode: 'VIB-01',
        testPoint: 'Bearing DE',
        recordedBy: 'ช่างเอ',
        recordedAt: nowIso,
      },
    ],
    repairs,
    pmSchedules,
    nowMs: Date.parse(nowIso),
  });
  assert.equal(healthy.dataCompletenessPct, 100);
  assert.equal(healthy.availableSignals, 3);
  assert.notEqual(healthy.score, null);
  assert.ok((healthy.score as number) >= 70 && (healthy.score as number) <= 95);
});

test('CoreDataAdapter routes Phase 2 measurements (Tab 12) and Asset Registry (Tab 11) cleanly', async () => {
  const storage = new MockStorage();
  const adapter = new SheetsCoreAdapter({
    authToken: '',
    envMode: 'DEV',
    storage,
  });
  const actor = { id: 'ENG-01', name: 'ช่างเอ', role: 'CHIEF_ENG' };

  // Must reject FAIL without root cause
  await assert.rejects(
    () =>
      adapter.recordEngineeringMeasurement(
        {
          jobId: 'WO-202',
          assetId: 'MDB-01',
          group: 'ELECTRICAL',
          phase: 'BEFORE_REPAIR',
          parameterKey: 'terminal_temp',
          parameterLabel: 'อุณหภูมิขั้วสายไฟ',
          measuredValue: 92,
          unit: 'C',
          threshold: { normalMin: 25, normalMax: 55, warningMax: 70, criticalMax: 85 },
          instrumentNameCode: 'FLIR-E5',
          testPoint: 'Main Busbar',
        },
        actor
      ),
    /CRITICAL_ALERT/
  );

  // Valid CRITICAL with root cause + formula neutralization + idempotency
  const saved = await adapter.recordEngineeringMeasurement(
    {
      jobId: 'WO-202',
      assetId: 'MDB-01',
      group: 'ELECTRICAL',
      phase: 'BEFORE_REPAIR',
      parameterKey: 'terminal_temp',
      parameterLabel: 'อุณหภูมิขั้วสายไฟ',
      measuredValue: 92,
      unit: 'C',
      threshold: { normalMin: 25, normalMax: 55, warningMax: 70, criticalMax: 85 },
      instrumentNameCode: 'FLIR-E5',
      testPoint: 'Main Busbar',
      preliminaryRootCause: '=ขั้วสายไฟหลวมเกิดความร้อนสะสม',
    },
    actor,
    'idem-meas-202'
  );
  assert.equal(saved.status, 'CRITICAL');
  assert.match(saved.preliminaryRootCause || '', /^'=/);

  const listRes = await adapter.listEngineeringMeasurements({ assetId: 'MDB-01' });
  assert.equal(listRes.entries.length, 1);
  assert.equal(listRes.entries[0].measuredValue, 92);

  // Asset Registry upsert (11_assets_registry) + Audit Log
  const healthSnapshot = evaluateHonestAssetHealth({
    assetId: 'MDB-01',
    measurements: listRes.entries,
    failureCount90d: 0,
    openCriticalCount: 0,
    totalRepairHistoryCount: 0,
    pmCompletedCount: 0,
    pmScheduledCount: 0,
  });
  const profile = await adapter.upsertAssetRegistryProfile(
    {
      assetId: 'MDB-01',
      code: 'MEP-MDB-01',
      name: 'Main Distribution Board 01',
      category: 'ระบบไฟฟ้า',
      department: 'แผนกช่างอาคาร (MEP)',
      criticality: 'CRITICAL',
      mandatoryLoto: true,
      healthSnapshot,
    },
    actor
  );
  assert.equal(profile.syncVersion, 1);
  assert.equal(profile.mandatoryLoto, true);

  const regList = await adapter.listAssetRegistry();
  assert.equal(regList.profiles['MDB-01']?.criticality, 'CRITICAL');

  // PostgresCoreAdapter keeps matching Stub/Contract
  const pgStub = new PostgresCoreAdapter({ authToken: '', envMode: 'DEV', liveMode: false });
  await assert.rejects(() => pgStub.listEngineeringMeasurements(), /Stub\/Placeholder/);
  await assert.rejects(() => pgStub.listAssetRegistry(), /Stub\/Placeholder/);
});

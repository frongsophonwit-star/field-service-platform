import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTechnicianOsEnvelope,
  canStartTechnicianWork,
  evaluateMeasurement,
  isCalibrationDue,
} from './technicianOsLogic';

test('measurement evaluation compares against normal range', () => {
  assert.equal(evaluateMeasurement(220, 210, 230), 'NORMAL');
  assert.equal(evaluateMeasurement(205, 210, 230), 'CRITICAL');
  assert.equal(evaluateMeasurement(Number.NaN, 210, 230), 'CRITICAL');
});

test('LOTO guard requires verified LOTO, PPE, and risk assessment', () => {
  const base = {
    requires_loto: true,
    loto_verified: true,
    ppe_items: [{ item: 'หมวกนิรภัย', checked: true }],
    risk_level: 'MEDIUM' as const,
  };
  assert.equal(canStartTechnicianWork(base), true);
  assert.equal(canStartTechnicianWork({ ...base, loto_verified: false }), false);
  assert.equal(
    canStartTechnicianWork({
      ...base,
      ppe_items: [{ item: 'หมวกนิรภัย', checked: false }],
    }),
    false
  );
  assert.equal(canStartTechnicianWork({ ...base, risk_level: 'LOW' }), false);
});

test('technician OS envelope always carries cross-cutting identifiers', () => {
  const envelope = buildTechnicianOsEnvelope({
    tenantId: 'tenant-1',
    assetId: 'asset-1',
    technicianId: 'tech-1',
    workOrderId: 'wo-1',
    recordType: 'DIAGNOSTIC',
    payload: { measured_value: 220 },
  });
  assert.deepEqual(
    {
      tenant_id: envelope.tenant_id,
      asset_id: envelope.asset_id,
      technician_id: envelope.technician_id,
      work_order_id: envelope.work_order_id,
      sync_version: envelope.sync_version,
    },
    {
      tenant_id: 'tenant-1',
      asset_id: 'asset-1',
      technician_id: 'tech-1',
      work_order_id: 'wo-1',
      sync_version: 1,
    }
  );
});

test('calibration due date is inclusive', () => {
  assert.equal(isCalibrationDue('2026-12-11', Date.parse('2026-12-11T00:00:00Z')), true);
  assert.equal(isCalibrationDue('2026-12-12', Date.parse('2026-12-11T00:00:00Z')), false);
});

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canStartWorkOrder,
  evaluateDiagnostic,
  calculateAssetHealth,
  validateServiceReportReady,
} from './technician-os-phase52.ts';

describe('Phase 5.2 Professional Technician OS', () => {
  test('blocks high-risk work order if LOTO is not verified', () => {
    const res = canStartWorkOrder({
      requires_loto: true,
      loto_verified: false,
      ppe_checked: true,
      risk_assessed: true,
    });
    assert.equal(res.allowed, false);
    assert.match(res.reason ?? '', /LOTO_BLOCK/);
  });

  test('evaluates diagnostic measurement with unit, instrument, and test point', () => {
    const status = evaluateDiagnostic({
      parameter_name: 'Pressure Switch',
      measured_value: 1.5,
      unit: 'Bar',
      instrument_used: 'Digital Gauge 0-10 Bar',
      test_point: 'Booster Pump #2 Outlet',
      normal_min: 3.0,
      normal_max: 4.5,
    });
    assert.equal(status, 'CRITICAL');
  });

  test('calculates asset lifecycle health score and validates service report', () => {
    assert.equal(calculateAssetHealth(10000, 20000, 1), 50);
    assert.equal(
      validateServiceReportReady({
        work_order_code: 'WO-5201',
        asset_code: 'PUMP-02',
        root_cause_summary: 'เปลี่ยน Mechanical Seal 25mm และตั้งสวิตช์แรงดันใหม่',
        parts_replaced: [{ sku: 'SEAL-25', name: 'Mechanical Seal 25mm', qty: 1, cost_thb: 850 }],
        customer_signature_data: 'SIGNED_BASE64_OK',
        closed_at: new Date().toISOString(),
      }),
      true
    );
  });
});

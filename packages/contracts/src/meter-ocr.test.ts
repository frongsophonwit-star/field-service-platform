import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeMeterDigits, evaluateMeterReading, buildMeterReadingCsv } from './meter-ocr.ts';

describe('Smart Utility Meter OCR Engine', () => {
  test('extracts clean numeric reading from noisy OCR text', () => {
    assert.equal(sanitizeMeterDigits('kWh 00458.2 A'), 458.2);
    assert.equal(sanitizeMeterDigits('m3: 1294'), 1294);
  });

  test('detects rollback errors and abnormal usage spikes', () => {
    const rollback = evaluateMeterReading(1500, 1420, 20);
    assert.equal(rollback.anomaly_status, 'ERROR_ROLLBACK');

    const spike = evaluateMeterReading(1500, 1620, 20);
    assert.equal(spike.anomaly_status, 'WARNING_SPIKE');
    assert.equal(spike.usage_units, 120);

    const normal = evaluateMeterReading(1500, 1518, 20);
    assert.equal(normal.anomaly_status, 'OK');
    assert.equal(normal.usage_units, 18);
  });

  test('generates UTF-8 BOM CSV ready for Google Sheets / Excel', () => {
    const csv = buildMeterReadingCsv([
      {
        idempotency_key: '2026-12-A401-WATER',
        tenant_id: '11111111-1111-4111-8111-111111111111',
        building_zone: 'Building A',
        room_no: '401',
        meter_type: 'WATER',
        billing_period: '2026-12',
        previous_reading: 120,
        current_reading: 132,
        usage_units: 12,
        ocr_raw_text: '00132',
        confidence_pct: 96,
        anomaly_status: 'OK',
        recorded_at: '2026-12-11T02:00:00.000Z',
      },
    ]);
    assert.ok(csv.includes('"401","WATER","120","132","12"'));
  });
});

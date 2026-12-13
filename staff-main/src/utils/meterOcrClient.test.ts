import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_METER_OCR_ENDPOINT,
  extractMeterDigitsOnly,
  extractOcrReadingFromPayload,
  resolveMeterOcrEndpoint,
  scanMeterImageWithOcr,
} from './meterOcrClient';

test('resolveMeterOcrEndpoint falls back to default Cloudflare Worker URL', () => {
  assert.equal(resolveMeterOcrEndpoint(), DEFAULT_METER_OCR_ENDPOINT);
  assert.equal(
    resolveMeterOcrEndpoint('https://custom-ocr.example.com'),
    'https://custom-ocr.example.com'
  );
});

test('extractOcrReadingFromPayload supports reading, value, text, and meterReading keys', () => {
  assert.deepEqual(extractOcrReadingFromPayload({ reading: '1,234.5' }), {
    rawReading: '1,234.5',
    numericReading: '1234.5',
  });
  assert.deepEqual(extractOcrReadingFromPayload({ value: 5678 }), {
    rawReading: '5678',
    numericReading: '5678',
  });
  assert.deepEqual(extractOcrReadingFromPayload({ text: 'kWh 00421.8' }), {
    rawReading: 'kWh 00421.8',
    numericReading: '00421.8',
  });
  assert.deepEqual(extractOcrReadingFromPayload({ meterReading: '908.25' }), {
    rawReading: '908.25',
    numericReading: '908.25',
  });
});

test('scanMeterImageWithOcr returns graceful fallback result when worker fails or network drops', async () => {
  const failingFetch = (async () => {
    throw new Error('Network offline');
  }) as unknown as typeof fetch;

  const res = await scanMeterImageWithOcr({
    imageBase64: 'data:image/jpeg;base64,AAA',
    fetchImpl: failingFetch,
  });
  assert.equal(res.ok, false);
  assert.equal(res.numericReading, '');
  assert.equal(res.endpoint, DEFAULT_METER_OCR_ENDPOINT);
});

test('extractMeterDigitsOnly keeps dial digits + max 1 decimal and strips serials, specs, and units', () => {
  assert.equal(extractMeterDigitsOnly('kWh 00458.2'), '00458.2');
  assert.equal(extractMeterDigitsOnly('๑๒,๓๔๕.๖ ลบ.ม.'), '12345.6');
  assert.equal(
    extractMeterDigitsOnly('220V 5(15)A 50Hz 1200 rev/kWh S/N: 202401009912 04128.5 kWh'),
    '04128.5'
  );
  // Rejects 10+ digit serial/barcode when no dial reading exists
  assert.equal(extractMeterDigitsOnly('S/N: 987654321012'), '');
  assert.equal(extractMeterDigitsOnly('9876543210'), '');
  // Collapses multiple decimal points to at most 1 decimal point
  assert.equal(extractMeterDigitsOnly('123.4.5'), '123.45');
  assert.equal(extractMeterDigitsOnly('220V 50Hz Class 2'), '');
  assert.equal(extractMeterDigitsOnly(''), '');
});

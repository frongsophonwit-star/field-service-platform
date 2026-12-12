import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_METER_OCR_ENDPOINT,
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

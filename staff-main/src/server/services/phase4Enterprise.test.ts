import { describe, expect, test } from 'bun:test';
import { mapFaultCodesToSpareParts } from './sparePartsMapper';
import { evaluateTelemetryHealth } from './predictiveMaintenance';
import { buildETaxInvoicePayload } from '../modules/enterprise.routes';

describe('Phase 4.3 & 4.4 Enterprise, B2B2C Parts & PdM', () => {
  test('จับคู่รหัส DTC P0351 กับคอยล์จุดระเบิดได้ถูกต้อง', () => {
    const parts = mapFaultCodesToSpareParts(['P0351', 'p0351']);
    expect(parts.length).toBe(1);
    expect(parts[0].sku).toBe('PART-IGN-COIL-2PIN');
  });

  test('แจ้งเตือนแรงดันแบตเตอรี่ต่ำกว่า 10.5V เป็นระดับ CRITICAL', () => {
    const alerts = evaluateTelemetryHealth([
      { metricName: 'Battery Voltage', value: 9.8, unit: 'V', recordedAt: new Date().toISOString() },
    ]);
    expect(alerts[0].severity).toBe('CRITICAL');
  });

  test('คำนวณยอดภาษีมูลค่าเพิ่ม 7% ในโครงสร้าง e-Tax Invoice ถูกต้อง', () => {
    const doc = buildETaxInvoicePayload({
      invoiceNo: 'INV-2026-001',
      buyerName: 'บริษัท ตัวอย่าง จำกัด',
      buyerTaxId: '0105560000001',
      subtotalThb: 10000,
      includeVat: true,
    });
    expect(doc.vatAmountThb).toBe(700);
    expect(doc.grandTotalThb).toBe(10700);
  });
});

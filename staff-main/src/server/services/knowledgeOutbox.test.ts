import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  enqueuePdpaSafeKnowledge,
  promoteVerifiedKnowledge,
  searchStandardKnowledge,
  stripPersonalIdentifiers,
} from './knowledgeOutbox';

describe('Phase 4.1B PDPA Knowledge Outbox', () => {
  test('ลบเบอร์โทร ทะเบียนรถ และอีเมลออกจากบันทึกช่างอัตโนมัติ', () => {
    const raw = 'ลูกค้าโทร 080-384-8064 รถทะเบียน 5ขก 4821 อีเมล test@example.com เปลี่ยนคอยล์จุดระเบิดหาย';
    const cleaned = stripPersonalIdentifiers(raw);
    assert.ok(!cleaned.includes('080-384-8064'));
    assert.ok(!cleaned.includes('5ขก 4821'));
    assert.ok(!cleaned.includes('test@example.com'));
    assert.ok(cleaned.includes('เปลี่ยนคอยล์จุดระเบิดหาย'));
  });

  test('บันทึกความรู้ลง Outbox ได้ถูกต้อง', () => {
    const saved = enqueuePdpaSafeKnowledge({
      industryPack: 'AUTO_OBD2',
      equipmentCategory: 'ECU_IGNITION',
      symptomOrDtc: 'P0351 Ignition Coil A Primary/Secondary Circuit',
      measuredValues: { battery_v: 13.8, coil_ohm: 0.8 },
      partsReplaced: ['คอยล์หัวเทียน 2 พิน'],
      fixSummary: 'วัดค่าขดลวดขาด เปลี่ยนคอยล์ใหม่แล้วลบโค้ดหายปกติ',
      aiFeedbackScore: 1,
    });
    assert.ok(saved.id.startsWith('know-'));
    assert.ok(saved.symptomOrDtc.includes('P0351'));
  });

  test('promote เฉพาะรายการ PDPA Safe ที่ช่างยืนยัน และปฏิเสธค่าฟิสิกส์ผิดปกติ', () => {
    enqueuePdpaSafeKnowledge({
      industryPack: 'AUTO_OBD2',
      equipmentCategory: 'ECU_IGNITION',
      symptomOrDtc: 'P0351',
      measuredValues: { battery_v: 13.8, coil_ohm: 0.9 },
      partsReplaced: ['ignition coil'],
      fixSummary: 'วัดความต้านทานและเปลี่ยนคอยล์',
      aiFeedbackScore: 1,
    });
    enqueuePdpaSafeKnowledge({
      industryPack: 'AUTO_OBD2',
      equipmentCategory: 'ECU_IGNITION',
      symptomOrDtc: 'P0351 poison',
      measuredValues: { battery_v: 999 },
      partsReplaced: ['unknown'],
      fixSummary: 'ข้อมูลผิดช่วงค่ากายภาพ',
      aiFeedbackScore: 1,
    });
    const promoted = promoteVerifiedKnowledge();
    assert.ok(promoted.promoted > 0);
    assert.ok(promoted.rejected_poisoned > 0);
    const matches = searchStandardKnowledge({
      tenant_id: '',
      branch: 'AUTO_OBD2',
      query: 'P0351',
      measured_values_json: { battery_v: 13.8 },
    });
    assert.ok((matches[0]?.confidence_score ?? -1) >= 0);
    assert.ok((matches[0]?.recommended_parts.length ?? 0) > 0);
  });
});

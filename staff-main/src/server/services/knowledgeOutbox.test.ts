import { describe, expect, test } from 'bun:test';
import { enqueuePdpaSafeKnowledge, stripPersonalIdentifiers } from './knowledgeOutbox';

describe('Phase 4.1B PDPA Knowledge Outbox', () => {
  test('ลบเบอร์โทร ทะเบียนรถ และอีเมลออกจากบันทึกช่างอัตโนมัติ', () => {
    const raw = 'ลูกค้าโทร 080-384-8064 รถทะเบียน 5ขก 4821 อีเมล test@example.com เปลี่ยนคอยล์จุดระเบิดหาย';
    const cleaned = stripPersonalIdentifiers(raw);
    expect(cleaned).not.toContain('080-384-8064');
    expect(cleaned).not.toContain('5ขก 4821');
    expect(cleaned).not.toContain('test@example.com');
    expect(cleaned).toContain('เปลี่ยนคอยล์จุดระเบิดหาย');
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
    expect(saved.id.startsWith('know-')).toBe(true);
    expect(saved.symptomOrDtc).toContain('P0351');
  });
});

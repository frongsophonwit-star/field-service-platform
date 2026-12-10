export interface SparePartRecommendation {
  sku: string;
  partName: string;
  category: 'AUTO_OBD2' | 'BUILDING_MEP' | 'ELECTRONICS_REPAIR';
  estimatedPriceThb: number;
  urgency: 'HIGH' | 'MEDIUM' | 'LOW';
}

const FAULT_TO_PARTS_MAP: Record<string, SparePartRecommendation[]> = {
  P0351: [
    {
      sku: 'PART-IGN-COIL-2PIN',
      partName: 'คอยล์จุดระเบิดแรงดันสูง 2 พิน + สายหัวเทียน',
      category: 'AUTO_OBD2',
      estimatedPriceThb: 290,
      urgency: 'HIGH',
    },
  ],
  P0171: [
    {
      sku: 'PART-O2-SENSOR-STD',
      partName: 'เซนเซอร์ออกซิเจน (O2 Sensor) / ชุดล้างหัวฉีด',
      category: 'AUTO_OBD2',
      estimatedPriceThb: 650,
      urgency: 'MEDIUM',
    },
  ],
  AC_NO_POWER: [
    {
      sku: 'PART-CAP-105C-KIT',
      partName: 'ชุดคาปาซิเตอร์เกรดอุตสาหกรรม 105°C + ไอซีภาคจ่ายไฟ',
      category: 'ELECTRONICS_REPAIR',
      estimatedPriceThb: 180,
      urgency: 'HIGH',
    },
  ],
};

/**
 * แปลงรหัสโค้ด OBD2 หรืออาการเสียหน้างาน เป็นรายการอะไหล่แนะนำพร้อมราคาประเมิน
 */
export function mapFaultCodesToSpareParts(codes: string[]): SparePartRecommendation[] {
  const results: SparePartRecommendation[] = [];
  const seenSku = new Set<string>();

  for (const rawCode of codes) {
    const normalized = String(rawCode || '').trim().toUpperCase();
    const matches = FAULT_TO_PARTS_MAP[normalized] || [];
    for (const item of matches) {
      if (!seenSku.has(item.sku)) {
        seenSku.add(item.sku);
        results.push(item);
      }
    }
  }
  return results;
}

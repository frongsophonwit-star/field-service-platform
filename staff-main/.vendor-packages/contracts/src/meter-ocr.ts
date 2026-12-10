export type UtilityMeterType = 'WATER' | 'ELECTRIC';

export interface MeterReadingRecord {
  idempotency_key: string;
  tenant_id: string;
  building_zone: string;
  room_no: string;
  meter_type: UtilityMeterType;
  billing_period: string; // e.g. "2026-12"
  previous_reading: number;
  current_reading: number;
  usage_units: number;
  ocr_raw_text: string;
  confidence_pct: number;
  anomaly_status: 'OK' | 'WARNING_SPIKE' | 'ERROR_ROLLBACK';
  anomaly_note?: string;
  recorded_at: string;
}

export function sanitizeMeterDigits(rawText: string, maxDigits = 6): number | null {
  const cleaned = rawText.replace(/[^0-9.]/g, '').trim();
  if (!cleaned) return null;
  const parts = cleaned.split('.');
  const integerPart = parts[0].slice(0, maxDigits);
  const decimalPart = parts[1] ? `.${parts[1].slice(0, 1)}` : '';
  const num = Number(`${integerPart}${decimalPart}`);
  return Number.isFinite(num) ? num : null;
}

export function evaluateMeterReading(
  previousReading: number,
  currentReading: number,
  avgMonthlyUsage = 30
): {
  usage_units: number;
  anomaly_status: 'OK' | 'WARNING_SPIKE' | 'ERROR_ROLLBACK';
  anomaly_note?: string;
} {
  if (currentReading < previousReading) {
    return {
      usage_units: 0,
      anomaly_status: 'ERROR_ROLLBACK',
      anomaly_note: 'เลขมิเตอร์ใหม่น้อยกว่าเดือนก่อน กรุณาตรวจเลขหน้าปัดอีกครั้ง',
    };
  }
  const usage = Number((currentReading - previousReading).toFixed(2));
  if (avgMonthlyUsage > 0 && usage > avgMonthlyUsage * 2.5) {
    return {
      usage_units: usage,
      anomaly_status: 'WARNING_SPIKE',
      anomaly_note: `หน่วยใช้ (${usage}) สูงกว่าค่าเฉลี่ยผิดปกติ อาจมีจุดรั่วซึมหรืออ่านเลขคลาดเคลื่อน`,
    };
  }
  return { usage_units: usage, anomaly_status: 'OK' };
}

export function buildMeterReadingCsv(records: MeterReadingRecord[]): string {
  const headers = [
    'Billing_Period',
    'Building_Zone',
    'Room_No',
    'Meter_Type',
    'Previous_Reading',
    'Current_Reading',
    'Usage_Units',
    'Status',
    'Recorded_At',
  ];
  const rows = records.map((r) => [
    r.billing_period,
    r.building_zone,
    r.room_no,
    r.meter_type,
    r.previous_reading,
    r.current_reading,
    r.usage_units,
    r.anomaly_status,
    r.recorded_at,
  ]);
  return '\uFEFF' + [headers, ...rows].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
}

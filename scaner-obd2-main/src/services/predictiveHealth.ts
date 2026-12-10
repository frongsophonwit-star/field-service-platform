import type { LiveSensorData } from '../types/diagnostic';

export type PredictiveSeverity = 'warning' | 'critical';

export interface PredictiveHealthAlert {
  id: string;
  severity: PredictiveSeverity;
  component: 'charging_system' | 'fuel_system' | 'cooling_system';
  title: string;
  evidence: string;
  confidence: number;
  offline_repair_guide: string[];
}

const OFFLINE_GUIDES: Record<PredictiveHealthAlert['component'], string[]> = {
  charging_system: [
    'วัดแรงดันแบตเตอรี่ขณะเครื่องติดที่ 13.5–14.8 V',
    'ตรวจสายกราวด์ ขั้วแบตเตอรี่ และแรงดันตกของวงจรชาร์จ',
    'ทดสอบไดชาร์จภายใต้โหลดก่อนเปลี่ยนชิ้นส่วน',
  ],
  fuel_system: [
    'ตรวจการรั่วของระบบดูดอากาศและแรงดันน้ำมัน',
    'วัดเซ็นเซอร์ O2/MAP และทำความสะอาดหัวฉีดตามคู่มือ',
    'ทดสอบ Fuel Trim ซ้ำภายใต้รอบเครื่องต่างกัน',
  ],
  cooling_system: [
    'ตรวจระดับและการไหลเวียนของน้ำหล่อเย็น',
    'ตรวจพัดลม เซ็นเซอร์อุณหภูมิ และเทอร์โมสตัต',
    'ทดสอบอุณหภูมิภายใต้โหลดก่อนเปลี่ยนชิ้นส่วน',
  ],
};

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
}

export function analyzePredictiveHealth(samples: LiveSensorData[]): PredictiveHealthAlert[] {
  if (samples.length < 3) return [];
  const alerts: PredictiveHealthAlert[] = [];
  const latest = samples[samples.length - 1];
  const recent = samples.slice(-12);

  const batteryValues = recent.map((sample) => sample.batteryV);
  const batteryAvg = average(batteryValues);
  const batteryTrend = batteryValues.length >= 6
    ? average(batteryValues.slice(-3)) - average(batteryValues.slice(0, 3))
    : 0;
  if (batteryAvg < 13.5 || batteryAvg > 14.8 || batteryTrend < -0.35) {
    alerts.push({
      id: 'charging-trend',
      severity: batteryAvg < 12.8 || batteryAvg > 15.2 ? 'critical' : 'warning',
      component: 'charging_system',
      title: 'แนวโน้มระบบชาร์จหรือแบตเตอรี่เสื่อม',
      evidence: `แรงดันเฉลี่ย ${batteryAvg.toFixed(2)} V, แนวโน้ม ${batteryTrend.toFixed(2)} V`,
      confidence: Math.min(96, 70 + Math.round(Math.abs(batteryTrend) * 20)),
      offline_repair_guide: OFFLINE_GUIDES.charging_system,
    });
  }

  const fuelTrim = latest.fuelTrimPercent;
  if (fuelTrim !== undefined && Math.abs(fuelTrim) > 15) {
    alerts.push({
      id: 'fuel-trim',
      severity: Math.abs(fuelTrim) > 25 ? 'critical' : 'warning',
      component: 'fuel_system',
      title: 'Fuel Trim เกินช่วงปกติ คาดการณ์ปัญหาการดูดอากาศหรือหัวฉีด',
      evidence: `Fuel Trim ล่าสุด ${fuelTrim.toFixed(1)}% (ช่วงปกติ ±15%)`,
      confidence: Math.min(98, 78 + Math.round(Math.abs(fuelTrim) - 15)),
      offline_repair_guide: OFFLINE_GUIDES.fuel_system,
    });
  }

  const tempValues = recent.map((sample) => sample.engineTempC);
  const tempAvg = average(tempValues);
  const tempTrend = tempValues.length >= 3
    ? average(tempValues.slice(-3)) - average(tempValues.slice(0, 3))
    : 0;
  if (tempAvg > 108 || tempTrend > 6) {
    alerts.push({
      id: 'cooling-trend',
      severity: tempAvg > 118 ? 'critical' : 'warning',
      component: 'cooling_system',
      title: 'แนวโน้มอุณหภูมิน้ำหล่อเย็นสูงผิดปกติ',
      evidence: `อุณหภูมิเฉลี่ย ${tempAvg.toFixed(1)} °C, แนวโน้ม +${tempTrend.toFixed(1)} °C`,
      confidence: Math.min(97, 76 + Math.round(tempTrend * 2)),
      offline_repair_guide: OFFLINE_GUIDES.cooling_system,
    });
  }
  return alerts;
}

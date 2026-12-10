export interface TelemetryMetricSample {
  metricName: string;
  value: number;
  unit: string;
  recordedAt: string;
}

export interface PredictiveAlert {
  metricName: string;
  severity: 'NORMAL' | 'WARNING' | 'CRITICAL';
  message: string;
  latestValue: number;
  unit: string;
}

/**
 * ประเมินสุขภาพอุปกรณ์จากค่าเซนเซอร์ OBD2 / มิเตอร์อาคาร เพื่อแจ้งเตือนซ่อมบำรุงล่วงหน้า
 */
export function evaluateTelemetryHealth(samples: TelemetryMetricSample[]): PredictiveAlert[] {
  return samples.map((s) => {
    const name = s.metricName.toLowerCase();

    if (name.includes('battery') && s.value > 0 && s.value < 11.8) {
      return {
        metricName: s.metricName,
        severity: s.value < 10.5 ? 'CRITICAL' : 'WARNING',
        message: 'แรงดันแบตเตอรี่ต่ำกว่าเกณฑ์มาตรฐาน ควรตรวจเช็กระบบชาร์จหรือเปลี่ยนแบตเตอรี่',
        latestValue: s.value,
        unit: s.unit || 'V',
      };
    }

    if (name.includes('coolant') && s.value >= 102) {
      return {
        metricName: s.metricName,
        severity: s.value >= 110 ? 'CRITICAL' : 'WARNING',
        message: 'อุณหภูมิน้ำหล่อเย็นสูงผิดปกติ ควรตรวจสอบพัดลมหม้อน้ำและวาล์วน้ำ',
        latestValue: s.value,
        unit: s.unit || '°C',
      };
    }

    return {
      metricName: s.metricName,
      severity: 'NORMAL',
      message: 'ค่าการทำงานอยู่ในเกณฑ์ปกติ',
      latestValue: s.value,
      unit: s.unit || '',
    };
  });
}

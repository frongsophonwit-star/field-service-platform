import {
  evaluateHonestAssetHealth,
  type AssetCriticality,
  type AssetHealthSnapshot,
  type AssetHealthStatus,
  type EngineeringMeasurementEntry,
  type EngineeringMeasurementTemplate,
  type MeasurementGroupId,
  type MeasurementSeverity,
} from '@field-service/contracts/technician-os-phase52';
import type { PMSchedule, RepairTicket } from '../types';

export interface MeasurementGroupMeta {
  id: MeasurementGroupId;
  labelTh: string;
  shortLabel: string;
  description: string;
}

export const MEASUREMENT_GROUPS: readonly MeasurementGroupMeta[] = [
  {
    id: 'ELECTRICAL',
    labelTh: 'ระบบไฟฟ้า (Electrical)',
    shortLabel: 'ไฟฟ้า',
    description: 'V, A, Ω, MΩ, Grounding, อุณหภูมิขั้วต่อ',
  },
  {
    id: 'HVAC',
    labelTh: 'ระบบปรับอากาศ (HVAC)',
    shortLabel: 'แอร์ / HVAC',
    description: 'Supply/Return Temp, แรงดันน้ำยา, กระแสคอมเพรสเซอร์',
  },
  {
    id: 'PLUMBING_PUMP',
    labelTh: 'ระบบประปาและปั๊มน้ำ (Plumbing & Pump)',
    shortLabel: 'ประปา / ปั๊ม',
    description: 'แรงดันน้ำ, กระแสมอเตอร์, การรั่วซึม, การสั่นสะเทือน',
  },
  {
    id: 'FIRE_PROTECTION',
    labelTh: 'ระบบป้องกันอัคคีภัย (Fire Protection)',
    shortLabel: 'ดับเพลิง',
    description: 'Fire Pump, แรงดันท่อระบบ, แบตเตอรี่, Fire Alarm Panel',
  },
] as const;

export const ENGINEERING_MEASUREMENT_TEMPLATES: readonly EngineeringMeasurementTemplate[] = [
  // 1. Electrical
  {
    id: 'elec-voltage-3p',
    group: 'ELECTRICAL',
    parameterKey: 'voltage_ll',
    parameterLabelTh: 'แรงดันไฟฟ้า 3 เฟส (Line-to-Line)',
    unit: 'V',
    defaultTestPoint: 'MDB Main Breaker (L1-L2 / L2-L3 / L3-L1)',
    defaultInstrument: 'Fluke 87V / Clamp Meter',
    threshold: { normalMin: 380, normalMax: 415, warningMin: 370, warningMax: 425, criticalMin: 360, criticalMax: 435 },
    helperNote: 'มาตรฐาน ±5% จาก 400V',
  },
  {
    id: 'elec-current-load',
    group: 'ELECTRICAL',
    parameterKey: 'load_current',
    parameterLabelTh: 'กระแสไฟฟ้าโหลด (Load Current)',
    unit: 'A',
    defaultTestPoint: 'Feeder Cable Phase L1/L2/L3',
    defaultInstrument: 'Clamp Meter AC',
    threshold: { normalMin: 0, normalMax: 80, warningMin: 0, warningMax: 95, criticalMin: 0, criticalMax: 105 },
    helperNote: 'ไม่ควรเกิน 80% ของพิกัดเบรกเกอร์',
  },
  {
    id: 'elec-winding-ohm',
    group: 'ELECTRICAL',
    parameterKey: 'winding_resistance',
    parameterLabelTh: 'ความต้านทานขดลวด / จุดต่อ (Resistance)',
    unit: 'Ohm',
    defaultTestPoint: 'Motor Terminal U-V / V-W / W-U',
    defaultInstrument: 'Digital Multimeter',
    threshold: { normalMin: 0.5, normalMax: 5.0, warningMin: 0.3, warningMax: 6.5, criticalMin: 0.1, criticalMax: 10.0 },
  },
  {
    id: 'elec-insulation-mohm',
    group: 'ELECTRICAL',
    parameterKey: 'insulation_resistance',
    parameterLabelTh: 'ค่าความเป็นฉนวน (Insulation Resistance)',
    unit: 'MOhm',
    defaultTestPoint: 'Winding to Earth (500V DC Test)',
    defaultInstrument: 'Insulation Tester (Megger)',
    threshold: { normalMin: 100, normalMax: 2000, warningMin: 20, warningMax: 2500, criticalMin: 1, criticalMax: 5000 },
    helperNote: 'ต่ำกว่า 1 MΩ ถือว่าวิกฤตห้ามจ่ายไฟ',
  },
  {
    id: 'elec-grounding-ohm',
    group: 'ELECTRICAL',
    parameterKey: 'grounding_resistance',
    parameterLabelTh: 'ความต้านทานระบบสายดิน (Grounding)',
    unit: 'Ohm',
    defaultTestPoint: 'Main Ground Bar / Ground Rod Pit',
    defaultInstrument: 'Earth Ground Tester',
    threshold: { normalMin: 0, normalMax: 5, warningMin: 0, warningMax: 8, criticalMin: 0, criticalMax: 10 },
    helperNote: 'มาตรฐาน วสท. ≤ 5 Ω',
  },
  {
    id: 'elec-terminal-temp',
    group: 'ELECTRICAL',
    parameterKey: 'terminal_temp',
    parameterLabelTh: 'อุณหภูมิขั้วสายไฟ / บัสบาร์',
    unit: 'C',
    defaultTestPoint: 'MDB Busbar / Breaker Lug',
    defaultInstrument: 'IR Thermometer / Thermal Camera',
    threshold: { normalMin: 25, normalMax: 55, warningMin: 20, warningMax: 70, criticalMin: 15, criticalMax: 85 },
  },

  // 2. HVAC
  {
    id: 'hvac-supply-temp',
    group: 'HVAC',
    parameterKey: 'supply_air_temp',
    parameterLabelTh: 'อุณหภูมิลมจ่าย (Supply Air Temp)',
    unit: 'C',
    defaultTestPoint: 'AHU / FCU Supply Diffuser',
    defaultInstrument: 'Digital Thermo-Hygrometer',
    threshold: { normalMin: 11, normalMax: 16, warningMin: 9, warningMax: 19, criticalMin: 7, criticalMax: 22 },
  },
  {
    id: 'hvac-return-temp',
    group: 'HVAC',
    parameterKey: 'return_air_temp',
    parameterLabelTh: 'อุณหภูมิลมกลับ (Return Air Temp)',
    unit: 'C',
    defaultTestPoint: 'AHU Return Grille',
    defaultInstrument: 'Digital Thermo-Hygrometer',
    threshold: { normalMin: 22, normalMax: 26, warningMin: 20, warningMax: 28, criticalMin: 18, criticalMax: 31 },
  },
  {
    id: 'hvac-suction-psi',
    group: 'HVAC',
    parameterKey: 'refrigerant_suction_psi',
    parameterLabelTh: 'แรงดันน้ำยาด้านดูด (Suction Pressure)',
    unit: 'PSI',
    defaultTestPoint: 'Compressor Suction Service Port',
    defaultInstrument: 'Manifold Gauge Set',
    threshold: { normalMin: 60, normalMax: 78, warningMin: 52, warningMax: 88, criticalMin: 45, criticalMax: 98 },
  },
  {
    id: 'hvac-discharge-psi',
    group: 'HVAC',
    parameterKey: 'refrigerant_discharge_psi',
    parameterLabelTh: 'แรงดันน้ำยาด้านอัด (Discharge Pressure)',
    unit: 'PSI',
    defaultTestPoint: 'Compressor Discharge Service Port',
    defaultInstrument: 'Manifold Gauge Set',
    threshold: { normalMin: 220, normalMax: 285, warningMin: 200, warningMax: 315, criticalMin: 180, criticalMax: 345 },
  },
  {
    id: 'hvac-comp-amp',
    group: 'HVAC',
    parameterKey: 'compressor_amp',
    parameterLabelTh: 'กระแสคอมเพรสเซอร์ (Compressor Amp)',
    unit: 'A',
    defaultTestPoint: 'Compressor Contactor Output',
    defaultInstrument: 'Clamp Meter AC',
    threshold: { normalMin: 8, normalMax: 22, warningMin: 6, warningMax: 26, criticalMin: 4, criticalMax: 30 },
  },

  // 3. Plumbing & Pump
  {
    id: 'pump-pressure-bar',
    group: 'PLUMBING_PUMP',
    parameterKey: 'pump_discharge_pressure',
    parameterLabelTh: 'แรงดันน้ำด้านจ่าย (Pump Pressure)',
    unit: 'Bar',
    defaultTestPoint: 'Booster Pump Discharge Header Gauge',
    defaultInstrument: 'Pressure Gauge (Liquid Filled)',
    threshold: { normalMin: 3.0, normalMax: 5.5, warningMin: 2.5, warningMax: 6.2, criticalMin: 2.0, criticalMax: 7.0 },
  },
  {
    id: 'pump-motor-amp',
    group: 'PLUMBING_PUMP',
    parameterKey: 'pump_motor_amp',
    parameterLabelTh: 'กระแสมอเตอร์ปั๊มน้ำ (Pump Amp)',
    unit: 'A',
    defaultTestPoint: 'Pump Control Panel Overload Output',
    defaultInstrument: 'Clamp Meter AC',
    threshold: { normalMin: 4, normalMax: 18, warningMin: 3, warningMax: 21, criticalMin: 1, criticalMax: 25 },
  },
  {
    id: 'pump-leak-state',
    group: 'PLUMBING_PUMP',
    parameterKey: 'pump_leak_status',
    parameterLabelTh: 'ระดับการรั่วซึมซีล/ข้อต่อ (0=ปกติ, 1=ซึม, 2=รั่วหนัก)',
    unit: 'State',
    defaultTestPoint: 'Mechanical Seal / Flange Joint',
    defaultInstrument: 'Visual Inspection Checklist',
    threshold: { normalMin: 0, normalMax: 0, warningMin: 0, warningMax: 1, criticalMin: 0, criticalMax: 1.5 },
    helperNote: 'กรอก 0 = ไม่รั่ว, 1 = รั่วซึมเล็กน้อย (WARNING), 2 = รั่วหนัก (CRITICAL)',
  },
  {
    id: 'pump-vibration',
    group: 'PLUMBING_PUMP',
    parameterKey: 'pump_vibration',
    parameterLabelTh: 'ความสั่นสะเทือนมอเตอร์/แบริ่ง (Vibration RMS)',
    unit: 'mm/s',
    defaultTestPoint: 'Pump Bearing Housing (DE/NDE)',
    defaultInstrument: 'Vibration Meter ISO-10816',
    threshold: { normalMin: 0, normalMax: 2.8, warningMin: 0, warningMax: 4.5, criticalMin: 0, criticalMax: 7.1 },
    helperNote: 'เกณฑ์ ISO 10816: > 7.1 mm/s วิกฤต',
  },

  // 4. Fire Protection
  {
    id: 'fire-pump-pressure',
    group: 'FIRE_PROTECTION',
    parameterKey: 'fire_pump_pressure',
    parameterLabelTh: 'แรงดันทดสอบ Fire Pump (Churn / Rated)',
    unit: 'PSI',
    defaultTestPoint: 'Fire Pump Discharge Gauge',
    defaultInstrument: 'Fire Pump Pressure Gauge',
    threshold: { normalMin: 100, normalMax: 145, warningMin: 90, warningMax: 155, criticalMin: 80, criticalMax: 170 },
  },
  {
    id: 'fire-system-pressure',
    group: 'FIRE_PROTECTION',
    parameterKey: 'fire_header_pressure',
    parameterLabelTh: 'แรงดันท่อเมนระบบดับเพลิง (System Pressure)',
    unit: 'Bar',
    defaultTestPoint: 'Main Sprinkler Riser Header',
    defaultInstrument: 'Riser Pressure Gauge',
    threshold: { normalMin: 6.5, normalMax: 9.0, warningMin: 5.8, warningMax: 10.0, criticalMin: 5.0, criticalMax: 11.0 },
  },
  {
    id: 'fire-pump-battery-v',
    group: 'FIRE_PROTECTION',
    parameterKey: 'fire_pump_battery',
    parameterLabelTh: 'แรงดันแบตเตอรี่เครื่องยนต์ Fire Pump',
    unit: 'V',
    defaultTestPoint: 'Diesel Fire Pump Battery Bank (24V)',
    defaultInstrument: 'Digital Multimeter',
    threshold: { normalMin: 24.5, normalMax: 28.0, warningMin: 23.5, warningMax: 28.8, criticalMin: 22.5, criticalMax: 29.5 },
  },
  {
    id: 'fire-panel-state',
    group: 'FIRE_PROTECTION',
    parameterKey: 'fire_alarm_panel_state',
    parameterLabelTh: 'สถานะตู้ Fire Alarm Panel (0=Normal, 1=Trouble, 2=Fault)',
    unit: 'State',
    defaultTestPoint: 'FACP Main Control Panel',
    defaultInstrument: 'FACP Status Display',
    threshold: { normalMin: 0, normalMax: 0, warningMin: 0, warningMax: 1, criticalMin: 0, criticalMax: 1.5 },
    helperNote: 'กรอก 0 = ปกติ, 1 = Trouble (WARNING), 2 = Fault/Offline (CRITICAL)',
  },
] as const;

export function getTemplatesByGroup(
  group: MeasurementGroupId
): EngineeringMeasurementTemplate[] {
  return ENGINEERING_MEASUREMENT_TEMPLATES.filter((t) => t.group === group);
}

export function getSeverityBadgeMeta(severity: MeasurementSeverity): {
  labelTh: string;
  badgeClass: string;
  dotColor: string;
} {
  switch (severity) {
    case 'PASS':
      return {
        labelTh: 'PASS (ผ่านเกณฑ์)',
        badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        dotColor: '#059669',
      };
    case 'WARNING':
      return {
        labelTh: 'WARNING (เฝ้าระวัง)',
        badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
        dotColor: '#D97706',
      };
    case 'FAIL':
      return {
        labelTh: 'FAIL (ไม่ผ่านเกณฑ์)',
        badgeClass: 'border-orange-300 bg-orange-50 text-orange-900',
        dotColor: '#EA580C',
      };
    case 'CRITICAL':
      return {
        labelTh: 'CRITICAL (วิกฤต)',
        badgeClass: 'border-rose-300 bg-rose-100 text-rose-900',
        dotColor: '#E11D48',
      };
    case 'INSUFFICIENT_DATA':
    default:
      return {
        labelTh: 'INSUFFICIENT_DATA (ข้อมูลไม่พอ)',
        badgeClass: 'border-slate-300 bg-slate-100 text-slate-700',
        dotColor: '#64748B',
      };
  }
}

export function getHealthStatusMeta(status: AssetHealthStatus): {
  labelTh: string;
  badgeClass: string;
  scoreClass: string;
} {
  switch (status) {
    case 'HEALTHY':
      return {
        labelTh: 'สุขภาพดี (HEALTHY)',
        badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        scoreClass: 'text-emerald-700',
      };
    case 'WATCH':
      return {
        labelTh: 'เฝ้าระวัง (WATCH)',
        badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
        scoreClass: 'text-amber-700',
      };
    case 'DEGRADED':
      return {
        labelTh: 'เริ่มเสื่อมสภาพ (DEGRADED)',
        badgeClass: 'border-orange-300 bg-orange-50 text-orange-900',
        scoreClass: 'text-orange-700',
      };
    case 'CRITICAL':
      return {
        labelTh: 'วิกฤต (CRITICAL)',
        badgeClass: 'border-rose-300 bg-rose-100 text-rose-900',
        scoreClass: 'text-rose-700',
      };
    case 'INSUFFICIENT_DATA':
    default:
      return {
        labelTh: 'INSUFFICIENT_DATA',
        badgeClass: 'border-slate-300 bg-slate-100 text-slate-700',
        scoreClass: 'text-slate-500',
      };
  }
}

export function getCriticalityMeta(criticality: AssetCriticality): {
  labelTh: string;
  badgeClass: string;
} {
  switch (criticality) {
    case 'CRITICAL':
      return { labelTh: 'วิกฤต (CRITICAL)', badgeClass: 'border-rose-300 bg-rose-50 text-rose-800' };
    case 'HIGH':
      return { labelTh: 'สูง (HIGH)', badgeClass: 'border-amber-300 bg-amber-50 text-amber-800' };
    case 'MEDIUM':
      return { labelTh: 'กลาง (MEDIUM)', badgeClass: 'border-blue-200 bg-blue-50 text-[#0B3D91]' };
    case 'LOW':
    default:
      return { labelTh: 'ต่ำ (LOW)', badgeClass: 'border-slate-200 bg-slate-50 text-slate-600' };
  }
}

/**
 * Aggregates real operational records (measurements, repairs, PM schedules) for a given asset
 * and delegates to evaluateHonestAssetHealth() so missing data always yields INSUFFICIENT_DATA.
 */
export function computeAssetHealthFromRecords(params: {
  assetId: string;
  assetCode?: string;
  measurements: readonly EngineeringMeasurementEntry[];
  repairs?: readonly RepairTicket[];
  pmSchedules?: readonly PMSchedule[];
  nowMs?: number;
}): AssetHealthSnapshot {
  const nowMs = params.nowMs ?? Date.now();
  const cutoff90d = nowMs - 90 * 24 * 60 * 60 * 1000;
  const keys = new Set(
    [params.assetId, params.assetCode]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().toLowerCase())
  );

  const assetMeasurements = params.measurements.filter((m) =>
    keys.has((m.assetId || '').trim().toLowerCase())
  );

  const assetRepairs = (params.repairs || []).filter((r) =>
    keys.has((r.assetId || '').trim().toLowerCase())
  );

  const failureCount90d = assetRepairs.filter((r) => {
    const ts = Date.parse(r.updatedAt || r.timestamp || '');
    return Number.isFinite(ts) ? ts >= cutoff90d : true;
  }).length;

  const openCriticalCount = assetRepairs.filter(
    (r) => r.status !== 'ดำเนินการเสร็จสิ้น' && (r.priority === 'ด่วนมาก' || r.priority === 'ด่วน')
  ).length;

  const assetPms = (params.pmSchedules || []).filter((pm) =>
    keys.has((pm.assetId || '').trim().toLowerCase())
  );
  const pmScheduledCount = assetPms.length;
  const pmCompletedCount = assetPms.filter((pm) => Boolean(pm.lastCompletedAt)).length;
  const todayStr = new Date(nowMs).toISOString().slice(0, 10);
  const overduePmCount = assetPms.filter(
    (pm) => pm.status === 'ACTIVE' && Boolean(pm.nextDueDate) && pm.nextDueDate < todayStr
  ).length;

  return evaluateHonestAssetHealth({
    assetId: params.assetId,
    measurements: assetMeasurements,
    failureCount90d,
    openCriticalCount,
    totalRepairHistoryCount: assetRepairs.length,
    pmCompletedCount,
    pmScheduledCount,
    overduePmCount,
    computedAt: new Date(nowMs).toISOString(),
  });
}

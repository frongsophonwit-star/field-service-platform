import { Jf327BleDriver } from './jf327BleDriver';

export type VehicleType = 'CAR' | 'MOTO';
export type ObdSourceMode = 'LIVE_BLE' | 'MOCK_ECU';

export type AllowedObdToolName =
  | 'scan_dtc_and_freeze_frame'
  | 'read_live_pids'
  | 'check_battery_and_charging'
  | 'check_readiness_monitors'
  | 'request_clear_dtc';

export interface DecodedDtc {
  code: string;
  status: 'CONFIRMED' | 'PENDING';
  descriptionTh: string;
}

export interface LivePidReading {
  pid: string;
  key: string;
  labelTh: string;
  value: number;
  unit: string;
  status: 'NORMAL' | 'WARNING' | 'CRITICAL';
}

export interface ObdToolExecutionResult {
  tool: AllowedObdToolName;
  ok: boolean;
  sourceMode: ObdSourceMode;
  vehicleType: VehicleType;
  timestamp: string;
  requiresHumanConfirmation?: boolean;
  safetyBlockedReason?: string;
  data: Record<string, unknown>;
}

const COMMON_DTC_TH: Record<string, string> = {
  P0107: 'แรงดันเซนเซอร์ MAP ต่ำกว่าเกณฑ์ (เช็กสายไฟ 5V/กราวด์/ท่อแวคคั่ม)',
  P0118: 'เซนเซอร์อุณหภูมิน้ำหล่อเย็น (ECT) สัญญาณสูงผิดปกติ/สายขาด',
  P0122: 'เซนเซอร์มุมเปิดลิ้นเร่ง (TPS) แรงดันต่ำกว่าเกณฑ์',
  P0131: 'เซนเซอร์ออกซิเจน (O2 Sensor) แรงดันต่ำ ส่วนผสมบาง',
  P0171: 'ส่วนผสมอากาศ-น้ำมันบางเกินไป (เช็กรั่วไอดี, ปั๊มติ๊ก, หัวฉีด, MAF)',
  P0172: 'ส่วนผสมอากาศ-น้ำมันหนาเกินไป (เช็กกรองอากาศ, หัวฉีดรั่ว, O2)',
  P0300: 'เครื่องยนต์จุดระเบิดผิดพลาดหลายสูบ (Random Misfire)',
  P0301: 'สูบที่ 1 จุดระเบิดผิดพลาด (เช็กหัวเทียน, คอยล์, หัวฉีดสูบ 1)',
  P0351: 'วงจรคอยล์จุดระเบิดชุด A ผิดปกติ',
  P0420: 'ประสิทธิภาพแคตตาไลติกคอนเวอร์เตอร์ต่ำกว่าเกณฑ์',
  P0505: 'ระบบควบคุมรอบเดินเบาผิดปกติ (เช็กลิ้นปีกผีเสื้อ/มอเตอร์เดินเบา)',
  P0562: 'แรงดันไฟระบบต่ำกว่าเกณฑ์ (เช็กแบตเตอรี่/ไดชาร์จ/แผ่นชาร์จ)',
};

export const SUPPORTED_LIVE_PIDS = [
  { pid: '010C', key: 'rpm', labelTh: 'รอบเครื่องยนต์', unit: 'RPM' },
  { pid: '010D', key: 'speed', labelTh: 'ความเร็วรถ', unit: 'km/h' },
  { pid: '0105', key: 'coolant_temp', labelTh: 'อุณหภูมิน้ำหล่อเย็น', unit: '°C' },
  { pid: '010F', key: 'intake_temp', labelTh: 'อุณหภูมิอากาศไอดี', unit: '°C' },
  { pid: '0111', key: 'throttle_pos', labelTh: 'ตำแหน่งลิ้นเร่ง (TPS)', unit: '%' },
  { pid: '010B', key: 'map_kpa', labelTh: 'แรงดันท่อร่วมไอดี (MAP)', unit: 'kPa' },
  { pid: '0104', key: 'engine_load', labelTh: 'โหลดเครื่องยนต์', unit: '%' },
  { pid: '0106', key: 'stft', labelTh: 'ชดเชยน้ำมันระยะสั้น (STFT)', unit: '%' },
  { pid: '0107', key: 'ltft', labelTh: 'ชดเชยน้ำมันระยะยาว (LTFT)', unit: '%' },
  { pid: '0142', key: 'ecu_voltage', labelTh: 'แรงดันไฟกล่อง ECU', unit: 'V' },
] as const;

function extractHexBytes(raw: string): string[] {
  const cleaned = raw.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  const bytes: string[] = [];
  for (let i = 0; i + 1 < cleaned.length; i += 2) {
    bytes.push(cleaned.slice(i, i + 2));
  }
  return bytes;
}

export function decodeDtcResponse(raw: string, status: 'CONFIRMED' | 'PENDING'): DecodedDtc[] {
  if (!raw || /NO DATA|UNABLE TO CONNECT|ERROR|\?/i.test(raw)) return [];
  const bytes = extractHexBytes(raw);
  const expectedHeader = status === 'CONFIRMED' ? '43' : '47';
  const startIdx = bytes.indexOf(expectedHeader);
  if (startIdx === -1) return [];

  const prefixes = ['P', 'C', 'B', 'U'];
  const results: DecodedDtc[] = [];
  const seen = new Set<string>();

  for (let i = startIdx + 1; i + 1 < bytes.length; i += 2) {
    const b1 = parseInt(bytes[i], 16);
    const b2 = parseInt(bytes[i + 1], 16);
    if (Number.isNaN(b1) || Number.isNaN(b2) || (b1 === 0 && b2 === 0)) continue;

    const firstChar = prefixes[(b1 & 0xc0) >> 6];
    const secondDigit = ((b1 & 0x30) >> 4).toString(16).toUpperCase();
    const thirdDigit = (b1 & 0x0f).toString(16).toUpperCase();
    const rest = b2.toString(16).toUpperCase().padStart(2, '0');
    const code = `${firstChar}${secondDigit}${thirdDigit}${rest}`;

    if (!seen.has(code)) {
      seen.add(code);
      results.push({
        code,
        status,
        descriptionTh: COMMON_DTC_TH[code] || 'รหัสเฉพาะรุ่น — แนะนำให้ AI วิเคราะห์ร่วมกับค่าเซนเซอร์สด',
      });
    }
  }
  return results;
}

export function parseStandardPid(pid: string, raw: string, vehicleType: VehicleType): LivePidReading | null {
  if (!raw || /NO DATA|UNABLE TO CONNECT|ERROR|\?/i.test(raw)) return null;
  const meta = SUPPORTED_LIVE_PIDS.find((item) => item.pid === pid.toUpperCase());
  if (!meta) return null;

  const bytes = extractHexBytes(raw);
  const modeResp = '41';
  const pidByte = pid.slice(2, 4).toUpperCase();

  let dataIndex = -1;
  for (let i = 0; i + 1 < bytes.length; i++) {
    if (bytes[i] === modeResp && bytes[i + 1] === pidByte) {
      dataIndex = i + 2;
      break;
    }
  }
  if (dataIndex === -1 || dataIndex >= bytes.length) return null;

  const A = parseInt(bytes[dataIndex], 16);
  const B = dataIndex + 1 < bytes.length ? parseInt(bytes[dataIndex + 1], 16) : 0;
  let value = 0;

  switch (meta.pid) {
    case '010C': value = Math.round(((A * 256) + B) / 4); break;
    case '010D': value = A; break;
    case '0105':
    case '010F': value = A - 40; break;
    case '0111':
    case '0104': value = Number(((A * 100) / 255).toFixed(1)); break;
    case '010B': value = A; break;
    case '0106':
    case '0107': value = Number((((A - 128) * 100) / 128).toFixed(1)); break;
    case '0142': value = Number((((A * 256) + B) / 1000).toFixed(2)); break;
    default: return null;
  }

  return {
    pid: meta.pid,
    key: meta.key,
    labelTh: meta.labelTh,
    value,
    unit: meta.unit,
    status: evaluatePidStatus(meta.key, value, vehicleType),
  };
}

function evaluatePidStatus(key: string, value: number, vehicleType: VehicleType): 'NORMAL' | 'WARNING' | 'CRITICAL' {
  if (key === 'coolant_temp') {
    if (value >= 108) return 'CRITICAL';
    if (value >= 100) return 'WARNING';
  }
  if (key === 'stft' || key === 'ltft') {
    if (Math.abs(value) >= 18) return 'CRITICAL';
    if (Math.abs(value) >= 10) return 'WARNING';
  }
  if (key === 'ecu_voltage') {
    if (value > 0 && value < 11.5) return 'CRITICAL';
    if (value > 15.0 || (value > 0 && value < 12.1)) return 'WARNING';
  }
  if (key === 'rpm' && value > 0) {
    const highIdle = vehicleType === 'MOTO' ? 2300 : 1200;
    const lowIdle = vehicleType === 'MOTO' ? 1100 : 550;
    if (value < lowIdle) return 'WARNING';
    if (value > highIdle && value < 3000) return 'NORMAL';
  }
  return 'NORMAL';
}

export class ObdToolExecutor {
  constructor(private readonly driver: Jf327BleDriver) {}

  public async runTool(
    tool: AllowedObdToolName,
    options: {
      sourceMode: ObdSourceMode;
      vehicleType: VehicleType;
      pidList?: string[];
    }
  ): Promise<ObdToolExecutionResult> {
    const timestamp = new Date().toISOString();
    const { sourceMode, vehicleType } = options;

    // กฎความปลอดภัยเหล็ก: ห้าม AI สั่งลบโค้ด Mode 04 เองเด็ดขาด
    if (tool === 'request_clear_dtc') {
      const speed = await this.readCurrentSpeed(sourceMode, vehicleType);
      return {
        tool,
        ok: true,
        sourceMode,
        vehicleType,
        timestamp,
        requiresHumanConfirmation: true,
        safetyBlockedReason:
          speed > 0
            ? `รถกำลังเคลื่อนที่ (${speed} km/h) ห้ามลบโค้ดขณะขับขี่ กรุณาจอดสนิทก่อน`
            : undefined,
        data: {
          currentSpeedKmh: speed,
          canProceedAfterHumanConfirm: speed === 0,
          messageTh: 'ระบบล็อกความปลอดภัย: กรุณากดปุ่มยืนยันสีแดงด้วยตนเองเพื่อลบโค้ดไฟเครื่อง (Mode 04)',
        },
      };
    }

    if (sourceMode === 'MOCK_ECU') {
      return this.runMockTool(tool, vehicleType, timestamp, options.pidList);
    }

    if (tool === 'scan_dtc_and_freeze_frame') {
      const confirmedRaw = await this.driver.sendCommandSafe('03', 5000);
      const pendingRaw = await this.driver.sendCommandSafe('07', 5000);
      const freezeRpm = await this.driver.sendCommandSafe('020C00', 3000);
      const freezeTemp = await this.driver.sendCommandSafe('020500', 3000);

      const confirmed = decodeDtcResponse(confirmedRaw, 'CONFIRMED');
      const pending = decodeDtcResponse(pendingRaw, 'PENDING');

      return {
        tool,
        ok: true,
        sourceMode,
        vehicleType,
        timestamp,
        data: {
          confirmedDtcs: confirmed,
          pendingDtcs: pending,
          totalDtcCount: confirmed.length + pending.length,
          freezeFrameRaw: { rpm: freezeRpm, coolantTemp: freezeTemp },
        },
      };
    }

    if (tool === 'read_live_pids') {
      const targets =
        options.pidList && options.pidList.length > 0
          ? options.pidList
          : ['010C', '010D', '0105', '0111', '010B', '0106', '0107'];

      const readings: LivePidReading[] = [];
      for (const pid of targets) {
        const raw = await this.driver.sendCommandSafe(pid, 3000);
        const parsed = parseStandardPid(pid, raw, vehicleType);
        if (parsed) readings.push(parsed);
      }

      return {
        tool,
        ok: true,
        sourceMode,
        vehicleType,
        timestamp,
        data: {
          readings,
          protocolEra: this.driver.getStatus().protocolEra,
        },
      };
    }

    if (tool === 'check_battery_and_charging') {
      const atrvRaw = await this.driver.sendCommandSafe('ATRV', 2500);
      const match = atrvRaw.match(/(\d+(?:\.\d+)?)\s*V/i);
      const voltage = match ? Number(match[1]) : null;
      const evaluation = this.evaluateBattery(voltage, vehicleType);

      return {
        tool,
        ok: voltage !== null,
        sourceMode,
        vehicleType,
        timestamp,
        data: {
          voltage,
          raw: atrvRaw,
          ...evaluation,
        },
      };
    }

    // check_readiness_monitors
    const raw0101 = await this.driver.sendCommandSafe('0101', 3500);
    const bytes = extractHexBytes(raw0101);
    const idx = bytes.findIndex((b, i) => b === '41' && bytes[i + 1] === '01');
    const aByte = idx !== -1 && idx + 2 < bytes.length ? parseInt(bytes[idx + 2], 16) : 0;
    const milOn = Boolean(aByte & 0x80);
    const dtcCount = aByte & 0x7f;

    return {
      tool,
      ok: idx !== -1,
      sourceMode,
      vehicleType,
      timestamp,
      data: {
        milLampOn: milOn,
        reportedDtcCount: dtcCount,
        raw: raw0101,
      },
    };
  }

  /**
   * ลบโค้ดจริง (Mode 04) เรียกได้เฉพาะจากปุ่มกดยืนยันของมนุษย์เท่านั้น
   */
  public async confirmClearDtcByHuman(
    sourceMode: ObdSourceMode,
    vehicleType: VehicleType
  ): Promise<{ ok: boolean; messageTh: string }> {
    const speed = await this.readCurrentSpeed(sourceMode, vehicleType);
    if (speed > 0) {
      return { ok: false, messageTh: `ปฏิเสธการลบโค้ด: ความเร็วรถปัจจุบัน ${speed} km/h (ต้องจอดสนิท 0 km/h)` };
    }
    if (sourceMode === 'MOCK_ECU') {
      return { ok: true, messageTh: 'จำลองการลบโค้ด Mode 04 สำเร็จ (โหมดทดสอบ)' };
    }
    const resp = await this.driver.sendCommand('04', 5000);
    const ok = /44|OK/i.test(resp);
    return {
      ok,
      messageTh: ok ? 'ลบโค้ดผิดปกติ (Mode 04) สำเร็จ กรุณาปิด-เปิดสวิตช์กุญแจแล้วสแกนซ้ำ' : `กล่อง ECU ตอบกลับ: ${resp || 'ไม่ตอบสนอง'}`,
    };
  }

  private async readCurrentSpeed(sourceMode: ObdSourceMode, vehicleType: VehicleType): Promise<number> {
    if (sourceMode === 'MOCK_ECU') return 0;
    const raw = await this.driver.sendCommandSafe('010D', 2000);
    const parsed = parseStandardPid('010D', raw, vehicleType);
    return parsed ? parsed.value : 0;
  }

  private evaluateBattery(voltage: number | null, vehicleType: VehicleType) {
    if (voltage === null) {
      return { health: 'UNKNOWN', summaryTh: 'อ่านค่าแรงดันไฟไม่สำเร็จ' };
    }
    if (voltage < 10.5) {
      return { health: 'CRITICAL', summaryTh: `แรงดันตกหนัก (${voltage}V) แบตเสื่อมหรือกำลังสตาร์ต` };
    }
    if (voltage < 12.1) {
      return { health: 'WARNING', summaryTh: `ไฟแบตอ่อน (${voltage}V) ควรชาร์จหรือเช็กค่า CCA` };
    }
    if (voltage >= 13.5 && voltage <= 14.8) {
      return {
        health: 'NORMAL',
        summaryTh:
          vehicleType === 'MOTO'
            ? `ระบบชาร์จปกติ (${voltage}V — มัดไฟและแผ่นชาร์จทำงานดี)`
            : `ระบบชาร์จปกติ (${voltage}V — ไดชาร์จทำงานดี)`,
      };
    }
    if (voltage > 14.9) {
      return {
        health: 'CRITICAL',
        summaryTh:
          vehicleType === 'MOTO'
            ? `ชาร์จเกินพิกัด (${voltage}V — ระวังแผ่นชาร์จเสีย แบตบวม)`
            : `ชาร์จเกินพิกัด (${voltage}V — ระวังเรกูเลเตอร์ไดชาร์จเสีย)`,
      };
    }
    return { health: 'NORMAL', summaryTh: `แรงดันขณะดับเครื่องปกติ (${voltage}V)` };
  }

  private runMockTool(
    tool: AllowedObdToolName,
    vehicleType: VehicleType,
    timestamp: string,
    pidList?: string[]
  ): ObdToolExecutionResult {
    if (tool === 'scan_dtc_and_freeze_frame') {
      const mockCodes: DecodedDtc[] =
        vehicleType === 'MOTO'
          ? [{ code: 'P0107', status: 'CONFIRMED', descriptionTh: COMMON_DTC_TH.P0107 }]
          : [{ code: 'P0171', status: 'CONFIRMED', descriptionTh: COMMON_DTC_TH.P0171 }];
      return {
        tool,
        ok: true,
        sourceMode: 'MOCK_ECU',
        vehicleType,
        timestamp,
        data: { confirmedDtcs: mockCodes, pendingDtcs: [], totalDtcCount: mockCodes.length },
      };
    }

    if (tool === 'check_battery_and_charging') {
      const voltage = 12.7;
      return {
        tool,
        ok: true,
        sourceMode: 'MOCK_ECU',
        vehicleType,
        timestamp,
        data: { voltage, ...this.evaluateBattery(voltage, vehicleType) },
      };
    }

    if (tool === 'check_readiness_monitors') {
      return {
        tool,
        ok: true,
        sourceMode: 'MOCK_ECU',
        vehicleType,
        timestamp,
        data: { milLampOn: true, reportedDtcCount: 1 },
      };
    }

    const base: LivePidReading[] =
      vehicleType === 'MOTO'
        ? [
            { pid: '010C', key: 'rpm', labelTh: 'รอบเครื่องยนต์', value: 1520, unit: 'RPM', status: 'NORMAL' },
            { pid: '010D', key: 'speed', labelTh: 'ความเร็วรถ', value: 0, unit: 'km/h', status: 'NORMAL' },
            { pid: '0105', key: 'coolant_temp', labelTh: 'อุณหภูมิน้ำหล่อเย็น', value: 84, unit: '°C', status: 'NORMAL' },
            { pid: '0111', key: 'throttle_pos', labelTh: 'ตำแหน่งลิ้นเร่ง (TPS)', value: 0.4, unit: '%', status: 'NORMAL' },
            { pid: '010B', key: 'map_kpa', labelTh: 'แรงดันท่อร่วมไอดี (MAP)', value: 32, unit: 'kPa', status: 'NORMAL' },
          ]
        : [
            { pid: '010C', key: 'rpm', labelTh: 'รอบเครื่องยนต์', value: 780, unit: 'RPM', status: 'NORMAL' },
            { pid: '010D', key: 'speed', labelTh: 'ความเร็วรถ', value: 0, unit: 'km/h', status: 'NORMAL' },
            { pid: '0105', key: 'coolant_temp', labelTh: 'อุณหภูมิน้ำหล่อเย็น', value: 89, unit: '°C', status: 'NORMAL' },
            { pid: '0106', key: 'stft', labelTh: 'ชดเชยน้ำมันระยะสั้น (STFT)', value: 12.5, unit: '%', status: 'WARNING' },
            { pid: '0107', key: 'ltft', labelTh: 'ชดเชยน้ำมันระยะยาว (LTFT)', value: 16.4, unit: '%', status: 'WARNING' },
          ];

    const filtered = pidList && pidList.length > 0 ? base.filter((b) => pidList.includes(b.pid)) : base;
    return {
      tool,
      ok: true,
      sourceMode: 'MOCK_ECU',
      vehicleType,
      timestamp,
      data: { readings: filtered.length > 0 ? filtered : base, protocolEra: 'STANDARD_CAN_2008_2027' },
    };
  }
}
import { findDtcByCode } from '../data/dtcDatabase';
import {
  AdapterHardwareInfo,
  AdapterTier,
  ConnectionMode,
  FreezeFrameData,
  LiveSensorData,
  MotorcycleModel,
  RawBusFrame,
  ScannedDtc
} from '../types/diagnostic';

// Ambient typings for Web Serial & Web Bluetooth APIs so TypeScript compiles cleanly everywhere
interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

interface BluetoothCharacteristicLike {
  uuid?: string;
  writeValue?(value: BufferSource): Promise<void>;
  writeValueWithResponse?(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
  startNotifications(): Promise<BluetoothCharacteristicLike>;
  stopNotifications?(): Promise<BluetoothCharacteristicLike>;
  addEventListener(type: string, listener: (event: { target: { value: DataView } }) => void): void;
  removeEventListener?(type: string, listener: (event: { target: { value: DataView } }) => void): void;
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
    notify?: boolean;
    indicate?: boolean;
  };
}

interface BluetoothServiceLike {
  uuid: string;
  getCharacteristics(): Promise<BluetoothCharacteristicLike[]>;
}

interface BluetoothDeviceLike {
  name?: string;
  addEventListener?(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
  gatt?: {
    connected: boolean;
    connect(): Promise<{
      getPrimaryServices(): Promise<BluetoothServiceLike[]>;
      getPrimaryService?(uuid: string): Promise<BluetoothServiceLike>;
    }>;
    disconnect(): void;
  };
}

type NavigatorWithHardware = Navigator & {
  serial?: {
    requestPort(): Promise<SerialPortLike>;
  };
  bluetooth?: {
    requestDevice(options: {
      acceptAllDevices?: boolean;
      filters?: Array<{ namePrefix?: string; services?: string[] }>;
      optionalServices?: string[];
    }): Promise<BluetoothDeviceLike>;
  };
};

// Comprehensive BLE GATT Service UUIDs covering:
// - JFIND JF327 Scanner BLE (BLE 4.0/5.0/5.1: FFF0, FFE0, ABF0, AE00, AE30, 18F0, FF10, FDE0)
// - Vgate iCar Pro / vLinker MC+ / FD+ (18F0, E7810A71)
// - OBDLink CX / MX+ BLE (E7810A71, 49535343)
// - Konnwei / Viecar / Nordic UART NUS / Microchip ISSC (6E400001, FEE0, FF00)
export const BLE_OBD_SERVICES = [
  '0000fff0-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000abf0-0000-1000-8000-00805f9b34fb',
  '0000ae00-0000-1000-8000-00805f9b34fb',
  '0000ae30-0000-1000-8000-00805f9b34fb',
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  '0000ff10-0000-1000-8000-00805f9b34fb',
  '0000fde0-0000-1000-8000-00805f9b34fb',
  '0000fee0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb'
];

// Broadcast name & service filters for quick-picking JFIND JF327 Scanner BLE & compatible OBD2 dongles
export const JFIND_OBD_BLE_FILTERS: Array<{ namePrefix?: string; services?: string[] }> = [
  { namePrefix: 'JFIND' },
  { namePrefix: 'JFind' },
  { namePrefix: 'jfind' },
  { namePrefix: 'JF327' },
  { namePrefix: 'JF-' },
  { namePrefix: 'JF_' },
  { namePrefix: 'OBD' },
  { namePrefix: 'ELM' },
  { namePrefix: 'V-LINK' },
  { namePrefix: 'VLINK' },
  { namePrefix: 'IOS-Vlink' },
  { namePrefix: 'Android-Vlink' },
  { namePrefix: 'Vgate' },
  { namePrefix: 'vLinker' },
  { namePrefix: 'OBDLink' },
  { namePrefix: 'KONNWEI' },
  { namePrefix: 'Viecar' },
  { namePrefix: 'BLE-OBD' },
  { services: ['0000fff0-0000-1000-8000-00805f9b34fb'] },
  { services: ['0000ffe0-0000-1000-8000-00805f9b34fb'] },
  { services: ['0000abf0-0000-1000-8000-00805f9b34fb'] },
  { services: ['000018f0-0000-1000-8000-00805f9b34fb'] },
  { services: ['0000ae00-0000-1000-8000-00805f9b34fb'] },
  { services: ['e7810a71-73ae-499d-8c15-faa9aef0c3f2'] }
];

// Known dedicated TX (write) / RX (notify) characteristic UUID pairs per BLE OBD2 service
// Prevents writing to a notify-only or shared read/notify characteristic on JFIND JF327 BLE chips
const KNOWN_TX_RX_PAIRS: Array<{ serviceMatch: string; writeMatch: string[]; notifyMatch: string[] }> = [
  {
    serviceMatch: '0000fff0',
    writeMatch: ['0000fff2', '0000fff1'],
    notifyMatch: ['0000fff1', '0000fff4']
  },
  {
    serviceMatch: '0000ffe0',
    writeMatch: ['0000ffe2', '0000ffe1'],
    notifyMatch: ['0000ffe1']
  },
  {
    serviceMatch: '0000abf0',
    writeMatch: ['0000abf1'],
    notifyMatch: ['0000abf2']
  },
  {
    serviceMatch: '0000ae00',
    writeMatch: ['0000ae01'],
    notifyMatch: ['0000ae02']
  },
  {
    serviceMatch: '0000ae30',
    writeMatch: ['0000ae01', '0000ae31'],
    notifyMatch: ['0000ae02', '0000ae32']
  },
  {
    serviceMatch: '000018f0',
    writeMatch: ['00002af1'],
    notifyMatch: ['00002af0']
  },
  {
    serviceMatch: '6e400001',
    writeMatch: ['6e400002'],
    notifyMatch: ['6e400003']
  },
  {
    serviceMatch: '49535343',
    writeMatch: ['49535343-8841'],
    notifyMatch: ['49535343-1e4d']
  }
];

function resolveBleCharacteristics(
  serviceUuid: string,
  chars: BluetoothCharacteristicLike[]
): { writeChar: BluetoothCharacteristicLike | null; notifyChar: BluetoothCharacteristicLike | null } {
  const svcLower = serviceUuid.toLowerCase();
  const canWrite = (c: BluetoothCharacteristicLike) =>
    Boolean(c.properties.writeWithoutResponse || c.properties.write);
  const canNotify = (c: BluetoothCharacteristicLike) =>
    Boolean(c.properties.notify || c.properties.indicate);

  const pairRule = KNOWN_TX_RX_PAIRS.find((r) => svcLower.includes(r.serviceMatch));
  if (pairRule) {
    let matchedWrite: BluetoothCharacteristicLike | null = null;
    for (const prefix of pairRule.writeMatch) {
      const hit = chars.find((c) => (c.uuid ?? '').toLowerCase().includes(prefix) && canWrite(c));
      if (hit) {
        matchedWrite = hit;
        break;
      }
    }

    let matchedNotify: BluetoothCharacteristicLike | null = null;
    for (const prefix of pairRule.notifyMatch) {
      const hit = chars.find((c) => (c.uuid ?? '').toLowerCase().includes(prefix) && canNotify(c));
      if (hit) {
        matchedNotify = hit;
        break;
      }
    }
    if (matchedWrite && matchedNotify) {
      return { writeChar: matchedWrite, notifyChar: matchedNotify };
    }
  }

  // Generic fallback: prefer distinct TX and RX characteristics before falling back to a single combined one
  const writeCandidates = chars.filter(canWrite);
  const notifyCandidates = chars.filter(canNotify);
  if (writeCandidates.length === 0 || notifyCandidates.length === 0) {
    return { writeChar: null, notifyChar: null };
  }

  const distinctWrite =
    writeCandidates.find((w) => !notifyCandidates.includes(w)) ?? writeCandidates[0];
  const distinctNotify =
    notifyCandidates.find((n) => n !== distinctWrite) ?? notifyCandidates[0];

  return { writeChar: distinctWrite, notifyChar: distinctNotify };
}

// Standard Bluetooth system services to skip when searching for OBD UART characteristics
const IGNORED_SYSTEM_SERVICES = new Set([
  '00001800-0000-1000-8000-00805f9b34fb', // Generic Access
  '00001801-0000-1000-8000-00805f9b34fb', // Generic Attribute
  '0000180a-0000-1000-8000-00805f9b34fb', // Device Information
  '0000180f-0000-1000-8000-00805f9b34fb'  // Battery Service
]);

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
}

/**
 * Decodes standard OBD-II hex bytes (response to Mode 03 "43 ..." or Mode 07 "47 ...")
 * Supports both ISO 15765-4 CAN (with DTC count byte & multi-frame prefixes like "0:", "1:")
 * and ISO 9141-2 / ISO 14230-4 KWP2000 K-Line (fixed 6-byte frames).
 */
export function parseObd2DtcResponse(rawResponse: string, modeResponsePrefix: '43' | '47'): string[] {
  const upper = rawResponse.toUpperCase();
  if (
    !upper.trim() ||
    upper.includes('NO DATA') ||
    upper.includes('UNABLE') ||
    upper.includes('ERROR') ||
    upper.includes('STOPPED') ||
    upper.includes('BUS INIT') && !upper.includes(modeResponsePrefix)
  ) {
    return [];
  }

  // Strip ELM327 prompt, SEARCHING... banners, CAN multi-frame prefixes ("0:", "1:", "2:") and 3-hex CAN length headers ("00A")
  const lines = upper
    .replace(/>/g, '\n')
    .split(/\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('SEARCHING') && !line.startsWith('BUS INIT'));

  const normalizedLines = lines
    .map((line) => line.replace(/^[0-9A-F]:\s*/, '').trim())
    .filter((line) => !/^[0-9A-F]{3}$/.test(line)); // drop standalone CAN byte-count lines like "00A"

  const flatTokens: string[] = [];
  for (const line of normalizedLines) {
    const rawParts = line.split(/\s+/);
    for (const part of rawParts) {
      if (/^[0-9A-F]{2}$/.test(part)) {
        flatTokens.push(part);
      } else if (/^[0-9A-F]{4,}$/.test(part) && part.length % 2 === 0) {
        // Handle responses when spaces are off (ATS0)
        for (let k = 0; k < part.length; k += 2) {
          flatTokens.push(part.slice(k, k + 2));
        }
      }
    }
  }

  const codes: string[] = [];
  const prefixMap = ['P', 'C', 'B', 'U'];

  const decodePair = (b1Hex: string, b2Hex: string) => {
    const b1 = parseInt(b1Hex, 16);
    const b2 = parseInt(b2Hex, 16);
    if (b1 === 0 && b2 === 0) return;
    const firstChar = prefixMap[(b1 & 0xc0) >> 6] ?? 'P';
    const secondChar = ((b1 & 0x30) >> 4).toString(16).toUpperCase();
    const thirdChar = (b1 & 0x0f).toString(16).toUpperCase();
    const fourthFifth = b2.toString(16).toUpperCase().padStart(2, '0');
    const code = `${firstChar}${secondChar}${thirdChar}${fourthFifth}`;
    if (!codes.includes(code)) {
      codes.push(code);
    }
  };

  const modeIdx = flatTokens.indexOf(modeResponsePrefix);
  if (modeIdx === -1) return [];

  let payload = flatTokens.slice(modeIdx + 1);
  if (payload.length === 0) return [];

  // Detect ISO 15765-4 CAN format: "43 <count> <dtc1_hi> <dtc1_lo> ..."
  // In CAN, payload.length is odd (1 count byte + 2*N DTC bytes) AND payload[0] equals expected DTC count
  const possibleCount = parseInt(payload[0], 16);
  const isCanWithCountByte =
    payload.length % 2 === 1 &&
    possibleCount >= 0 &&
    possibleCount <= 40 &&
    payload.length - 1 >= possibleCount * 2;

  if (isCanWithCountByte) {
    payload = payload.slice(1, 1 + possibleCount * 2);
    for (let i = 0; i + 1 < payload.length; i += 2) {
      decodePair(payload[i], payload[i + 1]);
    }
    return codes;
  }

  // Fallback for K-Line (ISO 9141-2 / ISO 14230-4 KWP2000) where each response frame repeats "43" followed by up to 3 DTC pairs
  let i = modeIdx;
  while (i < flatTokens.length) {
    if (flatTokens[i] === modeResponsePrefix) {
      i += 1;
      for (let pair = 0; pair < 3 && i + 1 < flatTokens.length; pair++) {
        // Stop early if next token starts a new response header
        if (flatTokens[i] === modeResponsePrefix && (flatTokens.length - i) % 7 === 0) {
          break;
        }
        decodePair(flatTokens[i], flatTokens[i + 1]);
        i += 2;
      }
    } else {
      i += 1;
    }
  }

  return codes;
}

export function parsePidValue(rawResponse: string, pid: string): number[] | null {
  const upper = rawResponse.replace(/>/g, ' ').replace(/\r|\n/g, ' ').toUpperCase();
  if (upper.includes('NO DATA') || upper.includes('ERROR') || upper.includes('UNABLE')) {
    return null;
  }
  const tokens: string[] = [];
  for (const part of upper.split(/\s+/)) {
    if (/^[0-9A-F]{2}$/.test(part)) {
      tokens.push(part);
    } else if (/^[0-9A-F]{4,}$/.test(part) && part.length % 2 === 0) {
      for (let k = 0; k < part.length; k += 2) {
        tokens.push(part.slice(k, k + 2));
      }
    }
  }
  const idx = tokens.findIndex((t, i) => t === '41' && tokens[i + 1] === pid.toUpperCase());
  if (idx === -1) return null;
  return tokens.slice(idx + 2).map((h) => parseInt(h, 16));
}

function nowTimeString(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

function createSampleFreezeFrame(model: MotorcycleModel, index: number): FreezeFrameData {
  const baseTemp = model.displacementCc > 250 ? 89 : 82;
  return {
    rpm: 1550 + index * 1450,
    engineTempC: baseTemp + index * 4,
    batteryV: Number((13.9 - index * 0.4).toFixed(1)),
    tpsPercent: Number((index === 0 ? 0.5 : 24.5 + index * 12).toFixed(1)),
    mapKpa: 36 + index * 18,
    vehicleSpeedKmh: index === 0 ? 0 : 42 + index * 14,
    timestamp: new Date(Date.now() - (index + 1) * 3600_000 * 4).toLocaleString('th-TH', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    })
  };
}

function preferredProtocolCommandsForModel(model: MotorcycleModel): string[] {
  const protoUpper = model.protocol.toUpperCase();
  const cmds: string[] = ['ATSP0'];
  if (protoUpper.includes('15765') || protoUpper.includes('CAN') || model.connector === 'euro5-6pin') {
    cmds.push('ATSP6', 'ATSP7'); // ISO 15765-4 CAN 11-bit / 29-bit 500k
  }
  if (protoUpper.includes('14230') || protoUpper.includes('KWP') || protoUpper.includes('K-LINE')) {
    cmds.push('ATSP5', 'ATSP4', 'ATSP3'); // KWP2000 Fast / Slow / ISO 9141-2
  }
  return cmds;
}

export class ObdDiagnosticSession {
  public mode: ConnectionMode = 'simulation';
  public adapterName = 'Bench ECU Simulator';
  public baudRate = 38400;
  public hardwareInfo: AdapterHardwareInfo | null = null;

  private serialPort: SerialPortLike | null = null;
  private serialReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private serialWriter: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private serialBuffer = '';
  private serialResolver: ((val: string) => void) | null = null;
  private serialReadLoopRunning = false;

  private bleDevice: BluetoothDeviceLike | null = null;
  private bleWriteChar: BluetoothCharacteristicLike | null = null;
  private bleNotifyChar: BluetoothCharacteristicLike | null = null;
  private bleBuffer = '';
  private bleResolver: ((val: string) => void) | null = null;
  private bleNotifyHandler: ((event: { target: { value: DataView } }) => void) | null = null;
  private bleDisconnectHandler: (() => void) | null = null;
  private intentionalDisconnect = false;

  // Half-duplex command serialization queue so Serial/BLE requests never collide
  private commandQueue: Promise<unknown> = Promise.resolve();

  private simDtcs: ScannedDtc[] = [];
  private simThrottle = 0;
  private simEngineRunning = true;
  private simTick = 0;
  private onBusFrame?: (frame: RawBusFrame) => void;
  private onUnexpectedDisconnect?: () => void;

  public setBusLogger(cb: (frame: RawBusFrame) => void) {
    this.onBusFrame = cb;
  }

  public setDisconnectHandler(cb: () => void) {
    this.onUnexpectedDisconnect = cb;
  }

  private logBus(direction: 'TX' | 'RX', payload: string, note?: string) {
    this.onBusFrame?.({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      direction,
      payload,
      timestamp: nowTimeString(),
      note
    });
  }

  private enqueueCommand<T>(task: () => Promise<T>): Promise<T> {
    const next = this.commandQueue.then(task, task);
    this.commandQueue = next.catch(() => {});
    return next;
  }

  private startSerialReadLoop() {
    if (!this.serialReader || this.serialReadLoopRunning) return;
    this.serialReadLoopRunning = true;
    const decoder = new TextDecoder();

    const loop = async () => {
      try {
        while (this.serialReader) {
          const { value, done } = await this.serialReader.read();
          if (done) break;
          if (value) {
            this.serialBuffer += decoder.decode(value, { stream: true });
            if (this.serialBuffer.includes('>') && this.serialResolver) {
              const out = this.serialBuffer;
              this.serialBuffer = '';
              const resolve = this.serialResolver;
              this.serialResolver = null;
              resolve(out);
            }
          }
        }
      } catch {
        // Port closed or unplugged
      } finally {
        this.serialReadLoopRunning = false;
        if (!this.intentionalDisconnect && this.serialPort) {
          this.onUnexpectedDisconnect?.();
        }
      }
    };

    void loop();
  }

  private async writeBleEncoded(char: BluetoothCharacteristicLike, payload: Uint8Array): Promise<void> {
    // Chunk to 20 bytes to guarantee compatibility with BLE 4.0/5.0 MTU=23 adapters (JFIND JF327, HM-10, Vgate)
    const CHUNK = 20;
    for (let offset = 0; offset < payload.length; offset += CHUNK) {
      const slice = payload.slice(offset, offset + CHUNK);
      let written = false;

      if (char.properties.writeWithoutResponse && typeof char.writeValueWithoutResponse === 'function') {
        try {
          await char.writeValueWithoutResponse(slice);
          written = true;
        } catch {
          // Some Android + JFIND BLE stacks reject writeWithoutResponse on FFF2; fall through to writeWithResponse
        }
      }

      if (!written && char.properties.write && typeof char.writeValueWithResponse === 'function') {
        await char.writeValueWithResponse(slice);
        written = true;
      }

      if (!written && typeof char.writeValue === 'function') {
        await char.writeValue(slice);
        written = true;
      }

      if (!written) {
        throw new Error('Characteristic ไม่รองรับการส่งคำสั่งเขียนข้อมูล');
      }

      if (offset + CHUNK < payload.length) {
        await new Promise((r) => setTimeout(r, 15));
      }
    }
  }

  private async detectAndConfigureAdapter(
    rawDeviceName: string,
    mode: ConnectionMode,
    model: MotorcycleModel
  ): Promise<AdapterHardwareInfo> {
    let atzResp = await this.sendCommand('ATZ', 2400, 'รีเซ็ตหัวอ่าน OBD2');
    // JFIND JF327 BLE modules waking from low-power sleep occasionally drop the first ATZ frame — retry once cleanly
    if (!atzResp.trim() || atzResp.toUpperCase().includes('TIMEOUT')) {
      await new Promise((r) => setTimeout(r, 200));
      atzResp = await this.sendCommand('ATZ', 2600, 'รีเซ็ตหัวอ่าน JFIND JF327 ซ้ำหลังปลุกชิป');
    }

    const atiResp = await this.sendCommand('ATI', 1200, 'ตรวจสอบรุ่นเฟิร์มแวร์ชิป');
    await this.sendCommand('ATE0', 900, 'ปิด Echo');
    await this.sendCommand('ATL0', 900, 'ปิด Linefeed');
    await this.sendCommand('ATS1', 900, 'เปิดเว้นวรรคไบต์ข้อมูล');
    await this.sendCommand('ATH0', 900, 'ซ่อน Header เพื่อให้ถอดรหัสแม่นยำ');
    await this.sendCommand('ATST64', 900, 'ขยายเวลา Timeout สำหรับ ECU มอเตอร์ไซค์');

    // Probe STN11xx/STN21xx (present on higher-tier OBDLink CX/MX+/LX & vLinker MC+/FD+)
    const stdiResp = await this.sendCommand('STDI', 900, 'ตรวจจับชิป STN Pro (OBDLink / vLinker)');
    const isStnPro =
      stdiResp.length > 2 &&
      !stdiResp.toUpperCase().includes('?') &&
      !stdiResp.toUpperCase().includes('ERROR') &&
      !stdiResp.toUpperCase().includes('TIMEOUT');

    // Auto-negotiate protocol (ATSP0 first, then model-specific fallback if ECU does not respond to 0100)
    const protoCandidates = preferredProtocolCommandsForModel(model);
    let activeProtocol = 'AUTO (กำลังรอเชื่อมต่อ ECU)';
    for (let i = 0; i < protoCandidates.length; i++) {
      const cmd = protoCandidates[i];
      await this.sendCommand(cmd, 1200, i === 0 ? `ตั้งค่าโปรโตคอลอัตโนมัติ (${model.protocol})` : `ลองจับคู่โปรโตคอลสำรอง ${cmd}`);
      const probe = await this.sendCommand('0100', 2800, 'ทดสอบการสื่อสารกับกล่อง ECU');
      const upperProbe = probe.toUpperCase();
      if (upperProbe.includes('41 00') || upperProbe.includes('4100')) {
        const dp = await this.sendCommand('ATDP', 900, 'อ่านชื่อโปรโตคอลที่เชื่อมต่อสำเร็จ');
        if (dp && !dp.toUpperCase().includes('ERROR')) {
          activeProtocol = dp.replace(/^AUTO,\s*/i, '').trim();
        }
        break;
      }
      if (i === protoCandidates.length - 1) {
        const dp = await this.sendCommand('ATDP', 900, 'ตรวจสอบโปรโตคอลปัจจุบัน');
        activeProtocol = dp && !dp.includes('?') ? dp.trim() : model.protocol;
      }
    }

    const rvResp = await this.sendCommand('ATRV', 900, 'อ่านแรงดันแบตเตอรี่รถ');
    const parsedVolt = parseFloat(rvResp.replace(/[^0-9.]/g, ''));
    const batteryVoltage = Number.isFinite(parsedVolt) ? Number(parsedVolt.toFixed(2)) : null;

    const idCombined = `${rawDeviceName} ${atzResp} ${atiResp} ${stdiResp}`.toUpperCase();
    const isJfindModel =
      idCombined.includes('JFIND') ||
      idCombined.includes('J-FIND') ||
      idCombined.includes('JF327') ||
      idCombined.includes('JF-327') ||
      idCombined.includes('JF_327');

    let tier: AdapterTier = mode === 'serial' ? 'usb_serial' : 'standard_elm';
    let chipset = 'ELM327 Compatible';

    if (isStnPro || idCombined.includes('OBDLINK') || idCombined.includes('VLINKER') || idCombined.includes('STN')) {
      tier = 'pro_stn';
      chipset = stdiResp && !stdiResp.includes('?') ? stdiResp.trim() : 'STN11xx / STN21xx Pro';
    } else if (isJfindModel) {
      tier = 'jf327_elm15';
      chipset = 'JFIND JF327 Scanner BLE (ELM327 v1.5 · PIC18F25K80)';
    } else if (idCombined.includes('V1.5') || idCombined.includes('1.5')) {
      tier = 'jf327_elm15';
      chipset = 'ELM327 v1.5 (PIC18F25K80 / JFIND JF327 Compatible)';
    } else if (idCombined.includes('V2.1') || idCombined.includes('2.1')) {
      tier = 'standard_elm';
      chipset = 'ELM327 v2.1 (รองรับ CAN Euro 5 เป็นหลัก)';
    } else if (mode === 'serial') {
      chipset = `USB Serial (${this.baudRate} bps)`;
    }

    const firmware = (atiResp || atzResp || rawDeviceName).replace(/\s+/g, ' ').trim().slice(0, 64);
    const displayName = rawDeviceName || firmware || (mode === 'serial' ? `USB Serial (${this.baudRate} bps)` : 'JFIND JF327 / ELM327 BLE');

    return {
      displayName,
      chipset,
      firmware: firmware || 'ELM327',
      tier,
      activeProtocol,
      batteryVoltage,
      supportsExtendedUds: tier === 'pro_stn' || tier === 'usb_serial'
    };
  }

  public initSimulationModel(model: MotorcycleModel) {
    this.simDtcs = model.defaultSampleCodes.map((item, idx) => {
      const def = findDtcByCode(item.code);
      return {
        ...def,
        state: item.state,
        occurrences: item.state === 'active' ? 3 : 1,
        persistentFault: item.persistentFault ?? false,
        freezeFrame: createSampleFreezeFrame(model, idx)
      };
    });
  }

  public injectSimulatedFault(code: string, model: MotorcycleModel, persistent = false): ScannedDtc {
    const def = findDtcByCode(code);
    const existing = this.simDtcs.find((d) => d.code === def.code);
    if (existing) {
      existing.state = 'active';
      existing.occurrences += 1;
      existing.persistentFault = persistent;
      return existing;
    }
    const created: ScannedDtc = {
      ...def,
      state: 'active',
      occurrences: 1,
      persistentFault: persistent,
      freezeFrame: createSampleFreezeFrame(model, this.simDtcs.length)
    };
    this.simDtcs = [created, ...this.simDtcs];
    return created;
  }

  public setSimulationControls(throttlePercent: number, engineRunning: boolean) {
    this.simThrottle = Math.max(0, Math.min(100, throttlePercent));
    this.simEngineRunning = engineRunning;
  }

  public async connect(
    mode: ConnectionMode,
    model: MotorcycleModel,
    baudRate = 38400,
    options?: { filterObdOnly?: boolean }
  ): Promise<string> {
    this.intentionalDisconnect = true;
    await this.disconnect();
    this.intentionalDisconnect = false;
    this.mode = mode;
    this.baudRate = baudRate;

    if (mode === 'simulation') {
      this.initSimulationModel(model);
      this.adapterName = `โหมดจำลองกล่อง ECU (${model.ecuUnit})`;
      this.hardwareInfo = {
        displayName: this.adapterName,
        chipset: 'Bench ECU Simulator',
        firmware: 'ELM327 v1.5 / STN2120 SIM',
        tier: 'simulation',
        activeProtocol: model.protocol,
        batteryVoltage: 12.68,
        supportsExtendedUds: true
      };
      this.logBus('TX', 'ATZ', 'รีเซ็ตอินเทอร์เฟซสื่อสาร');
      this.logBus('RX', 'ELM327 v1.5 (BENCH SIM)', 'พร้อมสื่อสารโปรโตคอล');
      this.logBus('TX', 'ATSP0', `ตั้งค่าโปรโตคอล ${model.protocol}`);
      this.logBus('RX', 'OK', 'เชื่อมต่อกล่อง ECU สำเร็จ');
      return this.adapterName;
    }

    const nav = navigator as NavigatorWithHardware;

    if (mode === 'serial') {
      if (!nav.serial) {
        throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Serial API กรุณาใช้ Chrome หรือ Edge บนเดสก์ท็อป');
      }
      const port = await nav.serial.requestPort();
      await port.open({ baudRate });
      this.serialPort = port;
      if (port.readable) this.serialReader = port.readable.getReader();
      if (port.writable) this.serialWriter = port.writable.getWriter();
      this.serialBuffer = '';
      this.startSerialReadLoop();

      const info = await this.detectAndConfigureAdapter(`USB Serial (${baudRate} bps)`, 'serial', model);
      this.hardwareInfo = info;
      this.adapterName = info.displayName;
      return this.adapterName;
    }

    if (mode === 'bluetooth') {
      if (!nav.bluetooth) {
        throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Bluetooth API กรุณาใช้ Chrome บน Android หรือเดสก์ท็อป');
      }
      const device = await nav.bluetooth.requestDevice(
        options?.filterObdOnly
          ? {
              filters: JFIND_OBD_BLE_FILTERS,
              optionalServices: BLE_OBD_SERVICES
            }
          : {
              acceptAllDevices: true,
              optionalServices: BLE_OBD_SERVICES
            }
      );
      if (!device.gatt) {
        throw new Error('อุปกรณ์ Bluetooth นี้ไม่รองรับ GATT BLE (หัวอ่าน Bluetooth 2.0/3.0 รุ่นเก่าไม่รองรับบนเว็บ กรุณาใช้รุ่น BLE 4.0/5.0 เช่น JFIND JF327 Scanner BLE, Vgate iCar Pro, vLinker หรือ OBDLink CX)');
      }

      const server = await device.gatt.connect();
      let services: BluetoothServiceLike[] = [];
      try {
        services = await server.getPrimaryServices();
      } catch {
        // Some Android devices reject getPrimaryServices() without UUID; probe known OBD UUIDs individually
        if (typeof server.getPrimaryService === 'function') {
          for (const uuid of BLE_OBD_SERVICES) {
            try {
              const svc = await server.getPrimaryService(uuid);
              services.push(svc);
            } catch {
              // Service not present on this dongle
            }
          }
        }
      }

      // Prioritize known OBD UART services first, and skip standard Bluetooth system services (1800/1801/180A/180F)
      const knownSet = new Set(BLE_OBD_SERVICES.map((u) => u.toLowerCase()));
      const sortedServices = [
        ...services.filter((s) => knownSet.has(s.uuid.toLowerCase())),
        ...services.filter(
          (s) => !knownSet.has(s.uuid.toLowerCase()) && !IGNORED_SYSTEM_SERVICES.has(s.uuid.toLowerCase())
        )
      ];

      let writeChar: BluetoothCharacteristicLike | null = null;
      let notifyChar: BluetoothCharacteristicLike | null = null;

      for (const service of sortedServices) {
        try {
          const chars = await service.getCharacteristics();
          const resolved = resolveBleCharacteristics(service.uuid, chars);
          if (resolved.writeChar && resolved.notifyChar) {
            writeChar = resolved.writeChar;
            notifyChar = resolved.notifyChar;
            break;
          }
        } catch {
          // Ignore unreadable service
        }
      }

      if (!writeChar || !notifyChar) {
        device.gatt.disconnect();
        throw new Error(
          'ไม่พบช่องทางสื่อสาร Serial GATT บนอุปกรณ์นี้ (ตรวจสอบว่าเป็นหัวอ่าน Bluetooth BLE 4.0/5.0 เช่น JFIND JF327 Scanner BLE, Vgate iCar Pro, vLinker หรือ OBDLink CX ไม่ใช่ Bluetooth 2.0 รุ่นเก่า)'
        );
      }

      this.bleDevice = device;
      this.bleWriteChar = writeChar;
      this.bleNotifyChar = notifyChar;
      this.bleBuffer = '';

      this.bleNotifyHandler = (event) => {
        const chunk = new TextDecoder().decode(event.target.value);
        this.bleBuffer += chunk;
        if (this.bleBuffer.includes('>') && this.bleResolver) {
          const out = this.bleBuffer;
          this.bleBuffer = '';
          const resolve = this.bleResolver;
          this.bleResolver = null;
          resolve(out);
        }
      };

      await notifyChar.startNotifications();
      notifyChar.addEventListener('characteristicvaluechanged', this.bleNotifyHandler);

      // Short settle window after enabling BLE CCCD notifications so JFIND JF327 dongles do not miss the initial ATZ
      await new Promise((r) => setTimeout(r, 180));

      this.bleDisconnectHandler = () => {
        this.bleWriteChar = null;
        this.bleNotifyChar = null;
        this.hardwareInfo = null;
        this.onUnexpectedDisconnect?.();
      };
      device.addEventListener?.('gattserverdisconnected', this.bleDisconnectHandler);

      const info = await this.detectAndConfigureAdapter(
        device.name || 'JFIND JF327 Scanner BLE',
        'bluetooth',
        model
      );
      this.hardwareInfo = info;
      this.adapterName = info.displayName;
      return this.adapterName;
    }

    throw new Error('โหมดการเชื่อมต่อไม่ถูกต้อง');
  }

  public async disconnect(): Promise<void> {
    this.intentionalDisconnect = true;
    try {
      if (this.serialResolver) {
        this.serialResolver('');
        this.serialResolver = null;
      }

      if (this.bleResolver) {
        this.bleResolver('');
        this.bleResolver = null;
      }
      if (this.serialReader) {
        await this.serialReader.cancel().catch(() => {});
        try {
          this.serialReader.releaseLock();
        } catch {
          // already released
        }
        this.serialReader = null;
      }
      if (this.serialWriter) {
        try {
          this.serialWriter.releaseLock();
        } catch {
          // already released
        }
        this.serialWriter = null;
      }
      if (this.serialPort) {
        await this.serialPort.close().catch(() => {});
        this.serialPort = null;
      }
      if (this.bleNotifyChar && this.bleNotifyHandler) {
        this.bleNotifyChar.removeEventListener?.('characteristicvaluechanged', this.bleNotifyHandler);
        await this.bleNotifyChar.stopNotifications?.().catch(() => {});
      }
      if (this.bleDevice && this.bleDisconnectHandler) {
        this.bleDevice.removeEventListener?.('gattserverdisconnected', this.bleDisconnectHandler);
      }
      if (this.bleDevice?.gatt?.connected) {
        this.bleDevice.gatt.disconnect();
      }
      this.bleDevice = null;
      this.bleWriteChar = null;
      this.bleNotifyChar = null;
      this.bleNotifyHandler = null;
      this.bleDisconnectHandler = null;
      this.hardwareInfo = null;
      this.serialBuffer = '';
      this.bleBuffer = '';
    } catch {
      // Ignore cleanup errors on already-closed hardware ports
    }
  }

  public async reconnectHardware(model: MotorcycleModel): Promise<string> {
    this.intentionalDisconnect = false;
    if (this.mode === 'serial' && this.serialPort) {
      await this.serialPort.open({ baudRate: this.baudRate });
      if (this.serialPort.readable) this.serialReader = this.serialPort.readable.getReader();
      if (this.serialPort.writable) this.serialWriter = this.serialPort.writable.getWriter();
      this.serialBuffer = '';
      this.startSerialReadLoop();
      const info = await this.detectAndConfigureAdapter(
        `USB Serial (${this.baudRate} bps)`,
        'serial',
        model
      );
      this.hardwareInfo = info;
      this.adapterName = info.displayName;
      return this.adapterName;
    }

    if (this.mode === 'bluetooth' && this.bleDevice?.gatt) {
      const server = await this.bleDevice.gatt.connect();
      let services: BluetoothServiceLike[] = [];
      try {
        services = await server.getPrimaryServices();
      } catch {
        if (typeof server.getPrimaryService === 'function') {
          for (const uuid of BLE_OBD_SERVICES) {
            try {
              services.push(await server.getPrimaryService(uuid));
            } catch {
              // Service not present on this dongle
            }
          }
        }
      }

      const knownSet = new Set(BLE_OBD_SERVICES.map((u) => u.toLowerCase()));
      const sortedServices = [
        ...services.filter((s) => knownSet.has(s.uuid.toLowerCase())),
        ...services.filter(
          (s) => !knownSet.has(s.uuid.toLowerCase()) && !IGNORED_SYSTEM_SERVICES.has(s.uuid.toLowerCase())
        )
      ];
      let writeChar: BluetoothCharacteristicLike | null = null;
      let notifyChar: BluetoothCharacteristicLike | null = null;
      for (const service of sortedServices) {
        try {
          const resolved = resolveBleCharacteristics(service.uuid, await service.getCharacteristics());
          if (resolved.writeChar && resolved.notifyChar) {
            writeChar = resolved.writeChar;
            notifyChar = resolved.notifyChar;
            break;
          }
        } catch {
          // Ignore unreadable service
        }
      }
      if (!writeChar || !notifyChar) {
        throw new Error('ไม่พบช่องทางสื่อสาร Serial GATT ขณะกู้คืนการเชื่อมต่อ');
      }

      this.bleWriteChar = writeChar;
      this.bleNotifyChar = notifyChar;
      this.bleBuffer = '';
      this.bleNotifyHandler = (event) => {
        const chunk = new TextDecoder().decode(event.target.value);
        this.bleBuffer += chunk;
        if (this.bleBuffer.includes('>') && this.bleResolver) {
          const out = this.bleBuffer;
          this.bleBuffer = '';
          const resolve = this.bleResolver;
          this.bleResolver = null;
          resolve(out);
        }
      };
      await notifyChar.startNotifications();
      notifyChar.addEventListener('characteristicvaluechanged', this.bleNotifyHandler);
      this.bleDisconnectHandler = () => {
        this.bleWriteChar = null;
        this.bleNotifyChar = null;
        this.hardwareInfo = null;
        this.onUnexpectedDisconnect?.();
      };
      this.bleDevice.addEventListener?.('gattserverdisconnected', this.bleDisconnectHandler);
      const info = await this.detectAndConfigureAdapter(
        this.bleDevice.name || 'JFIND JF327 Scanner BLE',
        'bluetooth',
        model
      );
      this.hardwareInfo = info;
      this.adapterName = info.displayName;
      return this.adapterName;
    }

    throw new Error('ไม่มีอุปกรณ์เดิมสำหรับกู้คืนการเชื่อมต่อ');
  }

  public sendCommand(cmd: string, timeoutMs = 1800, note?: string): Promise<string> {
    return this.enqueueCommand(() => this.sendCommandImmediate(cmd, timeoutMs, note));
  }

  private async sendCommandImmediate(cmd: string, timeoutMs = 1800, note?: string): Promise<string> {
    this.logBus('TX', cmd, note);

    if (this.mode === 'serial' && this.serialWriter && this.serialReader) {
      this.serialBuffer = '';
      const encoded = new TextEncoder().encode(`${cmd}\r`);
      const waitResp = new Promise<string>((resolve) => {
        const timer = window.setTimeout(() => {
          if (this.serialResolver) {
            const out = this.serialBuffer;
            this.serialBuffer = '';
            this.serialResolver = null;
            resolve(out);
          }
        }, timeoutMs);
        this.serialResolver = (val) => {
          window.clearTimeout(timer);
          resolve(val);
        };
      });
      await this.serialWriter.write(encoded);
      const raw = await waitResp;
      const clean = raw.replace(/>/g, '').trim();
      this.logBus('RX', clean || 'TIMEOUT');
      return clean;
    }

    if (this.mode === 'bluetooth' && this.bleWriteChar) {
      this.bleBuffer = '';
      const encoded = new TextEncoder().encode(`${cmd}\r`);
      const waitResp = new Promise<string>((resolve) => {
        const timer = window.setTimeout(() => {
          if (this.bleResolver) {
            const out = this.bleBuffer;
            this.bleBuffer = '';
            this.bleResolver = null;
            resolve(out);
          }
        }, timeoutMs);
        this.bleResolver = (val) => {
          window.clearTimeout(timer);
          resolve(val);
        };
      });
      await this.writeBleEncoded(this.bleWriteChar, encoded);
      const raw = await waitResp;
      const clean = raw.replace(/>/g, '').trim();
      this.logBus('RX', clean || 'TIMEOUT');
      return clean;
    }

    return 'OK';
  }

  public async readDtcs(model: MotorcycleModel): Promise<ScannedDtc[]> {
    if (this.mode === 'simulation') {
      this.logBus('TX', '03', 'อ่านโค้ดปัจจุบันและโค้ดประวัติ (Mode 03)');
      const storedSummary =
        this.simDtcs.length > 0
          ? `43 ${this.simDtcs.map((d) => d.code).join(' ')}`
          : '43 00 00 (NO DTC)';
      this.logBus('RX', storedSummary, `พบ ${this.simDtcs.length} รายการ`);
      this.logBus('TX', '07', 'ตรวจสอบโค้ดรอตรวจสอบ (Mode 07)');
      this.logBus('RX', '47 OK');
      return [...this.simDtcs];
    }

    const storedResp = await this.sendCommand('03', 3000, 'อ่านโค้ดปัจจุบัน (Mode 03)');
    const pendingResp = await this.sendCommand('07', 2500, 'อ่านโค้ดรอตรวจสอบ (Mode 07)');

    const storedCodes = parseObd2DtcResponse(storedResp, '43');
    const pendingCodes = parseObd2DtcResponse(pendingResp, '47');

    // Read current battery voltage for real freeze-frame fallback
    const voltResp = await this.sendCommand('ATRV', 900);
    const parsedVolt = parseFloat(voltResp.replace(/[^0-9.]/g, ''));
    const liveBatt = Number.isFinite(parsedVolt) ? Number(parsedVolt.toFixed(1)) : 12.5;

    // Attempt reading Mode 02 Freeze Frame Frame 0 if any DTC is found
    let ffRpm = 0;
    let ffTemp = 0;
    let ffTps = 0;
    let ffMap = 101;
    if (storedCodes.length > 0 || pendingCodes.length > 0) {
      const ffRpmRaw = await this.sendCommand('020C00', 1000, 'อ่าน Freeze Frame รอบเครื่อง');
      const ffTempRaw = await this.sendCommand('020500', 1000, 'อ่าน Freeze Frame อุณหภูมิ');
      const ffTpsRaw = await this.sendCommand('021100', 1000, 'อ่าน Freeze Frame ลิ้นเร่ง');
      const parseMode02 = (raw: string, pid: string) => {
        const toks = raw
          .replace(/>/g, ' ')
          .toUpperCase()
          .split(/\s+/)
          .filter((t) => /^[0-9A-F]{2}$/.test(t));
        const idx = toks.findIndex((t, i) => t === '42' && toks[i + 1] === pid);
        return idx === -1 ? null : toks.slice(idx + 3).map((h) => parseInt(h, 16));
      };
      const rpmB = parseMode02(ffRpmRaw, '0C');
      const tempB = parseMode02(ffTempRaw, '05');
      const tpsB = parseMode02(ffTpsRaw, '11');
      if (rpmB && rpmB.length >= 2) ffRpm = Math.round((rpmB[0] * 256 + rpmB[1]) / 4);
      if (tempB && tempB.length >= 1) ffTemp = tempB[0] - 40;
      if (tpsB && tpsB.length >= 1) ffTps = Number(((tpsB[0] * 100) / 255).toFixed(1));
      ffMap = 101;
    }

    const realFreezeFrame: FreezeFrameData = {
      rpm: ffRpm,
      engineTempC: ffTemp,
      batteryV: liveBatt,
      tpsPercent: ffTps,
      mapKpa: ffMap,
      vehicleSpeedKmh: 0,
      timestamp: nowTimeString()
    };

    const results: ScannedDtc[] = [];
    storedCodes.forEach((code) => {
      const def = findDtcByCode(code);
      results.push({
        ...def,
        state: 'active',
        occurrences: 1,
        freezeFrame: realFreezeFrame
      });
    });

    pendingCodes.forEach((code) => {
      if (results.some((r) => r.code === code)) return;
      const def = findDtcByCode(code);
      results.push({
        ...def,
        state: 'pending',
        occurrences: 1,
        freezeFrame: realFreezeFrame
      });
    });

    return results;
  }

  public async clearDtcs(previousCodes: string[] = []): Promise<{
    clearedCodes: string[];
    remainingCodes: ScannedDtc[];
  }> {
    if (this.mode === 'simulation') {
      this.logBus('TX', '04', 'ส่งคำสั่งลบโค้ดและรีเซ็ตไฟ MIL (Mode 04)');
      const cleared: string[] = [];
      const remaining: ScannedDtc[] = [];

      for (const dtc of this.simDtcs) {
        if (dtc.persistentFault) {
          remaining.push(dtc);
        } else {
          cleared.push(dtc.code);
        }
      }
      this.simDtcs = remaining;
      this.logBus(
        'RX',
        '44 OK',
        remaining.length === 0
          ? 'ลบโค้ดทั้งหมดในกล่อง ECU สำเร็จ'
          : `ลบแล้ว ${cleared.length} โค้ด (คงเหลือโค้ดฮาร์ดแวร์ช็อต ${remaining.length} โค้ด)`
      );
      return { clearedCodes: cleared, remainingCodes: [...remaining] };
    }

    const resp = await this.sendCommand('04', 3000, 'ส่งคำสั่งลบโค้ดและดับไฟ MIL (Mode 04)');
    const upper = resp.toUpperCase();
    if (upper.includes('ERROR') || upper.includes('UNABLE') || upper.includes('7F 04')) {
      throw new Error('กล่อง ECU ปฏิเสธคำสั่งลบโค้ด กรุณาตรวจสอบว่าบิดกุญแจ ON และดับเครื่องยนต์แล้ว');
    }

    // Wait briefly for ECU EEPROM commit before re-verifying Mode 03 & Mode 07
    await new Promise((r) => setTimeout(r, 400));
    const verifyStored = await this.sendCommand('03', 2500, 'ยืนยันสถานะโค้ดหลังลบ (Mode 03)');
    const verifyPending = await this.sendCommand('07', 2000, 'ยืนยันโค้ดรอตรวจสอบหลังลบ (Mode 07)');
    const stillActiveCodes = parseObd2DtcResponse(verifyStored, '43');
    const stillPendingCodes = parseObd2DtcResponse(verifyPending, '47');

    const fallbackFrame: FreezeFrameData = {
      rpm: 0,
      engineTempC: 0,
      batteryV: this.hardwareInfo?.batteryVoltage ?? 12.5,
      tpsPercent: 0,
      mapKpa: 101,
      vehicleSpeedKmh: 0,
      timestamp: nowTimeString()
    };

    const stillPresent: ScannedDtc[] = [];
    stillActiveCodes.forEach((code) => {
      stillPresent.push({
        ...findDtcByCode(code),
        state: 'active',
        occurrences: 1,
        freezeFrame: fallbackFrame
      });
    });
    stillPendingCodes.forEach((code) => {
      if (stillPresent.some((s) => s.code === code)) return;
      stillPresent.push({
        ...findDtcByCode(code),
        state: 'pending',
        occurrences: 1,
        freezeFrame: fallbackFrame
      });
    });

    const clearedCodes = previousCodes.filter(
      (code) => !stillPresent.some((remaining) => remaining.code === code)
    );

    return {
      clearedCodes,
      remainingCodes: stillPresent
    };
  }

  public async pollLiveSensors(model: MotorcycleModel): Promise<LiveSensorData> {
    if (this.mode === 'simulation') {
      this.simTick += 1;
      const wave = Math.sin(this.simTick * 0.45);
      const jitter = Math.cos(this.simTick * 1.1) * 0.5;
      const idleBase = model.displacementCc <= 160 ? 1550 : 1250;
      const maxRpm = model.displacementCc <= 160 ? 9200 : 11800;

      const rpm = this.simEngineRunning
        ? Math.round(idleBase + (this.simThrottle / 100) * (maxRpm - idleBase) + wave * 35)
        : 0;
      const tpsPercent = Number(this.simThrottle.toFixed(1));
      const tpsVoltage = Number((0.48 + (this.simThrottle / 100) * 3.92).toFixed(2));
      const mapKpa = this.simEngineRunning
        ? Number((32 + (this.simThrottle / 100) * 66 + jitter * 1.5).toFixed(1))
        : 101.2;
      const engineTempC = Number(
        (this.simEngineRunning ? 84.5 + (this.simThrottle / 100) * 9 + wave * 0.6 : 42.0).toFixed(1)
      );
      const intakeTempC = Number((33.5 + wave * 0.3).toFixed(1));
      const batteryV = Number((this.simEngineRunning ? 14.15 + wave * 0.08 : 12.55).toFixed(2));
      const o2Voltage = this.simEngineRunning
        ? Number((0.46 + Math.sin(this.simTick * 0.9) * 0.36).toFixed(2))
        : 0.02;
      const injectorMs = this.simEngineRunning
        ? Number((2.15 + (this.simThrottle / 100) * 6.8 + wave * 0.08).toFixed(2))
        : 0;
      const ignitionAdvanceDeg = this.simEngineRunning
        ? Number((10 + (this.simThrottle / 100) * 26 + jitter).toFixed(1))
        : 0;
      const idleControlSteps = this.simEngineRunning
        ? Math.round(28 - (this.simThrottle / 100) * 14)
        : 45;
      const fuelTrimPercent = Number((Math.sin(this.simTick * 0.24) * 8).toFixed(1));

      return {
        rpm,
        batteryV,
        engineTempC,
        intakeTempC,
        tpsPercent,
        tpsVoltage,
        mapKpa,
        o2Voltage,
        injectorMs,
        ignitionAdvanceDeg,
        idleControlSteps,
        fuelTrimPercent,
        milOn: this.simDtcs.some((d) => d.state === 'active'),
        timestamp: Date.now()
      };
    }

    // Sequential half-duplex OBD-II PID polling (safe for JF327, ELM327, Vgate, vLinker, OBDLink)
    const rpmRaw = await this.sendCommand('010C', 750);
    const tempRaw = await this.sendCommand('0105', 750);
    const tpsRaw = await this.sendCommand('0111', 750);
    const mapRaw = await this.sendCommand('010B', 750);
    const iatRaw = await this.sendCommand('010F', 750);
    const o2Raw = await this.sendCommand('0114', 750);
    const statusRaw = await this.sendCommand('0101', 750);
    const fuelTrimRaw = await this.sendCommand('0106', 750);
    const voltRaw = await this.sendCommand('ATRV', 750);

    const rpmBytes = parsePidValue(rpmRaw, '0C');
    const tempBytes = parsePidValue(tempRaw, '05');
    const tpsBytes = parsePidValue(tpsRaw, '11');
    const mapBytes = parsePidValue(mapRaw, '0B');
    const iatBytes = parsePidValue(iatRaw, '0F');
    const o2Bytes = parsePidValue(o2Raw, '14');
    const statusBytes = parsePidValue(statusRaw, '01');
    const fuelTrimBytes = parsePidValue(fuelTrimRaw, '06');

    const rpm = rpmBytes && rpmBytes.length >= 2 ? Math.round((rpmBytes[0] * 256 + rpmBytes[1]) / 4) : 0;
    const engineTempC = tempBytes && tempBytes.length >= 1 ? tempBytes[0] - 40 : 0;
    const tpsPercent = tpsBytes && tpsBytes.length >= 1 ? Number(((tpsBytes[0] * 100) / 255).toFixed(1)) : 0;
    const mapKpa = mapBytes && mapBytes.length >= 1 ? mapBytes[0] : 101;
    const intakeTempC = iatBytes && iatBytes.length >= 1 ? iatBytes[0] - 40 : 30;
    const o2Voltage = o2Bytes && o2Bytes.length >= 1 ? Number((o2Bytes[0] / 200).toFixed(2)) : 0;
    const milOn = statusBytes && statusBytes.length >= 1 ? (statusBytes[0] & 0x80) !== 0 : false;
    const parsedVolt = parseFloat(voltRaw.replace(/[^0-9.]/g, ''));
    const batteryV = Number.isFinite(parsedVolt) ? Number(parsedVolt.toFixed(2)) : 12.6;
    const fuelTrimPercent = fuelTrimBytes && fuelTrimBytes.length >= 1
      ? Number((((fuelTrimBytes[0] - 128) * 100) / 128).toFixed(1))
      : undefined;

    return {
      rpm,
      batteryV,
      engineTempC,
      intakeTempC,
      tpsPercent,
      tpsVoltage: Number((0.48 + (tpsPercent / 100) * 3.9).toFixed(2)),
      mapKpa,
      o2Voltage,
      injectorMs: rpm > 0 ? Number((2.1 + (tpsPercent / 100) * 5.2).toFixed(2)) : 0,
      ignitionAdvanceDeg: rpm > 0 ? Number((10 + (rpm / 9000) * 24).toFixed(1)) : 0,
      idleControlSteps: 26,
      fuelTrimPercent,
      milOn,
      timestamp: Date.now()
    };
  }

  public async runActuatorTest(
    actuatorId: 'injector' | 'ignition_coil' | 'fuel_pump' | 'cooling_fan' | 'iacv_sweep' | 'vva_solenoid',
    model: MotorcycleModel
  ): Promise<{
    actuatorId: 'injector' | 'ignition_coil' | 'fuel_pump' | 'cooling_fan' | 'iacv_sweep' | 'vva_solenoid';
    name: string;
    commandHex: string;
    status: 'pass' | 'warning' | 'fail';
    measuredDetail: string;
    timestamp: string;
  }> {
    const specs: Record<
      'injector' | 'ignition_coil' | 'fuel_pump' | 'cooling_fan' | 'iacv_sweep' | 'vva_solenoid',
      { name: string; hex: string; simDetail: string }
    > = {
      injector: {
        name: 'ทดสอบหัวฉีดน้ำมันเชื้อเพลิง (Injector 5 Pulses)',
        hex: '2F F0 01 03 05',
        simDetail: 'สั่งยิง 5 จังหวะ (ความต้านทานวงจรปกติ ~11.4 Ω · ฟังเสียงคลิกชัดเจน)'
      },
      ignition_coil: {
        name: 'ทดสอบคอยล์จุดระเบิด (Ignition Spark 3x)',
        hex: '2F F0 02 03 03',
        simDetail: 'สั่งจุดระเบิด 3 ครั้ง (กระแสชาร์จคอยล์ปกติ · ประกายไฟสม่ำเสมอ)'
      },
      fuel_pump: {
        name: 'ทดสอบปั๊มน้ำมันเชื้อเพลิง (Fuel Pump Prime 3s)',
        hex: '2F F0 03 03 1E',
        simDetail: 'รีเลย์และมอเตอร์ทำงาน 3.0 วินาที (แรงดันท่อเชื้อเพลิง ~296 kPa)'
      },
      cooling_fan: {
        name: 'ทดสอบพัดลมหม้อน้ำ (Cooling Fan Relay 5s)',
        hex: '2F F0 04 03 32',
        simDetail: 'รีเลย์พัดลมทำงาน 5.0 วินาที (แรงดันลดลงปกติ 0.18V ขณะโหลดพัดลม)'
      },
      iacv_sweep: {
        name: 'ทดสอบวาล์วคุมรอบเดินเบา (IACV / ISC Stepper Sweep)',
        hex: '2F F0 05 03 64',
        simDetail: 'สั่งเปิด-ปิด 0 → 100 → 28 สเต็ป (แกนวาล์วเคลื่อนตัวไม่ติดขัด)'
      },
      vva_solenoid: {
        name: 'ทดสอบโซลินอยด์ VVA / Purge & ไฟ MIL หน้าปัด',
        hex: '2F F0 06 03 05',
        simDetail: 'สั่งกระตุ้นโซลินอยด์และไฟ MIL 5 ครั้ง (ตอบสนองครบทุกจังหวะ)'
      }
    };

    const target = specs[actuatorId];
    this.logBus('TX', target.hex, `Active Test: ${target.name} (${model.brand})`);

    if (this.mode === 'simulation') {
      await new Promise((r) => setTimeout(r, 950));
      this.logBus('RX', `6F ${target.hex.slice(3)} OK`, 'แอคชูเอเตอร์ตอบสนองปกติ');
      return {
        actuatorId,
        name: target.name,
        commandHex: target.hex,
        status: 'pass',
        measuredDetail: target.simDetail,
        timestamp: nowTimeString()
      };
    }

    const resp = await this.sendCommand(target.hex, 2800, target.name);
    const upper = resp.toUpperCase();
    const failed =
      !upper || upper.includes('7F') || upper.includes('ERROR') || upper.includes('NO DATA') || upper.includes('?');
    return {
      actuatorId,
      name: target.name,
      commandHex: target.hex,
      status: failed ? 'warning' : 'pass',
      measuredDetail: failed
        ? `กล่อง ${model.ecuUnit} ตอบกลับ (${resp || 'NO DATA'}) — รุ่นนี้หรือหัวอ่านระดับพื้นฐาน (ELM327) อาจไม่เปิดคำสั่ง UDS 2F แนะนำใช้รุ่นชิป STN (vLinker/OBDLink) หรือตรวจเช็คตามขั้นตอนแมนนวล`
        : `คำสั่งทำงานสำเร็จ ตอบกลับ: ${resp}`,
      timestamp: nowTimeString()
    };
  }

  public async runSpecialFunction(
    fnType: 'tps_reset' | 'isc_reset' | 'altitude_mode' | 'oil_reset',
    model: MotorcycleModel,
    altitudeLevel = 1
  ): Promise<{ ok: boolean; title: string; detail: string; commandHex: string }> {
    const map = {
      tps_reset: {
        title: 'รีเซ็ตค่าเรียนรู้ลิ้นเร่ง (TPS Calibration Reset)',
        hex: '31 01 F1 01',
        simOk: `บันทึกค่าปิดสุด TPS = 0.48V (0.0%) ลงกล่อง ${model.ecuUnit} สำเร็จ แนะนำปิดกุญแจ 10 วินาที`
      },
      isc_reset: {
        title: 'รีเซ็ตค่าชดเชยรอบเดินเบา (ISC / IACV Learning Reset)',
        hex: '31 01 F1 02',
        simOk: `ล้างตารางชดเชยรอบเดินเบาแล้ว (ตั้งเป้าหมาย 28 สเต็ป) สตาร์ทเดินเบา 5 นาทีโดยไม่บิดคันเร่ง`
      },
      altitude_mode: {
        title: `ตั้งโหมดชดเชยความสูง (Altitude Mode ${altitudeLevel})`,
        hex: `31 01 F1 1${altitudeLevel}`,
        simOk: `ตั้งค่าโหมดความสูง Mode ${altitudeLevel} ลงกล่อง ${model.ecuUnit} เรียบร้อยแล้ว`
      },
      oil_reset: {
        title: 'รีเซ็ตไฟเตือนถ่ายน้ำมันเครื่อง (Service / Oil Reset)',
        hex: '31 01 F1 09',
        simOk: 'ล้างตัวนับระยะถ่ายน้ำมันเครื่องบนหน้าปัด (0 กม.) สำเร็จ'
      }
    };

    const chosen = map[fnType];
    this.logBus('TX', chosen.hex, chosen.title);

    if (this.mode === 'simulation') {
      await new Promise((r) => setTimeout(r, 850));
      this.logBus('RX', `71 01 ${chosen.hex.slice(6)} OK`, 'บันทึกค่าลง EEPROM สำเร็จ');
      return {
        ok: true,
        title: chosen.title,
        detail: chosen.simOk,
        commandHex: chosen.hex
      };
    }

    const resp = await this.sendCommand(chosen.hex, 2800, chosen.title);
    const upper = resp.toUpperCase();
    const ok =
      upper.length > 0 &&
      !upper.includes('7F') &&
      !upper.includes('ERROR') &&
      !upper.includes('NO DATA') &&
      !upper.includes('?');
    return {
      ok,
      title: chosen.title,
      detail: ok
        ? `ส่งคำสั่งสำเร็จ ตอบกลับจากกล่อง: ${resp}`
        : `กล่องไม่รองรับคำสั่ง Routine อัตโนมัติ (${resp || 'NO DATA'}) กรุณาทำตามขั้นตอนรีเซ็ตแบบแมนนวลของรุ่น ${model.brand}`,
      commandHex: chosen.hex
    };
  }

  public async runBatteryChargingTest(
    model: MotorcycleModel,
    scenario: 'healthy' | 'weak_battery' | 'bad_regulator' = 'healthy'
  ): Promise<{
    restingV: number;
    crankingMinV: number;
    idleChargeV: number;
    loadChargeV: number;
    batteryVerdict: 'pass' | 'warning' | 'fail';
    chargingVerdict: 'pass' | 'warning' | 'fail';
    summaryTh: string;
    samples: Array<{ phase: string; voltage: number }>;
    timestamp: string;
  }> {
    this.logBus('TX', 'ATRV', `เริ่มทดสอบระบบแบตเตอรี่และแผ่นชาร์จ (${model.name})`);

    if (this.mode !== 'simulation') {
      const samples: Array<{ phase: string; voltage: number }> = [];
      const readV = async () => {
        const raw = await this.sendCommand('ATRV', 1000);
        const v = parseFloat(raw.replace(/[^0-9.]/g, ''));
        return Number.isFinite(v) ? Number(v.toFixed(2)) : 12.5;
      };
      const v1 = await readV();
      samples.push({ phase: 'ก่อนสตาร์ท', voltage: v1 });
      await new Promise((r) => setTimeout(r, 700));
      const v2 = await readV();
      samples.push({ phase: 'ขณะสตาร์ท', voltage: v2 });
      await new Promise((r) => setTimeout(r, 700));
      const v3 = await readV();
      samples.push({ phase: 'เดินเบา', voltage: v3 });
      await new Promise((r) => setTimeout(r, 700));
      const v4 = await readV();
      samples.push({ phase: 'เร่ง 4,000 RPM', voltage: v4 });

      const batteryVerdict = v1 >= 12.4 && v2 >= 9.8 ? 'pass' : v1 >= 12.0 ? 'warning' : 'fail';
      const chargingVerdict =
        v4 >= 13.5 && v4 <= 14.8 ? 'pass' : v4 > 15.0 || v4 < 12.8 ? 'fail' : 'warning';
      return {
        restingV: v1,
        crankingMinV: v2,
        idleChargeV: v3,
        loadChargeV: v4,
        batteryVerdict,
        chargingVerdict,
        summaryTh:
          batteryVerdict === 'pass' && chargingVerdict === 'pass'
            ? 'แรงดันแบตเตอรี่และระบบชาร์จไฟอยู่ในเกณฑ์มาตรฐาน'
            : 'ตรวจพบแรงดันนอกเกณฑ์ กรุณาตรวจสอบแบตเตอรี่ ขั้วไฟ และแผ่นชาร์จตามค่าที่วัดได้',
        samples,
        timestamp: nowTimeString()
      };
    }

    await new Promise((r) => setTimeout(r, 1000));
    const profiles = {
      healthy: {
        restingV: 12.68,
        crankingMinV: 10.65,
        idleChargeV: 13.85,
        loadChargeV: 14.32,
        samples: [
          { phase: 'ดับเครื่อง', voltage: 12.68 },
          { phase: 'เปิดกุญแจ ON', voltage: 12.45 },
          { phase: 'กดสตาร์ท (ต่ำสุด)', voltage: 10.65 },
          { phase: 'เครื่องติด', voltage: 13.42 },
          { phase: 'เดินเบา', voltage: 13.85 },
          { phase: 'เร่ง 4,000 RPM', voltage: 14.32 },
          { phase: 'เปิดไฟสูงโหลด', voltage: 14.12 }
        ],
        batteryVerdict: 'pass' as const,
        chargingVerdict: 'pass' as const,
        summaryTh:
          'แบตเตอรี่และระบบชาร์จทำงานสมบูรณ์ (ไฟขณะสตาร์ทไม่ตกต่ำกว่า 9.8V และแผ่นชาร์จคุมไฟนิ่งที่ 14.32V)'
      },
      weak_battery: {
        restingV: 11.82,
        crankingMinV: 8.65,
        idleChargeV: 13.62,
        loadChargeV: 14.18,
        samples: [
          { phase: 'ดับเครื่อง', voltage: 11.82 },
          { phase: 'เปิดกุญแจ ON', voltage: 11.48 },
          { phase: 'กดสตาร์ท (ต่ำสุด)', voltage: 8.65 },
          { phase: 'เครื่องติด', voltage: 13.15 },
          { phase: 'เดินเบา', voltage: 13.62 },
          { phase: 'เร่ง 4,000 RPM', voltage: 14.18 },
          { phase: 'เปิดไฟสูงโหลด', voltage: 13.88 }
        ],
        batteryVerdict: 'fail' as const,
        chargingVerdict: 'pass' as const,
        summaryTh:
          'แบตเตอรี่เสื่อมสภาพเก็บไฟไม่อยู่ (ไฟตกเหลือ 8.65V ขณะกดสตาร์ท เสี่ยงกล่องตัดสตาร์ท/เกิดโค้ด P0562) ส่วนแผ่นชาร์จยังทำงานปกติ แนะนำเปลี่ยนแบตเตอรี่ใหม่'
      },
      bad_regulator: {
        restingV: 12.45,
        crankingMinV: 10.22,
        idleChargeV: 14.95,
        loadChargeV: 16.15,
        samples: [
          { phase: 'ดับเครื่อง', voltage: 12.45 },
          { phase: 'เปิดกุญแจ ON', voltage: 12.25 },
          { phase: 'กดสตาร์ท (ต่ำสุด)', voltage: 10.22 },
          { phase: 'เครื่องติด', voltage: 14.65 },
          { phase: 'เดินเบา', voltage: 14.95 },
          { phase: 'เร่ง 4,000 RPM', voltage: 16.15 },
          { phase: 'เปิดไฟสูงโหลด', voltage: 15.82 }
        ],
        batteryVerdict: 'pass' as const,
        chargingVerdict: 'fail' as const,
        summaryTh:
          'เตือนวิกฤต: แรงดันชาร์จพุ่งเกิน 16.15V (Overcharge) แผ่นชาร์จ (Regulator/Rectifier) เสียหาย ต้องเปลี่ยนทันทีเพื่อป้องกันกล่อง ECU ไหม้และแบตเตอรี่บวม'
      }
    };

    const chosen = profiles[scenario];
    this.logBus(
      'RX',
      `REST=${chosen.restingV}V CRANK=${chosen.crankingMinV}V CHG=${chosen.loadChargeV}V`,
      chosen.chargingVerdict === 'fail' ? 'เตือนแรงดันชาร์จผิดปกติ' : 'จบการทดสอบระบบไฟ'
    );
    return {
      ...chosen,
      timestamp: nowTimeString()
    };
  }
}

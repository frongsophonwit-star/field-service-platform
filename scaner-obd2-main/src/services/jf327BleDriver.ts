export type ObdConnectionState = 'DISCONNECTED' | 'CONNECTING' | 'CONNECTED' | 'RECONNECTING';
export type ProtocolEra = 'AUTO' | 'LEGACY_KLINE_2000_2007' | 'STANDARD_CAN_2008_2027';

export interface ObdLogEntry {
  id: number;
  time: string;
  dir: 'TX' | 'RX' | 'SYS';
  text: string;
}

export interface ObdDriverStatus {
  state: ObdConnectionState;
  deviceName: string;
  firmwareVersion: string;
  echoStillEnabled: boolean;
  batteryVoltage: number | null;
  isCrankingVoltageDrop: boolean;
  protocolDescription: string;
  protocolEra: ProtocolEra;
  recommendedPollIntervalMs: number;
  lastError: string | null;
}

interface BleCharacteristicLike {
  uuid: string;
  properties: {
    read?: boolean;
    write?: boolean;
    writeWithoutResponse?: boolean;
    notify?: boolean;
    indicate?: boolean;
  };
  startNotifications(): Promise<BleCharacteristicLike>;
  addEventListener(type: string, listener: (event: Event) => void): void;
  removeEventListener(type: string, listener: (event: Event) => void): void;
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?(value: BufferSource): Promise<void>;
}

interface BleServiceLike {
  uuid: string;
  getCharacteristics(): Promise<BleCharacteristicLike[]>;
}

interface BleGattServerLike {
  connected: boolean;
  connect(): Promise<BleGattServerLike>;
  disconnect(): void;
  getPrimaryServices(): Promise<BleServiceLike[]>;
}

interface BleDeviceLike {
  id: string;
  name?: string;
  gatt?: BleGattServerLike;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener?(type: string, listener: () => void): void;
}

interface WebBluetoothLike {
  requestDevice(options: {
    acceptAllDevices?: boolean;
    optionalServices?: (number | string)[];
  }): Promise<BleDeviceLike>;
}

const KNOWN_SERVICES: (number | string)[] = [
  0xfff0,
  0xffe0,
  0x18f0,
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

const PREFERRED_WRITE_UUID = '0000fff2-0000-1000-8000-00805f9b34fb';
const PREFERRED_NOTIFY_UUID = '0000fff1-0000-1000-8000-00805f9b34fb';
const MAX_LOG_ENTRIES = 60;

export class Jf327BleDriver {
  private device: BleDeviceLike | null = null;
  private writeChar: BleCharacteristicLike | null = null;
  private notifyChar: BleCharacteristicLike | null = null;
  private readonly encoder = new TextEncoder();
  private readonly decoder = new TextDecoder();

  private rxBuffer = '';
  private activeResolve: ((raw: string) => void) | null = null;
  private activeReject: ((err: Error) => void) | null = null;
  private activeTimer: ReturnType<typeof setTimeout> | null = null;
  private commandQueue: Promise<unknown> = Promise.resolve();
  private intentionalDisconnect = false;
  private isConnecting = false;
  private connSeq = 0;

  private listeners = new Set<(status: ObdDriverStatus) => void>();
  private logListeners = new Set<(logs: ObdLogEntry[]) => void>();
  private logs: ObdLogEntry[] = [];
  private logSeq = 1;

  private status: ObdDriverStatus = {
    state: 'DISCONNECTED',
    deviceName: '',
    firmwareVersion: '',
    echoStillEnabled: false,
    batteryVoltage: null,
    isCrankingVoltageDrop: false,
    protocolDescription: '',
    protocolEra: 'AUTO',
    recommendedPollIntervalMs: 250,
    lastError: null,
  };

  private readonly onDeviceDisconnected = (): void => {
    const seq = this.connSeq;
    if (!this.intentionalDisconnect && this.status.state !== 'DISCONNECTED') {
      void this.handleUnexpectedDisconnect(seq);
    }
  };

  private readonly onNotify = (event: Event): void => {
    const target = event.target as { value?: DataView } | null;
    if (!target?.value) return;
    const chunk = this.decoder.decode(target.value);
    this.rxBuffer += chunk;

    if (this.rxBuffer.includes('>') && this.activeResolve) {
      const full = this.rxBuffer;
      this.rxBuffer = '';
      if (this.activeTimer) clearTimeout(this.activeTimer);
      this.activeTimer = null;
      const resolve = this.activeResolve;
      this.activeResolve = null;
      this.activeReject = null;
      resolve(full);
    }
  };

  public getStatus(): ObdDriverStatus {
    return { ...this.status };
  }

  public getLogs(): ObdLogEntry[] {
    return [...this.logs];
  }

  public clearLogs(): void {
    this.logs = [];
    this.logListeners.forEach((fn) => fn([]));
  }

  public subscribe(listener: (status: ObdDriverStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public subscribeLogs(listener: (logs: ObdLogEntry[]) => void): () => void {
    this.logListeners.add(listener);
    listener(this.getLogs());
    return () => {
      this.logListeners.delete(listener);
    };
  }

  private pushLog(dir: 'TX' | 'RX' | 'SYS', text: string): void {
    const entry: ObdLogEntry = {
      id: this.logSeq++,
      time: new Date().toLocaleTimeString('th-TH', { hour12: false }),
      dir,
      text: text.slice(0, 220),
    };
    const next = [...this.logs, entry];
    this.logs = next.length > MAX_LOG_ENTRIES ? next.slice(next.length - MAX_LOG_ENTRIES) : next;
    const snap = this.getLogs();
    this.logListeners.forEach((fn) => fn(snap));
  }

  private updateStatus(patch: Partial<ObdDriverStatus>): void {
    this.status = { ...this.status, ...patch };
    const snap = this.getStatus();
    this.listeners.forEach((fn) => fn(snap));
  }

  public isWebBluetoothSupported(): boolean {
    const nav = typeof navigator !== 'undefined' ? (navigator as unknown as { bluetooth?: WebBluetoothLike }) : null;
    return Boolean(nav?.bluetooth);
  }

  public async connect(): Promise<ObdDriverStatus> {
    if (this.isConnecting) {
      return this.getStatus();
    }
    const nav = navigator as unknown as { bluetooth?: WebBluetoothLike };
    if (!nav.bluetooth) {
      throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Bluetooth กรุณาเปิดผ่าน Chrome/Edge (หรือ Bluefy บน iPhone/iPad)');
    }

    this.isConnecting = true;
    this.intentionalDisconnect = false;
    const seq = ++this.connSeq;
    this.updateStatus({ state: 'CONNECTING', lastError: null });
    this.pushLog('SYS', 'กำลังค้นหาหัวสแกน BLE...');

    try {
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: KNOWN_SERVICES,
      });

      if (seq !== this.connSeq) {
        return this.getStatus();
      }

      if (this.device?.removeEventListener) {
        this.device.removeEventListener('gattserverdisconnected', this.onDeviceDisconnected);
      }
      this.device = device;
      device.addEventListener('gattserverdisconnected', this.onDeviceDisconnected);

      await this.attachGattAndInit(device, seq);
      return this.getStatus();
    } catch (err) {
      this.cleanupPendingCommand('ยกเลิกการเชื่อมต่อ');
      this.detachNotifyListener();
      const message = err instanceof Error ? err.message : 'เชื่อมต่อหัวสแกนไม่สำเร็จ';
      this.pushLog('SYS', `เชื่อมต่อไม่สำเร็จ: ${message}`);
      this.updateStatus({ state: 'DISCONNECTED', lastError: message });
      throw err;
    } finally {
      this.isConnecting = false;
    }
  }

  private async attachGattAndInit(device: BleDeviceLike, seq: number): Promise<void> {
    if (!device.gatt) {
      throw new Error('อุปกรณ์นี้ไม่รองรับ BLE GATT');
    }

    const server = await device.gatt.connect();
    if (seq !== this.connSeq) {
      server.disconnect();
      return;
    }

    const services = await server.getPrimaryServices();
    let foundWrite: BleCharacteristicLike | null = null;
    let foundNotify: BleCharacteristicLike | null = null;

    for (const svc of services) {
      const chars = await svc.getCharacteristics();
      for (const ch of chars) {
        const uuid = ch.uuid.toLowerCase();
        const p = ch.properties;
        if (uuid === PREFERRED_WRITE_UUID && (p.write || p.writeWithoutResponse)) {
          foundWrite = ch;
        }
        if (uuid === PREFERRED_NOTIFY_UUID && (p.notify || p.indicate)) {
          foundNotify = ch;
        }
      }
    }

    if (!foundWrite || !foundNotify) {
      for (const svc of services) {
        const chars = await svc.getCharacteristics();
        for (const ch of chars) {
          const p = ch.properties;
          if (!foundWrite && (p.write || p.writeWithoutResponse)) foundWrite = ch;
          if (!foundNotify && (p.notify || p.indicate)) foundNotify = ch;
        }
      }
    }

    if (!foundWrite || !foundNotify) {
      throw new Error('ไม่พบท่อ Write/Notify ของหัวสแกน OBD2');
    }

    this.detachNotifyListener();
    this.writeChar = foundWrite;
    this.notifyChar = foundNotify;
    await this.notifyChar.startNotifications();
    this.notifyChar.addEventListener('characteristicvaluechanged', this.onNotify);

    this.updateStatus({
      state: 'CONNECTED',
      deviceName: device.name || 'OBD2 BLE Scanner',
      lastError: null,
    });
    this.pushLog('SYS', `เชื่อมต่อสำเร็จ: ${device.name || 'OBD2 BLE Scanner'}`);

    await this.initializeElm327();
  }

  private async initializeElm327(): Promise<void> {
    const atz = await this.sendCommandSafe('ATZ', 4000);
    const ate0 = await this.sendCommandSafe('ATE0', 2500);
    const echoStillEnabled = ate0.includes('?');

    await this.sendCommandSafe('ATL0', 2000);
    await this.sendCommandSafe('ATS0', 2000);
    await this.sendCommandSafe('ATH0', 2000);
    await this.sendCommandSafe('ATAL', 2000);
    await this.sendCommandSafe('ATSP0', 2000);

    const voltRaw = await this.sendCommandSafe('ATRV', 2500);
    const voltage = this.parseVoltage(voltRaw);
    const dpRaw = await this.sendCommandSafe('ATDP', 2500);
    const era = this.detectProtocolEra(dpRaw);

    this.updateStatus({
      firmwareVersion: atz || 'ELM327',
      echoStillEnabled,
      batteryVoltage: voltage,
      isCrankingVoltageDrop: voltage !== null && voltage > 0 && voltage < 10.5,
      protocolDescription: dpRaw,
      protocolEra: era,
      recommendedPollIntervalMs: era === 'LEGACY_KLINE_2000_2007' ? 750 : 280,
    });
  }

  private detectProtocolEra(dp: string): ProtocolEra {
    const upper = dp.toUpperCase();
    if (upper.includes('9141') || upper.includes('14230') || upper.includes('KWP') || upper.includes('J1850')) {
      return 'LEGACY_KLINE_2000_2007';
    }
    if (upper.includes('CAN') || upper.includes('15765')) {
      return 'STANDARD_CAN_2008_2027';
    }
    return 'AUTO';
  }

  private parseVoltage(raw: string): number | null {
    const match = raw.match(/(\d+(?:\.\d+)?)\s*V/i);
    if (!match) return null;
    const v = Number(match[1]);
    return Number.isFinite(v) ? v : null;
  }

  private async handleUnexpectedDisconnect(seq: number): Promise<void> {
    if (!this.device || seq !== this.connSeq) {
      this.updateStatus({ state: 'DISCONNECTED' });
      return;
    }

    const delays = [1500, 2800, 4500];
    this.cleanupPendingCommand('สัญญาณ BLE หลุดชั่วคราว');
    this.updateStatus({
      state: 'RECONNECTING',
      lastError: 'สัญญาณหลุดชั่วคราว กำลังพยายามเชื่อมต่อกลับอัตโนมัติ...',
    });
    this.pushLog('SYS', 'สัญญาณหลุดชั่วคราว กำลังต่อกลับอัตโนมัติ...');

    for (const ms of delays) {
      if (this.intentionalDisconnect || seq !== this.connSeq) return;
      await new Promise((r) => setTimeout(r, ms));
      if (this.intentionalDisconnect || seq !== this.connSeq) return;
      try {
        await this.attachGattAndInit(this.device, seq);
        return;
      } catch {
        // ลองรอบถัดไป
      }
    }

    if (seq !== this.connSeq) return;
    this.detachNotifyListener();
    this.writeChar = null;
    this.pushLog('SYS', 'ต่อกลับไม่สำเร็จ กรุณากดเชื่อมต่อใหม่');
    this.updateStatus({
      state: 'DISCONNECTED',
      lastError: 'เชื่อมต่อกลับอัตโนมัติไม่สำเร็จ (อาจถอดปลั๊กแล้ว) กรุณากดเชื่อมต่อใหม่',
    });
  }

  private cleanupPendingCommand(reason: string): void {
    if (this.activeTimer) clearTimeout(this.activeTimer);
    this.activeTimer = null;
    this.rxBuffer = '';
    if (this.activeReject) {
      const reject = this.activeReject;
      this.activeResolve = null;
      this.activeReject = null;
      reject(new Error(reason));
    } else {
      this.activeResolve = null;
      this.activeReject = null;
    }
  }

  private detachNotifyListener(): void {
    if (this.notifyChar) {
      this.notifyChar.removeEventListener('characteristicvaluechanged', this.onNotify);
    }
    this.notifyChar = null;
  }

  public disconnect(): void {
    this.intentionalDisconnect = true;
    this.isConnecting = false;
    this.connSeq++;
    this.cleanupPendingCommand('ตัดการเชื่อมต่อแล้ว');
    this.detachNotifyListener();
    if (this.device?.removeEventListener) {
      this.device.removeEventListener('gattserverdisconnected', this.onDeviceDisconnected);
    }
    if (this.device?.gatt?.connected) {
      this.device.gatt.disconnect();
    }
    this.writeChar = null;
    this.pushLog('SYS', 'ตัดการเชื่อมต่อเรียบร้อย');
    this.updateStatus({ state: 'DISCONNECTED', lastError: null });
  }

  public async sendCommandSafe(command: string, timeoutMs = 2500): Promise<string> {
    try {
      return await this.sendCommand(command, timeoutMs);
    } catch {
      return '';
    }
  }

  public sendCommand(command: string, timeoutMs = 4500): Promise<string> {
    const cleanCmd = command.trim().toUpperCase();
    const run = async (): Promise<string> => {
      if (!this.writeChar || this.status.state !== 'CONNECTED') {
        throw new Error('ยังไม่ได้เชื่อมต่อหัวสแกน OBD2');
      }

      this.rxBuffer = '';
      this.pushLog('TX', cleanCmd);

      const rawPromise = new Promise<string>((resolve, reject) => {
        this.activeResolve = resolve;
        this.activeReject = reject;
        this.activeTimer = setTimeout(() => {
          this.activeTimer = null;
          this.rxBuffer = '';
          this.activeResolve = null;
          this.activeReject = null;
          this.pushLog('SYS', `Timeout: ${cleanCmd} (${timeoutMs}ms)`);
          reject(new Error(`คำสั่ง ${cleanCmd} หมดเวลารอตอบกลับ (${timeoutMs}ms)`));
        }, timeoutMs);
      });

      const payload = this.encoder.encode(`${cleanCmd}\r`);
      if (this.writeChar.properties.writeWithoutResponse && this.writeChar.writeValueWithoutResponse) {
        await this.writeChar.writeValueWithoutResponse(payload);
      } else {
        await this.writeChar.writeValue(payload);
      }

      const raw = await rawPromise;
      const cleaned = this.cleanElmResponse(raw, cleanCmd);
      this.pushLog('RX', cleaned.replace(/\n/g, ' | ') || '(empty)');
      return cleaned;
    };

    const next = this.commandQueue.then(run, run);
    this.commandQueue = next.catch(() => undefined);
    return next;
  }

  public cleanElmResponse(raw: string, sentCommand: string): string {
    const normalizedSent = sentCommand.replace(/\s+/g, '').toUpperCase();
    const lines = raw
      .replace(/>/g, '')
      .split(/[\r\n]+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .filter((line) => {
        const compact = line.replace(/\s+/g, '').toUpperCase();
        if (compact === normalizedSent) return false;
        if (compact.startsWith('SEARCHING')) return false;
        return true;
      });

    return lines.join('\n').trim();
  }
}
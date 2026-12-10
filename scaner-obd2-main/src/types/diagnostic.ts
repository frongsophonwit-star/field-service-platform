export type ConnectionMode = 'simulation' | 'serial' | 'bluetooth';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export type ConnectorType =
  | 'honda-4pin'
  | 'euro5-6pin'
  | 'yamaha-3pin'
  | 'yamaha-4pin'
  | 'kawasaki-6pin'
  | 'suzuki-6pin'
  | 'obd2-16pin';

export type CodeStandard = 'OBD2' | 'HONDA_BLINK' | 'YAMAHA_YDT' | 'SUZUKI_SDS' | 'KAWASAKI_KDS';

export type FaultSeverity = 'critical' | 'warning' | 'info';

export type FaultState = 'active' | 'pending' | 'history';

export type SystemCategory =
  | 'เชื้อเพลิงและหัวฉีด'
  | 'เซ็นเซอร์ลิ้นเร่งและอากาศ'
  | 'จุดระเบิดและเพลาข้อเหวี่ยง'
  | 'อุณหภูมิและระบายความร้อน'
  | 'ไอเสียและ O2 เซ็นเซอร์'
  | 'ระบบไฟฟ้าและกล่อง ECM'
  | 'ความปลอดภัยและ ABS'
  | 'สมาร์ทคีย์และระบบสื่อสาร CAN';

export type ServiceLogAction = 'scan' | 'clear' | 'actuator' | 'battery' | 'special';

export type ActuatorId =
  | 'injector'
  | 'ignition_coil'
  | 'fuel_pump'
  | 'cooling_fan'
  | 'iacv_sweep'
  | 'vva_solenoid';

export interface ActuatorTestResult {
  actuatorId: ActuatorId;
  name: string;
  commandHex: string;
  status: 'pass' | 'warning' | 'fail';
  measuredDetail: string;
  timestamp: string;
}

export interface BatteryTestResult {
  restingV: number;
  crankingMinV: number;
  idleChargeV: number;
  loadChargeV: number;
  batteryVerdict: 'pass' | 'warning' | 'fail';
  chargingVerdict: 'pass' | 'warning' | 'fail';
  summaryTh: string;
  samples: Array<{ phase: string; voltage: number }>;
  timestamp: string;
}

export interface DtcDefinition {
  code: string;
  altCode?: string;
  standard: CodeStandard;
  brand?: string;
  titleTh: string;
  titleEn: string;
  system: SystemCategory;
  severity: FaultSeverity;
  symptoms: string[];
  causes: string[];
  repairSteps: string[];
}

export interface FreezeFrameData {
  rpm: number;
  engineTempC: number;
  batteryV: number;
  tpsPercent: number;
  mapKpa: number;
  vehicleSpeedKmh: number;
  timestamp: string;
}

export interface ScannedDtc extends DtcDefinition {
  state: FaultState;
  occurrences: number;
  freezeFrame: FreezeFrameData;
  persistentFault?: boolean;
}

export interface MotorcycleModel {
  id: string;
  brand: string;
  name: string;
  years: string;
  displacementCc: number;
  ecuUnit: string;
  protocol: string;
  connector: ConnectorType;
  connectorLocation: string;
  codeStandards: CodeStandard[];
  defaultSampleCodes: { code: string; state: FaultState; persistentFault?: boolean }[];
  manualResetSteps: string[];
}

export interface LiveSensorData {
  rpm: number;
  batteryV: number;
  engineTempC: number;
  intakeTempC: number;
  tpsPercent: number;
  tpsVoltage: number;
  mapKpa: number;
  o2Voltage: number;
  injectorMs: number;
  ignitionAdvanceDeg: number;
  idleControlSteps: number;
  fuelTrimPercent?: number;
  milOn: boolean;
  timestamp: number;
}

export interface ScanModuleProgress {
  id: string;
  name: string;
  status: 'idle' | 'scanning' | 'ok' | 'fault';
  faultCount: number;
}

export interface ServiceLogEntry {
  id: string;
  ownerId?: string;
  source?: 'cloud' | 'local';
  timestamp: string;
  brand: string;
  modelName: string;
  ecuUnit: string;
  plateOrVin: string;
  plateNormalized?: string;
  connectionMode: ConnectionMode;
  action: ServiceLogAction;
  codesFound: string[];
  codesCleared: string[];
  remainingCodes: string[];
  technicianNote: string;
}

export interface RawBusFrame {
  id: string;
  direction: 'TX' | 'RX';
  payload: string;
  timestamp: string;
  note?: string;
}

export type AdapterTier = 'jf327_elm15' | 'pro_stn' | 'standard_elm' | 'usb_serial' | 'simulation';

export interface AdapterHardwareInfo {
  displayName: string;
  chipset: string;
  firmware: string;
  tier: AdapterTier;
  activeProtocol: string;
  batteryVoltage: number | null;
  supportsExtendedUds: boolean;
}

export type MemberPlan = 'free' | 'pro_trial' | 'pro_monthly' | 'pro_yearly';

export type MemberStatus = 'active' | 'cancelled';

export interface MemberProfile {
  ownerId: string;
  plan: MemberPlan;
  status: MemberStatus;
  shopName: string;
  expiresAtIso: string;
  source?: 'cloud' | 'local';
}



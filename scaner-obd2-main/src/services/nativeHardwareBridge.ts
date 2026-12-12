export type TransportRuntimeMode = 'WEB_BLUETOOTH' | 'WEB_SERIAL' | 'CAPACITOR_NATIVE_BLE' | 'CAPACITOR_USB_SERIAL';

export interface HardwareHealthSnapshot {
  runtimeMode: TransportRuntimeMode;
  batteryVoltage: number;
  isCrankingVoltageDrop: boolean;
  packetLossPct: number;
  lastHeartbeatAt: string;
}

/**
 * ตรวจจับสภาพแวดล้อมอัตโนมัติว่ากำลังรันบนเบราว์เซอร์หรือแอปมือถือ APK (Capacitor)
 */
export function detectHardwareRuntime(): TransportRuntimeMode {
  const win = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : {};
  const isCapacitorNative = Boolean(win.Capacitor && (win.Capacitor as { isNativePlatform?: () => boolean }).isNativePlatform?.());

  if (isCapacitorNative) {
    return 'CAPACITOR_NATIVE_BLE';
  }
  if (typeof navigator !== 'undefined' && 'bluetooth' in navigator) {
    return 'WEB_BLUETOOTH';
  }
  return 'WEB_SERIAL';
}

/**
 * ประเมินสุขภาพแรงดันแบตเตอรี่ขณะสแกน (ป้องกันการหลุดจังหวะสตาร์ตรถที่ไฟตกต่ำกว่า 10.5V)
 */
export function evaluateVoltageStability(batteryVoltage: number): HardwareHealthSnapshot {
  const safeVoltage = Math.max(0, Number(batteryVoltage) || 0);
  return {
    runtimeMode: detectHardwareRuntime(),
    batteryVoltage: safeVoltage,
    isCrankingVoltageDrop: safeVoltage > 0 && safeVoltage < 10.5,
    packetLossPct: 0,
    lastHeartbeatAt: new Date().toISOString(),
  };
}

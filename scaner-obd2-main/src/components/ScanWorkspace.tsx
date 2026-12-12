import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Eraser,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  Terminal,
  Wrench
} from 'lucide-react';
import { DtcRepairGuideCard } from './DtcRepairGuideCard';
import repairEcuBatteryImg from '../assets/images/repair_ecu_battery_1796219606281.jpg';
import {
  ConnectionMode,
  ConnectionStatus,
  MotorcycleModel,
  RawBusFrame,
  ScanModuleProgress,
  ScannedDtc
} from '../types/diagnostic';

interface ScanWorkspaceProps {
  model: MotorcycleModel;
  connectionMode: ConnectionMode;
  connectionStatus: ConnectionStatus;
  scannedDtcs: ScannedDtc[];
  hasScanned: boolean;
  isScanning: boolean;
  isClearing: boolean;
  scanModules: ScanModuleProgress[];
  lastScanTime: string | null;
  clearFeedback: { type: 'success' | 'partial' | 'error'; message: string } | null;
  busFrames: RawBusFrame[];
  onConnect: () => void;
  onScan: () => void;
  onClearCodes: () => Promise<void>;
  onInjectFault: (code: string, persistent: boolean) => void;
  onOpenLiveData: () => void;
  onOpenDemo?: () => void;
  onOpenHardwareShop?: () => void;
  onOpenCompatibilityRecheck?: () => void;
  isPro?: boolean;
  onRequestUpgrade?: (featureLabel: string) => void;
}

const INJECTABLE_FAULTS = [
  { code: 'P0122', label: 'P0122 · TPS ลิ้นเร่งแรงดันต่ำ' },
  { code: 'P0118', label: 'P0118 · เซ็นเซอร์ความร้อนขาดวงจร' },
  { code: 'P0131', label: 'P0131 · เซ็นเซอร์ O2 ไอเสีย' },
  { code: 'P0335', label: 'P0335 · เซ็นเซอร์เพลาข้อเหวี่ยง CKP' },
  { code: 'P0505', label: 'P0505 · วาล์วคุมรอบเดินเบา IACV' },
  { code: 'BLINK-52', label: 'BLINK-52 · ฮอนด้า CKP สตาร์ทมือ' },
  { code: 'YDT-12', label: 'YDT-12 · ยามาฮ่า ปลั๊ก CKP/มัดไฟ' }
];

function stateLabel(state: ScannedDtc['state']): { text: string; className: string; glyph: string } {
  switch (state) {
    case 'active':
      return { text: 'โค้ดปัจจุบัน (ไฟโชว์)', className: 'text-rose-600 dark:text-rose-400', glyph: '✖' };
    case 'pending':
      return { text: 'โค้ดรอตรวจสอบ', className: 'text-amber-600 dark:text-amber-400', glyph: '▲' };
    case 'history':
      return { text: 'โค้ดประวัติค้างกล่อง', className: 'text-slate-600 dark:text-slate-400', glyph: '○' };
  }
}

function severityLabel(severity: ScannedDtc['severity']): { text: string; className: string } {
  switch (severity) {
    case 'critical':
      return { text: 'ระดับวิกฤต', className: 'text-rose-600 dark:text-rose-400' };
    case 'warning':
      return { text: 'ระดับเตือน', className: 'text-amber-600 dark:text-amber-400' };
    case 'info':
      return { text: 'ระดับทั่วไป', className: 'text-sky-600 dark:text-sky-400' };
  }
}

export function ScanWorkspace({
  model,
  connectionMode,
  connectionStatus,
  scannedDtcs,
  hasScanned,
  isScanning,
  isClearing,
  scanModules,
  lastScanTime,
  clearFeedback,
  busFrames,
  onConnect,
  onScan,
  onClearCodes,
  onInjectFault,
  onOpenLiveData,
  onOpenDemo,
  onOpenHardwareShop,
  onOpenCompatibilityRecheck,
  isPro = true,
  onRequestUpgrade
}: ScanWorkspaceProps) {
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<'all' | 'active' | 'pending' | 'history'>('all');
  const [showClearModal, setShowClearModal] = useState(false);
  const [showResetGuide, setShowResetGuide] = useState(false);
  const [showBusLog, setShowBusLog] = useState(false);
  const [injectCode, setInjectCode] = useState(INJECTABLE_FAULTS[0].code);
  const [injectPersistent, setInjectPersistent] = useState(false);

  const isConnected = connectionStatus === 'connected';
  const activeCount = scannedDtcs.filter((d) => d.state === 'active').length;
  const pendingCount = scannedDtcs.filter((d) => d.state === 'pending').length;
  const historyCount = scannedDtcs.filter((d) => d.state === 'history').length;

  const filteredDtcs = scannedDtcs.filter((d) => (stateFilter === 'all' ? true : d.state === stateFilter));
  const inspectedDtc =
    filteredDtcs.find((d) => d.code === selectedCode) ?? filteredDtcs[0] ?? null;

  const handleConfirmClear = async () => {
    setShowClearModal(false);
    await onClearCodes();
  };

  return (
    <div className="space-y-6">
      {/* Primary Action Strip & ECU Summary */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>{model.brand}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{model.years}</span>
              <span aria-hidden="true">·</span>
              <span>{model.ecuUnit}</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 mt-1 text-balance">
              {model.name}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span>โปรโตคอล: {model.protocol}</span>
              <span aria-hidden="true">/</span>
              <span>
                สถานะไฟ MIL:{' '}
                <strong
                  className={
                    activeCount > 0
                      ? 'text-rose-600 dark:text-rose-400 font-medium'
                      : 'text-emerald-600 dark:text-emerald-400 font-medium'
                  }
                >
                  {!hasScanned ? 'รอการสแกน' : activeCount > 0 ? 'ไฟเครื่องยนต์ติดโชว์' : 'ปกติ (ไฟดับ)'}
                </strong>
              </span>
              {lastScanTime && (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="font-mono tabular-nums">สแกนล่าสุด {lastScanTime}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!isConnected ? (
              <button
                type="button"
                onClick={onConnect}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                เชื่อมต่อกล่อง ECU
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onScan}
                  disabled={isScanning || isClearing}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isScanning ? 'animate-spin' : ''}`} />
                  {isScanning ? 'กำลังสแกนกล่อง...' : 'สแกนโค้ด ECU'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!isPro) {
                      onRequestUpgrade?.('ลบโค้ดและดับไฟรูปเครื่องยนต์ (Mode 04)');
                      return;
                    }
                    setShowClearModal(true);
                  }}
                  disabled={isScanning || isClearing || (isPro && !hasScanned)}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-md border font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isPro
                      ? 'border-rose-500/50 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-40 text-rose-700 dark:text-rose-300'
                      : 'border-amber-500/50 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {isPro ? <Eraser className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                  {isClearing ? 'กำลังลบโค้ด...' : isPro ? 'ลบโค้ดและรีเซ็ต' : 'ลบโค้ดและรีเซ็ต (Pro)'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* 4-column flat numeric KPI strip separated by hairline borders */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-5 pt-5 border-t border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">โค้ดที่พบทั้งหมด</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50 mt-1">
              {hasScanned ? scannedDtcs.length : '—'}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1.5">รายการ</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">โค้ดปัจจุบัน (Active)</div>
            <div
              className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${
                activeCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-slate-50'
              }`}
            >
              {hasScanned ? activeCount : '—'}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1.5">รายการ</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">โค้ดรอตรวจสอบ (Pending)</div>
            <div
              className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${
                pendingCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-slate-50'
              }`}
            >
              {hasScanned ? pendingCount : '—'}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1.5">รายการ</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">โค้ดประวัติค้างกล่อง</div>
            <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50 mt-1">
              {hasScanned ? historyCount : '—'}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400 ml-1.5">รายการ</span>
            </div>
          </div>
        </div>
      </div>

      {/* Clear / Erase Status Feedback */}
      {clearFeedback && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-3 text-sm flex items-start gap-3 ${
            clearFeedback.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              : clearFeedback.type === 'partial'
              ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200'
          }`}
        >
          {clearFeedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <div className="leading-relaxed">{clearFeedback.message}</div>
        </div>
      )}

      {/* Module-by-Module ECU Scan Progress */}
      {(isScanning || hasScanned) && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-4">
          <div className="flex items-center justify-between gap-4 mb-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              สถานะการตรวจสอบโมดูลภายในกล่อง ECM / ECU
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {scanModules.filter((m) => m.status === 'ok' || m.status === 'fault').length} / {scanModules.length}{' '}
              โมดูล
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {scanModules.map((mod) => (
              <div
                key={mod.id}
                className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A]"
              >
                <span className="text-xs text-slate-800 dark:text-slate-200 truncate">{mod.name}</span>
                <span
                  className={`text-xs font-mono tabular-nums whitespace-nowrap shrink-0 ${
                    mod.status === 'scanning'
                      ? 'text-amber-600 dark:text-amber-400'
                      : mod.status === 'fault'
                      ? 'text-rose-600 dark:text-rose-400 font-semibold'
                      : mod.status === 'ok'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400'
                  }`}
                >
                  {mod.status === 'scanning' && 'กำลังอ่าน...'}
                  {mod.status === 'ok' && '● ปกติ'}
                  {mod.status === 'fault' && `✖ พบ ${mod.faultCount} โค้ด`}
                  {mod.status === 'idle' && 'รอตรวจ'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Results Viewport */}
      {!isConnected ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            {/* Left: Clear 3-Step Getting Started Guide */}
            <div className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div className="space-y-2">
                <div className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  วิธีเริ่มต้นใช้งาน 3 ขั้นตอนง่ายๆ
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-50 text-balance">
                  เสียบสายสแกน บิดกุญแจ ON แล้วเช็คโค้ดกล่อง ECU ได้ทันที
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  เมื่อพบโค้ดผิดปกติ แอปจะแสดงความหมายภาษาไทย พร้อมรูปภาพจุดตรวจเช็คและขั้นตอนการแก้ไขทีละข้อให้ทำตามได้ทันที
                </p>
              </div>

              <ol className="space-y-2.5 text-sm">
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 mt-0.5 shrink-0">
                    01.
                  </span>
                  <span className="text-slate-700 dark:text-slate-300 leading-snug">
                    <strong className="text-slate-900 dark:text-slate-100">เสียบสายแปลงปลั๊กและหัวอ่าน OBD2</strong>{' '}
                    (รองรับ JFIND JF327 Scanner BLE, Vgate, vLinker) เข้ากับปลั๊กสแกนของรุ่น {model.name}
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 mt-0.5 shrink-0">
                    02.
                  </span>
                  <span className="text-slate-700 dark:text-slate-300 leading-snug">
                    <strong className="text-slate-900 dark:text-slate-100">บิดสวิตช์กุญแจไปตำแหน่ง ON</strong>{' '}
                    (ไม่ต้องสตาร์ทเครื่อง) เปิด Bluetooth บนมือถือแล้วกดปุ่มเชื่อมต่อด้านล่าง
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="font-mono text-xs font-semibold text-amber-600 dark:text-amber-400 mt-0.5 shrink-0">
                    03.
                  </span>
                  <span className="text-slate-700 dark:text-slate-300 leading-snug">
                    <strong className="text-slate-900 dark:text-slate-100">สแกนอ่านโค้ด ดูภาพวิธีแก้ไข และลบโค้ด</strong>{' '}
                    เพื่อดับไฟเครื่องยนต์ (MIL) พร้อมบันทึกประวัติรถลูกค้า
                  </span>
                </li>
              </ol>

              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onConnect}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    เชื่อมต่อและเริ่มสแกนรถจริง
                  </button>
                  {onOpenDemo && (
                    <button
                      type="button"
                      onClick={onOpenDemo}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      ทดลองดูตัวอย่างวิธีแก้โค้ด (Demo)
                    </button>
                  )}
                </div>

                {(onOpenHardwareShop || onOpenCompatibilityRecheck) && (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                    {onOpenHardwareShop && (
                      <button
                        type="button"
                        onClick={onOpenHardwareShop}
                        className="inline-flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        เลือกซื้อชุดหัวอ่าน JFIND JF327 BLE + สายแปลง (Shopee)
                      </button>
                    )}
                    {onOpenCompatibilityRecheck && (
                      <button
                        type="button"
                        onClick={onOpenCompatibilityRecheck}
                        className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:underline cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                        รีเช็ค JFIND JF327 BLE และรุ่นสูงขึ้น
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Real Under-Seat ECU & OBD2 Scanner Setup Photo */}
            <div className="lg:col-span-5 relative min-h-[240px] bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800">
              <img
                src={repairEcuBatteryImg}
                alt="ภาพตัวอย่างการเสียบหัวอ่าน OBD2 Bluetooth เข้ากับปลั๊กสแกนสีแดงใต้เบาะรถจักรยานยนต์"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover min-h-[240px]"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 pt-10">
                <div className="text-xs font-semibold text-white">
                  ตัวอย่างการต่อหัวอ่าน OBD2 Bluetooth ที่ปลั๊กใต้เบาะ
                </div>
                <div className="text-[11px] text-slate-200 mt-0.5">
                  ตำแหน่งปลั๊กของ {model.name}: {model.connectorLocation}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : !hasScanned && !isScanning ? (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-10 text-center">
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
            เชื่อมต่อกล่อง {model.ecuUnit} สำเร็จแล้ว
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto mt-2 leading-relaxed">
            กรุณาตรวจสอบว่าเปิดสวิตช์กุญแจตำแหน่ง ON เรียบร้อยแล้ว กดปุ่มด้านล่างเพื่ออ่านรหัสข้อผิดพลาด (Mode 03 / Mode 07)
          </p>
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={onScan}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              เริ่มสแกนโค้ดทั้งหมด
            </button>
          </div>
        </div>
      ) : hasScanned && scannedDtcs.length === 0 ? (
        <div className="rounded-lg border border-emerald-500/30 bg-white dark:bg-[#121821] p-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50">
                  ไม่พบรหัสข้อผิดพลาดในกล่อง ECU / ECM (0 DTCs)
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  ระบบเซ็นเซอร์ หัวฉีด จุดระเบิด และหน่วยความจำกล่องอยู่ในเกณฑ์ปกติ ไฟรูปเครื่องยนต์ (MIL) ปิดสนิท
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onOpenLiveData}
                className="px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                ดูค่าสดเซ็นเซอร์
              </button>
              <button
                type="button"
                onClick={onScan}
                className="px-4 py-2 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                สแกนตรวจสอบซ้ำ
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left DTC List Table */}
          <div className="xl:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                รายการโค้ดผิดปกติ ({filteredDtcs.length})
              </h2>
              <div className="flex items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-[#0D131A]">
                {(
                  [
                    ['all', 'ทั้งหมด'],
                    ['active', 'ปัจจุบัน'],
                    ['pending', 'รอตรวจ'],
                    ['history', 'ประวัติ']
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStateFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      stateFilter === key
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredDtcs.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                ไม่มีรายการโค้ดในหมวดหมู่นี้
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredDtcs.map((dtc) => {
                  const st = stateLabel(dtc.state);
                  const isSelected = inspectedDtc?.code === dtc.code;
                  return (
                    <button
                      key={dtc.code}
                      type="button"
                      onClick={() => setSelectedCode(dtc.code)}
                      className={`w-full text-left p-4 transition-colors flex items-start justify-between gap-3 cursor-pointer ${
                        isSelected
                          ? 'bg-amber-500/10 dark:bg-amber-500/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-mono text-base font-semibold text-slate-900 dark:text-slate-50 tabular-nums">
                            {dtc.code}
                          </span>
                          <span aria-hidden="true" className="text-slate-400">
                            ·
                          </span>
                          <span className={`text-xs font-medium ${st.className}`}>
                            {st.glyph} {st.text}
                          </span>
                        </div>
                        <div className="text-sm text-slate-800 dark:text-slate-200 leading-snug">
                          {dtc.titleTh}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {dtc.system} · พบ {dtc.occurrences} ครั้ง
                          {dtc.persistentFault ? ' · ฮาร์ดแวร์ช็อตค้าง' : ''}
                        </div>
                      </div>
                      <ChevronRight
                        className={`w-4 h-4 mt-1 shrink-0 transition-transform ${
                          isSelected
                            ? 'text-amber-500 translate-x-0.5'
                            : 'text-slate-400'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Detailed Diagnostic Inspector */}
          {inspectedDtc && (
            <div className="xl:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 space-y-5">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                  <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                    {inspectedDtc.code}
                  </span>
                  {inspectedDtc.altCode && (
                    <>
                      <span className="text-slate-400" aria-hidden="true">
                        /
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        เทียบเท่ารหัส {inspectedDtc.altCode}
                      </span>
                    </>
                  )}
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className={`font-medium ${severityLabel(inspectedDtc.severity).className}`}>
                    {severityLabel(inspectedDtc.severity).text}
                  </span>
                  <span className="text-slate-400" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">{inspectedDtc.system}</span>
                </div>

                <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50 mt-1.5">
                  {inspectedDtc.titleTh}
                </h3>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  {inspectedDtc.titleEn}
                </p>
              </div>

              {/* Freeze Frame Snapshot */}
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    ค่า Freeze Frame ขณะเกิดโค้ด
                  </h4>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    บันทึกเมื่อ {inspectedDtc.freezeFrame.timestamp}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A]">
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">รอบเครื่องยนต์</div>
                    <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {(Number(inspectedDtc.freezeFrame?.rpm) || 0).toLocaleString()}{' '}
                      <span className="text-[11px] font-normal text-slate-500">RPM</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">อุณหภูมิเครื่อง</div>
                    <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {inspectedDtc.freezeFrame?.engineTempC ?? '—'}{' '}
                      <span className="text-[11px] font-normal text-slate-500">°C</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">แรงดันแบตเตอรี่</div>
                    <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {(Number(inspectedDtc.freezeFrame?.batteryV) || 0).toFixed(1)}{' '}
                      <span className="text-[11px] font-normal text-slate-500">V</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">ตำแหน่งลิ้นเร่ง TPS</div>
                    <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {(Number(inspectedDtc.freezeFrame?.tpsPercent) || 0).toFixed(1)}{' '}
                      <span className="text-[11px] font-normal text-slate-500">%</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">แรงดันไอดี MAP</div>
                    <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {inspectedDtc.freezeFrame.mapKpa}{' '}
                      <span className="text-[11px] font-normal text-slate-500">kPa</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">ความเร็วรถ</div>
                    <div className="font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {inspectedDtc.freezeFrame.vehicleSpeedKmh}{' '}
                      <span className="text-[11px] font-normal text-slate-500">กม./ชม.</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Symptoms & Probable Causes */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    อาการที่พบได้บ่อย
                  </h4>
                  <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                    {inspectedDtc.symptoms.map((sym, i) => (
                      <li key={i} className="leading-relaxed">
                        {i + 1}. {sym}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                    สาเหตุที่เป็นไปได้
                  </h4>
                  <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                    {inspectedDtc.causes.map((cause, i) => (
                      <li key={i} className="leading-relaxed">
                        {i + 1}. {cause}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Visual Illustrated Repair Guide with Real Workshop Photo & Interactive Step Checklist */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                <DtcRepairGuideCard
                  dtc={inspectedDtc}
                  isPro={isPro}
                  onRequestUpgrade={onRequestUpgrade}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Secondary Workshop Utilities: Manual Reset Guide, Bench Fault Simulator, Raw Protocol Bus */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Brand-Specific Manual Reset Guide */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                ขั้นตอนรีเซ็ตกล่อง ECM / ลิ้นเร่ง ({model.brand})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                คู่มือทำ TPS / ISC Learning Reset หลังลบโค้ดหรือล้างเรือนลิ้นเร่ง
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowResetGuide((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" />
              {showResetGuide ? 'ซ่อนขั้นตอน' : 'ดูขั้นตอน'}
            </button>
          </div>
          {showResetGuide && (
            <ol className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-sm text-slate-700 dark:text-slate-300">
              {model.manualResetSteps.map((step, i) => (
                <li key={i} className="flex items-start gap-2.5 leading-relaxed">
                  <span className="font-mono text-xs text-amber-600 dark:text-amber-400 font-semibold mt-0.5">
                    0{i + 1}.
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Bench Simulation Fault Injector / Bus Inspector */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 space-y-4">
          {connectionMode === 'simulation' ? (
            <div>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    จำลองโค้ดเสียเพื่อทดสอบการสแกนและลบโค้ด
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    ใช้ในโหมดจำลองหน้างานเพื่อทดสอบพฤติกรรมโค้ดชั่วคราวกับโค้ดฮาร์ดแวร์ช็อต
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <select
                  value={injectCode}
                  onChange={(e) => setInjectCode(e.target.value)}
                  aria-label="เลือกรหัสโค้ดจำลอง"
                  className="flex-1 min-w-0 px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-xs text-slate-900 dark:text-slate-100"
                >
                  {INJECTABLE_FAULTS.map((f) => (
                    <option key={f.code} value={f.code}>
                      {f.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!isConnected}
                  onClick={() => onInjectFault(injectCode, injectPersistent)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  เพิ่มโค้ดเข้ากล่อง
                </button>
              </div>
              <label className="mt-2.5 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={injectPersistent}
                  onChange={(e) => setInjectPersistent(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 accent-amber-500"
                />
                <span>จำลองอาการสายไฟขาด/ช็อตจริง (สั่งลบโค้ดแล้วโค้ดจะยังคงค้างอยู่)</span>
              </label>
            </div>
          ) : (
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                โหมดสื่อสารฮาร์ดแวร์จริง ({connectionMode === 'serial' ? 'USB Serial' : 'Bluetooth BLE'})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                ระบบส่งคำสั่งมาตรฐาน ELM327 OBD-II (Mode 03, Mode 07, Mode 04) ตรงสู่กล่อง ECU ผ่านสายแปลงปลั๊กรถจักรยานยนต์
              </p>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              บันทึกแพ็กเก็ตสื่อสาร OBD2 / K-Line ({busFrames.length} เฟรม)
            </span>
            <button
              type="button"
              onClick={() => setShowBusLog((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" />
              {showBusLog ? 'ซ่อนบันทึกคำสั่ง' : 'ดูบันทึกคำสั่ง'}
            </button>
          </div>

          {showBusLog && (
            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 p-3 max-h-44 overflow-y-auto font-mono text-[11px] space-y-1">
              {busFrames.length === 0 ? (
                <div className="text-slate-500">ยังไม่มีข้อมูลสื่อสารบนบัส</div>
              ) : (
                busFrames.slice(-20).map((f) => (
                  <div key={f.id} className="flex items-start gap-2 leading-snug">
                    <span className="text-slate-500 tabular-nums shrink-0">{f.timestamp}</span>
                    <span
                      className={`font-semibold shrink-0 ${
                        f.direction === 'TX' ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      {f.direction}
                    </span>
                    <span className="text-slate-100 break-all">{f.payload}</span>
                    {f.note && <span className="text-slate-400 ml-auto shrink-0">{f.note}</span>}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modal for Clear DTCs & Reset ECM */}
      {showClearModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-modal-title"
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-6 space-y-4">
            <div className="flex items-start gap-3">
              <RotateCcw className="w-5 h-5 text-rose-500 mt-0.5 shrink-0" />
              <div>
                <h3
                  id="clear-modal-title"
                  className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50"
                >
                  ยืนยันการลบโค้ดและรีเซ็ตกล่อง ECM
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  ระบบจะส่งคำสั่ง OBD-II Mode 04 เพื่อล้างรหัสข้อผิดพลาดทั้งหมด ({scannedDtcs.length} รายการ)
                  ล้างค่า Freeze Frame และดับไฟเตือนรูปเครื่องยนต์ (MIL)
                </p>
              </div>
            </div>

            <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-3.5 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                ข้อควรตรวจสอบก่อนกดลบโค้ด:
              </div>
              <div>1. บิดสวิตช์กุญแจให้อยู่ในตำแหน่ง ON แต่ต้องดับเครื่องยนต์</div>
              <div>2. ตรวจสอบแรงดันแบตเตอรี่ไม่ต่ำกว่า 12.0V เพื่อป้องกันการสื่อสารหลุด</div>
              <div>3. หากสายไฟหรือเซ็นเซอร์ยังชำรุดจริง โค้ดจะกลับมาโชว์ใหม่หลังเปิดสวิตช์</div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowClearModal(false)}
                className="px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                className="px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                ยืนยันลบโค้ดทั้งหมด
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

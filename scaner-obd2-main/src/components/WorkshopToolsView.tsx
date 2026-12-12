import { useState } from 'react';
import {
  Activity,
  BatteryCharging,
  CheckCircle2,
  Crown,
  Fan,
  Flame,
  Fuel,
  Gauge,
  Lock,
  Mountain,
  Play,
  RotateCcw,
  Sliders,
  Zap
} from 'lucide-react';
import {
  ActuatorId,
  ActuatorTestResult,
  BatteryTestResult,
  ConnectionMode,
  ConnectionStatus,
  MotorcycleModel
} from '../types/diagnostic';

interface WorkshopToolsViewProps {
  model: MotorcycleModel;
  connectionMode: ConnectionMode;
  connectionStatus: ConnectionStatus;
  onConnect: () => void;
  onRunActuator: (id: ActuatorId) => Promise<ActuatorTestResult>;
  onRunSpecial: (
    fnType: 'tps_reset' | 'isc_reset' | 'altitude_mode' | 'oil_reset',
    altitudeLevel?: number
  ) => Promise<{ ok: boolean; title: string; detail: string; commandHex: string }>;
  onRunBatteryTest: (
    scenario: 'healthy' | 'weak_battery' | 'bad_regulator'
  ) => Promise<BatteryTestResult>;
  isPro?: boolean;
  onRequestUpgrade?: (featureLabel: string) => void;
}

type ToolSubTab = 'actuators' | 'special' | 'battery';

const ACTUATOR_ITEMS: Array<{
  id: ActuatorId;
  title: string;
  subtitle: string;
  caution: string;
  icon: typeof Fuel;
}> = [
  {
    id: 'injector',
    title: 'ทดสอบหัวฉีดน้ำมันเชื้อเพลิง (Injector)',
    subtitle: 'สั่งยิงสัญญาณหัวฉีด 5 จังหวะเพื่อตรวจขดลวดและฟังเสียงคลิก',
    caution: 'บิดกุญแจ ON · ดับเครื่องยนต์ก่อนทดสอบ',
    icon: Fuel
  },
  {
    id: 'ignition_coil',
    title: 'ทดสอบคอยล์จุดระเบิด (Ignition Coil)',
    subtitle: 'สั่งจุดระเบิด 3 ครั้งเพื่อตรวจประกายไฟหัวเทียนและคอยล์',
    caution: 'ถอดหัวเทียนจี้โครงรถก่อนกดสั่งเทส',
    icon: Flame
  },
  {
    id: 'fuel_pump',
    title: 'ทดสอบปั๊มน้ำมันเชื้อเพลิง (ปั๊มติ๊ก)',
    subtitle: 'สั่งปั๊มติ๊กทำงานต่อเนื่อง 3 วินาทีเพื่อเช็คเสียงและแรงดันน้ำมัน',
    caution: 'ตรวจสอบว่ามีน้ำมันในถังก่อนทดสอบ',
    icon: Gauge
  },
  {
    id: 'cooling_fan',
    title: 'ทดสอบพัดลมหม้อน้ำ (Radiator Fan)',
    subtitle: 'สั่งรีเลย์พัดลมหมุน 5 วินาทีเพื่อเช็คตัวพัดลมและฟิวส์',
    caution: 'ระวังมือและสายไฟใกล้ใบพัดลม',
    icon: Fan
  },
  {
    id: 'iacv_sweep',
    title: 'ทดสอบวาล์วคุมรอบเดินเบา (IACV / ISC)',
    subtitle: 'สั่งกวาดสเต็ปเปอร์มอเตอร์ 0 → 100 → 28 เพื่อเช็คอาการแกนฝืด',
    caution: 'เหมาะสำหรับตรวจหลังล้างเรือนลิ้นเร่ง',
    icon: Sliders
  },
  {
    id: 'vva_solenoid',
    title: 'ทดสอบโซลินอยด์ VVA / Purge & ไฟ MIL',
    subtitle: 'สั่งกระตุ้นโซลินอยด์วาล์วแปรผันและไฟเตือนเครื่องยนต์ 5 ครั้ง',
    caution: 'ใช้แยกอาการสายไฟขาดหรือโซลินอยด์ค้าง',
    icon: Zap
  }
];

const ALTITUDE_MODES = [
  { level: 1, range: '0 – 2,000 เมตร', label: 'Mode 1 (มาตรฐานพื้นราบไทย)', trim: '0% (ค่าโรงงาน)' },
  { level: 2, range: '2,000 – 2,500 เมตร', label: 'Mode 2 (ดอยสูง / ยอดดอยอินทนนท์)', trim: '-6% น้ำมัน' },
  { level: 3, range: '2,500 – 3,500 เมตร', label: 'Mode 3 (ที่ราบสูงมาก)', trim: '-12% น้ำมัน' },
  { level: 4, range: '> 3,500 เมตร', label: 'Mode 4 (ภูเขาสูงพิเศษ)', trim: '-18% น้ำมัน' }
];

export function WorkshopToolsView({
  model,
  connectionMode,
  connectionStatus,
  onConnect,
  onRunActuator,
  onRunSpecial,
  onRunBatteryTest,
  isPro = true,
  onRequestUpgrade
}: WorkshopToolsViewProps) {
  const [subTab, setSubTab] = useState<ToolSubTab>('actuators');
  const [runningActuator, setRunningActuator] = useState<ActuatorId | null>(null);
  const [actuatorResults, setActuatorResults] = useState<Partial<Record<ActuatorId, ActuatorTestResult>>>({});

  const [altitudeLevel, setAltitudeLevel] = useState<number>(1);
  const [runningSpecial, setRunningSpecial] = useState<string | null>(null);
  const [specialResult, setSpecialResult] = useState<{
    ok: boolean;
    title: string;
    detail: string;
    commandHex: string;
  } | null>(null);

  const [batteryScenario, setBatteryScenario] = useState<'healthy' | 'weak_battery' | 'bad_regulator'>('healthy');
  const [runningBattery, setRunningBattery] = useState(false);
  const [batteryResult, setBatteryResult] = useState<BatteryTestResult | null>(null);
  const [toolError, setToolError] = useState<string | null>(null);

  if (connectionStatus !== 'connected') {
    return (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-10 text-center space-y-4">
        {!isPro && (
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
            <Crown className="w-3.5 h-3.5" />
            <span>โหมดเครื่องมือช่างขั้นสูงสำหรับสมาชิก MotoDiag Pro</span>
          </div>
        )}
        <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
          เชื่อมต่อกล่อง ECU ก่อนใช้งานโหมดทดสอบอุปกรณ์และรีเซ็ต
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
          ฟังก์ชัน Actuator Test, TPS/ISC Reset, โหมดความสูง 1–4 และทดสอบแบตเตอรี่/แผ่นชาร์จ ต้องเชื่อมต่อกับกล่อง ECU
          {!isPro ? ' และใช้สิทธิ์สมาชิก MotoDiag Pro' : ' ก่อน'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onConnect}
            className="px-5 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
          >
            เชื่อมต่อกล่อง ECU
          </button>
          {!isPro && (
            <button
              type="button"
              onClick={() =>
                onRequestUpgrade?.('เทสแอคชูเอเตอร์, รีเซ็ต TPS/ISC และทดสอบแบตเตอรี่/แผ่นชาร์จ')
              }
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-medium text-sm cursor-pointer"
            >
              <Crown className="w-4 h-4 text-amber-500" />
              ดูแพ็กเกจสมาชิก Pro
            </button>
          )}
        </div>
      </div>
    );
  }

  const triggerActuator = async (id: ActuatorId) => {
    if (!isPro) {
      onRequestUpgrade?.('สั่งทดสอบอุปกรณ์แอคชูเอเตอร์ (Active Test)');
      return;
    }
    setToolError(null);
    setRunningActuator(id);
    try {
      const res = await onRunActuator(id);
      setActuatorResults((prev) => ({ ...prev, [id]: res }));
    } catch (err) {
      setToolError(err instanceof Error ? err.message : 'สั่งทดสอบแอคชูเอเตอร์ไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ ECU');
    } finally {
      setRunningActuator(null);
    }
  };

  const triggerSpecial = async (
    fnType: 'tps_reset' | 'isc_reset' | 'altitude_mode' | 'oil_reset'
  ) => {
    if (!isPro) {
      onRequestUpgrade?.('รีเซ็ตพิเศษ TPS / ISC / โหมดความสูง 1–4 / Oil Reset');
      return;
    }
    setToolError(null);
    setRunningSpecial(fnType);
    try {
      const res = await onRunSpecial(fnType, altitudeLevel);
      setSpecialResult(res);
    } catch (err) {
      setToolError(err instanceof Error ? err.message : 'ส่งคำสั่งรีเซ็ตไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ ECU');
    } finally {
      setRunningSpecial(null);
    }
  };

  const triggerBatteryTest = async () => {
    if (!isPro) {
      onRequestUpgrade?.('ทดสอบแบตเตอรี่ แรงดันสตาร์ท และแผ่นชาร์จ');
      return;
    }
    setToolError(null);
    setRunningBattery(true);
    try {
      const res = await onRunBatteryTest(batteryScenario);
      setBatteryResult(res);
    } catch (err) {
      setToolError(err instanceof Error ? err.message : 'ทดสอบระบบแบตเตอรี่ไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ');
    } finally {
      setRunningBattery(false);
    }
  };

  // SVG Battery Voltage Chart geometry
  const chartW = 680;
  const chartH = 190;
  const padL = 42;
  const padR = 20;
  const padT = 18;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const minV = 7.5;
  const maxV = 16.5;
  const vToY = (v: number) =>
    padT + (1 - Math.max(0, Math.min(1, (v - minV) / (maxV - minV)))) * plotH;

  return (
    <div className="space-y-5">
      {toolError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-950/60 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-2"
        >
          <span>{toolError}</span>
          <button
            type="button"
            onClick={() => setToolError(null)}
            className="text-rose-300 hover:text-white font-semibold"
          >
            ปิด
          </button>
        </div>
      )}
      {/* Sub-navigation Toolbar */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            เครื่องมือช่างขั้นสูง · {model.brand} {model.name}
          </div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50 mt-0.5">
            สั่งทดสอบอุปกรณ์ รีเซ็ตพิเศษ และตรวจระบบแบตเตอรี่/ชาร์จ
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-[#0D131A] shrink-0">
          {(
            [
              { id: 'actuators' as const, label: '1. เทสแอคชูเอเตอร์' },
              { id: 'special' as const, label: '2. รีเซ็ตและปรับจูนพิเศษ' },
              { id: 'battery' as const, label: '3. เทสแบตและแผ่นชาร์จ' }
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-sm text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === t.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Pro Upgrade Banner when viewing Workshop Tools on Free Plan */}
      {!isPro && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200">
            <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <strong>เครื่องมือช่างขั้นสูงสงวนสิทธิ์สำหรับสมาชิก MotoDiag Pro</strong> — คุณสามารถดูรายการคำสั่งทดสอบทั้งหมดได้ และสมัครทดลองใช้ฟรี 7 วันเพื่อสั่งยิงหัวฉีด รีเซ็ต TPS/ISC และเทสแผ่นชาร์จได้ทันที
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onRequestUpgrade?.('เทสแอคชูเอเตอร์, รีเซ็ต TPS/ISC และทดสอบแบต/แผ่นชาร์จ')
            }
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Crown className="w-3.5 h-3.5" />
            ปลดล็อก MotoDiag Pro
          </button>
        </div>
      )}

      {/* 1. ACTUATOR / ACTIVE TEST */}
      {subTab === 'actuators' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ACTUATOR_ITEMS.map((item) => {
            const Icon = item.icon;
            const res = actuatorResults[item.id];
            const isRunning = runningActuator === item.id;
            return (
              <div
                key={item.id}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <Icon className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{item.title}</span>
                    </div>
                    {res && (
                      <span
                        className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                          res.status === 'pass'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {res.status === 'pass' ? '● ผ่าน' : '▲ ตรวจสอบ'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.subtitle}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-500">
                    ข้อควรระวัง: {item.caution}
                  </p>
                </div>

                {res && (
                  <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      <span>CMD: {res.commandHex}</span>
                      <span className="tabular-nums">{res.timestamp}</span>
                    </div>
                    <div className="text-slate-800 dark:text-slate-200 leading-relaxed">
                      {res.measuredDetail}
                    </div>
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={runningActuator !== null}
                    onClick={() => void triggerActuator(item.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-opacity whitespace-nowrap shrink-0 cursor-pointer ${
                      isPro
                        ? 'bg-slate-900 dark:bg-slate-100 hover:opacity-90 disabled:opacity-40 text-white dark:text-slate-900'
                        : 'border border-amber-500/50 bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {isPro ? <Play className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                    {isRunning ? 'กำลังสั่งทำงาน...' : isPro ? 'เริ่มสั่งทดสอบ' : 'ปลดล็อกเพื่อสั่งทดสอบ (Pro)'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 2. SPECIAL RESET & CALIBRATION FUNCTIONS */}
      {subTab === 'special' && (
        <div className="space-y-4">
          {specialResult && (
            <div
              role="status"
              className={`rounded-lg border px-4 py-3.5 text-sm flex items-start gap-3 ${
                specialResult.ok
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {specialResult.title}{' '}
                  <span className="font-mono text-xs font-normal opacity-80">
                    ({specialResult.commandHex})
                  </span>
                </div>
                <div className="text-xs leading-relaxed">{specialResult.detail}</div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* TPS Reset */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 flex flex-col justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  รีเซ็ตตำแหน่งลิ้นเร่ง (TPS Zero-Point Calibration)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  ล้างค่าจุดปิดสุดเดิมและตั้งค่าตำแหน่ง 0% ใหม่ เหมาะหลังถอดล้างเรือนลิ้นเร่ง เปลี่ยนเซ็นเซอร์ TPS หรืออาการบิดคันเร่งวอด
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
                <span className="text-xs font-mono text-slate-500">ต้องปล่อยคันเร่งสุด · กุญแจ ON</span>
                <button
                  type="button"
                  disabled={runningSpecial !== null}
                  onClick={() => void triggerSpecial('tps_reset')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isPro ? <RotateCcw className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  {runningSpecial === 'tps_reset' ? 'กำลังรีเซ็ต...' : isPro ? 'สั่งรีเซ็ต TPS' : 'สั่งรีเซ็ต TPS (Pro)'}
                </button>
              </div>
            </div>

            {/* ISC / IACV Learning Reset */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 flex flex-col justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  รีเซ็ตค่าเรียนรู้รอบเดินเบา (ISC / IACV Learning Reset)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  ล้างค่าชดเชยอากาศเดินเบาที่กล่องจำไว้จากคราบเขม่า แก้ปัญหารอบเดินเบาสูงค้าง รอบหอบ หรือเบาดับเมื่อจอดติดไฟแดง
                </p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
                <span className="text-xs font-mono text-slate-500">หลังรีเซ็ตให้เดินเบา 5 นาที</span>
                <button
                  type="button"
                  disabled={runningSpecial !== null}
                  onClick={() => void triggerSpecial('isc_reset')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-slate-900 dark:bg-slate-100 hover:opacity-90 disabled:opacity-40 text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isPro ? <Activity className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  {runningSpecial === 'isc_reset' ? 'กำลังล้างค่า...' : isPro ? 'สั่งรีเซ็ต ISC/IACV' : 'สั่งรีเซ็ต ISC (Pro)'}
                </button>
              </div>
            </div>

            {/* Honda / PGM-FI Altitude Mode 1–4 */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 space-y-4 lg:col-span-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Mountain className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>ตั้งค่าโหมดชดเชยความสูง (Altitude Mode 1 – 4)</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    ปรับการจ่ายน้ำมันตามความกดอากาศสำหรับพื้นที่ราบหรือขับขี่ขึ้นภูเขาสูง (รองรับกล่อง Honda PGM-FI และรุ่นที่เปิดโหมด Altitude)
                  </p>
                </div>
                <button
                  type="button"
                  disabled={runningSpecial !== null}
                  onClick={() => void triggerSpecial('altitude_mode')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {!isPro && <Lock className="w-3.5 h-3.5" />}
                  {runningSpecial === 'altitude_mode'
                    ? 'กำลังบันทึก...'
                    : isPro
                    ? `บันทึก Mode ${altitudeLevel} ลงกล่อง`
                    : `บันทึก Mode ${altitudeLevel} (Pro)`}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {ALTITUDE_MODES.map((m) => {
                  const active = altitudeLevel === m.level;
                  return (
                    <button
                      key={m.level}
                      type="button"
                      onClick={() => setAltitudeLevel(m.level)}
                      className={`text-left p-3 rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                        MODE {m.level} · {m.trim}
                      </div>
                      <div className="text-xs text-slate-700 dark:text-slate-300 mt-1">
                        {m.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        ความสูง {m.range}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Service / Oil Change Reset */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 lg:col-span-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  รีเซ็ตไฟเตือนถ่ายน้ำมันเครื่องและระยะเช็คระยะ (Oil / Service Reset)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  ล้างข้อความเตือน OIL CHANGE / SERVICE บนจอเรือนไมล์หลังเปลี่ยนถ่ายน้ำมันเครื่องและไส้กรอง
                </p>
              </div>
              <button
                type="button"
                disabled={runningSpecial !== null}
                onClick={() => void triggerSpecial('oil_reset')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {!isPro && <Lock className="w-3.5 h-3.5 text-amber-500" />}
                {runningSpecial === 'oil_reset'
                  ? 'กำลังรีเซ็ต...'
                  : isPro
                  ? 'รีเซ็ตไฟเตือนถ่ายน้ำมันเครื่อง'
                  : 'รีเซ็ตไฟน้ำมันเครื่อง (Pro)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. BATTERY CRANKING & CHARGING SYSTEM TEST */}
      {subTab === 'battery' && (
        <div className="space-y-5">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <BatteryCharging className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>ทดสอบแบตเตอรี่ แรงดันตกขณะสตาร์ท (Cranking) และแผ่นชาร์จ</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  ตรวจจับอาการแบตเสื่อมเก็บไฟไม่อยู่ มัดไฟชาร์จไม่เข้า หรือแผ่นชาร์จ (Regulator) ปล่อยไฟเกินจนเสี่ยงกล่อง ECU ไหม้
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                {connectionMode === 'simulation' && (
                  <select
                    value={batteryScenario}
                    onChange={(e) =>
                      setBatteryScenario(
                        e.target.value as 'healthy' | 'weak_battery' | 'bad_regulator'
                      )
                    }
                    aria-label="เลือกรูปแบบจำลองระบบไฟ"
                    className="px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="healthy">จำลอง: แบตและแผ่นชาร์จปกติ</option>
                    <option value="weak_battery">จำลอง: แบตเตอรี่เสื่อม (ไฟตกสตาร์ท)</option>
                    <option value="bad_regulator">จำลอง: แผ่นชาร์จเสีย (ไฟเกิน 16V)</option>
                  </select>
                )}
                <button
                  type="button"
                  disabled={runningBattery}
                  onClick={() => void triggerBatteryTest()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isPro ? <Zap className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                  {runningBattery
                    ? 'กำลังวัดแรงดัน...'
                    : isPro
                    ? 'เริ่มทดสอบระบบไฟและแบตเตอรี่'
                    : 'ปลดล็อกเพื่อเทสแบต/แผ่นชาร์จ (Pro)'}
                </button>
              </div>
            </div>

            {!batteryResult ? (
              <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                กดปุ่ม "เริ่มทดสอบระบบไฟและแบตเตอรี่" เพื่อวัดแรงดัน 4 ช่วง (ก่อนสตาร์ท → กดสตาร์ท → เดินเบา → เร่ง 4,000 RPM)
              </div>
            ) : (
              <div className="space-y-5 pt-2">
                {/* Verdict Banner */}
                <div
                  className={`rounded-md border px-4 py-3 text-sm leading-relaxed ${
                    batteryResult.batteryVerdict === 'pass' &&
                    batteryResult.chargingVerdict === 'pass'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200'
                  }`}
                >
                  {batteryResult.summaryTh}
                </div>

                {/* 4 Metric Readouts */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      แรงดันก่อนสตาร์ท (Resting)
                    </div>
                    <div className="font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-50 mt-1">
                      {batteryResult.restingV.toFixed(2)}{' '}
                      <span className="text-xs font-normal text-slate-500">V</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">มาตรฐาน ≥ 12.40 V</div>
                  </div>

                  <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      ไฟตกต่ำสุดตอนสตาร์ท (Crank)
                    </div>
                    <div
                      className={`font-mono tabular-nums text-xl font-semibold mt-1 ${
                        batteryResult.crankingMinV < 9.8
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {batteryResult.crankingMinV.toFixed(2)}{' '}
                      <span className="text-xs font-normal text-slate-500">V</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">มาตรฐาน ≥ 9.80 V</div>
                  </div>

                  <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      ไฟชาร์จรอบเดินเบา (Idle)
                    </div>
                    <div className="font-mono tabular-nums text-xl font-semibold text-slate-900 dark:text-slate-50 mt-1">
                      {batteryResult.idleChargeV.toFixed(2)}{' '}
                      <span className="text-xs font-normal text-slate-500">V</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">มาตรฐาน 13.2–14.5 V</div>
                  </div>

                  <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D131A] p-3.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      ไฟชาร์จที่ 4,000 RPM (Regulator)
                    </div>
                    <div
                      className={`font-mono tabular-nums text-xl font-semibold mt-1 ${
                        batteryResult.loadChargeV > 15.0 || batteryResult.loadChargeV < 13.2
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {batteryResult.loadChargeV.toFixed(2)}{' '}
                      <span className="text-xs font-normal text-slate-500">V</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">มาตรฐาน 13.5–14.8 V</div>
                  </div>
                </div>

                {/* SVG Voltage Curve */}
                <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F14] p-3">
                  <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-48">
                    {/* Safe charging band (13.5 - 14.8V) */}
                    <rect
                      x={padL}
                      y={vToY(14.8)}
                      width={plotW}
                      height={Math.max(2, vToY(13.5) - vToY(14.8))}
                      fill="#10B981"
                      fillOpacity="0.12"
                    />
                    {/* Overvoltage threshold line 15.0V */}
                    <line
                      x1={padL}
                      x2={chartW - padR}
                      y1={vToY(15.0)}
                      y2={vToY(15.0)}
                      stroke="#EF4444"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    {/* Cranking fail line 9.8V */}
                    <line
                      x1={padL}
                      x2={chartW - padR}
                      y1={vToY(9.8)}
                      y2={vToY(9.8)}
                      stroke="#F59E0B"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    {[8, 10, 12, 14, 16].map((v) => (
                      <g key={v}>
                        <line
                          x1={padL}
                          x2={chartW - padR}
                          y1={vToY(v)}
                          y2={vToY(v)}
                          className="stroke-slate-200 dark:stroke-slate-800"
                          strokeWidth="1"
                        />
                        <text
                          x={padL - 8}
                          y={vToY(v) + 3.5}
                          textAnchor="end"
                          className="fill-slate-500 font-mono text-[10px]"
                        >
                          {v}V
                        </text>
                      </g>
                    ))}

                    {(() => {
                      const pts = batteryResult.samples.map((s, idx) => {
                        const x =
                          padL +
                          (idx / Math.max(1, batteryResult.samples.length - 1)) * plotW;
                        const y = vToY(s.voltage);
                        return { x, y, ...s };
                      });
                      const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
                      return (
                        <g>
                          <polyline
                            fill="none"
                            stroke="#F59E0B"
                            strokeWidth="2.2"
                            strokeLinejoin="round"
                            points={poly}
                          />
                          {pts.map((p, i) => (
                            <g key={i}>
                              <circle cx={p.x} cy={p.y} r="4" fill="#F59E0B" />
                              <text
                                x={p.x}
                                y={p.y - 8}
                                textAnchor="middle"
                                className="fill-slate-800 dark:fill-slate-200 font-mono text-[9.5px] font-semibold"
                              >
                                {p.voltage.toFixed(1)}V
                              </text>
                              <text
                                x={p.x}
                                y={chartH - 8}
                                textAnchor="middle"
                                className="fill-slate-500 text-[9px]"
                              >
                                {p.phase}
                              </text>
                            </g>
                          ))}
                        </g>
                      );
                    })()}
                  </svg>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

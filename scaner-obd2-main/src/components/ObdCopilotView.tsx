import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Jf327BleDriver,
  type ObdDriverStatus,
  type ObdLogEntry,
} from '../services/jf327BleDriver';
import {
  ObdToolExecutor,
  SUPPORTED_LIVE_PIDS,
  type AllowedObdToolName,
  type DecodedDtc,
  type LivePidReading,
  type ObdSourceMode,
  type ObdToolExecutionResult,
  type VehicleType,
} from '../services/obdToolExecutor';
import {
  requestObdAi,
  type AiProvider,
  type AiSeverity,
  type ChatHistoryItem,
} from '../services/obdCopilotService';
import './obdCopilot.css';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  severity?: AiSeverity;
  provider?: AiProvider;
  checks?: string[];
}

interface PendingClearState {
  speedKmh: number;
  blockedReason?: string;
}

interface ReadinessSnapshot {
  milLampOn: boolean;
  reportedDtcCount: number;
  freezeFrameRpm: string;
  freezeFrameTemp: string;
  raw0101: string;
}

interface GraphPoint {
  t: number;
  v: number;
}

type UiTheme = 'dark' | 'light';

const MAX_CHAT_MESSAGES = 40;
const MAX_GRAPH_POINTS = 30;
const THEME_KEY = 'tf_obd_theme';

function readInitialTheme(): UiTheme {
  try {
    return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function detectBrowserHint(): string | null {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIos) {
    return 'สำหรับ iPhone / iPad: Safari และ Chrome บล็อก Bluetooth BLE กรุณาเปิดเว็บนี้ผ่านแอป Bluefy (ฟรีบน App Store) เพื่อเชื่อม JFIND JF327 หรือกดปุ่ม "🧪 จำลอง" เพื่อทดลองใช้งานก่อนครับ';
  }
  return 'เบราว์เซอร์นี้ไม่รองรับ Web Bluetooth กรุณาเปิดเว็บด้วย Google Chrome หรือ Microsoft Edge (Android / Windows / MacBook) เพื่อเชื่อม JFIND JF327 หรือกดปุ่ม "🧪 จำลอง" ได้เลยครับ';
}

function severityLabel(sev: AiSeverity): string {
  if (sev === 'CRITICAL') return '🔴 เร่งด่วน';
  if (sev === 'WARNING') return '🟡 เฝ้าระวัง';
  return '🟢 ปกติ';
}

function providerLabel(p: AiProvider): string {
  if (p === 'GEMINI') return 'Gemini AI';
  if (p === 'RULE_FALLBACK') return 'ระบบสำรอง Worker';
  return 'วิเคราะห์ในเครื่อง (Offline)';
}

function RadialGauge({
  label,
  value,
  displayText,
  unit,
  min,
  max,
  accent,
  tone,
}: {
  label: string;
  value: number | null;
  displayText: string;
  unit: string;
  min: number;
  max: number;
  accent: string;
  tone: 'normal' | 'warn' | 'crit';
}) {
  const radius = 38;
  const sweepDeg = 240;
  const circumference = 2 * Math.PI * radius;
  const arcLen = circumference * (sweepDeg / 360);
  const clamped =
    value === null ? 0 : Math.min(1, Math.max(0, (value - min) / Math.max(max - min, 1)));
  const dashOffset = arcLen * (1 - clamped);

  return (
    <div className={`tf-gauge-card ${tone === 'crit' ? 'crit' : tone === 'warn' ? 'warn' : ''}`}>
      <svg viewBox="0 0 100 84" className="tf-gauge-svg" aria-label={label}>
        <g transform="translate(50 50) rotate(150)">
          <circle
            r={radius}
            fill="none"
            stroke="var(--tf-gauge-track)"
            strokeWidth="8.5"
            strokeLinecap="round"
            strokeDasharray={`${arcLen} ${circumference}`}
          />
          {value !== null && clamped > 0 && (
            <>
              <circle
                r={radius}
                fill="none"
                stroke={accent}
                strokeOpacity="0.22"
                strokeWidth="12.5"
                strokeLinecap="round"
                strokeDasharray={`${arcLen} ${circumference}`}
                strokeDashoffset={dashOffset}
                className="tf-gauge-arc"
              />
              <circle
                r={radius}
                fill="none"
                stroke={accent}
                strokeWidth="8.5"
                strokeLinecap="round"
                strokeDasharray={`${arcLen} ${circumference}`}
                strokeDashoffset={dashOffset}
                className="tf-gauge-arc"
              />
            </>
          )}
        </g>
        <text x="50" y="51" textAnchor="middle" className="tf-gauge-value">
          {displayText}
        </text>
        <text x="50" y="67" textAnchor="middle" className="tf-gauge-unit">
          {unit}
        </text>
      </svg>
      <div className="tf-gauge-label">{label}</div>
    </div>
  );
}


interface HealthAlertItem {
  id: string;
  level: 'WARN' | 'CRIT';
  title: string;
  detail: string;
  promptForAi: string;
}

interface RepairGuideMatch {
  code: string;
  summaryTh: string;
  checkSteps: string[];
  partName: string;
  partSku: string;
  estPriceThb: number;
}

const DTC_REPAIR_GUIDES: Record<string, Omit<RepairGuideMatch, 'code'>> = {
  P0171: {
    summaryTh: 'ส่วนผสมบางเกินไป (Bank 1 Too Lean) — อากาศเข้าเกินหรือน้ำมัน/แรงดันเชื้อเพลิงไม่พอ',
    checkSteps: [
      'ตรวจท่อแวคคั่มหลังลิ้นปีกผีเสื้อและซีลท่อร่วมไอดีว่ามีรอยรั่วหรือหลุดไหม',
      'เช็กเซนเซอร์ MAF/MAP และแรงดันปั๊มเชื้อเพลิงขณะเดินเบา',
    ],
    partName: 'เซนเซอร์ออกซิเจน (O2 Sensor) / ท่อแวคคั่ม & ชุดตรวจรั่วไอดี',
    partSku: 'PART-O2-VAC-KIT',
    estPriceThb: 650,
  },
  P0107: {
    summaryTh: 'สัญญาณเซนเซอร์ MAP ต่ำผิดปกติ — สายไฟขาด/ช็อตลงกราวด์ หรือ MAP เซ็นเซอร์เสื่อม',
    checkSteps: [
      'วัดไฟเลี้ยง 5V และสายสัญญาณ MAP ที่ปลั๊กเรือนลิ้นเร่ง/กล่อง ECM (ตรวจจุดพับคอรถถ้าเป็นมอเตอร์ไซค์)',
      'ตรวจท่อลมเข้า MAP เซ็นเซอร์ว่าไม่อุดตันหรือรั่ว',
    ],
    partName: 'MAP Sensor / ชุดสายไฟซ่อมปลั๊ก MAP',
    partSku: 'PART-MAP-HARN',
    estPriceThb: 390,
  },
  P0351: {
    summaryTh: 'วงจรคอยล์จุดระเบิด A (Primary/Secondary) ผิดปกติ — คอยล์เสื่อมหรือสายไฟ/ปลั๊กมีปัญหา',
    checkSteps: [
      'ตรวจปลั๊กคอยล์จุดระเบิดสูบ 1 และวัดความต้านทานขดลวดเทียบสเปกรถ',
      'ตรวจสภาพหัวเทียนและประกายไฟเบื้องต้น',
    ],
    partName: 'คอยล์จุดระเบิด + ปลั๊กซ่อมคอยล์',
    partSku: 'PART-IGN-COIL',
    estPriceThb: 450,
  },
  P0113: {
    summaryTh: 'สัญญาณเซนเซอร์อุณหภูมิอากาศไอดี (IAT) สูงเกินเกณฑ์ — ปลั๊กหลุดหรือสายขาด',
    checkSteps: [
      'ตรวจปลั๊กและสายไฟเซนเซอร์ IAT บริเวณกรองอากาศ/ท่อไอดี',
      'เทียบค่าอุณหภูมิ IAT กับอุณหภูมิภายนอกขณะดับเครื่อง',
    ],
    partName: 'เซนเซอร์อุณหภูมิอากาศไอดี (IAT)',
    partSku: 'PART-IAT-SENS',
    estPriceThb: 280,
  },
  P0118: {
    summaryTh: 'สัญญาณเซนเซอร์อุณหภูมิน้ำหล่อเย็น (ECT) สูงเกินเกณฑ์',
    checkSteps: [
      'ตรวจปลั๊กสายไฟ ECT และระดับน้ำหล่อเย็นในหม้อพัก',
      'ตรวจการทำงานของพัดลมหม้อน้ำและวาล์วน้ำ',
    ],
    partName: 'เซนเซอร์ ECT / วาล์วน้ำ',
    partSku: 'PART-ECT-THRM',
    estPriceThb: 350,
  },
  P0122: {
    summaryTh: 'สัญญาณเซนเซอร์ตำแหน่งลิ้นเร่ง (TPS A) ต่ำกว่าเกณฑ์',
    checkSteps: [
      'ตรวจปลั๊กสายไฟ TPS ที่เรือนลิ้นเร่งและดูค่าองศาลิ้นเร่งขณะไม่แตะคันเร่ง',
      'ทำความสะอาดคราบเขม่าบริเวณลิ้นเร่ง',
    ],
    partName: 'TPS Sensor / ชุดทำความสะอาดลิ้นเร่ง',
    partSku: 'PART-TPS-CLEAN',
    estPriceThb: 420,
  },
};

function buildHealthAlerts(params: {
  voltage: number | null;
  livePids: LivePidReading[];
  vehicleType: VehicleType;
}): HealthAlertItem[] {
  const alerts: HealthAlertItem[] = [];
  const { voltage, livePids, vehicleType } = params;

  if (voltage !== null && voltage > 0) {
    if (voltage < 11.5) {
      alerts.push({
        id: 'volt-crit',
        level: 'CRIT',
        title: `แรงดันไฟต่ำมาก (${voltage.toFixed(1)} V)`,
        detail: 'เสี่ยงสตาร์ตไม่ติดหรือระบบไฟเลี้ยงกล่อง ECU ไม่เสถียร ควรเช็กแบตเตอรี่และขั้วไฟ',
        promptForAi: `แรงดันไฟวัดได้ ${voltage.toFixed(1)}V ต่ำผิดปกติ ช่วยวิเคราะห์สาเหตุและจุดเช็กให้หน่อย`,
      });
    } else if (voltage < 12.2) {
      alerts.push({
        id: 'volt-warn',
        level: 'WARN',
        title: `แรงดันไฟค่อนข้างต่ำ (${voltage.toFixed(1)} V)`,
        detail: 'หากติดเครื่องอยู่ควรตรวจระบบชาร์จ (ปกติติดเครื่องชาร์จ ~13.5–14.8V)',
        promptForAi: `แรงดันไฟอยู่ที่ ${voltage.toFixed(1)}V สำหรับ${vehicleType === 'MOTO' ? 'มอเตอร์ไซค์' : 'รถยนต์'} ควรเช็กอะไรบ้าง`,
      });
    } else if (voltage > 14.9) {
      alerts.push({
        id: 'volt-high',
        level: 'CRIT',
        title: `แรงดันไฟเกินเกณฑ์ (${voltage.toFixed(1)} V)`,
        detail: 'เสี่ยงเรกูเลเตอร์/ไดชาร์จโอเวอร์ชาร์จ ทำให้อุปกรณ์อิเล็กทรอนิกส์เสียหายได้',
        promptForAi: `แรงดันไฟสูงเกินไปที่ ${voltage.toFixed(1)}V มีความเสี่ยงอะไรและต้องเช็กจุดไหน`,
      });
    }
  }

  for (const r of livePids) {
    if (r.pid === '0107' && Math.abs(r.value) >= 12) {
      alerts.push({
        id: 'ltft-drift',
        level: Math.abs(r.value) >= 20 ? 'CRIT' : 'WARN',
        title: `ค่าชดเชยน้ำมันระยะยาว LTFT ${r.value > 0 ? '+' : ''}${r.value}%`,
        detail: r.value > 0 ? 'กล่องสั่งจ่ายเชื้อเพลิงเพิ่มมาก อาจมีอากาศรั่วหรือแรงดันน้ำมันตก' : 'กล่องลดเชื้อเพลิงมาก อาจมีหัวฉีดรั่วหรือแรงดันน้ำมันสูงเกิน',
        promptForAi: `ค่า LTFT ได้ ${r.value}% ช่วยวิเคราะห์อาการและจุดที่ควรตรวจเช็กให้หน่อย`,
      });
    }
    if (r.pid === '0105' && r.value >= 100) {
      alerts.push({
        id: 'ect-hot',
        level: r.value >= 108 ? 'CRIT' : 'WARN',
        title: `อุณหภูมิน้ำหล่อเย็นสูง (${r.value} °C)`,
        detail: 'ควรเช็กพัดลมหม้อน้ำ วาล์วน้ำ และระดับน้ำหล่อเย็น',
        promptForAi: `อุณหภูมิน้ำหล่อเย็นอยู่ที่ ${r.value}°C ช่วยแนะนำจุดตรวจเช็กให้หน่อย`,
      });
    }
  }

  return alerts.slice(0, 3);
}

function resolveRepairGuide(dtc: DecodedDtc): RepairGuideMatch {
  const cleanCode = String(dtc.code || '').trim().toUpperCase();
  const known = DTC_REPAIR_GUIDES[cleanCode];
  if (known) {
    return { code: cleanCode, ...known };
  }
  return {
    code: cleanCode || 'DTC',
    summaryTh: dtc.descriptionTh || 'ตรวจพบรหัสความผิดปกติในระบบควบคุมเครื่องยนต์',
    checkSteps: [
      'ตรวจสอบปลั๊ก สายไฟ และขั้วต่อที่เกี่ยวข้องกับรหัสนี้ให้แน่นและสะอาด',
      'เทียบค่าเซนเซอร์สดและข้อมูล Freeze Frame ก่อนตัดสินใจเปลี่ยนอะไหล่',
    ],
    partName: 'อะไหล่ตรงรุ่นตามรหัสที่ตรวจพบ (ประเมินหลังวัดจริง)',
    partSku: 'PART-DIAG-VERIFY',
    estPriceThb: 500,
  };
}

function MiniSvgChart({ label, unit, points }: { label: string; unit: string; points: GraphPoint[] }) {
  const latest = points.length > 0 ? points[points.length - 1].v : null;
  const values = points.map((p) => p.v);
  const minVal = values.length > 0 ? Math.min(...values) : 0;
  const maxVal = values.length > 0 ? Math.max(...values) : 100;
  const span = Math.max(maxVal - minVal, 1);

  const width = 280;
  const height = 76;
  const pad = 8;

  const coords = points.map((pt, idx) => {
    const x = points.length === 1 ? width / 2 : pad + (idx / (points.length - 1)) * (width - pad * 2);
    const y = height - pad - ((pt.v - minVal) / span) * (height - pad * 2);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });

  const polyStr = coords.map((c) => `${c.x},${c.y}`).join(' ');

  return (
    <div className="tf-chart-card">
      <div className="tf-chart-head">
        <span>{label}</span>
        <span className="tf-num" style={{ color: 'var(--tf-accent)' }}>
          {latest !== null ? `${latest} ${unit}` : 'รอข้อมูล...'}
        </span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="tf-chart-svg" preserveAspectRatio="none">
        {coords.length === 1 && (
          <circle cx={coords[0].x} cy={coords[0].y} r="4" fill="#38bdf8" />
        )}
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke="#38bdf8"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polyStr}
          />
        )}
      </svg>
      <div className="tf-num" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--tf-muted)', marginTop: 2 }}>
        <span>ต่ำสุด {values.length > 0 ? minVal : '-'}</span>
        <span>{points.length} จุดล่าสุด</span>
        <span>สูงสุด {values.length > 0 ? maxVal : '-'}</span>
      </div>
    </div>
  );
}

export function ObdCopilotView() {
  const driverRef = useRef<Jf327BleDriver | null>(null);
  const executorRef = useRef<ObdToolExecutor | null>(null);
  if (!driverRef.current) {
    driverRef.current = new Jf327BleDriver();
  }
  if (!executorRef.current) {
    executorRef.current = new ObdToolExecutor(driverRef.current);
  }

  const mountedRef = useRef(true);
  const reqSeqRef = useRef(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollingBusyRef = useRef(false);

  const [theme, setTheme] = useState<UiTheme>(readInitialTheme);
  const [driverStatus, setDriverStatus] = useState<ObdDriverStatus>(() => driverRef.current!.getStatus());
  const [logs, setLogs] = useState<ObdLogEntry[]>([]);
  const [vehicleType, setVehicleType] = useState<VehicleType>('CAR');
  const [sourceMode, setSourceMode] = useState<ObdSourceMode>('LIVE_BLE');
  const [mobileTab, setMobileTab] = useState<'CHAT' | 'MANUAL'>('CHAT');

  const [busyText, setBusyText] = useState<string>('');
  const [uiError, setUiError] = useState<string>('');
  const [inputText, setInputText] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      provider: 'GEMINI',
      severity: 'NORMAL',
      text: 'พร้อมช่วยวิเคราะห์ครับ! กด "เชื่อมต่อ JF327" ด้านบน (หรือกด "🧪 จำลอง" เพื่อทดลองก่อน) แล้วจิ้มปุ่มลัดหรือพิมพ์อาการรถได้เลยครับ',
    },
  ]);

  const [confirmedDtcs, setConfirmedDtcs] = useState<DecodedDtc[]>([]);
  const [pendingDtcs, setPendingDtcs] = useState<DecodedDtc[]>([]);
  const [hasScannedDtc, setHasScannedDtc] = useState(false);
  const [batteryInfo, setBatteryInfo] = useState<{ voltage: number | null; summaryTh: string; health: string } | null>(null);
  const [livePids, setLivePids] = useState<LivePidReading[]>([]);
  const [pendingClear, setPendingClear] = useState<PendingClearState | null>(null);

  const [showProDrawer, setShowProDrawer] = useState(false);
  const [proTab, setProTab] = useState<'GRAPH' | 'FREEZE' | 'LOG'>('GRAPH');
  const [selectedGraphPids, setSelectedGraphPids] = useState<string[]>(['010C', '0105']);
  const [graphRunning, setGraphRunning] = useState(false);
  const [graphData, setGraphData] = useState<Record<string, GraphPoint[]>>({});
  const [readiness, setReadiness] = useState<ReadinessSnapshot | null>(null);
  const [rawCmdInput, setRawCmdInput] = useState('');
  const [rawCmdNotice, setRawCmdNotice] = useState('');

  const bleSupported = driverRef.current.isWebBluetoothSupported();

  const toggleTheme = () => {
    setTheme((prev) => {
      const next: UiTheme = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    mountedRef.current = true;
    const driver = driverRef.current!;
    const unsubStatus = driver.subscribe((s) => {
      if (mountedRef.current) setDriverStatus(s);
    });
    const unsubLogs = driver.subscribeLogs((entries) => {
      if (mountedRef.current) setLogs(entries);
    });
    return () => {
      mountedRef.current = false;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      unsubStatus();
      unsubLogs();
      driver.disconnect();
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, busyText]);

  const appendMessage = useCallback((msg: Omit<ChatMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setMessages((prev) => {
      const next = [...prev, { ...msg, id }];
      return next.length > MAX_CHAT_MESSAGES ? next.slice(next.length - MAX_CHAT_MESSAGES) : next;
    });
  }, []);

  const applyToolResultToManualState = useCallback((res: ObdToolExecutionResult) => {
    const data = res.data;
    if (res.tool === 'scan_dtc_and_freeze_frame') {
      const conf = Array.isArray(data.confirmedDtcs) ? (data.confirmedDtcs as DecodedDtc[]) : [];
      const pend = Array.isArray(data.pendingDtcs) ? (data.pendingDtcs as DecodedDtc[]) : [];
      setConfirmedDtcs(conf);
      setPendingDtcs(pend);
      setHasScannedDtc(true);
    } else if (res.tool === 'check_battery_and_charging') {
      setBatteryInfo({
        voltage: typeof data.voltage === 'number' ? data.voltage : null,
        summaryTh: typeof data.summaryTh === 'string' ? data.summaryTh : 'อ่านค่าแล้ว',
        health: typeof data.health === 'string' ? data.health : 'NORMAL',
      });
    } else if (res.tool === 'read_live_pids') {
      const list = Array.isArray(data.readings) ? (data.readings as LivePidReading[]) : [];
      if (list.length > 0) setLivePids(list);
    }
  }, []);

  const handleToggleConnect = async () => {
    setUiError('');
    const driver = driverRef.current!;
    if (driverStatus.state === 'CONNECTED' || driverStatus.state === 'RECONNECTING') {
      setGraphRunning(false);
      driver.disconnect();
      return;
    }
    setBusyText('กำลังเชื่อมต่อ JFIND JF327...');
    try {
      await driver.connect();
      setSourceMode('LIVE_BLE');
    } catch (err) {
      if (mountedRef.current) {
        setUiError(err instanceof Error ? err.message : 'เชื่อมต่อไม่สำเร็จ');
      }
    } finally {
      if (mountedRef.current) setBusyText('');
    }
  };

  const handleSwitchMode = (mode: ObdSourceMode) => {
    reqSeqRef.current++;
    setGraphRunning(false);
    setPendingClear(null);
    setUiError('');
    setSourceMode(mode);
  };

  const handleSwitchVehicle = (v: VehicleType) => {
    reqSeqRef.current++;
    setGraphRunning(false);
    setPendingClear(null);
    setVehicleType(v);
    setGraphData({});
  };

  const ensureReadyToRead = (): boolean => {
    if (sourceMode === 'MOCK_ECU') return true;
    if (driverStatus.state === 'CONNECTED') return true;
    setUiError('กรุณากด "เชื่อมต่อ JF327" ด้านบนก่อน หรือกดปุ่ม "🧪 จำลอง" เพื่อทดลองใช้งานครับ');
    return false;
  };

  const requestClearDtcFlow = useCallback(async () => {
    setUiError('');
    if (!ensureReadyToRead()) return;
    setBusyText('กำลังเช็กความปลอดภัยก่อนลบโค้ด...');
    try {
      const res = await executorRef.current!.runTool('request_clear_dtc', {
        sourceMode,
        vehicleType,
      });
      if (!mountedRef.current) return;
      const speed = typeof res.data.currentSpeedKmh === 'number' ? res.data.currentSpeedKmh : 0;
      setPendingClear({ speedKmh: speed, blockedReason: res.safetyBlockedReason });
    } finally {
      if (mountedRef.current) setBusyText('');
    }
  }, [sourceMode, vehicleType, driverStatus.state]);

  const handleConfirmClearDtc = async () => {
    setBusyText('กำลังส่งคำสั่งลบโค้ด (Mode 04)...');
    setUiError('');
    try {
      const result = await executorRef.current!.confirmClearDtcByHuman(sourceMode, vehicleType);
      if (!mountedRef.current) return;
      setPendingClear(null);
      if (result.ok) {
        setConfirmedDtcs([]);
        setPendingDtcs([]);
        appendMessage({
          role: 'assistant',
          provider: 'OFFLINE_LOCAL',
          severity: 'NORMAL',
          text: result.messageTh,
        });
      } else {
        setUiError(result.messageTh);
      }
    } catch (err) {
      if (mountedRef.current) {
        setUiError(err instanceof Error ? err.message : 'ลบโค้ดไม่สำเร็จ');
      }
    } finally {
      if (mountedRef.current) setBusyText('');
    }
  };

  const sendChatMessage = useCallback(
    async (rawText: string) => {
      const clean = rawText.trim();
      if (!clean || busyText) return;
      setUiError('');
      setInputText('');
      appendMessage({ role: 'user', text: clean });
      setMobileTab('CHAT');

      const seq = ++reqSeqRef.current;
      const history: ChatHistoryItem[] = messages.slice(-6).map((m) => ({
        role: m.role,
        text: m.text.slice(0, 260),
      }));

      setBusyText('กำลังวิเคราะห์คำถาม...');
      try {
        const ai1 = await requestObdAi({
          message: clean,
          vehicleType,
          history,
          toolResults: [],
        });
        if (!mountedRef.current || seq !== reqSeqRef.current) return;

        const readTools = ai1.requested_tools
          .filter((t): t is AllowedObdToolName => t !== 'request_clear_dtc')
          .slice(0, 3);

        if (ai1.requires_clear_dtc_confirmation) {
          appendMessage({
            role: 'assistant',
            text: ai1.reply_th,
            severity: ai1.severity,
            provider: ai1.provider,
            checks: ai1.recommended_checks,
          });
          if (sourceMode === 'MOCK_ECU' || driverStatus.state === 'CONNECTED') {
            const checkRes = await executorRef.current!.runTool('request_clear_dtc', {
              sourceMode,
              vehicleType,
            });
            if (!mountedRef.current || seq !== reqSeqRef.current) return;
            const speed = typeof checkRes.data.currentSpeedKmh === 'number' ? checkRes.data.currentSpeedKmh : 0;
            setPendingClear({ speedKmh: speed, blockedReason: checkRes.safetyBlockedReason });
          } else {
            setPendingClear({ speedKmh: 0, blockedReason: 'กรุณาเชื่อมต่อ JF327 ก่อนยืนยันลบโค้ดครับ' });
          }
          return;
        }

        if (readTools.length === 0) {
          appendMessage({
            role: 'assistant',
            text: ai1.reply_th,
            severity: ai1.severity,
            provider: ai1.provider,
            checks: ai1.recommended_checks,
          });
          return;
        }

        if (sourceMode === 'LIVE_BLE' && driverStatus.state !== 'CONNECTED') {
          appendMessage({
            role: 'assistant',
            provider: ai1.provider,
            severity: 'WARNING',
            text: `${ai1.reply_th}\n\n(ยังไม่ได้เชื่อมต่อหัวสแกน — กด "เชื่อมต่อ JF327" ด้านบน หรือกด "🧪 จำลอง" เพื่อดูตัวอย่างการวิเคราะห์ได้เลยครับ)`,
          });
          return;
        }

        setBusyText(`กำลังดึงค่าจากรถ (${readTools.length} รายการ)...`);
        const executedResults: ObdToolExecutionResult[] = [];
        for (const toolName of readTools) {
          const res = await executorRef.current!.runTool(toolName, {
            sourceMode,
            vehicleType,
            pidList: toolName === 'read_live_pids' ? ai1.pid_list : undefined,
          });
          if (!mountedRef.current || seq !== reqSeqRef.current) return;
          applyToolResultToManualState(res);
          executedResults.push(res);
        }

        setBusyText('กำลังสรุปผลจากค่าจริง...');
        const ai2 = await requestObdAi({
          message: clean,
          vehicleType,
          history,
          toolResults: executedResults,
        });
        if (!mountedRef.current || seq !== reqSeqRef.current) return;

        appendMessage({
          role: 'assistant',
          text: ai2.reply_th,
          severity: ai2.severity,
          provider: ai2.provider,
          checks: ai2.recommended_checks,
        });
      } catch (err) {
        if (mountedRef.current && seq === reqSeqRef.current) {
          setUiError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการวิเคราะห์');
        }
      } finally {
        if (mountedRef.current && seq === reqSeqRef.current) setBusyText('');
      }
    },
    [appendMessage, applyToolResultToManualState, busyText, driverStatus.state, messages, sourceMode, vehicleType]
  );

  const runManualTool = async (tool: 'scan_dtc_and_freeze_frame' | 'check_battery_and_charging' | 'read_live_pids') => {
    setUiError('');
    if (!ensureReadyToRead() || busyText) return;
    const seq = ++reqSeqRef.current;
    setBusyText(
      tool === 'scan_dtc_and_freeze_frame'
        ? 'กำลังสแกนโค้ดเสีย...'
        : tool === 'check_battery_and_charging'
        ? 'กำลังวัดไฟแบต/ระบบชาร์จ...'
        : 'กำลังอ่านค่าเซนเซอร์สด...'
    );
    try {
      const res = await executorRef.current!.runTool(tool, { sourceMode, vehicleType });
      if (!mountedRef.current || seq !== reqSeqRef.current) return;
      applyToolResultToManualState(res);
    } catch (err) {
      if (mountedRef.current && seq === reqSeqRef.current) {
        setUiError(err instanceof Error ? err.message : 'อ่านค่าไม่สำเร็จ');
      }
    } finally {
      if (mountedRef.current && seq === reqSeqRef.current) setBusyText('');
    }
  };

  const handleSendManualSnapshotToAi = async () => {
    if (busyText) return;
    const results: ObdToolExecutionResult[] = [];
    const now = new Date().toISOString();
    if (hasScannedDtc) {
      results.push({
        tool: 'scan_dtc_and_freeze_frame',
        ok: true,
        sourceMode,
        vehicleType,
        timestamp: now,
        data: { confirmedDtcs, pendingDtcs, totalDtcCount: confirmedDtcs.length + pendingDtcs.length },
      });
    }
    if (batteryInfo) {
      results.push({
        tool: 'check_battery_and_charging',
        ok: true,
        sourceMode,
        vehicleType,
        timestamp: now,
        data: batteryInfo,
      });
    }
    if (livePids.length > 0) {
      results.push({
        tool: 'read_live_pids',
        ok: true,
        sourceMode,
        vehicleType,
        timestamp: now,
        data: { readings: livePids },
      });
    }
    if (results.length === 0) {
      setUiError('ยังไม่มีค่าที่สแกนไว้ กรุณากดปุ่ม อ่านโค้ด / เช็กแบต / อ่านค่าสด ก่อนส่งให้ AI ครับ');
      return;
    }

    setUiError('');
    setMobileTab('CHAT');
    const summaryPrompt = `ช่วยวิเคราะห์ค่าที่สแกนได้ล่าสุดของ${vehicleType === 'MOTO' ? 'มอเตอร์ไซค์' : 'รถยนต์'}ชุดนี้ให้หน่อย`;
    appendMessage({ role: 'user', text: summaryPrompt });
    const seq = ++reqSeqRef.current;
    setBusyText('กำลังส่งค่าให้ AI วิเคราะห์...');
    try {
      const ai = await requestObdAi({
        message: summaryPrompt,
        vehicleType,
        history: messages.slice(-4).map((m) => ({ role: m.role, text: m.text.slice(0, 220) })),
        toolResults: results,
      });
      if (!mountedRef.current || seq !== reqSeqRef.current) return;
      appendMessage({
        role: 'assistant',
        text: ai.reply_th,
        severity: ai.severity,
        provider: ai.provider,
        checks: ai.recommended_checks,
      });
    } finally {
      if (mountedRef.current && seq === reqSeqRef.current) setBusyText('');
    }
  };

  useEffect(() => {
    const canPoll =
      graphRunning &&
      showProDrawer &&
      proTab === 'GRAPH' &&
      selectedGraphPids.length > 0 &&
      (sourceMode === 'MOCK_ECU' || driverStatus.state === 'CONNECTED');

    if (!canPoll) {
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      return;
    }

    let cancelled = false;

    const scheduleNext = () => {
      if (cancelled) return;
      const baseMs =
        sourceMode === 'MOCK_ECU'
          ? 700
          : Math.max(280, driverRef.current?.getStatus().recommendedPollIntervalMs || 350);
      pollTimerRef.current = setTimeout(() => {
        void runCycle();
      }, baseMs);
    };

    const runCycle = async () => {
      if (cancelled || pollingBusyRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) {
        scheduleNext();
        return;
      }
      pollingBusyRef.current = true;
      try {
        const res = await executorRef.current!.runTool('read_live_pids', {
          sourceMode,
          vehicleType,
          pidList: selectedGraphPids,
        });
        if (!cancelled && mountedRef.current && Array.isArray(res.data.readings)) {
          const readings = res.data.readings as LivePidReading[];
          const ts = Date.now();
          setGraphData((prev) => {
            const next = { ...prev };
            for (const r of readings) {
              const oldArr = next[r.pid] || [];
              const merged = [...oldArr, { t: ts, v: r.value }];
              next[r.pid] =
                merged.length > MAX_GRAPH_POINTS ? merged.slice(merged.length - MAX_GRAPH_POINTS) : merged;
            }
            return next;
          });
        }
      } catch {
        if (!cancelled && mountedRef.current && sourceMode === 'LIVE_BLE') {
          setGraphRunning(false);
        }
      } finally {
        pollingBusyRef.current = false;
        if (!cancelled) scheduleNext();
      }
    };

    void runCycle();

    const onVisibility = () => {
      if (document.hidden && pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [graphRunning, showProDrawer, proTab, selectedGraphPids, sourceMode, vehicleType, driverStatus.state]);

  const toggleGraphPid = (pid: string) => {
    setSelectedGraphPids((prev) => {
      if (prev.includes(pid)) {
        return prev.length > 1 ? prev.filter((p) => p !== pid) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), pid];
      }
      return [...prev, pid];
    });
  };

  const handleReadFreezeAndReadiness = async () => {
    setUiError('');
    if (!ensureReadyToRead() || busyText) return;
    setBusyText('กำลังอ่าน Freeze Frame & Readiness...');
    try {
      const r1 = await executorRef.current!.runTool('check_readiness_monitors', { sourceMode, vehicleType });
      const r2 = await executorRef.current!.runTool('scan_dtc_and_freeze_frame', { sourceMode, vehicleType });
      if (!mountedRef.current) return;
      const ff = (r2.data.freezeFrameRaw as { rpm?: string; coolantTemp?: string } | undefined) || {};
      setReadiness({
        milLampOn: Boolean(r1.data.milLampOn),
        reportedDtcCount: typeof r1.data.reportedDtcCount === 'number' ? r1.data.reportedDtcCount : 0,
        freezeFrameRpm: ff.rpm || '-',
        freezeFrameTemp: ff.coolantTemp || '-',
        raw0101: typeof r1.data.raw === 'string' ? r1.data.raw : sourceMode === 'MOCK_ECU' ? '41 01 81 07 65 00' : '-',
      });
    } catch (err) {
      if (mountedRef.current) setUiError(err instanceof Error ? err.message : 'อ่านข้อมูลไม่สำเร็จ');
    } finally {
      if (mountedRef.current) setBusyText('');
    }
  };

  const handleSendRawCmd = async (cmdOverride?: string) => {
    const clean = (cmdOverride ?? rawCmdInput).trim().toUpperCase();
    if (!clean) return;
    const compact = clean.replace(/\s+/g, '');
    if (/^04/.test(compact)) {
      setRawCmdNotice('เพื่อความปลอดภัย ระบบบล็อกการส่ง 04 ตรงนี้ — กรุณากดปุ่มสีแดง "ลบไฟเครื่อง" เท่านั้นครับ');
      return;
    }
    setRawCmdNotice('');
    setRawCmdInput('');
    if (sourceMode === 'MOCK_ECU') {
      setRawCmdNotice(`[จำลอง] ส่ง ${clean} → ตอบ: ${clean === 'ATRV' ? '12.7V' : clean === 'ATDP' ? 'ISO 15765-4 (CAN 11/500)' : 'OK'}`);
      return;
    }
    if (driverStatus.state !== 'CONNECTED') {
      setRawCmdNotice('ยังไม่ได้เชื่อมต่อ JFIND JF327');
      return;
    }
    try {
      const resp = await driverRef.current!.sendCommand(clean, 4500);
      if (mountedRef.current) setRawCmdNotice(`ผลลัพธ์: ${resp || '(ว่าง)'}`);
    } catch (err) {
      if (mountedRef.current) setRawCmdNotice(err instanceof Error ? err.message : 'ส่งไม่สำเร็จ');
    }
  };

  const isConnected = driverStatus.state === 'CONNECTED';
  const protoShort =
    driverStatus.protocolEra === 'LEGACY_KLINE_2000_2007'
      ? 'K-LINE'
      : driverStatus.protocolEra === 'STANDARD_CAN_2008_2027'
      ? 'CAN'
      : null;

  // Derive gauge readouts strictly from existing state (ZERO extra BLE polling!)
  const gaugeVolt: number | null =
    batteryInfo?.voltage !== undefined && batteryInfo?.voltage !== null
      ? batteryInfo.voltage
      : sourceMode === 'MOCK_ECU'
      ? 12.7
      : driverStatus.batteryVoltage;

  const voltTone: 'normal' | 'warn' | 'crit' =
    gaugeVolt === null
      ? 'normal'
      : gaugeVolt < 11.5 || gaugeVolt > 14.9
      ? 'crit'
      : gaugeVolt < 12.1
      ? 'warn'
      : 'normal';
  const voltColor = voltTone === 'crit' ? '#ef4444' : voltTone === 'warn' ? '#f59e0b' : '#10b981';

  const latestRpmFromGraph = graphData['010C']?.length ? graphData['010C'][graphData['010C'].length - 1].v : null;
  const gaugeRpm: number | null =
    latestRpmFromGraph !== null
      ? latestRpmFromGraph
      : livePids.find((p) => p.pid === '010C')?.value ?? null;
  const rpmMax = vehicleType === 'MOTO' ? 12000 : 6000;
  const rpmTone: 'normal' | 'warn' | 'crit' =
    gaugeRpm === null ? 'normal' : gaugeRpm >= rpmMax * 0.85 ? 'crit' : gaugeRpm >= rpmMax * 0.7 ? 'warn' : 'normal';
  const rpmColor = rpmTone === 'crit' ? '#ef4444' : rpmTone === 'warn' ? '#f59e0b' : '#38bdf8';

  const latestTempFromGraph = graphData['0105']?.length ? graphData['0105'][graphData['0105'].length - 1].v : null;
  const gaugeTemp: number | null =
    latestTempFromGraph !== null
      ? latestTempFromGraph
      : livePids.find((p) => p.pid === '0105')?.value ?? null;
  const tempTone: 'normal' | 'warn' | 'crit' =
    gaugeTemp === null ? 'normal' : gaugeTemp >= 108 ? 'crit' : gaugeTemp >= 100 ? 'warn' : 'normal';
  const tempColor =
    tempTone === 'crit'
      ? '#ef4444'
      : tempTone === 'warn'
      ? '#f59e0b'
      : gaugeTemp !== null && gaugeTemp < 70
      ? '#38bdf8'
      : '#10b981';

  return (
    <div className="tf-obd-root" data-theme={theme}>
      <div className="tf-obd-shell">
        {/* แถบบน TechFlow Navy Cockpit */}
        <header className="tf-topbar">
          <div className="tf-topbar-row">
            <div className="tf-brand-group">
              <div className="tf-brand-mark" aria-hidden="true">TF</div>
              <div style={{ lineHeight: 1.15 }}>
                <span className="tf-brand-title">OBD2 AI Copilot</span>
                <span className="tf-brand-sub">TechFlow MotoDiag</span>
              </div>
              <span
                className={`tf-status-pill ${
                  sourceMode === 'MOCK_ECU'
                    ? 'tf-status-wait'
                    : isConnected
                    ? 'tf-status-on'
                    : driverStatus.state === 'RECONNECTING' || driverStatus.state === 'CONNECTING'
                    ? 'tf-status-wait'
                    : 'tf-status-off'
                }`}
              >
                <span
                  className={`tf-led ${
                    sourceMode === 'MOCK_ECU'
                      ? 'tf-led-wait'
                      : isConnected
                      ? 'tf-led-on'
                      : driverStatus.state === 'RECONNECTING' || driverStatus.state === 'CONNECTING'
                      ? 'tf-led-wait'
                      : 'tf-led-off'
                  }`}
                />
                {sourceMode === 'MOCK_ECU'
                  ? 'โหมดจำลอง ECU'
                  : isConnected
                  ? driverStatus.deviceName || 'JF327'
                  : driverStatus.state === 'RECONNECTING'
                  ? 'กำลังต่อกลับ...'
                  : driverStatus.state === 'CONNECTING'
                  ? 'กำลังเชื่อม...'
                  : 'ยังไม่เชื่อม'}
              </span>
              {gaugeVolt !== null && <span className="tf-volt-pill">⚡ {gaugeVolt.toFixed(1)}V</span>}
              {protoShort && isConnected && <span className="tf-proto-pill">{protoShort}</span>}
            </div>

            <div className="tf-brand-group">
              <button
                type="button"
                className="tf-btn tf-btn-primary tf-btn-sm"
                onClick={handleToggleConnect}
                disabled={Boolean(busyText) && !isConnected}
              >
                {isConnected ? 'ตัดการเชื่อมต่อ' : 'เชื่อมต่อ JF327'}
              </button>
              <button
                type="button"
                className={`tf-btn tf-btn-sm ${sourceMode === 'MOCK_ECU' ? 'tf-btn-mock-on' : 'tf-btn-dark'}`}
                onClick={() => handleSwitchMode(sourceMode === 'MOCK_ECU' ? 'LIVE_BLE' : 'MOCK_ECU')}
              >
                {sourceMode === 'MOCK_ECU' ? 'กลับโหมดจริง' : '🧪 จำลอง'}
              </button>
              <button
                type="button"
                className="tf-btn tf-btn-dark tf-btn-sm"
                onClick={toggleTheme}
                title={theme === 'dark' ? 'สลับเป็นโหมดสว่างกลางแจ้ง' : 'สลับเป็นโหมดมืด Cockpit'}
              >
                {theme === 'dark' ? '☀️ สว่าง' : '🌙 มืด'}
              </button>
              
            </div>
          </div>

          <div className="tf-seg-bar">
            <button
              type="button"
              className={`tf-seg-btn ${vehicleType === 'CAR' ? 'active' : ''}`}
              onClick={() => handleSwitchVehicle('CAR')}
            >
              🚗 รถยนต์
            </button>
            <button
              type="button"
              className={`tf-seg-btn ${vehicleType === 'MOTO' ? 'active' : ''}`}
              onClick={() => handleSwitchVehicle('MOTO')}
            >
              🏍️ มอเตอร์ไซค์
            </button>
          </div>
        </header>

        {!bleSupported && sourceMode === 'LIVE_BLE' && (
          <div className="tf-banner tf-banner-info">{detectBrowserHint()}</div>
        )}

        {driverStatus.lastError && sourceMode === 'LIVE_BLE' && (
          <div className="tf-banner tf-banner-warn">{driverStatus.lastError}</div>
        )}

        {uiError && <div className="tf-banner tf-banner-err">{uiError}</div>}

        {pendingClear && (
          <div className="tf-confirm-card">
            <div className="tf-confirm-title">ยืนยันการลบไฟเครื่องยนต์ (Mode 04)</div>
            <div style={{ fontSize: 13, color: 'var(--tf-bad-fg)' }}>
              {pendingClear.blockedReason
                ? pendingClear.blockedReason
                : `ความเร็วรถปัจจุบัน ${pendingClear.speedKmh} km/h — แนะนำจดบันทึกรหัส DTC เดิมไว้ก่อนกดยืนยันลบ`}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="tf-btn tf-btn-danger"
                disabled={Boolean(pendingClear.blockedReason) || Boolean(busyText)}
                onClick={handleConfirmClearDtc}
              >
                ยืนยันลบโค้ดไฟเครื่อง
              </button>
              <button
                type="button"
                className="tf-btn tf-btn-outline"
                onClick={() => setPendingClear(null)}
              >
                ยกเลิก
              </button>
            </div>
          </div>
        )}

        {/* แท็บสลับบนมือถือ (จอแท็บเล็ต/MacBook >= 960px แสดงคู่กันอัตโนมัติ) */}
        <div className="tf-mode-tabs">
          <button
            type="button"
            className={`tf-mode-tab ${mobileTab === 'CHAT' ? 'active' : ''}`}
            onClick={() => setMobileTab('CHAT')}
          >
            💬 คุยกับ AI
          </button>
          <button
            type="button"
            className={`tf-mode-tab ${mobileTab === 'MANUAL' ? 'active' : ''}`}
            onClick={() => setMobileTab('MANUAL')}
          >
            🛠️ เช็กเอง & เกจ
          </button>
        </div>

        <main className="tf-grid">
          {/* ฝั่งซ้าย: หน้าปัด SVG + เช็กเอง + Pro Drawer */}
          <section className={`tf-panel ${mobileTab !== 'MANUAL' ? 'tf-panel-hidden-mobile' : ''}`}>
            <div className="tf-panel-head">
              <h2 className="tf-panel-title">
                🛠️ เช็กเอง ({vehicleType === 'MOTO' ? 'มอเตอร์ไซค์' : 'รถยนต์'})
              </h2>
              <button
                type="button"
                className="tf-btn tf-btn-primary tf-btn-sm"
                disabled={Boolean(busyText)}
                onClick={handleSendManualSnapshotToAi}
              >
                ✨ ส่งให้ AI วิเคราะห์
              </button>
            </div>

            {/* หน้าปัดเกจวงกลม SVG เบา ลื่น 60fps — ใช้ค่าจริงที่มีอยู่ ไม่ยิง BLE เพิ่ม */}
            <div className="tf-gauge-grid">
              <RadialGauge
                label="แรงดันไฟ / แบต"
                value={gaugeVolt}
                displayText={gaugeVolt !== null ? gaugeVolt.toFixed(1) : '--'}
                unit="Volt"
                min={8}
                max={16}
                accent={voltColor}
                tone={voltTone}
              />
              <RadialGauge
                label="รอบเครื่องยนต์"
                value={gaugeRpm}
                displayText={gaugeRpm !== null ? String(Math.round(gaugeRpm)) : '--'}
                unit="RPM"
                min={0}
                max={rpmMax}
                accent={rpmColor}
                tone={rpmTone}
              />
              <RadialGauge
                label="อุณหภูมิน้ำ"
                value={gaugeTemp}
                displayText={gaugeTemp !== null ? String(Math.round(gaugeTemp)) : '--'}
                unit="°C"
                min={0}
                max={120}
                accent={tempColor}
                tone={tempTone}
              />
            </div>

            <div className="tf-manual-actions">
              <button
                type="button"
                className="tf-btn tf-btn-outline"
                disabled={Boolean(busyText)}
                onClick={() => void runManualTool('scan_dtc_and_freeze_frame')}
              >
                อ่านโค้ด
              </button>
              <button
                type="button"
                className="tf-btn tf-btn-outline"
                disabled={Boolean(busyText)}
                onClick={() => void runManualTool('check_battery_and_charging')}
              >
                เช็กแบต
              </button>
              <button
                type="button"
                className="tf-btn tf-btn-outline"
                disabled={Boolean(busyText)}
                onClick={() => void runManualTool('read_live_pids')}
              >
                อ่านค่าสด
              </button>
            </div>

            {isConnected && sourceMode === 'LIVE_BLE' && (
              <div className="tf-hw-strip">
                <div>
                  <div className="tf-hw-label">รุ่นชิป (ATZ)</div>
                  <div className="tf-hw-val">{driverStatus.firmwareVersion || '--'}</div>
                </div>
                <div>
                  <div className="tf-hw-label">แรงดันไฟ (ATRV)</div>
                  <div className="tf-hw-val">{driverStatus.batteryVoltage !== null ? `${driverStatus.batteryVoltage.toFixed(1)} V` : '--'}</div>
                </div>
                <div className="tf-hw-full">
                  <div className="tf-hw-label">โปรโตคอล (ATDP)</div>
                  <div className="tf-hw-val">{driverStatus.protocolDescription || '--'}</div>
                </div>
              </div>
            )}

            {healthAlerts.length > 0 && (
              <div className="tf-health-alert ${healthAlerts.some((a) => a.level === 'CRIT') ? 'crit' : 'warn'}">
                <div style={{ fontSize: 12, fontWeight: 800 }}>
                  ⚡ แจ้งเตือนสุขภาพระบบ & แนวโน้มอาการ
                </div>
                {healthAlerts.map((item) => (
                  <div key={item.id} className="tf-health-item">
                    <div>
                      <strong>{item.title}</strong>
                      <div>{item.detail}</div>
                    </div>
                    <button
                      type="button"
                      className="tf-btn tf-btn-outline tf-btn-sm"
                      disabled={Boolean(busyText)}
                      onClick={() => void sendChatMessage(item.promptForAi)}
                    >
                      ถาม AI
                    </button>
                  </div>
                ))}
              </div>
            )}

            {healthAlerts.length > 0 && (
              <div className="tf-health-alert ${healthAlerts.some((a) => a.level === 'CRIT') ? 'crit' : 'warn'}">
                <div style={{ fontSize: 12, fontWeight: 800 }}>
                  ⚡ แจ้งเตือนสุขภาพระบบ & แนวโน้มอาการ
                </div>
                {healthAlerts.map((item) => (
                  <div key={item.id} className="tf-health-item">
                    <div>
                      <strong>{item.title}</strong>
                      <div>{item.detail}</div>
                    </div>
                    <button
                      type="button"
                      className="tf-btn tf-btn-outline tf-btn-sm"
                      disabled={Boolean(busyText)}
                      onClick={() => void sendChatMessage(item.promptForAi)}
                    >
                      ถาม AI
                    </button>
                  </div>
                ))}
              </div>
            )}

            {batteryInfo && (
              <div
                className={`tf-metric-card ${
                  batteryInfo.health === 'CRITICAL' ? 'crit' : batteryInfo.health === 'WARNING' ? 'warn' : ''
                }`}
              >
                <div className="tf-metric-label">สรุประบบไฟ / แบตเตอรี่</div>
                <div className="tf-metric-val">
                  {batteryInfo.voltage !== null ? batteryInfo.voltage.toFixed(1) : '-'}
                  <span className="tf-metric-unit">V</span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--tf-text-soft)', marginTop: 4 }}>
                  {batteryInfo.summaryTh}
                </div>
              </div>
            )}

            {hasScannedDtc && (
              <div className="tf-dtc-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <strong>รหัสผิดปกติ (DTC)</strong>
                  {(confirmedDtcs.length > 0 || pendingDtcs.length > 0) && (
                    <button
                      type="button"
                      className="tf-btn tf-btn-danger tf-btn-sm"
                      disabled={Boolean(busyText)}
                      onClick={() => void requestClearDtcFlow()}
                    >
                      ลบไฟเครื่อง
                    </button>
                  )}
                </div>
                {confirmedDtcs.length === 0 && pendingDtcs.length === 0 ? (
                  <div style={{ color: 'var(--tf-ok-fg)', fontWeight: 700 }}>
                    🟢 ไม่พบรหัสผิดปกติค้างในกล่อง ECU
                  </div>
                ) : (
                  [...confirmedDtcs, ...pendingDtcs].map((d) => (
                    <div key={`${d.status}-${d.code}`} className="tf-dtc-item">
                      <span className="tf-dtc-code">{d.code}</span>
                      <span style={{ color: 'var(--tf-text-soft)' }}>
                        <strong>{d.status === 'PENDING' ? '[รอดูอาการ] ' : ''}</strong>
                        {d.descriptionTh}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {livePids.length > 0 && (
              <div className="tf-card-grid">
                {livePids.map((r) => (
                  <div
                    key={r.pid}
                    className={`tf-metric-card ${
                      r.status === 'CRITICAL' ? 'crit' : r.status === 'WARNING' ? 'warn' : ''
                    }`}
                  >
                    <div className="tf-metric-label">{r.labelTh}</div>
                    <div className="tf-metric-val">
                      {r.value}
                      <span className="tf-metric-unit">{r.unit}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!batteryInfo && !hasScannedDtc && livePids.length === 0 && (
              <div style={{ fontSize: 13, color: 'var(--tf-muted)', textAlign: 'center', padding: '10px 8px' }}>
                กดปุ่ม <strong>อ่านโค้ด / เช็กแบต / อ่านค่าสด</strong> เพื่อให้หน้าปัดและค่าเซนเซอร์ทำงานครับ
              </div>
            )}

            <button
              type="button"
              className="tf-drawer-toggle"
              onClick={() => {
                setShowProDrawer((prev) => {
                  if (prev) setGraphRunning(false);
                  return !prev;
                });
              }}
            >
              <span>{showProDrawer ? '▾ ซ่อนข้อมูลช่างละเอียด' : '▸ ข้อมูลช่างละเอียด (Pro Drawer)'}</span>
              <span style={{ fontSize: 12, color: 'var(--tf-muted)' }}>กราฟ · Freeze · Log</span>
            </button>

            {showProDrawer && (
              <div className="tf-drawer-body">
                <div className="tf-subtabs">
                  <button
                    type="button"
                    className={`tf-subtab ${proTab === 'GRAPH' ? 'active' : ''}`}
                    onClick={() => setProTab('GRAPH')}
                  >
                    กราฟสด
                  </button>
                  <button
                    type="button"
                    className={`tf-subtab ${proTab === 'FREEZE' ? 'active' : ''}`}
                    onClick={() => {
                      setGraphRunning(false);
                      setProTab('FREEZE');
                    }}
                  >
                    Freeze & Ready
                  </button>
                  <button
                    type="button"
                    className={`tf-subtab ${proTab === 'LOG' ? 'active' : ''}`}
                    onClick={() => {
                      setGraphRunning(false);
                      setProTab('LOG');
                    }}
                  >
                    Log ชิป
                  </button>
                </div>

                {proTab === 'GRAPH' && (
                  <>
                    <div style={{ fontSize: 12, color: 'var(--tf-text-soft)' }}>
                      เลือกได้สูงสุด 3 เซนเซอร์ (อ่านทีละคิวเพื่อกัน ECU ค้างและหยุดอัตโนมัติเมื่อพับลิ้นชัก):
                    </div>
                    <div className="tf-chip-wrap">
                      {SUPPORTED_LIVE_PIDS.map((p) => (
                        <button
                          key={p.pid}
                          type="button"
                          className={`tf-chip ${selectedGraphPids.includes(p.pid) ? 'active' : ''}`}
                          onClick={() => toggleGraphPid(p.pid)}
                        >
                          {p.key.toUpperCase()}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className={`tf-btn tf-btn-sm ${graphRunning ? 'tf-btn-danger' : 'tf-btn-primary'}`}
                        onClick={() => {
                          if (!graphRunning && !ensureReadyToRead()) return;
                          setGraphRunning((r) => !r);
                        }}
                      >
                        {graphRunning ? '⏹ หยุดกราฟสด' : '▶ เริ่มกราฟสด'}
                      </button>
                      <button
                        type="button"
                        className="tf-btn tf-btn-light tf-btn-sm"
                        onClick={() => setGraphData({})}
                      >
                        ล้างกราฟ
                      </button>
                    </div>
                    {selectedGraphPids.map((pid) => {
                      const meta = SUPPORTED_LIVE_PIDS.find((m) => m.pid === pid);
                      return (
                        <MiniSvgChart
                          key={pid}
                          label={meta?.labelTh || pid}
                          unit={meta?.unit || ''}
                          points={graphData[pid] || []}
                        />
                      );
                    })}
                  </>
                )}

                {proTab === 'FREEZE' && (
                  <>
                    <button
                      type="button"
                      className="tf-btn tf-btn-primary tf-btn-sm"
                      disabled={Boolean(busyText)}
                      onClick={() => void handleReadFreezeAndReadiness()}
                    >
                      อ่าน Freeze Frame & Readiness
                    </button>
                    {readiness ? (
                      <div className="tf-card-grid">
                        <div className="tf-metric-card">
                          <div className="tf-metric-label">ไฟเครื่อง (MIL)</div>
                          <div className="tf-metric-val" style={{ fontSize: 16 }}>
                            {readiness.milLampOn ? '🟡 ติดอยู่' : '🟢 ดับ'}
                          </div>
                        </div>
                        <div className="tf-metric-card">
                          <div className="tf-metric-label">จำนวน DTC (0101)</div>
                          <div className="tf-metric-val" style={{ fontSize: 16 }}>
                            {readiness.reportedDtcCount}
                          </div>
                        </div>
                        <div className="tf-metric-card">
                          <div className="tf-metric-label">Freeze RPM (020C)</div>
                          <div style={{ fontFamily: 'var(--tf-mono)', fontSize: 12, marginTop: 4 }}>
                            {readiness.freezeFrameRpm}
                          </div>
                        </div>
                        <div className="tf-metric-card">
                          <div className="tf-metric-label">Freeze ECT (0205)</div>
                          <div style={{ fontFamily: 'var(--tf-mono)', fontSize: 12, marginTop: 4 }}>
                            {readiness.freezeFrameTemp}
                          </div>
                        </div>
                        <div className="tf-metric-card" style={{ gridColumn: '1 / -1' }}>
                          <div className="tf-metric-label">Raw Readiness (0101)</div>
                          <div style={{ fontFamily: 'var(--tf-mono)', fontSize: 12, marginTop: 4 }}>
                            {readiness.raw0101}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12.5, color: 'var(--tf-muted)' }}>
                        กดปุ่มด้านบนเพื่ออ่านข้อมูลสภาพรถตอนไฟเครื่องติด
                      </div>
                    )}
                  </>
                )}

                {proTab === 'LOG' && (
                  <>
                    <div className="tf-chip-wrap">
                      {['ATRV', 'ATDP', '0100'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          className="tf-chip"
                          onClick={() => void handleSendRawCmd(c)}
                        >
                          {c}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="tf-chip"
                        onClick={() => driverRef.current?.clearLogs()}
                      >
                        ล้าง Log
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        className="tf-input"
                        style={{ minHeight: 38, fontSize: 13 }}
                        placeholder="คำสั่งอ่าน/ตั้งค่า เช่น ATRV หรือ AT@1"
                        value={rawCmdInput}
                        onChange={(e) => setRawCmdInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleSendRawCmd();
                        }}
                      />
                      <button
                        type="button"
                        className="tf-btn tf-btn-primary tf-btn-sm"
                        style={{ minHeight: 38 }}
                        onClick={() => void handleSendRawCmd()}
                      >
                        ส่ง
                      </button>
                    </div>
                    {rawCmdNotice && (
                      <div style={{ fontSize: 12, color: 'var(--tf-accent)', fontWeight: 600 }}>
                        {rawCmdNotice}
                      </div>
                    )}
                    <div className="tf-log-box">
                      {logs.length === 0 ? (
                        <div style={{ color: '#64748b' }}>ยังไม่มีประวัติ TX/RX</div>
                      ) : (
                        logs.map((entry) => (
                          <div
                            key={entry.id}
                            className={
                              entry.dir === 'TX' ? 'tf-log-tx' : entry.dir === 'RX' ? 'tf-log-rx' : 'tf-log-sys'
                            }
                          >
                            [{entry.time}] {entry.dir}: {entry.text}
                          </div>
                        ))
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </section>

          {/* ฝั่งขวา: แชท AI Copilot */}
          <section className={`tf-panel ${mobileTab !== 'CHAT' ? 'tf-panel-hidden-mobile' : ''}`}>
            <div className="tf-panel-head">
              <h2 className="tf-panel-title">💬 คุยกับ AI Copilot</h2>
              <span style={{ fontSize: 12, color: 'var(--tf-muted)', fontWeight: 600 }}>
                {busyText || 'พร้อมรับคำสั่ง'}
              </span>
            </div>

            <div className="tf-quick-grid">
              <button
                type="button"
                className="tf-quick-btn"
                disabled={Boolean(busyText)}
                onClick={() => void sendChatMessage('เช็กไฟเครื่องและอ่านรหัส DTC ให้หน่อย')}
              >
                🔍 เช็กไฟเครื่อง
              </button>
              <button
                type="button"
                className="tf-quick-btn"
                disabled={Boolean(busyText)}
                onClick={() => void sendChatMessage('เช็กแรงดันแบตเตอรี่และระบบชาร์จให้หน่อย')}
              >
                🔋 เช็กแบต/ชาร์จ
              </button>
              <button
                type="button"
                className="tf-quick-btn"
                disabled={Boolean(busyText)}
                onClick={() => void sendChatMessage('รถมีอาการเครื่องสั่น เร่งอืด ช่วยอ่านโค้ดกับค่าสดให้หน่อย')}
              >
                ⚡ เครื่องสั่น/อืด
              </button>
              <button
                type="button"
                className="tf-quick-btn danger"
                disabled={Boolean(busyText)}
                onClick={() => void requestClearDtcFlow()}
              >
                🗑️ ลบไฟเครื่อง
              </button>
            </div>

            <div className="tf-chat-list">
              {messages.map((m) => (
                <div key={m.id} className={`tf-msg ${m.role === 'user' ? 'tf-msg-user' : 'tf-msg-ai'}`}>
                  {m.role === 'assistant' && (m.severity || m.provider) && (
                    <div className="tf-msg-meta">
                      {m.severity && (
                        <span
                          className={`tf-badge ${
                            m.severity === 'CRITICAL'
                              ? 'tf-badge-critical'
                              : m.severity === 'WARNING'
                              ? 'tf-badge-warning'
                              : 'tf-badge-normal'
                          }`}
                        >
                          {severityLabel(m.severity)}
                        </span>
                      )}
                      {m.provider && <span className="tf-badge tf-badge-src">{providerLabel(m.provider)}</span>}
                    </div>
                  )}
                  <div>{m.text}</div>
                  {m.checks && m.checks.length > 0 && (
                    <ul className="tf-check-list">
                      {m.checks.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              {busyText && (
                <div className="tf-msg tf-msg-ai" style={{ color: 'var(--tf-accent)', fontWeight: 700 }}>
                  ◌ {busyText}
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <form
              className="tf-chat-form"
              onSubmit={(e) => {
                e.preventDefault();
                void sendChatMessage(inputText);
              }}
            >
              <input
                className="tf-input"
                placeholder={`พิมพ์อาการ${vehicleType === 'MOTO' ? 'มอเตอร์ไซค์' : 'รถยนต์'}ที่นี่...`}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                disabled={Boolean(busyText)}
              />
              <button
                type="submit"
                className="tf-btn tf-btn-primary"
                style={{ minWidth: 74 }}
                disabled={Boolean(busyText) || !inputText.trim()}
              >
                ส่ง
              </button>
            </form>
          </section>
        </main>
      </div>
    </div>
  );
}
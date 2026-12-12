import { useState } from 'react';
import { Crown, Lock, Pause, Play, Power } from 'lucide-react';
import { ConnectionMode, ConnectionStatus, LiveSensorData, MotorcycleModel } from '../types/diagnostic';
import type { PredictiveHealthAlert } from '../services/predictiveHealth';

interface LiveDataViewProps {
  model: MotorcycleModel;
  connectionMode: ConnectionMode;
  connectionStatus: ConnectionStatus;
  liveData: LiveSensorData | null;
  history: LiveSensorData[];
  predictiveAlerts: PredictiveHealthAlert[];
  isStreaming: boolean;
  simThrottle: number;
  simEngineRunning: boolean;
  onToggleStream: () => void;
  onChangeSimThrottle: (val: number) => void;
  onToggleSimEngine: () => void;
  onConnect: () => void;
  isPro?: boolean;
  onRequestUpgrade?: (featureLabel: string) => void;
}

type ChannelKey = 'rpm' | 'tpsPercent' | 'o2Voltage' | 'engineTempC';

const CHANNELS: Array<{
  key: ChannelKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  stroke: string;
}> = [
  { key: 'rpm', label: 'รอบเครื่องยนต์ (RPM)', unit: 'RPM', min: 0, max: 12000, stroke: '#F59E0B' },
  { key: 'tpsPercent', label: 'ลิ้นเร่ง (TPS)', unit: '%', min: 0, max: 100, stroke: '#38BDF8' },
  { key: 'o2Voltage', label: 'เซ็นเซอร์ O2', unit: 'V', min: 0, max: 1.0, stroke: '#10B981' },
  { key: 'engineTempC', label: 'อุณหภูมิเครื่อง', unit: '°C', min: 20, max: 130, stroke: '#F43F5E' }
];

export function LiveDataView({
  model,
  connectionMode,
  connectionStatus,
  liveData,
  history,
  predictiveAlerts,
  isStreaming,
  simThrottle,
  simEngineRunning,
  onToggleStream,
  onChangeSimThrottle,
  onToggleSimEngine,
  onConnect,
  isPro = true,
  onRequestUpgrade
}: LiveDataViewProps) {
  const [activeChannel, setActiveChannel] = useState<ChannelKey>('rpm');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (connectionStatus !== 'connected') {
    return (
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-10 text-center">
        <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
          ยังไม่ได้เชื่อมต่อกล่อง ECU สำหรับอ่านค่าสด
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 max-w-lg mx-auto">
          กดเชื่อมต่อกล่อง ECU เพื่อดูค่าเซ็นเซอร์แบบเรียลไทม์ (รอบเครื่อง, แบตเตอรี่, ลิ้นเร่ง TPS, แรงดันไอดี MAP, อุณหภูมิเครื่อง และกราฟ O2)
        </p>
        <button
          type="button"
          onClick={onConnect}
          className="mt-5 px-5 py-2.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          เชื่อมต่อกล่อง ECU
        </button>
      </div>
    );
  }

  const channelSpec = CHANNELS.find((c) => c.key === activeChannel) ?? CHANNELS[0];
  const chartW = 720;
  const chartH = 210;
  const padL = 44;
  const padR = 14;
  const padT = 16;
  const padB = 24;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const points = history.map((sample, idx) => {
    const x =
      history.length <= 1
        ? padL + plotW
        : padL + (idx / Math.max(1, history.length - 1)) * plotW;
    const rawVal = sample[activeChannel];
    const ratio = Math.max(0, Math.min(1, (rawVal - channelSpec.min) / (channelSpec.max - channelSpec.min)));
    const y = padT + (1 - ratio) * plotH;
    return { x, y, val: rawVal, sample };
  });

  const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const hoveredPoint = hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null;

  const sensors = [
    {
      label: 'รอบเครื่องยนต์ (RPM)',
      value: liveData ? (Number(liveData.rpm) || 0).toLocaleString() : '—',
      unit: 'RPM',
      status: liveData && (Number(liveData.rpm) || 0) > 9500 ? 'warning' : 'normal',
      refRange: 'เดินเบา 1,300–1,700'
    },
    {
      label: 'แรงดันแบตเตอรี่ / ชาร์จ',
      value: liveData ? liveData.batteryV.toFixed(2) : '—',
      unit: 'V',
      status:
        liveData && (liveData.batteryV < 12.0 || liveData.batteryV > 15.0) ? 'critical' : 'normal',
      refRange: 'ปกติ 12.4–14.8 V'
    },
    {
      label: 'อุณหภูมิเครื่อง (EOT/ECT)',
      value: liveData ? liveData.engineTempC.toFixed(1) : '—',
      unit: '°C',
      status: liveData && liveData.engineTempC > 108 ? 'critical' : 'normal',
      refRange: 'ทำงาน 75–102 °C'
    },
    {
      label: 'ตำแหน่งลิ้นเร่ง (TPS)',
      value: liveData ? `${liveData.tpsPercent.toFixed(1)}` : '—',
      unit: `% (${liveData ? liveData.tpsVoltage.toFixed(2) : '0.00'}V)`,
      status: 'normal',
      refRange: 'ปิดสุด 0% (~0.5V)'
    },
    {
      label: 'แรงดันท่อไอดี (MAP)',
      value: liveData ? liveData.mapKpa.toFixed(1) : '—',
      unit: 'kPa',
      status: 'normal',
      refRange: 'เดินเบา 28–42 kPa'
    },
    {
      label: 'อุณหภูมิอากาศไอดี (IAT)',
      value: liveData ? liveData.intakeTempC.toFixed(1) : '—',
      unit: '°C',
      status: 'normal',
      refRange: 'ใกล้เคียงอากาศรอบตัว'
    },
    {
      label: 'เซ็นเซอร์ออกซิเจน (O2)',
      value: liveData ? liveData.o2Voltage.toFixed(2) : '—',
      unit: 'V',
      status: 'normal',
      refRange: 'สวิง 0.10–0.90 V'
    },
    {
      label: 'ระยะเวลาฉีดน้ำมัน (Injector)',
      value: liveData ? liveData.injectorMs.toFixed(2) : '—',
      unit: 'ms',
      status: 'normal',
      refRange: 'เดินเบา 1.8–2.6 ms'
    },
    {
      label: 'องศาจุดระเบิดล่วงหน้า',
      value: liveData ? liveData.ignitionAdvanceDeg.toFixed(1) : '—',
      unit: '°BTDC',
      status: 'normal',
      refRange: 'เดินเบา 8–14 °'
    }
  ];

  return (
    <div className="space-y-5">
      {/* Header bar */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            ข้อมูลสด PID Stream · {model.brand} {model.name}
          </div>
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50 mt-0.5">
            หน้าปัดอ่านค่าเซ็นเซอร์กล่อง ECU แบบเรียลไทม์
          </h2>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {connectionMode === 'simulation' && (
            <button
              type="button"
              onClick={onToggleSimEngine}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                simEngineRunning
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {simEngineRunning ? 'เครื่องยนต์ติดอยู่' : 'ดับเครื่อง (กุญแจ ON)'}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleStream}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isStreaming ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isStreaming ? 'หยุดชั่วคราว' : 'อ่านค่าต่อ'}
          </button>
        </div>
      </div>

      {predictiveAlerts.length > 0 && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-4">
          <h3 className="font-semibold text-amber-950 dark:text-amber-100">
            Predictive Health & Anomaly Detector
          </h3>
          <div className="mt-3 grid gap-3">
            {predictiveAlerts.map((alert) => (
              <div key={alert.id} className="rounded-md bg-white/70 dark:bg-slate-950/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{alert.title}</p>
                  <span className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    {alert.confidence}% · {alert.severity}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">{alert.evidence}</p>
                <ul className="mt-2 text-xs text-slate-700 dark:text-slate-300 list-disc pl-5">
                  {alert.offline_repair_guide.map((step, index) => (
                    <li key={index}>{step}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bench Simulation Throttle Control */}
      {connectionMode === 'simulation' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-4 flex flex-col md:flex-row md:items-center gap-4">
          <div className="shrink-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              จำลองการบิดคันเร่ง (Bench Throttle Control)
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              เลื่อนเพื่อทดสอบการตอบสนอง TPS, RPM, MAP และหัวฉีด
            </div>
          </div>
          <div className="flex-1 flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={simThrottle}
              onChange={(e) => onChangeSimThrottle(Number(e.target.value))}
              aria-label="ระดับการบิดคันเร่งจำลอง"
              className="flex-1 accent-amber-500 cursor-pointer"
            />
            <span className="font-mono tabular-nums text-sm font-semibold text-amber-600 dark:text-amber-400 w-14 text-right">
              {simThrottle}%
            </span>
          </div>
        </div>
      )}

      {/* Oscilloscope Waveform Chart (Pro Feature) */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              กราฟสัญญาณเซ็นเซอร์แบบเรียลไทม์ — {channelSpec.label}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isPro
                ? 'เลื่อนเมาส์บนกราฟเพื่อวัดค่า ณ จุดเวลาที่ต้องการ'
                : 'แพ็กเกจฟรีดูค่าสดพื้นฐาน 3 ตัวด้านล่างได้ทันที · สมัคร Pro เพื่อปลดล็อกกราฟออสซิลโลสโคปและเซ็นเซอร์อีก 6 ตัว'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-slate-100 dark:bg-[#0D131A]">
            {CHANNELS.map((ch) => (
              <button
                key={ch.key}
                type="button"
                onClick={() => {
                  if (!isPro) {
                    onRequestUpgrade?.('กราฟสัญญาณออสซิลโลสโคปเรียลไทม์ (RPM / TPS / O2)');
                    return;
                  }
                  setActiveChannel(ch.key);
                }}
                className={`px-2.5 py-1.5 rounded-sm text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeChannel === ch.key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {ch.label.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>

        <div className="relative rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F14] p-2 overflow-hidden">
          {!isPro && (
            <div className="absolute inset-0 z-10 bg-slate-950/70 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center gap-2">
              <Lock className="w-5 h-5 text-amber-400" />
              <div className="text-sm font-semibold text-white">
                กราฟสัญญาณออสซิลโลสโคป (MotoDiag Pro)
              </div>
              <p className="text-xs text-slate-300 max-w-md leading-relaxed">
                จับอาการเซ็นเซอร์ TPS สะดุด หรือ O2 สวิงผิดปกติแบบกราฟเส้นต่อเนื่องพร้อมจุดวัดค่าเรียลไทม์
              </p>
              <button
                type="button"
                onClick={() =>
                  onRequestUpgrade?.('กราฟสัญญาณออสซิลโลสโคปและค่าสดเซ็นเซอร์ขั้นสูง')
                }
                className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5" />
                สมัครสมาชิก Pro เพื่อปลดล็อกกราฟ
              </button>
            </div>
          )}
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-52 cursor-crosshair select-none"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              if (points.length === 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * chartW;
              let closest = 0;
              let minDiff = Infinity;
              points.forEach((p, idx) => {
                const diff = Math.abs(p.x - relX);
                if (diff < minDiff) {
                  minDiff = diff;
                  closest = idx;
                }
              });
              setHoverIdx(closest);
            }}
          >
            {/* Horizontal grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const y = padT + t * plotH;
              const val = channelSpec.max - t * (channelSpec.max - channelSpec.min);
              return (
                <g key={t}>
                  <line
                    x1={padL}
                    x2={chartW - padR}
                    y1={y}
                    y2={y}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-slate-500 font-mono text-[10px]"
                  >
                    {channelSpec.max <= 1 ? val.toFixed(2) : Math.round(val)}
                  </text>
                </g>
              );
            })}

            {/* Waveform curve */}
            {points.length > 1 && (
              <polyline
                fill="none"
                stroke={channelSpec.stroke}
                strokeWidth="2"
                strokeLinejoin="round"
                points={polylinePoints}
              />
            )}

            {/* Hover crosshair */}
            {hoveredPoint && (
              <g>
                <line
                  x1={hoveredPoint.x}
                  x2={hoveredPoint.x}
                  y1={padT}
                  y2={padT + plotH}
                  stroke={channelSpec.stroke}
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <circle cx={hoveredPoint.x} cy={hoveredPoint.y} r="4" fill={channelSpec.stroke} />
              </g>
            )}
          </svg>

          {/* Top-right HUD readout */}
          <div className="absolute top-3 right-4 font-mono tabular-nums text-xs text-slate-700 dark:text-slate-200 bg-white/90 dark:bg-[#121821]/90 border border-slate-200 dark:border-slate-800 px-2.5 py-1 rounded-sm">
            {hoveredPoint ? (
              <span>
                จุดวัด: <strong>{hoveredPoint.val}</strong> {channelSpec.unit}
              </span>
            ) : (
              <span>
                ค่าปัจจุบัน:{' '}
                <strong>{liveData ? liveData[activeChannel] : '—'}</strong> {channelSpec.unit}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 3x3 Live Sensor Telemetry Grid (First 3 core sensors Free, remaining 6 Pro) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {sensors.map((s, idx) => {
          const locked = !isPro && idx >= 3;
          return (
            <div
              key={s.label}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-4 flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{s.label}</span>
                {locked ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                    <Lock className="w-3 h-3" />
                    Pro
                  </span>
                ) : (
                  <span
                    className={`text-[11px] font-medium ${
                      s.status === 'critical'
                        ? 'text-rose-600 dark:text-rose-400'
                        : s.status === 'warning'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {s.status === 'critical' ? '✖ ผิดปกติ' : s.status === 'warning' ? '▲ รอบสูง' : '● ปกติ'}
                  </span>
                )}
              </div>

              {locked ? (
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="font-mono text-lg text-slate-400 dark:text-slate-600 select-none">
                    ••• {s.unit.split(' ')[0]}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRequestUpgrade?.(`ค่าสดเซ็นเซอร์ขั้นสูง (${s.label})`)}
                    className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    ปลดล็อก Pro
                  </button>
                </div>
              ) : (
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="font-mono tabular-nums text-2xl font-semibold text-slate-900 dark:text-slate-50">
                    {s.value}
                  </span>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">{s.unit}</span>
                </div>
              )}

              <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
                ค่ามาตรฐาน: {s.refRange}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

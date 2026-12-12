import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowLeft, FlaskConical, ScanLine, Search, Wrench } from 'lucide-react';
import { ConnectorPinout } from './ConnectorPinout';
import { LiveDataView } from './LiveDataView';
import { ScanWorkspace } from './ScanWorkspace';
import { WorkshopToolsView } from './WorkshopToolsView';
import { MOTORCYCLE_BRANDS, MOTORCYCLE_MODELS } from '../data/motorcycles';
import { ObdDiagnosticSession } from '../services/obdTransport';
import {
  ActuatorId,
  LiveSensorData,
  MotorcycleModel,
  RawBusFrame,
  ScanModuleProgress,
  ScannedDtc
} from '../types/diagnostic';

interface DemoSandboxPageProps {
  onExitDemo: () => void;
}

type DemoTab = 'scan' | 'live' | 'tools';

const INITIAL_MODULES: ScanModuleProgress[] = [
  { id: 'efi', name: 'ระบบหัวฉีดและเชื้อเพลิง (FI)', status: 'idle', faultCount: 0 },
  { id: 'sensors', name: 'เซ็นเซอร์ลิ้นเร่งและอากาศ (TPS/MAP)', status: 'idle', faultCount: 0 },
  { id: 'ignition', name: 'จุดระเบิดและเพลาข้อเหวี่ยง (CKP)', status: 'idle', faultCount: 0 },
  { id: 'emissions', name: 'ไอเสีย ABS และ Smart Key', status: 'idle', faultCount: 0 }
];

function mapDtcToModuleId(system: ScannedDtc['system']): string {
  switch (system) {
    case 'เชื้อเพลิงและหัวฉีด':
      return 'efi';
    case 'เซ็นเซอร์ลิ้นเร่งและอากาศ':
      return 'sensors';
    case 'จุดระเบิดและเพลาข้อเหวี่ยง':
    case 'ระบบไฟฟ้าและกล่อง ECM':
      return 'ignition';
    default:
      return 'emissions';
  }
}

export function DemoSandboxPage({ onExitDemo }: DemoSandboxPageProps) {
  // Completely isolated simulator session — never touches real hardware or cloud customer logs
  const demoSessionRef = useRef<ObdDiagnosticSession | null>(null);
  if (!demoSessionRef.current) {
    demoSessionRef.current = new ObdDiagnosticSession();
  }

  const [demoTab, setDemoTab] = useState<DemoTab>('scan');
  const [selectedBrand, setSelectedBrand] = useState<string>('Honda');
  const [selectedModelId, setSelectedModelId] = useState<string>(MOTORCYCLE_MODELS[0].id);
  const [modelSearch, setModelSearch] = useState('');

  const [scannedDtcs, setScannedDtcs] = useState<ScannedDtc[]>([]);
  const [hasScanned, setHasScanned] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [scanModules, setScanModules] = useState<ScanModuleProgress[]>(INITIAL_MODULES);
  const [lastScanTime, setLastScanTime] = useState<string | null>(null);
  const [clearFeedback, setClearFeedback] = useState<{
    type: 'success' | 'partial' | 'error';
    message: string;
  } | null>(null);
  const [busFrames, setBusFrames] = useState<RawBusFrame[]>([]);

  const [liveData, setLiveData] = useState<LiveSensorData | null>(null);
  const [liveHistory, setLiveHistory] = useState<LiveSensorData[]>([]);
  const [isStreaming, setIsStreaming] = useState(true);
  const [simThrottle, setSimThrottle] = useState(0);
  const [simEngineRunning, setSimEngineRunning] = useState(true);

  const currentModel: MotorcycleModel = useMemo(
    () => MOTORCYCLE_MODELS.find((m) => m.id === selectedModelId) ?? MOTORCYCLE_MODELS[0],
    [selectedModelId]
  );

  const modelsForBrand = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (q) {
      return MOTORCYCLE_MODELS.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.brand.toLowerCase().includes(q) ||
          m.ecuUnit.toLowerCase().includes(q)
      );
    }
    return MOTORCYCLE_MODELS.filter((m) => m.brand === selectedBrand);
  }, [selectedBrand, modelSearch]);

  useEffect(() => {
    demoSessionRef.current?.setBusLogger((frame) => {
      setBusFrames((prev) => [...prev.slice(-49), frame]);
    });
  }, []);

  const demoScanSeqRef = useRef(0);

  const runDemoScan = useCallback(async (targetModel: MotorcycleModel) => {
    const session = demoSessionRef.current;
    if (!session) return;
    const seq = ++demoScanSeqRef.current;
    setIsScanning(true);
    setClearFeedback(null);
    setScanModules(INITIAL_MODULES.map((m) => ({ ...m, status: 'idle', faultCount: 0 })));

    try {
      for (let i = 0; i < INITIAL_MODULES.length; i++) {
        if (seq !== demoScanSeqRef.current) return;
        setScanModules((prev) =>
          prev.map((m, idx) => (idx === i ? { ...m, status: 'scanning' } : m))
        );
        await new Promise((r) => setTimeout(r, 120));
      }
      const dtcs = await session.readDtcs(targetModel);
      if (seq !== demoScanSeqRef.current) return;
      const countsByMod: Record<string, number> = {};
      dtcs.forEach((d) => {
        const modId = mapDtcToModuleId(d.system);
        countsByMod[modId] = (countsByMod[modId] ?? 0) + 1;
      });
      setScanModules(
        INITIAL_MODULES.map((m) => {
          const count = countsByMod[m.id] ?? 0;
          return { ...m, status: count > 0 ? 'fault' : 'ok', faultCount: count };
        })
      );
      setScannedDtcs(dtcs);
      setHasScanned(true);
      setLastScanTime(new Date().toTimeString().slice(0, 8));
    } finally {
      if (seq === demoScanSeqRef.current) {
        setIsScanning(false);
      }
    }
  }, []);

  // Initialize simulator on entry and clean up on unmount
  useEffect(() => {
    const session = demoSessionRef.current;
    if (!session) return;
    let cancelled = false;
    void session.connect('simulation', MOTORCYCLE_MODELS[0]).then(() => {
      if (!cancelled) {
        void runDemoScan(MOTORCYCLE_MODELS[0]);
      }
    });
    return () => {
      cancelled = true;
      void session.disconnect();
    };
  }, [runDemoScan]);

  // Live sensor simulation tick (only active while viewing Live Data tab)
  useEffect(() => {
    if (!isStreaming || demoTab !== 'live') return;
    const session = demoSessionRef.current;
    if (!session) return;

    let cancelled = false;
    const tick = async () => {
      const data = await session.pollLiveSensors(currentModel);
      if (cancelled) return;
      setLiveData(data);
      setLiveHistory((prev) => [...prev.slice(-39), data]);
    };

    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 450);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [isStreaming, demoTab, currentModel]);

  const handleSelectModel = (model: MotorcycleModel) => {
    setSelectedBrand(model.brand);
    setSelectedModelId(model.id);
    setLiveHistory([]);
    demoSessionRef.current?.initSimulationModel(model);
    void runDemoScan(model);
  };

  const handleBrandChange = (brand: string) => {
    setSelectedBrand(brand);
    setModelSearch('');
    const first = MOTORCYCLE_MODELS.find((m) => m.brand === brand);
    if (first) handleSelectModel(first);
  };

  const handleClearDemoCodes = async () => {
    const session = demoSessionRef.current;
    if (!session) return;
    setIsClearing(true);
    setClearFeedback(null);
    try {
      await new Promise((r) => setTimeout(r, 400));
      const { clearedCodes, remainingCodes } = await session.clearDtcs();
      setScannedDtcs(remainingCodes);
      const countsByMod: Record<string, number> = {};
      remainingCodes.forEach((d) => {
        const modId = mapDtcToModuleId(d.system);
        countsByMod[modId] = (countsByMod[modId] ?? 0) + 1;
      });
      setScanModules(
        INITIAL_MODULES.map((m) => {
          const c = countsByMod[m.id] ?? 0;
          return { ...m, status: c > 0 ? 'fault' : 'ok', faultCount: c };
        })
      );
      setLastScanTime(new Date().toTimeString().slice(0, 8));
      setClearFeedback(
        remainingCodes.length === 0
          ? {
              type: 'success',
              message: `ลบโค้ดจำลองทั้งหมด (${clearedCodes.length} รายการ) สำเร็จแล้ว (ข้อมูลโหมดทดลองไม่ถูกบันทึกลงประวัติลูกค้าจริง)`
            }
          : {
              type: 'partial',
              message: `ลบโค้ดจำลองแล้ว ${clearedCodes.length} รายการ คงเหลือโค้ดฮาร์ดแวร์ช็อตจำลอง ${remainingCodes.length} รายการ (${remainingCodes
                .map((r) => r.code)
                .join(', ')})`
            }
      );
    } finally {
      setIsClearing(false);
    }
  };

  const handleInjectFault = (code: string, persistent: boolean) => {
    demoSessionRef.current?.injectSimulatedFault(code, currentModel, persistent);
    void runDemoScan(currentModel);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0F14] dark:text-slate-100">
      {/* Dedicated Demo Page Top Bar (Strict 3-Zone Contract) */}
      <header className="sticky top-0 z-30 border-b border-amber-500/30 bg-white/95 dark:bg-[#11161E]/95 backdrop-blur-xs">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2 font-display text-lg font-bold tracking-tight text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
            <FlaskConical className="w-4 h-4 shrink-0" />
            <span>MotoDiag ทดลองใช้งาน</span>
          </div>

          <nav aria-label="เมนูหน้าทดลอง" className="hidden md:flex items-center gap-7 h-full text-sm font-medium">
            {(
              [
                { id: 'scan' as const, label: 'ทดลองสแกนและวิธีแก้โค้ด', icon: ScanLine },
                { id: 'live' as const, label: 'ทดลองอ่านค่าสด', icon: Activity },
                { id: 'tools' as const, label: 'ทดลองเทสอุปกรณ์และแบต', icon: Wrench }
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = demoTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDemoTab(tab.id)}
                  className={`h-full inline-flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-amber-500 text-slate-900 dark:text-slate-50 font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-500' : 'opacity-70'}`} />
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={onExitDemo}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-slate-900 dark:bg-slate-100 hover:opacity-90 text-xs font-semibold text-white dark:text-slate-900 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            กลับหน้าสแกนรถจริง
          </button>
        </div>

        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 px-3 flex items-center gap-1 overflow-x-auto">
          {(
            [
              { id: 'scan' as const, label: 'สแกน/วิธีแก้โค้ด', icon: ScanLine },
              { id: 'live' as const, label: 'ค่าสดจำลอง', icon: Activity },
              { id: 'tools' as const, label: 'เทสอุปกรณ์/แบต', icon: Wrench }
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = demoTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDemoTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-amber-500 text-slate-900 dark:text-slate-50 font-semibold'
                    : 'border-transparent text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-amber-500' : 'opacity-70'}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Isolated Sandbox Notice Strip */}
      <div className="border-b border-amber-500/20 bg-amber-500/10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
          <span>
            กำลังใช้งาน <strong>หน้าทดลองจำลองกล่อง ECU (Demo Mode)</strong> — ใช้ฝึกสแกน ลบโค้ด บิดคันเร่งจำลอง และทดสอบอุปกรณ์โดยไม่ต้องต่อสายจริง (แยกออกจากประวัติงานซ่อมจริง)
          </span>
          <span className="font-mono text-[11px] opacity-80 whitespace-nowrap shrink-0">
            ข้อมูลจำลอง · ไม่เชื่อมรถจริง
          </span>
        </div>
      </div>

      {/* Demo Workspace */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Demo Model Selector Sidebar */}
          <aside className="w-full lg:w-[320px] xl:w-[340px] shrink-0 space-y-5">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                เลือกรุ่นรถเพื่อจำลองกล่อง ECU ({MOTORCYCLE_MODELS.length} ชุดรุ่น)
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="ค้นหารุ่นรถจำลอง..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                />
              </div>

              {!modelSearch.trim() && (
                <select
                  value={selectedBrand}
                  onChange={(e) => handleBrandChange(e.target.value)}
                  aria-label="เลือกยี่ห้อรถจำลอง"
                  className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-xs font-medium text-slate-900 dark:text-slate-100"
                >
                  {MOTORCYCLE_BRANDS.map((brand) => (
                    <option key={brand} value={brand}>
                      {brand}
                    </option>
                  ))}
                </select>
              )}

              <div className="space-y-1 max-h-60 overflow-y-auto pr-0.5">
                {modelsForBrand.map((m) => {
                  const active = m.id === currentModel.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleSelectModel(m)}
                      className={`w-full text-left px-3 py-2 rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'border-amber-500 bg-amber-500/10 text-slate-900 dark:text-slate-50'
                          : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="text-xs font-medium leading-snug">
                        {modelSearch.trim() ? `${m.brand} ${m.name}` : m.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {m.ecuUnit} · {m.years}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-4">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                ผังปลั๊กสแกนของรุ่นที่เลือก
              </div>
              <ConnectorPinout
                connector={currentModel.connector}
                location={currentModel.connectorLocation}
              />
            </div>
          </aside>

          {/* Main Demo Diagnostic Viewport */}
          <section className="flex-1 min-w-0 w-full">
            {demoTab === 'scan' && (
              <ScanWorkspace
                model={currentModel}
                connectionMode="simulation"
                connectionStatus="connected"
                scannedDtcs={scannedDtcs}
                hasScanned={hasScanned}
                isScanning={isScanning}
                isClearing={isClearing}
                scanModules={scanModules}
                lastScanTime={lastScanTime}
                clearFeedback={clearFeedback}
                busFrames={busFrames}
                onConnect={() => void runDemoScan(currentModel)}
                onScan={() => void runDemoScan(currentModel)}
                onClearCodes={handleClearDemoCodes}
                onInjectFault={handleInjectFault}
                onOpenLiveData={() => setDemoTab('live')}
              />
            )}

            {demoTab === 'live' && (
              <LiveDataView
                model={currentModel}
                connectionMode="simulation"
                connectionStatus="connected"
                liveData={liveData}
                history={liveHistory}
                predictiveAlerts={[]}
                isStreaming={isStreaming}
                simThrottle={simThrottle}
                simEngineRunning={simEngineRunning}
                onToggleStream={() => setIsStreaming((v) => !v)}
                onChangeSimThrottle={(v) => {
                  setSimThrottle(v);
                  demoSessionRef.current?.setSimulationControls(v, simEngineRunning);
                }}
                onToggleSimEngine={() => {
                  const next = !simEngineRunning;
                  setSimEngineRunning(next);
                  demoSessionRef.current?.setSimulationControls(simThrottle, next);
                }}
                onConnect={() => {}}
              />
            )}

            {demoTab === 'tools' && (
              <WorkshopToolsView
                model={currentModel}
                connectionMode="simulation"
                connectionStatus="connected"
                onConnect={() => {}}
                onRunActuator={(id: ActuatorId) =>
                  demoSessionRef.current!.runActuatorTest(id, currentModel)
                }
                onRunSpecial={(fnType, level) =>
                  demoSessionRef.current!.runSpecialFunction(fnType, currentModel, level)
                }
                onRunBatteryTest={(scenario) =>
                  demoSessionRef.current!.runBatteryChargingTest(currentModel, scenario)
                }
              />
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

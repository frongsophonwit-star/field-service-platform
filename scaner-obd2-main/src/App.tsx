import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bluetooth,
  BookOpen,
  ClipboardList,
  Crown,
  ExternalLink,
  FlaskConical,
  Moon,
  Plug,
  ScanLine,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sun,
  Usb,
  Wrench
} from 'lucide-react';
import { ConnectorPinout } from './components/ConnectorPinout';
import { DemoSandboxPage } from './components/DemoSandboxPage';
import { DtcLookupView } from './components/DtcLookupView';
import { GearCartEntry, HardwareGearDrawer } from './components/HardwareGearDrawer';
import { LiveDataView } from './components/LiveDataView';
import { MembershipModal } from './components/MembershipModal';
import { PrivacyPolicyModal } from './components/PrivacyPolicyModal';
import { OfflineIndicator, PWAInstallButton } from './components/PwaControls';
import { ScanWorkspace } from './components/ScanWorkspace';
import { ServiceLogView } from './components/ServiceLogView';
import { WorkshopToolsView } from './components/WorkshopToolsView';
import { SHOPEE_JF327_URL } from './data/hardwareGear';
import { MOTORCYCLE_BRANDS, MOTORCYCLE_MODELS } from './data/motorcycles';
import {
  activateMemberPlan,
  computePlanExpiryIso,
  deleteCloudServiceLog,
  isProMember,
  normalizePlate,
  saveCloudServiceLog,
  signInWithGoogle,
  signOutGoogle,
  subscribeAuthState,
  subscribeMemberProfile,
  subscribeUserServiceLogs,
  updateCloudServiceLogDetails
} from './services/firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  IndexedDbScanQueueStore,
  OfflineScanQueue,
  RingBuffer
} from './services/offlineScanQueue';
import {
  isWebBluetoothSupported,
  isWebSerialSupported,
  ObdDiagnosticSession
} from './services/obdTransport';
import { applyPwaUpdate, subscribePwaUpdate } from './services/pwaUpdate';
import {
  broadcastDiagnosticToStaff,
  publishLiveDiagnosticSnapshot,
  pushToUnifiedSheet,
  resolveDeepLinkContext,
  resolveUnifiedGasConfig,
  updateDeepLinkJobId,
} from './utils/unifiedBridge';
import {
  analyzePredictiveHealth,
  type PredictiveHealthAlert,
} from './services/predictiveHealth';
import { ReconnectStateMachine } from './services/reconnectStateMachine';
import {
  ActuatorId,
  AdapterHardwareInfo,
  ConnectionMode,
  ConnectionStatus,
  LiveSensorData,
  MemberPlan,
  MemberProfile,
  MotorcycleModel,
  RawBusFrame,
  ScanModuleProgress,
  ScannedDtc,
  ServiceLogEntry
} from './types/diagnostic';

type ActiveTab = 'scan' | 'live' | 'tools' | 'lookup' | 'logs';

const STORAGE_KEY_LOGS = 'motodiag_ecu_service_logs_v1';
const STORAGE_KEY_CART = 'motodiag_gear_cart_v1';
const STORAGE_KEY_MEMBER = 'motodiag_member_profile_v1';

const INITIAL_MODULES: ScanModuleProgress[] = [
  { id: 'efi', name: 'ระบบหัวฉีดและเชื้อเพลิง (FI)', status: 'idle', faultCount: 0 },
  { id: 'sensors', name: 'เซ็นเซอร์ลิ้นเร่งและอากาศ (TPS/MAP)', status: 'idle', faultCount: 0 },
  { id: 'ignition', name: 'จุดระเบิดและเพลาข้อเหวี่ยง (CKP)', status: 'idle', faultCount: 0 },
  { id: 'emissions', name: 'ไอเสีย ABS และ Smart Key', status: 'idle', faultCount: 0 }
];

function formatThaiTimestamp(): string {
  return new Date().toLocaleString('th-TH', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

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

export default function App() {
  const sessionRef = useRef<ObdDiagnosticSession | null>(null);
  if (!sessionRef.current) {
    sessionRef.current = new ObdDiagnosticSession();
  }
  const queueRef = useRef<OfflineScanQueue | null>(null);
  if (!queueRef.current) {
    queueRef.current = new OfflineScanQueue(new IndexedDbScanQueueStore());
  }
  const liveRingRef = useRef(new RingBuffer<LiveSensorData>(200));

  const [isDark, setIsDark] = useState(true);
  const [isDemoPage, setIsDemoPage] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('mode') === 'demo';
  });
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [initialDeepLink] = useState(() => resolveDeepLinkContext());
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (typeof window === 'undefined') return 'scan';
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'live' || tabParam === 'tools' || tabParam === 'lookup' || tabParam === 'logs') {
      return tabParam;
    }
    if (params.get('dtc') || params.get('code') || params.get('dtc_code')) {
      return 'lookup';
    }
    return 'scan';
  });

  // Vehicle selection state
  const [selectedBrand, setSelectedBrand] = useState<string>('Honda');
  const [selectedModelId, setSelectedModelId] = useState<string>(MOTORCYCLE_MODELS[0].id);
  const [modelSearch, setModelSearch] = useState('');

  // Real hardware connection state (Bluetooth BLE default on mobile/supported devices, else USB Serial)
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>(() =>
    isWebBluetoothSupported() ? 'bluetooth' : 'serial'
  );
  const [filterObdBleOnly, setFilterObdBleOnly] = useState<boolean>(true);
  const [baudRate, setBaudRate] = useState<number>(38400);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const reconnectMachineRef = useRef<ReconnectStateMachine | null>(null);
  if (!reconnectMachineRef.current) {
    reconnectMachineRef.current = new ReconnectStateMachine(setConnectionStatus);
  }
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [adapterLabel, setAdapterLabel] = useState<string>('');
  const [hardwareInfo, setHardwareInfo] = useState<AdapterHardwareInfo | null>(null);

  // Hardware Shop Cart & Pre-Use Compatibility Drawer
  const [gearDrawerOpen, setGearDrawerOpen] = useState(false);
  const [gearDrawerTab, setGearDrawerTab] = useState<'cart' | 'recheck'>('cart');
  const [gearCart, setGearCart] = useState<GearCartEntry[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_CART);
      if (raw) return JSON.parse(raw) as GearCartEntry[];
    } catch {
      // ignore storage errors
    }
    return [];
  });

  // Scan & DTC state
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

  // Live sensor streaming state
  const [liveData, setLiveData] = useState<LiveSensorData | null>(null);
  const [liveHistory, setLiveHistory] = useState<LiveSensorData[]>([]);
  const [predictiveAlerts, setPredictiveAlerts] = useState<PredictiveHealthAlert[]>([]);
  const [isStreaming, setIsStreaming] = useState(true);
  const [simThrottle, setSimThrottle] = useState(0);
  const [simEngineRunning, setSimEngineRunning] = useState(true);

  // Cloud Auth, Membership & Service Logs state
  const [plateOrVin, setPlateOrVin] = useState(() => initialDeepLink.assetName || '');
  const [technicianNote, setTechnicianNote] = useState(() =>
    [initialDeepLink.symptom, initialDeepLink.context].filter(Boolean).join(' · ')
  );
  const [reportPhotos, setReportPhotos] = useState<string[]>([]);
  const [jobId, setJobId] = useState(() => initialDeepLink.jobId.slice(0, 80));
  const [jobIdDraft, setJobIdDraft] = useState(jobId);
  const [syncNotice, setSyncNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const scanSeqRef = useRef(0);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [pwaUpdateAvailable, setPwaUpdateAvailable] = useState(false);
  const isOnline = useOnlineStatus();
  const [cloudUser, setCloudUser] = useState<{
    uid: string;
    email: string | null;
    displayName: string | null;
  } | null>(null);
  const [memberProfile, setMemberProfile] = useState<MemberProfile | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_MEMBER);
      if (raw) return JSON.parse(raw) as MemberProfile;
    } catch {
      // ignore storage errors
    }
    return null;
  });
  const [membershipModalOpen, setMembershipModalOpen] = useState(false);
  const [lockedFeatureLabel, setLockedFeatureLabel] = useState<string | null>(null);
  const [membershipSubmitting, setMembershipSubmitting] = useState(false);
  const [membershipError, setMembershipError] = useState<string | null>(null);

  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>(
    'idle'
  );
  const [isUnifiedSyncing, setIsUnifiedSyncing] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudLogs, setCloudLogs] = useState<ServiceLogEntry[]>([]);
  const [localLogs, setLocalLogs] = useState<ServiceLogEntry[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_LOGS);
      if (raw) return JSON.parse(raw) as ServiceLogEntry[];
    } catch {
      // ignore invalid storage
    }
    return [];
  });

  const isPro = useMemo(
    () => Boolean(cloudUser && memberProfile && memberProfile.ownerId === cloudUser.uid && isProMember(memberProfile)),
    [cloudUser, memberProfile]
  );

  // Subscribe to Firebase Auth
  useEffect(() => {
    return subscribeAuthState((user) => {
      if (user) {
        setCloudUser({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName
        });
      } else {
        setCloudUser(null);
        setMemberProfile(null);
        setCloudLogs([]);
        setCloudSyncStatus('idle');
        try {
          localStorage.removeItem(STORAGE_KEY_MEMBER);
        } catch {
          // ignore storage errors
        }
      }
    });
  }, []);

  // Subscribe to Membership Profile in Firestore when authenticated
  useEffect(() => {
    if (!cloudUser) return;
    const unsub = subscribeMemberProfile(
      cloudUser.uid,
      (profile) => {
        setMemberProfile(profile);
        try {
          if (profile) {
            localStorage.setItem(STORAGE_KEY_MEMBER, JSON.stringify(profile));
          } else {
            localStorage.removeItem(STORAGE_KEY_MEMBER);
          }
        } catch {
          // ignore storage errors
        }
      },
      () => {
        // Keep cached memberProfile when offline
      }
    );
    return () => unsub();
  }, [cloudUser]);

  // Subscribe to Cloud Firestore logs only when authenticated AND Pro
  useEffect(() => {
    if (!cloudUser || !isPro) {
      setCloudLogs([]);
      setCloudSyncStatus('idle');
      return;
    }
    setCloudSyncStatus('syncing');
    setCloudError(null);
    const unsub = subscribeUserServiceLogs(
      cloudUser.uid,
      (items) => {
        setCloudLogs(items);
        setCloudSyncStatus('synced');
      },
      (err) => {
        setCloudSyncStatus('error');
        setCloudError(
          err.message.includes('Quota exceeded')
            ? 'โควต้าฐานข้อมูลคลาวด์วันนี้เต็มแล้ว ระบบจะรีเซ็ตในวันถัดไป (ยังเก็บประวัติในเครื่องได้ปกติ)'
            : 'ไม่สามารถซิงค์คลาวด์ชั่วคราว (ข้อมูลในเครื่องยังใช้งานได้ปกติ)'
        );
      }
    );
    return () => unsub();
  }, [cloudUser, isPro]);

  // Merged visible logs (cloud logs first when signed in & Pro, plus any unsynced local-only logs)
  const mergedLogs = useMemo(() => {
    if (!cloudUser || !isPro) return localLogs;
    const cloudIds = new Set(cloudLogs.map((c) => c.id));
    const localOnly = localLogs.filter((l) => !cloudIds.has(l.id));
    return [...cloudLogs, ...localOnly];
  }, [cloudUser, isPro, cloudLogs, localLogs]);

  // Persist theme class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  // Persist local service logs cache
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_LOGS, JSON.stringify(localLogs));
    } catch {
      // ignore storage quota errors
    }
  }, [localLogs]);

  const refreshPendingSyncCount = useCallback(async () => {
    try {
      setPendingSyncCount(await queueRef.current?.pendingCount() ?? 0);
    } catch {
      setPendingSyncCount(0);
    }
  }, []);

  const syncOfflineQueue = useCallback(async () => {
    if (!isOnline || !cloudUser || !isPro || !queueRef.current) return;
    try {
      await queueRef.current.syncPending((report) =>
        saveCloudServiceLog(cloudUser.uid, report.log, report.job_id)
      );
      await refreshPendingSyncCount();
    } catch {
      setCloudSyncStatus('error');
      setCloudError('ซิงค์คิวออฟไลน์ไม่สำเร็จชั่วคราว ระบบจะลองใหม่เมื่อออนไลน์');
    }
  }, [cloudUser, isOnline, isPro, refreshPendingSyncCount]);

  useEffect(() => {
    void refreshPendingSyncCount();
  }, [refreshPendingSyncCount]);

  useEffect(() => {
    if (isOnline) void syncOfflineQueue();
  }, [isOnline, syncOfflineQueue]);

  useEffect(() => subscribePwaUpdate(setPwaUpdateAvailable), []);

  // Persist hardware gear cart
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_CART, JSON.stringify(gearCart));
    } catch {
      // ignore storage quota errors
    }
  }, [gearCart]);

  // Attach bus logger & unexpected disconnect handler
  useEffect(() => {
    const session = sessionRef.current;
    if (!session) return;
    session.setBusLogger((frame) => {
      setBusFrames((prev) => [...prev.slice(-49), frame]);
    });
    session.setDisconnectHandler(() => {
      setAdapterLabel('');
      setHardwareInfo(null);
      setConnectionError('การเชื่อมต่อ Bluetooth กับหัวอ่าน OBD2 หลุด กรุณาเช็คสวิตช์กุญแจ ON แล้วเชื่อมต่อใหม่');
      reconnectMachineRef.current?.handleUnexpectedDisconnect(async () => {
        const targetModel =
          MOTORCYCLE_MODELS.find((model) => model.id === selectedModelId) ??
          MOTORCYCLE_MODELS[0];
        const label = await session.reconnectHardware(targetModel);
        setAdapterLabel(label);
        setHardwareInfo(session.hardwareInfo);
        setConnectionError(null);
      });
    });
  }, [selectedModelId]);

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

  const appendLog = useCallback(
    (
      entry: Omit<ServiceLogEntry, 'id' | 'timestamp' | 'source' | 'plateNormalized'>,
      reportData?: { dtcs?: ScannedDtc[]; livePids?: LiveSensorData[] }
    ) => {
      const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const full: ServiceLogEntry = {
        ...entry,
        id,
        source: cloudUser && isPro ? 'cloud' : 'local',
        ownerId: cloudUser?.uid,
        plateNormalized: normalizePlate(entry.plateOrVin),
        timestamp: formatThaiTimestamp()
      };

      setLocalLogs((prev) => [full, ...prev].slice(0, 100));

      const queue = queueRef.current;
      if (queue) {
        void queue
          .enqueue({
            job_id: jobId || undefined,
            mode: jobId ? 'job' : 'standalone',
            dtcs: reportData?.dtcs ?? [],
            freeze_frames: (reportData?.dtcs ?? []).map((dtc) => dtc.freezeFrame),
            live_pids: reportData?.livePids ?? [],
            technician_note: full.technicianNote,
            photos: reportPhotos,
            log: full
          })
          .then(() => {
            void refreshPendingSyncCount();
            if (isOnline) void syncOfflineQueue();
          })
          .catch(() => {
            setCloudSyncStatus('error');
            setCloudError('ไม่สามารถบันทึกคิวออฟไลน์ได้ กรุณาตรวจพื้นที่เก็บข้อมูล');
          });
      }

      if (cloudUser && isPro) {
        void saveCloudServiceLog(cloudUser.uid, full, jobId || undefined).catch(() => {
          setCloudSyncStatus('error');
        });
      }
    },
    [
      cloudUser,
      isPro,
      isOnline,
      jobId,
      reportPhotos,
      refreshPendingSyncCount,
      syncOfflineQueue
    ]
  );

  const runScan = useCallback(
    async (targetModel: MotorcycleModel, recordLog = true) => {
      const session = sessionRef.current;
      if (!session) return;
      const seq = ++scanSeqRef.current;
      setIsScanning(true);
      setClearFeedback(null);

      setScanModules(INITIAL_MODULES.map((m) => ({ ...m, status: 'idle', faultCount: 0 })));

      try {
        for (let i = 0; i < INITIAL_MODULES.length; i++) {
          if (seq !== scanSeqRef.current) return;
          setScanModules((prev) =>
            prev.map((m, idx) => (idx === i ? { ...m, status: 'scanning' } : m))
          );
          await new Promise((r) => setTimeout(r, 140));
        }

        const dtcs = await session.readDtcs(targetModel);
        if (seq !== scanSeqRef.current) return;
        const countsByMod: Record<string, number> = {};
        dtcs.forEach((d) => {
          const modId = mapDtcToModuleId(d.system);
          countsByMod[modId] = (countsByMod[modId] ?? 0) + 1;
        });

        setScanModules(
          INITIAL_MODULES.map((m) => {
            const count = countsByMod[m.id] ?? 0;
            return {
              ...m,
              status: count > 0 ? 'fault' : 'ok',
              faultCount: count
            };
          })
        );

        setScannedDtcs(dtcs);
        setHasScanned(true);
        setLastScanTime(new Date().toTimeString().slice(0, 8));

        if (recordLog) {
          appendLog(
            {
              brand: targetModel.brand,
              modelName: targetModel.name,
              ecuUnit: targetModel.ecuUnit,
              plateOrVin,
              connectionMode: session.mode,
              action: 'scan',
              codesFound: dtcs.map((d) => d.code),
              codesCleared: [],
              remainingCodes: dtcs.map((d) => d.code),
              technicianNote
            },
            {
              dtcs,
              livePids: liveRingRef.current.snapshot()
            }
          );
        }
      } catch (err) {
        if (seq !== scanSeqRef.current) return;
        setClearFeedback({
          type: 'error',
          message: err instanceof Error ? err.message : 'ไม่สามารถอ่านข้อมูลจากกล่อง ECU ได้'
        });
      } finally {
        if (seq === scanSeqRef.current) {
          setIsScanning(false);
        }
      }
    },
    [appendLog, plateOrVin, technicianNote]
  );

  const handleConnect = useCallback(
    async (modeOverride?: ConnectionMode, modelOverride?: MotorcycleModel, autoScan = true) => {
      const session = sessionRef.current;
      if (!session) return;
      const targetMode = modeOverride ?? connectionMode;
      const targetModel = modelOverride ?? currentModel;

      setConnectionError(null);
      setClearFeedback(null);

      try {
        await reconnectMachineRef.current?.connect(async () => {
          const label = await session.connect(targetMode, targetModel, baudRate, {
            filterObdOnly: filterObdBleOnly
          });
          setAdapterLabel(label);
          setHardwareInfo(session.hardwareInfo);
        });
        setLiveHistory([]);
        if (autoScan) {
          await runScan(targetModel, false);
        }
      } catch (err) {
        setHardwareInfo(null);
        setConnectionError(
          err instanceof Error
            ? err.message
            : 'เชื่อมต่ออุปกรณ์ไม่สำเร็จ กรุณาตรวจสอบสายสแกนและสวิตช์กุญแจ'
        );
      }
    },
    [baudRate, connectionMode, currentModel, filterObdBleOnly, runScan]
  );

  const handleDisconnect = useCallback(async () => {
    await sessionRef.current?.disconnect();
    reconnectMachineRef.current?.stop();
    setAdapterLabel('');
    setHardwareInfo(null);
    setHasScanned(false);
    setScannedDtcs([]);
    setScanModules(INITIAL_MODULES);
    setLiveData(null);
    setLiveHistory([]);
    liveRingRef.current.clear();
    setClearFeedback(null);
  }, []);

  const enterDemoPage = useCallback(() => {
    setIsDemoPage(true);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('mode', 'demo');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore history errors in sandboxed iframes
    }
  }, []);

  const exitDemoPage = useCallback(() => {
    setIsDemoPage(false);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('mode');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore history errors in sandboxed iframes
    }
  }, []);

  // Live sensor polling loop — ONLY active on the Live Data tab with an in-flight guard so it never collides with Scan/Clear/Tools on half-duplex OBD2 hardware
  useEffect(() => {
    if (connectionStatus !== 'connected' || !isStreaming || activeTab !== 'live') return;
    const session = sessionRef.current;
    if (!session) return;

    let cancelled = false;
    let inFlight = false;
    const intervalMs = connectionMode === 'simulation' ? 450 : 1200;

    const tick = async () => {
      if (inFlight || cancelled) return;
      inFlight = true;
      try {
        const data = await session.pollLiveSensors(currentModel);
        if (cancelled) return;
        setLiveData(data);
        liveRingRef.current.push(data);
        setLiveHistory(liveRingRef.current.snapshot().slice(-40));
        setPredictiveAlerts(analyzePredictiveHealth(liveRingRef.current.snapshot()));
      } catch {
        // Ignore single transient PID timeout
      } finally {
        inFlight = false;
      }
    };

    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [connectionStatus, isStreaming, activeTab, connectionMode, currentModel]);

  const handleSelectModel = (model: MotorcycleModel) => {
    setSelectedBrand(model.brand);
    setSelectedModelId(model.id);
    setClearFeedback(null);

    if (connectionStatus === 'connected' && connectionMode === 'simulation') {
      sessionRef.current?.initSimulationModel(model);
      setLiveHistory([]);
      liveRingRef.current.clear();
      void runScan(model, false);
    } else {
      setHasScanned(false);
      setScannedDtcs([]);
      setScanModules(INITIAL_MODULES);
      liveRingRef.current.clear();
    }
  };

  const handleBrandChange = (brand: string) => {
    setSelectedBrand(brand);
    setModelSearch('');
    const firstModel = MOTORCYCLE_MODELS.find((m) => m.brand === brand);
    if (firstModel) {
      handleSelectModel(firstModel);
    }
  };

  const handleClearCodes = async () => {
    const session = sessionRef.current;
    if (!session) return;
    setIsClearing(true);
    setClearFeedback(null);

    const previousCodes = scannedDtcs.map((d) => d.code);

    try {
      await new Promise((r) => setTimeout(r, 350));
      const { clearedCodes, remainingCodes } = await session.clearDtcs(previousCodes);
      const actuallyCleared =
        clearedCodes.length > 0
          ? clearedCodes
          : previousCodes.filter((c) => !remainingCodes.some((r) => r.code === c));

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

      if (remainingCodes.length === 0) {
        setClearFeedback({
          type: 'success',
          message: `ลบโค้ดทั้งหมด (${actuallyCleared.length} รายการ) และรีเซ็ตไฟรูปเครื่องยนต์ (MIL) เรียบร้อยแล้ว แนะนำบิดกุญแจ OFF 10 วินาทีแล้วเปิดใหม่`
        });
      } else {
        setClearFeedback({
          type: 'partial',
          message: `ลบโค้ดสำเร็จ ${actuallyCleared.length} รายการ แต่ยังพบโค้ดฮาร์ดแวร์ค้างอยู่ ${remainingCodes.length} รายการ (${remainingCodes
            .map((r) => r.code)
            .join(', ')}) กรุณาตรวจซ่อมสายไฟหรือเซ็นเซอร์ก่อนลบซ้ำ`
        });
      }

      appendLog({
        brand: currentModel.brand,
        modelName: currentModel.name,
        ecuUnit: currentModel.ecuUnit,
        plateOrVin,
        connectionMode: session.mode,
        action: 'clear',
        codesFound: previousCodes,
        codesCleared: actuallyCleared,
        remainingCodes: remainingCodes.map((r) => r.code),
        technicianNote
      });
    } catch (err) {
      setClearFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'เกิดข้อผิดพลาดขณะส่งคำสั่งลบโค้ด'
      });
    } finally {
      setIsClearing(false);
    }
  };

  const handleRunActuator = async (id: ActuatorId) => {
    const session = sessionRef.current!;
    const res = await session.runActuatorTest(id, currentModel);
    appendLog({
      brand: currentModel.brand,
      modelName: currentModel.name,
      ecuUnit: currentModel.ecuUnit,
      plateOrVin,
      connectionMode: session.mode,
      action: 'actuator',
      codesFound: [res.actuatorId.toUpperCase()],
      codesCleared: [],
      remainingCodes: [],
      technicianNote: `${res.name} — ${res.measuredDetail}`
    });
    return res;
  };

  const handleRunSpecial = async (
    fnType: 'tps_reset' | 'isc_reset' | 'altitude_mode' | 'oil_reset',
    altitudeLevel = 1
  ) => {
    const session = sessionRef.current!;
    const res = await session.runSpecialFunction(fnType, currentModel, altitudeLevel);
    appendLog({
      brand: currentModel.brand,
      modelName: currentModel.name,
      ecuUnit: currentModel.ecuUnit,
      plateOrVin,
      connectionMode: session.mode,
      action: 'special',
      codesFound: [fnType.toUpperCase()],
      codesCleared: [],
      remainingCodes: [],
      technicianNote: `${res.title} — ${res.detail}`
    });
    return res;
  };

  const handleRunBatteryTest = async (scenario: 'healthy' | 'weak_battery' | 'bad_regulator') => {
    const session = sessionRef.current!;
    const res = await session.runBatteryChargingTest(currentModel, scenario);
    appendLog({
      brand: currentModel.brand,
      modelName: currentModel.name,
      ecuUnit: currentModel.ecuUnit,
      plateOrVin,
      connectionMode: session.mode,
      action: 'battery',
      codesFound: [
        `REST ${res.restingV}V`,
        `CRANK ${res.crankingMinV}V`,
        `CHG ${res.loadChargeV}V`
      ],
      codesCleared: [],
      remainingCodes: [],
      technicianNote: res.summaryTh
    });
    return res;
  };

  const handleSignInGoogle = async () => {
    setCloudError(null);
    setMembershipError(null);
    setMembershipSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg =
        err instanceof Error ? `เข้าสู่ระบบไม่สำเร็จ: ${err.message}` : 'เข้าสู่ระบบ Google ไม่สำเร็จ';
      setCloudError(msg);
      setMembershipError(msg);
    } finally {
      setMembershipSubmitting(false);
    }
  };

  const handleSignOutGoogle = async () => {
    await signOutGoogle();
  };

  const openMembershipModal = useCallback((featureLabel?: string) => {
    setLockedFeatureLabel(featureLabel ?? null);
    setMembershipError(null);
    setMembershipModalOpen(true);
  }, []);

  const handleSelectMemberPlan = async (plan: MemberPlan, shopName: string) => {
    if (!cloudUser) return;
    setMembershipSubmitting(true);
    setMembershipError(null);
    try {
      const updated = await activateMemberPlan(cloudUser.uid, plan, shopName);
      setMemberProfile(updated);
      try {
        localStorage.setItem(STORAGE_KEY_MEMBER, JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
      if (plan !== 'free') {
        setMembershipModalOpen(false);
        setLockedFeatureLabel(null);
      }
    } catch {
      // Offline / network fallback so user can still test membership smoothly when connection drops
      const fallbackProfile: MemberProfile = {
        ownerId: cloudUser.uid,
        plan,
        status: plan === 'free' ? 'cancelled' : 'active',
        shopName: shopName.trim().slice(0, 100),
        expiresAtIso: computePlanExpiryIso(plan),
        source: 'local'
      };
      setMemberProfile(fallbackProfile);
      try {
        localStorage.setItem(STORAGE_KEY_MEMBER, JSON.stringify(fallbackProfile));
      } catch {
        // ignore storage errors
      }
      setMembershipError(
        'บันทึกสิทธิ์บนคลาวด์ไม่สำเร็จชั่วคราว แต่ระบบเปิดสิทธิ์ในเครื่องให้ใช้งานต่อได้ทันที'
      );
    } finally {
      setMembershipSubmitting(false);
    }
  };

  const handleUpdateLogDetails = async (id: string, plate: string, note: string) => {
    setLocalLogs((prev) =>
      prev.map((l) =>
        l.id === id
          ? { ...l, plateOrVin: plate, plateNormalized: normalizePlate(plate), technicianNote: note }
          : l
      )
    );
    if (cloudUser && cloudLogs.some((c) => c.id === id)) {
      try {
        await updateCloudServiceLogDetails(id, plate, note);
      } catch {
        setCloudError('อัปเดตข้อมูลบนคลาวด์ไม่สำเร็จชั่วคราว (บันทึกไว้ในเครื่องแล้ว)');
      }
    }
  };

  const handleDeleteLog = async (id: string) => {
    setLocalLogs((prev) => prev.filter((l) => l.id !== id));
    if (cloudUser && cloudLogs.some((c) => c.id === id)) {
      try {
        await deleteCloudServiceLog(id);
      } catch {
        setCloudError('ลบรายการบนคลาวด์ไม่สำเร็จชั่วคราว กรุณาลองใหม่เมื่อออนไลน์');
      }
    }
  };

  // Publish live OBD2 scan snapshot for UnifiedSyncFloatingButton
  useEffect(() => {
    const dtcCodes = scannedDtcs.map((d) => d.code);
    const summaryParts = [
      `${currentModel.brand} ${currentModel.name}`,
      plateOrVin ? `ทะเบียน/VIN: ${plateOrVin}` : '',
      dtcCodes.length > 0 ? `พบโค้ด ${dtcCodes.join(', ')}` : hasScanned ? 'ไม่พบรหัสปัญหา (ปกติ)' : '',
      technicianNote ? `หมายเหตุ: ${technicianNote}` : '',
    ].filter(Boolean);
    publishLiveDiagnosticSnapshot({
      title: `OBD2 Scan · ${currentModel.brand} ${currentModel.name}`,
      summary: summaryParts.join(' · '),
      dtcCodes,
      extra: {
        model_id: currentModel.id,
        ecu_unit: currentModel.ecuUnit,
        plate_or_vin: plateOrVin,
        last_scan_time: lastScanTime,
      },
    });
  }, [currentModel, scannedDtcs, hasScanned, plateOrVin, technicianNote, lastScanTime]);

  const handleBindPendingJobId = useCallback(async () => {
    if (!isOnline) {
      setCloudError('ผูก job_id ได้เมื่อกลับมาออนไลน์ กรุณารอการเชื่อมต่ออินเทอร์เน็ต');
      return;
    }
    try {
      const normalized = jobIdDraft.trim().slice(0, 80);
      if (!normalized) throw new Error('กรุณากรอก job_id ก่อนผูกใบงาน');
      await queueRef.current?.bindPendingJobId(normalized);
      setJobId(normalized);
      setJobIdDraft(normalized);
      updateDeepLinkJobId(normalized);
      await refreshPendingSyncCount();
      await syncOfflineQueue();
    } catch (error) {
      setCloudError(error instanceof Error ? error.message : 'ไม่สามารถผูก job_id ได้');
    }
  }, [isOnline, jobIdDraft, refreshPendingSyncCount, syncOfflineQueue]);

  const handleUnifiedSync = useCallback(async () => {
    if (typeof window === 'undefined') return;
    setSyncNotice(null);
    const ctx = resolveDeepLinkContext();
    const cfg = resolveUnifiedGasConfig();
    const resolvedJobId = (jobId || ctx.jobId || 'STANDALONE').trim();
    const resolvedAssetId = (ctx.assetId || 'UNASSIGNED').trim();
    const dtcCodes = scannedDtcs.map((d) => d.code);
    const summaryText = [
      `${currentModel.brand} ${currentModel.name}`,
      dtcCodes.length > 0 ? `DTC: ${dtcCodes.join(', ')}` : 'ไม่พบโค้ดผิดปกติ',
      technicianNote || '',
    ]
      .filter(Boolean)
      .join(' · ');

    broadcastDiagnosticToStaff({
      sourceApp: 'OBD2_SCANNER',
      jobId: resolvedJobId,
      assetId: resolvedAssetId,
      summary: summaryText,
      dtcCodes,
    });

    if (!cfg.gasUrl || !cfg.apiKey) {
      const msg = 'ยังไม่ได้ตั้งค่า Unified Sheet — กดปุ่มส่งผลตรวจมุมขวาล่างเพื่อกรอก GAS URL และ API Key';
      setCloudError(msg);
      setSyncNotice({ type: 'err', text: msg });
      return;
    }

    setIsUnifiedSyncing(true);
    try {
      const result = await pushToUnifiedSheet(cfg.gasUrl, cfg.apiKey, {
        tenantId: cfg.tenantId,
        siteCode: cfg.siteCode,
        sourceApp: 'OBD2_SCANNER',
        eventType: 'DIAG_RESULT',
        jobId: resolvedJobId,
        assetId: resolvedAssetId,
        eventId: `obd2_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        record: {
          summary: summaryText,
          dtc_codes: dtcCodes.join(','),
          model: currentModel,
          dtcs: scannedDtcs,
          live_data: liveData,
          scan_modules: scanModules,
          last_scan_time: lastScanTime,
          plate_or_vin: plateOrVin,
          technician_note: technicianNote
        }
      });
      if (!result.ok || result.skipped) {
        const msg = 'ยังไม่ได้ตั้งค่า Unified Sheet (GAS URL / API Key)';
        setCloudError(msg);
        setSyncNotice({ type: 'err', text: msg });
        return;
      }
      setCloudError(null);
      setSyncNotice({ type: 'ok', text: `ส่งผลสแกน OBD2 เข้าใบงานกลาง (${resolvedJobId}) เรียบร้อยแล้ว ✓` });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'ส่งผลตรวจเข้าใบงานกลางไม่สำเร็จ';
      setCloudError(msg);
      setSyncNotice({ type: 'err', text: msg });
    } finally {
      setIsUnifiedSyncing(false);
    }
  }, [
    jobId,
    currentModel,
    liveData,
    lastScanTime,
    plateOrVin,
    scannedDtcs,
    scanModules,
    technicianNote
  ]);

  const handleReportPhotos = useCallback(async (files: FileList | null) => {
    if (!files) return;
    const selected = Array.from(files).slice(0, 3);
    const dataUrls = await Promise.all(
      selected.map(
        (file) =>
          new Promise<string>((resolve, reject) => {
            if (file.size > 2 * 1024 * 1024) {
              reject(new Error('รูปถ่ายต้องมีขนาดไม่เกิน 2 MB'));
              return;
            }
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result ?? ''));
            reader.onerror = () => reject(reader.error ?? new Error('ไม่สามารถอ่านรูปถ่าย'));
            reader.readAsDataURL(file);
          })
      )
    );
    setReportPhotos(dataUrls.filter(Boolean));
  }, []);

  const handleInjectFault = (code: string, persistent: boolean) => {
    const session = sessionRef.current;
    if (!session) return;
    session.injectSimulatedFault(code, currentModel, persistent);
    void runScan(currentModel, false);
  };

  const handleChangeSimThrottle = (val: number) => {
    setSimThrottle(val);
    sessionRef.current?.setSimulationControls(val, simEngineRunning);
  };

  const handleToggleSimEngine = () => {
    const next = !simEngineRunning;
    setSimEngineRunning(next);
    sessionRef.current?.setSimulationControls(simThrottle, next);
  };

  const navItems: Array<{ id: ActiveTab; label: string; icon: typeof ScanLine }> = [
    { id: 'scan', label: 'สแกนโค้ด', icon: ScanLine },
    { id: 'live', label: 'ค่าสดเซ็นเซอร์', icon: Activity },
    { id: 'tools', label: 'เทสและรีเซ็ต', icon: Wrench },
    { id: 'lookup', label: 'คู่มือวิธีแก้โค้ด', icon: BookOpen },
    { id: 'logs', label: 'ประวัติซ่อม', icon: ClipboardList }
  ];

  const serialSupported = isWebSerialSupported();
  const bleSupported = isWebBluetoothSupported();
  const cartTotalCount = useMemo(() => gearCart.reduce((acc, item) => acc + item.qty, 0), [gearCart]);

  const openGearDrawer = (tab: 'cart' | 'recheck') => {
    setGearDrawerTab(tab);
    setGearDrawerOpen(true);
  };

  // Render dedicated isolated Demo Sandbox Page when selected
  if (isDemoPage) {
    return (
      <>
        <DemoSandboxPage onExitDemo={exitDemoPage} />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0F14] dark:text-slate-100">
      {pwaUpdateAvailable && pendingSyncCount === 0 && (
        <div
          role="status"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 rounded-md border border-amber-500/50 bg-slate-950 text-amber-200 px-4 py-2 text-xs shadow-lg"
        >
          <span>มีเวอร์ชัน PWA ใหม่พร้อมอัปเดต</span>
          <button
            type="button"
            onClick={() => void applyPwaUpdate()}
            className="px-3 py-1 rounded bg-amber-500 text-slate-950 font-semibold"
          >
            อัปเดตตอนนี้
          </button>
        </div>
      )}
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0E141C]/95 backdrop-blur-xs no-print">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('scan');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0"
          >
            MotoDiag ECU
          </a>

          {/* Zone 2: 5 Clear Single-Line Navigation Links */}
          <nav
            aria-label="เมนูหลัก"
            className="hidden md:flex items-center gap-6 h-full text-sm font-medium"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`h-full inline-flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-amber-500 text-slate-900 dark:text-slate-50 font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-amber-500' : 'opacity-70'}`} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            {connectionStatus === 'connected' ? (
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                ตัดการเชื่อมต่อ
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleConnect()}
                disabled={
                  connectionStatus === 'connecting' || connectionStatus === 'reconnecting'
                }
                className="px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-xs font-semibold text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {connectionStatus === 'connecting'
                  ? 'กำลังเชื่อมต่อ...'
                  : connectionStatus === 'reconnecting'
                    ? 'กำลังกู้คืน...'
                    : 'เชื่อมต่อกล่อง ECU'}
              </button>
            )}
          </div>
        </div>

        {/* Clear Mobile Nav Strip with Icons */}
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 px-3 flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'border-amber-500 text-slate-900 dark:text-slate-50 font-semibold'
                    : 'border-transparent text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-amber-500' : 'opacity-70'}`} />
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main 1440px Asymmetric Split Console */}
      <main id="top" className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Left Control & Vehicle Configuration Column */}
          <aside className="w-full lg:w-[320px] xl:w-[340px] shrink-0 space-y-5 no-print">
            {/* Workspace Status, Theme Switch & PWA Install */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium">
                  {connectionStatus === 'connected' ? (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      ● เชื่อมต่อกล่อง ECU แล้ว
                    </span>
                  ) : connectionStatus === 'connecting' ? (
                    <span className="text-amber-600 dark:text-amber-400">
                      ▲ กำลังจับคู่โปรโตคอล...
                    </span>
                  ) : connectionStatus === 'reconnecting' ? (
                    <span className="text-rose-600 dark:text-rose-400">
                      ↻ กำลังกู้คืนการเชื่อมต่อ...
                    </span>
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">
                      ○ ยังไม่เชื่อมต่อ
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setIsDark((d) => !d)}
                  aria-label={isDark ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  {isDark ? 'โหมดสว่าง' : 'โหมดมืด'}
                </button>
              </div>

              {adapterLabel && connectionStatus === 'connected' && (
                <div className="space-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                  <div className="truncate">
                    อุปกรณ์:{' '}
                    <span className="text-slate-800 dark:text-slate-200">{adapterLabel}</span>
                  </div>
                  {hardwareInfo && (
                    <div className="font-mono text-[11px] truncate text-emerald-600 dark:text-emerald-400">
                      {hardwareInfo.chipset} · {hardwareInfo.activeProtocol}
                    </div>
                  )}
                </div>
              )}

              {connectionError && (
                <div className="text-xs text-rose-600 dark:text-rose-400 leading-relaxed pt-1 border-t border-slate-200 dark:border-slate-800">
                  {connectionError}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>คิวออฟไลน์</span>
                  <span>{pendingSyncCount} รายการ</span>
                </div>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400">
                  job_id จาก staff-main
                  <input
                    value={jobIdDraft}
                    onChange={(event) => setJobIdDraft(event.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-xs"
                    placeholder="REP-2026-001"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handleBindPendingJobId()}
                  disabled={!isOnline}
                  className="w-full px-3 py-1.5 rounded border border-amber-500/50 text-amber-700 dark:text-amber-300 text-xs font-semibold disabled:opacity-50"
                >
                  ผูก job_id กับคิวย้อนหลัง
                </button>
                <label className="block text-[11px] text-slate-600 dark:text-slate-400">
                  รูปถ่ายผลสแกน (สูงสุด 3 รูป)
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    multiple
                    onChange={(event) => {
                      void handleReportPhotos(event.target.files).catch((error) =>
                        setCloudError(error instanceof Error ? error.message : 'ไม่สามารถอ่านรูปถ่าย')
                      );
                    }}
                    className="mt-1 block w-full text-[11px]"
                  />
                </label>
                {reportPhotos.length > 0 && (
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    แนบรูปถ่ายแล้ว {reportPhotos.length} รูป
                  </div>
                )}
              </div>

              {/* Membership Plan Summary & Upgrade Trigger */}
              <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold min-w-0">
                    <Crown
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isPro ? 'text-amber-500' : 'text-slate-400'
                      }`}
                    />
                    <span className={isPro ? 'text-amber-600 dark:text-amber-400 truncate' : 'text-slate-700 dark:text-slate-300 truncate'}>
                      {isPro ? 'สมาชิก MotoDiag Pro' : 'แพ็กเกจฟรี (Free)'}
                    </span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                    {isPro ? 'ปลดล็อกครบ' : 'จำกัดบางส่วน'}
                  </span>
                </div>
                {isPro && memberProfile?.shopName && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    อู่/ร้าน: {memberProfile.shopName}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => openMembershipModal()}
                  className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    isPro
                      ? 'border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5 shrink-0" />
                  {isPro ? 'จัดการสิทธิ์สมาชิก Pro' : 'สมัครสมาชิก Pro (ทดลองฟรี 7 วัน)'}
                </button>
              </div>

              <PWAInstallButton />
            </div>

            {/* Connection Mode Selector */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                1. เลือกช่องทางเชื่อมต่อสายสแกน
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {(
                  [
                    {
                      id: 'bluetooth' as const,
                      label: 'Bluetooth BLE (JFIND JF327 / ELM327)',
                      sub: bleSupported
                        ? 'รองรับ JFIND JF327 Scanner BLE, Vgate, vLinker'
                        : 'เบราว์เซอร์นี้ไม่รองรับ Web Bluetooth',
                      icon: Bluetooth
                    },
                    {
                      id: 'serial' as const,
                      label: 'สาย USB OBD2 / K-Line (Web Serial)',
                      sub: serialSupported
                        ? 'รองรับสาย ELM327 / FTDI / CH340 USB'
                        : 'รองรับบน Chrome / Edge เดสก์ท็อป',
                      icon: Usb
                    }
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = connectionMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setConnectionMode(opt.id);
                        setConnectionError(null);
                      }}
                      className={`w-full text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
                        <Icon className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 pl-5.5">
                        {opt.sub}
                      </div>
                    </button>
                  );
                })}
              </div>

              {connectionMode === 'bluetooth' && (
                <label className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={filterObdBleOnly}
                    onChange={(e) => setFilterObdBleOnly(e.target.checked)}
                    className="mt-0.5 accent-amber-500 rounded cursor-pointer"
                  />
                  <span className="leading-snug">
                    กรองเฉพาะชื่อหัวอ่าน <strong className="text-slate-800 dark:text-slate-200">JFIND / JF327 / OBD2</strong>{' '}
                    (หากหาไม่เจอให้เอาติ๊กออกเพื่อแสดงทุกอุปกรณ์)
                  </span>
                </label>
              )}

              {connectionMode === 'serial' && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <label htmlFor="baud-select" className="text-xs text-slate-600 dark:text-slate-400">
                    ความเร็ว Baud Rate
                  </label>
                  <select
                    id="baud-select"
                    value={baudRate}
                    onChange={(e) => setBaudRate(Number(e.target.value))}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] font-mono text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value={38400}>38400 bps (ELM327)</option>
                    <option value={115200}>115200 bps (Fast USB)</option>
                    <option value={10400}>10400 bps (K-Line Direct)</option>
                    <option value={9600}>9600 bps</option>
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleConnect()}
                disabled={
                  connectionStatus === 'connecting' || connectionStatus === 'reconnecting'
                }
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-md bg-slate-900 dark:bg-slate-100 hover:opacity-90 disabled:opacity-50 text-white dark:text-slate-900 text-xs font-semibold transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plug className="w-3.5 h-3.5" />
                {connectionStatus === 'connected' ? 'เชื่อมต่อใหม่ด้วยช่องทางนี้' : 'เชื่อมต่อรถจริง'}
              </button>

              <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={enterDemoPage}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 hover:border-amber-500/50 hover:bg-amber-500/5 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FlaskConical className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  เข้าสู่หน้าทดลองระบบ (Demo แยกต่างหาก)
                </button>
              </div>
            </div>

            {/* Vehicle Brand & Model Selector */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                2. เลือกรุ่นรถจักรยานยนต์ ({MOTORCYCLE_BRANDS.length} ยี่ห้อ · {MOTORCYCLE_MODELS.length}{' '}
                ชุดรุ่น)
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="ค้นหารุ่น เช่น Wave, NMAX, Lambretta, CFMOTO..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-amber-500"
                />
              </div>

              {!modelSearch.trim() && (
                <div>
                  <label
                    htmlFor="brand-select"
                    className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
                  >
                    ยี่ห้อรถจักรยานยนต์
                  </label>
                  <select
                    id="brand-select"
                    value={selectedBrand}
                    onChange={(e) => handleBrandChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0D131A] text-xs font-medium text-slate-900 dark:text-slate-100"
                  >
                    {MOTORCYCLE_BRANDS.map((brand) => (
                      <option key={brand} value={brand}>
                        {brand}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                  เลือกรุ่นรถ / ตระกูลกล่อง ECU
                </div>
                <div className="space-y-1 max-h-56 overflow-y-auto pr-0.5">
                  {modelsForBrand.length === 0 ? (
                    <div className="text-xs text-slate-500 py-3 text-center">ไม่พบรุ่นรถที่ค้นหา</div>
                  ) : (
                    modelsForBrand.map((m) => {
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
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Connector Pinout Schematic */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-4">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                3. ผังปลั๊กสแกนและสีสายไฟของรุ่นนี้
              </div>
              <ConnectorPinout
                connector={currentModel.connector}
                location={currentModel.connectorLocation}
              />
            </div>

            {/* Hardware Shop Cart (JFIND JF327 Shopee Link) & Pre-Use Compatibility Recheck */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  4. ชุดหัวอ่าน JFIND JF327 BLE & สายแปลง
                </div>
                <span className="font-mono text-[11px] tabular-nums text-amber-600 dark:text-amber-400 font-semibold">
                  รถเข็น {cartTotalCount}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                รองรับ JFIND รุ่น JF327 Scanner BLE และสายแปลง 3Pin / 4Pin / 6Pin ให้ตรงรุ่นรถ พร้อมรีเช็คความเข้ากันได้กับรุ่นที่สูงขึ้น
              </p>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => openGearDrawer('cart')}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                  เลือกชุดสายสแกน / รถเข็นสินค้า ({cartTotalCount})
                </button>
                <button
                  type="button"
                  onClick={() => openGearDrawer('recheck')}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  รีเช็ค JFIND JF327 BLE & รุ่นสูงขึ้น
                </button>
                <a
                  href={SHOPEE_JF327_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400 hover:underline pt-0.5"
                >
                  <span>เปิดลิงก์สินค้า JFIND JF327 บน Shopee โดยตรง</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              </div>
            </div>
          </aside>

          {/* Right Main Diagnostic Stage */}
          <section className="flex-1 min-w-0 w-full">
            <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
              {syncNotice && (
                <div
                  role="status"
                  className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium ${
                    syncNotice.type === 'ok'
                      ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-700'
                      : 'bg-rose-950/90 text-rose-200 border border-rose-700'
                  }`}
                >
                  <span>{syncNotice.text}</span>
                  <button
                    type="button"
                    onClick={() => setSyncNotice(null)}
                    className="opacity-70 hover:opacity-100"
                    aria-label="ปิดการแจ้งเตือนซิงก์"
                  >
                    ✕
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => void handleUnifiedSync()}
                disabled={isUnifiedSyncing}
                className="inline-flex items-center justify-center px-4 py-2 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                {isUnifiedSyncing ? 'กำลังส่ง...' : 'ส่งผลตรวจเข้าใบงานกลาง (Sync to Staff OS)'}
              </button>
            </div>
            {activeTab === 'scan' && (
              <ScanWorkspace
                model={currentModel}
                connectionMode={connectionMode}
                connectionStatus={connectionStatus}
                scannedDtcs={scannedDtcs}
                hasScanned={hasScanned}
                isScanning={isScanning}
                isClearing={isClearing}
                scanModules={scanModules}
                lastScanTime={lastScanTime}
                clearFeedback={clearFeedback}
                busFrames={busFrames}
                onConnect={() => void handleConnect()}
                onScan={() => void runScan(currentModel, true)}
                onClearCodes={handleClearCodes}
                onInjectFault={handleInjectFault}
                onOpenLiveData={() => setActiveTab('live')}
                onOpenDemo={enterDemoPage}
                onOpenHardwareShop={() => openGearDrawer('cart')}
                onOpenCompatibilityRecheck={() => openGearDrawer('recheck')}
                isPro={isPro}
                onRequestUpgrade={openMembershipModal}
              />
            )}

            {activeTab === 'live' && (
              <LiveDataView
                model={currentModel}
                connectionMode={connectionMode}
                connectionStatus={connectionStatus}
                liveData={liveData}
                history={liveHistory}
                predictiveAlerts={predictiveAlerts}
                isStreaming={isStreaming}
                simThrottle={simThrottle}
                simEngineRunning={simEngineRunning}
                onToggleStream={() => setIsStreaming((v) => !v)}
                onChangeSimThrottle={handleChangeSimThrottle}
                onToggleSimEngine={handleToggleSimEngine}
                onConnect={() => void handleConnect()}
                isPro={isPro}
                onRequestUpgrade={openMembershipModal}
              />
            )}

            {activeTab === 'tools' && (
              <WorkshopToolsView
                model={currentModel}
                connectionMode={connectionMode}
                connectionStatus={connectionStatus}
                onConnect={() => void handleConnect()}
                onRunActuator={handleRunActuator}
                onRunSpecial={handleRunSpecial}
                onRunBatteryTest={handleRunBatteryTest}
                isPro={isPro}
                onRequestUpgrade={openMembershipModal}
              />
            )}

            {activeTab === 'lookup' && (
              <DtcLookupView
                isPro={isPro}
                initialQuery={initialDeepLink.dtc}
                onRequestUpgrade={openMembershipModal}
              />
            )}

            {activeTab === 'logs' && (
              <ServiceLogView
                logs={mergedLogs}
                plateOrVin={plateOrVin}
                technicianNote={technicianNote}
                cloudUser={cloudUser}
                cloudSyncStatus={cloudSyncStatus}
                cloudError={cloudError}
                onSignInGoogle={handleSignInGoogle}
                onSignOutGoogle={handleSignOutGoogle}
                onChangePlateOrVin={setPlateOrVin}
                onChangeTechnicianNote={setTechnicianNote}
                onUpdateLogDetails={handleUpdateLogDetails}
                onDeleteLog={handleDeleteLog}
                onClearLocalLogs={() => setLocalLogs([])}
                isPro={isPro}
                onRequestUpgrade={openMembershipModal}
              />
            )}
          </section>
        </div>
      </main>

      {/* Quiet minimal footer with Play Store Privacy Policy link */}
      <footer className="border-t border-slate-200 dark:border-slate-800 mt-8 no-print">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>MotoDiag ECU — ระบบสแกน วิเคราะห์ และลบโค้ดกล่อง ECU/ECM มอเตอร์ไซค์ทุกรุ่น</span>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => openMembershipModal()}
              className="hover:text-slate-900 dark:hover:text-slate-200 underline cursor-pointer"
            >
              สมัครสมาชิก Pro
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={enterDemoPage}
              className="hover:text-slate-900 dark:hover:text-slate-200 underline cursor-pointer"
            >
              หน้าทดลองระบบ (Demo)
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setShowPrivacyModal(true)}
              className="hover:text-slate-900 dark:hover:text-slate-200 underline cursor-pointer"
            >
              นโยบายความเป็นส่วนตัว (Privacy Policy)
            </button>
          </div>
        </div>
      </footer>

      <MembershipModal
        open={membershipModalOpen}
        lockedFeatureLabel={lockedFeatureLabel}
        cloudUser={cloudUser}
        profile={memberProfile}
        isPro={isPro}
        isSubmitting={membershipSubmitting}
        errorMessage={membershipError}
        onClose={() => setMembershipModalOpen(false)}
        onSignInGoogle={handleSignInGoogle}
        onSelectPlan={handleSelectMemberPlan}
      />
      <HardwareGearDrawer
        open={gearDrawerOpen}
        initialTab={gearDrawerTab}
        model={currentModel}
        hardwareInfo={hardwareInfo}
        cart={gearCart}
        onChangeCart={setGearCart}
        onClose={() => setGearDrawerOpen(false)}
      />
      <PrivacyPolicyModal open={showPrivacyModal} onClose={() => setShowPrivacyModal(false)} />
      <OfflineIndicator />
    </div>
  );
}

import React, { Suspense, lazy, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  ClipboardList,
  Cloud,
  Download,
  FileText,
  HelpCircle,
  History,
  Home,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import {
  ALL_APP_PERMISSIONS,
  DEFAULT_COMPANY_BRANDING,
  type AiTicketTriageResult,
  type AppPermissionKey,
  type AppUser,
  type AppView,
  type AssetRecord,
  type AssetStatus,
  type AttendanceLog,
  type AttendancePolicy,
  type AttendanceStatus,
  type AuditLogEntry,
  type AuthStatus,
  type CloudBackupConfig,
  type CompanyBranding,
  type DataIntegrityAuditResult,
  type Employee,
  type ImpactBaselineConfig,
  type IndustryProfileConfig,
  type IndustryType,
  type InvoiceDocumentType,
  type InvoiceRecord,
  type JobExpense,
  type JobExpenseCategory,
  type LineDeliveryMode,
  type AttendanceArchiveStats,
  type DepartmentConfig,
  type LineNotificationLog,
  type LoadTestResult,
  type MAContract,
  type MobileNotificationItem,
  type PaymentMethod,
  type PaymentRecord,
  type PaymentType,
  type PMSchedule,
  type PMStatus,
  type PredictiveAiSummary,
  type PredictiveAssetRisk,
  type ProfitSummaryReport,
  type PurchaseRequest,
  type PurchaseRequestStatus,
  type Quotation,
  type RepairStatus,
  type RepairTicket,
  type RouteOptimizationResult,
  type SaveDiagnosticsReportResult,
  type SlipVerificationResult,
  type SmokeTestResult,
  type StockProduct,
  type StockRefType,
  type StockTransaction,
  type SystemFactoryResetResult,
  type SystemUpgradeResult,
  type SystemVersionLogEntry,
  type UtilityForecastItem,
  type UtilityMeter,
  type UtilityMeterReading,
  type UtilityMeterType,
  type WarehouseLocation,
  type WarehouseType,
  type WorkShift,
} from './types';
import { DEFAULT_WAREHOUSES } from './utils/enterpriseLogic';
import {
  isNotificationEnabledForPrefs,
  normalizePushPrefs,
  playMobileAlertChime,
  PwaSyncPushNotificationManager,
  showNativePwaNotification,
  subscribeSwNotificationClick,
  subscribeSwSyncTrigger,
  syncMobileAppBadge,
  triggerMobileVibration,
  type PushNotificationPrefs,
} from './services/pwaSyncPush';
import {
  MobileNotificationBanner,
  MobileNotificationDrawer,
} from './components/MobileNotificationBanner';
import { formatThaiDateTime } from './utils/repairLogic';
import {
  parseAddonPayloadFromQuery,
  stripAddonQueryParamsFromUrl,
  type AddonDiagnosticPayload,
} from './utils/addonBridge';
import type { PmImportRow } from './utils/spreadsheetImport';
import {
  ATTENDANCE_ARCHIVE_THRESHOLD,
  DEFAULT_WORK_SHIFTS,
  buildInitialDepartments,
  getMergedDepartmentOptions,
} from './utils/shiftOtLogic';
import type {
  OfflineSyncState,
  OutboxSyncItem,
} from '@field-service/contracts/offline-sync-engine';
import {
  canApproveItem,
  type OrgRoleCode,
} from '../../packages/contracts/src/org-rbac';
import {
  buildViewHashUrl,
  isValidAppView,
  parseViewFromLocation,
  pushGalaxyHistory,
  readGalaxyHistoryState,
  replaceGalaxyHistory,
  SESSION_STORAGE_KEYS,
  type GalaxyHistoryState,
} from './utils/appHistory';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import {
  cacheEmployeesOffline,
  cachePmSchedulesOffline,
  cacheQuotationsOffline,
  cacheRepairsOffline,
  cacheStockOffline,
  cacheUtilitiesOffline,
  clearAllOfflineCache,
  enqueueOfflineSync,
  getCachedEmployeesOffline,
  getCachedPmSchedulesOffline,
  getCachedQuotationsOffline,
  getCachedRepairsOffline,
  getCachedStockOffline,
  getCachedUtilitiesOffline,
  getOfflineSyncQueue,
  calculateExponentialBackoffMs,
  removeOfflineSyncItem,
  subscribeOfflineSyncQueue,
  updateOfflineSyncItem,
  type OfflineSyncItem,
} from './services/offlineStore';
import { registerDeviceBiometric } from './services/webauthnClient';
import { AppLockScreen } from './components/AppLockScreen';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DashboardView } from './components/DashboardView';
import { MeterOcrScanner } from './components/MeterOcrScanner';
import { QuickGuideDrawer } from './components/QuickGuideDrawer';
import type { QuickGuideTopicId } from './utils/quickGuides';
import { DEFAULT_IMPACT_BASELINE } from './utils/impactAnalytics';
import {
  DEFAULT_INDUSTRY_PROFILE_CONFIG,
  normalizeIndustryProfileConfig,
} from './utils/industryPacks';
import type {
  EmployeeUnifiedCreatePayload,
  EmployeeUnifiedUpdatePayload,
} from './components/EmployeesView';
import type {
  QuotationCreateInput,
  QuotationPatchInput,
} from './components/QuotationsView';
import type { RepairFormSubmitPayload } from './components/RepairFormView';
import type { RepairJobUpdatePayload } from './components/StaffJobsView';
import type { StockTransactionSubmitPayload } from './components/StockCenterView';
import type { UserFormPayload } from './components/UserManagementView';
import type { WorkShiftDraftPayload } from './components/WorkShiftsPanel';
import type { DepartmentDraftPayload } from './components/DepartmentSyncPanel';
import {
  applyRemotePolicyToUser,
  loadRemotePolicy,
  type RemotePolicy,
} from './utils/remotePolicy';
import {
  canClaimRepairJob,
  normalizeOperationalRole,
  resolveDefaultDepartmentForRole,
} from './utils/orgRoleHelper';
import {
  buildRepairSubmitNotification,
  resolveNotificationRelatedTicket,
} from './utils/workOrderWorkflow';
import {
  changeLocalFallbackPin,
  isLocalFallbackAuthToken,
  isLocalPinDuplicate,
  isValidPinFormat,
  mapPinChangeHttpError,
  markLocalPinSynced,
  normalizePinString,
  registerLocalEmployeePin,
  validatePersonalPinChange,
  type PinSyncMode,
} from './utils/pinSecurity';
import { safeJsonParse, safeStorageGetString, safeStorageSet } from './utils/safeStorage';
import { DEFAULT_HTTP_TIMEOUT_MS, safeFetchJson } from './utils/safeHttp';
import {
  getEffectiveGasUrl,
  isConfiguredGasWebAppUrl,
  saveEffectiveGasUrl,
} from './config/defaultEndpoints';
import {
  reportActionError,
  reportActionStatus,
  reportOfflineLocalSaved,
  reportRbacDenied,
} from './utils/actionFeedback';
import { createCoreDataAdapter } from './services/coreDataAdapter';

const CustomerRepairView = lazy(() =>
  import('./components/CustomerRepairView').then((m) => ({ default: m.CustomerRepairView }))
);
const EmployeesView = lazy(() =>
  import('./components/EmployeesView').then((m) => ({ default: m.EmployeesView }))
);
const QuotationsView = lazy(() =>
  import('./components/QuotationsView').then((m) => ({ default: m.QuotationsView }))
);
const RepairFormView = lazy(() =>
  import('./components/RepairFormView').then((m) => ({ default: m.RepairFormView }))
);
const StaffJobsView = lazy(() =>
  import('./components/StaffJobsView').then((m) => ({ default: m.StaffJobsView }))
);
const TechnicianOSView = lazy(() =>
  import('./components/TechnicianOSView').then((m) => ({ default: m.TechnicianOSView }))
);
const TrackingHistoryView = lazy(() =>
  import('./components/TrackingHistoryView').then((m) => ({ default: m.TrackingHistoryView }))
);
const StockCenterView = lazy(() =>
  import('./components/StockCenterView').then((m) => ({ default: m.StockCenterView }))
);
const SummaryReportView = lazy(() =>
  import('./components/SummaryReportView').then((m) => ({ default: m.SummaryReportView }))
);
const SettingsCloudView = lazy(() =>
  import('./components/SettingsCloudView').then((m) => ({ default: m.SettingsCloudView }))
);
const PublicDocumentView = lazy(() =>
  import('./components/PublicDocumentView').then((m) => ({ default: m.PublicDocumentView }))
);

const ViewLoadingFallback: React.FC = () => (
  <div className="space-y-4 py-4" role="status" aria-label="กำลังโหลดหน้าจอ">
    <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white/80" />
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white/80" />
      <div className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white/80" />
    </div>
  </div>
);

const NAV_ITEMS: Array<{ id: AppPermissionKey; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'หน้าหลัก', Icon: Home },
  { id: 'staff', label: 'งานช่าง', Icon: ClipboardList },
  { id: 'portal', label: 'ติดตาม', Icon: History },
  { id: 'strack', label: 'คลัง', Icon: Package },
  { id: 'summary', label: 'สรุป', Icon: BarChart3 },
];

const VIEW_TITLES: Record<AppView, string> = {
  home: 'แดชบอร์ดภาพรวม',
  form: 'แจ้งซ่อมอุปกรณ์ (เจ้าหน้าที่)',
  customer: 'แบบฟอร์มแจ้งซ่อมสำหรับลูกค้า',
  staff: 'จัดการงานช่าง',
  employees: 'ระบบจัดการพนักงานและสิทธิ์ผู้ใช้งาน',
  portal: 'ติดตามและประวัติการซ่อม',
  strack: 'คลังอะไหล่และจัดการคลัง',
  quotations: 'ใบเสนอราคาและประวัติเอกสาร',
  summary: 'สรุปกราฟและรายงาน Pivot',
  settings: 'ความปลอดภัย คลาวด์ และ QR แจ้งซ่อม',
  users: 'ระบบจัดการพนักงานและสิทธิ์ผู้ใช้งาน',
};

function isLocalRbacFallbackSession(token?: string | null): boolean {
  if (isLocalFallbackAuthToken(token)) {
    return true;
  }
  const raw =
    safeStorageGetString('techflow_staff_session', '') ||
    safeStorageGetString('staff_session', '');
  if (
    raw &&
    /local-jwt-|dept-head:|offline-verified|CHIEF_ENG|HOUSEKEEPING|SECURITY|FINANCE|MANAGER|VP|PRESIDENT/i.test(
      raw
    )
  ) {
    return true;
  }
  return false;
}

function canAccessView(user: AppUser | null, view: AppView): boolean {
  if (!user) return false;
  // Every authenticated user must be able to open Settings for Self-Service PIN change
  if (view === 'settings') return true;
  if (view === 'users') {
    if (user.remotePolicyApplied) return user.permissions.includes('employees');
    return user.accessRole === 'Admin';
  }
  if (user.remotePolicyApplied) return user.permissions.includes(view);
  if (user.accessRole === 'Admin') return true;
  return Array.isArray(user.permissions) && user.permissions.includes(view);
}

function getFirstAllowedView(user: AppUser | null): AppView {
  if (!user) return 'home';
  if (user.accessRole === 'Admin' && !user.remotePolicyApplied) return 'home';
  const order: AppPermissionKey[] = [
    'home',
    'staff',
    'portal',
    'strack',
    'quotations',
    'summary',
    'form',
    'customer',
    'employees',
    'settings',
  ];
  for (const key of order) {
    if (user.permissions.includes(key)) return key;
  }

  return ALL_APP_PERMISSIONS[0];
}

function resolveApprovalRole(
  remotePolicy: RemotePolicy | null,
  user: AppUser | null
): OrgRoleCode {
  return normalizeOperationalRole({
    remoteRole: remotePolicy?.role || null,
    userName: user?.name,
    accessRole: user?.accessRole,
    isAdmin: user?.accessRole === 'Admin',
  });
}

function resolveOfflineSyncState(
  pendingItems: OfflineSyncItem[],
  isFlushing: boolean,
  hasConflict: boolean
): OfflineSyncState {
  if (hasConflict || pendingItems.some((item) => (item.retryCount ?? 0) >= 5)) {
    return 'DLQ_CONFLICT';
  }
  if (isFlushing) return 'SYNCING';
  return pendingItems.length > 0 ? 'LOCAL_SAVED' : 'CLOUD_ACKED';
}

export default function App() {
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [pwaUpdateAvailable, setPwaUpdateAvailable] = useState(false);
  const [iosInstallGuideOpen, setIosInstallGuideOpen] = useState(false);
  const pwaUpdateFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  const [publicDocToken, setPublicDocToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const docParam = new URLSearchParams(window.location.search).get('doc');
    return docParam && docParam.trim() ? docParam.trim() : null;
  });

  const [incomingAddonPayload, setIncomingAddonPayload] = useState<AddonDiagnosticPayload | null>(() => {
    if (typeof window === 'undefined') return null;
    const fromQuery = parseAddonPayloadFromQuery(window.location.search);
    if (fromQuery) {
      try {
        window.sessionStorage.setItem('techflow_pending_addon_payload_v1', JSON.stringify(fromQuery));
      } catch {
        // Ignore sessionStorage errors
      }
      return fromQuery;
    }
    try {
      const saved = window.sessionStorage.getItem('techflow_pending_addon_payload_v1');
      if (saved) {
        const parsed = safeJsonParse<AddonDiagnosticPayload | null>(saved, null);
        if (parsed && typeof parsed.jobId === 'string' && typeof parsed.summary === 'string') {
          return parsed;
        }
      }
    } catch {
      // Ignore corrupt sessionStorage
    }
    return null;
  });

  const [publicCustomerMode, setPublicCustomerMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('mode') === 'customer' ||
      Boolean((params.get('asset') || params.get('asset_id') || '').trim())
    );
  });
  const [lockScreenInitialMode, setLockScreenInitialMode] = useState<'customer' | 'staff'>('customer');

  // Security & Multi-User Session State (strictly in React memory; never persisted in browser storage)
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    hasPasscode: true,
    usesEnvPasscode: false,
    multiUserEnabled: true,
    hasBiometric: false,
    biometricCount: 0,
  });
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [appUsers, setAppUsers] = useState<AppUser[]>([]);
  const [sheetUsersSynced, setSheetUsersSynced] = useState(false);
  const [logoutNotice, setLogoutNotice] = useState<string | null>(null);
  const [remotePolicy, setRemotePolicy] = useState<RemotePolicy | null>(null);

  // App Data State
  const [activeView, setActiveView] = useState<AppView>(() => {
    return parseViewFromLocation() || 'home';
  });

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void loadRemotePolicy().then((policy) => {
        if (active) setRemotePolicy(policy);
      });
    };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!remotePolicy || !currentUser) return;
    setCurrentUser((user) => user ? applyRemotePolicyToUser(user, remotePolicy) : user);
  }, [remotePolicy]);
  const [repairs, setRepairs] = useState<RepairTicket[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [activeEmployeeId, setActiveEmployeeId] = useState<string>('');
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceLog[]>([]);
  const [activeAttendanceLog, setActiveAttendanceLog] = useState<AttendanceLog | null>(null);
  const [attendancePolicy, setAttendancePolicy] = useState<AttendancePolicy>({
    shiftStart: '08:30',
    graceMinutes: 5,
  });
  const [workShifts, setWorkShifts] = useState<WorkShift[]>(DEFAULT_WORK_SHIFTS);
  const [departments, setDepartments] = useState<DepartmentConfig[]>(() =>
    buildInitialDepartments()
  );
  const [attendanceArchiveStats, setAttendanceArchiveStats] = useState<AttendanceArchiveStats>({
    activeCount: 0,
    archivedCount: 0,
    threshold: ATTENDANCE_ARCHIVE_THRESHOLD,
  });
  const mergedDepartmentOptions = useMemo(
    () => getMergedDepartmentOptions(departments),
    [departments]
  );
  const [systemVersionLogs, setSystemVersionLogs] = useState<SystemVersionLogEntry[]>([]);
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [pmSchedules, setPmSchedules] = useState<PMSchedule[]>([]);
  const [assets, setAssets] = useState<AssetRecord[]>([]);
  const [utilityMeters, setUtilityMeters] = useState<UtilityMeter[]>([]);
  const [utilityReadings, setUtilityReadings] = useState<UtilityMeterReading[]>([]);
  const [contracts, setContracts] = useState<MAContract[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expenses, setExpenses] = useState<JobExpense[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseLocation[]>(DEFAULT_WAREHOUSES);
  const [purchaseRequests, setPurchaseRequests] = useState<PurchaseRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [pushPref, setPushPref] = useState<PushNotificationPrefs | null>(null);
  const [mobileNotifications, setMobileNotifications] = useState<MobileNotificationItem[]>([]);
  const [activeBannerNotification, setActiveBannerNotification] =
    useState<MobileNotificationItem | null>(null);
  const [notificationDrawerOpen, setNotificationDrawerOpen] = useState(false);
  const [quickGuideOpen, setQuickGuideOpen] = useState(false);
  const [quickGuideTopic, setQuickGuideTopic] = useState<QuickGuideTopicId | null>(null);
  const [profitReport, setProfitReport] = useState<ProfitSummaryReport | null>(null);
  const [loadingProfit, setLoadingProfit] = useState(false);
  const [lineConfigured, setLineConfigured] = useState(false);
  const [lineDeliveryMode, setLineDeliveryMode] = useState<LineDeliveryMode>('unconfigured');
  const [lineLogs, setLineLogs] = useState<LineNotificationLog[]>([]);
  const [pendingOfflineItems, setPendingOfflineItems] = useState<OfflineSyncItem[]>([]);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [isFlushingOfflineQueue, setIsFlushingOfflineQueue] = useState(false);
  const [offlineConflict, setOfflineConflict] = useState<{
    item: OfflineSyncItem;
    serverVersion: number;
  } | null>(null);
  const [showOfflineQueueDetail, setShowOfflineQueueDetail] = useState(false);
  const isFlushingQueueRef = useRef(false);
  const [selectedHistoryTicket, setSelectedHistoryTicket] = useState<RepairTicket | null>(null);

  const offlineSyncState = useMemo<OutboxSyncItem['state']>(
    () =>
      resolveOfflineSyncState(
        pendingOfflineItems,
        isFlushingOfflineQueue,
        offlineConflict !== null
      ),
    [pendingOfflineItems, isFlushingOfflineQueue, offlineConflict]
  );

  // Google Apps Script Web App Cloud Sync State (auto-falls back to DEFAULT_GAS_PROD_URL when localStorage is empty)
  const [backupConfig, setBackupConfig] = useState<CloudBackupConfig>(() => {
    const effectiveGas = getEffectiveGasUrl();
    return {
      gasWebAppUrl: isConfiguredGasWebAppUrl(effectiveGas) ? effectiveGas : null,
      spreadsheetId: null,
      spreadsheetName: 'ระบบงานช่าง',
      folderPath: 'Google Apps Script Web App → ระบบงานช่าง',
      autoBackupEnabled: true,
      lastBackupAt: null,
      lastBackupCount: 0,
      lastPullAt: null,
      spreadsheetUrl: null,
    };
  });
  const autoBootstrapEmployeesRanRef = useRef(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [branding, setBranding] = useState<CompanyBranding>(DEFAULT_COMPANY_BRANDING);
  const [impactBaseline, setImpactBaseline] = useState<ImpactBaselineConfig>(DEFAULT_IMPACT_BASELINE);
  const [industryProfile, setIndustryProfile] = useState<IndustryProfileConfig>(
    DEFAULT_INDUSTRY_PROFILE_CONFIG
  );
  const [systemSuspended, setSystemSuspended] = useState<{ message: string } | null>(null);
  const [checkingSuspended, setCheckingSuspended] = useState(false);
  const [confirmBackupOpen, setConfirmBackupOpen] = useState(false);

  useEffect(() => {
    if (!authToken || authToken === 'offline-verified') return;
    let active = true;
    void fetch('/api/industry-profile', { headers: authHeaders(authToken) })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          industryProfile?: IndustryProfileConfig;
        };
        if (active && res.ok && data.industryProfile) {
          setIndustryProfile(normalizeIndustryProfileConfig(data.industryProfile));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [authToken]);
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error'>('success');
  const [urgentAlertDismissedCount, setUrgentAlertDismissedCount] = useState<number>(0);
  const [urgentJobsFocusSignal, setUrgentJobsFocusSignal] = useState<number>(0);
  // Critical Anti-Overwrite Lock: ห้าม Auto-Sync หรือ Push ข้อมูลขึ้น Google Sheets จนกว่าจะ Pull/Hydrate ข้อมูลจริงเสร็จสมบูรณ์
  const [hasHydratedFromCloud, setHasHydratedFromCloud] = useState<boolean>(false);
  const hasHydratedFromCloudRef = useRef<boolean>(false);
  const markHydratedFromCloud = useCallback((value: boolean) => {
    hasHydratedFromCloudRef.current = value;
    setHasHydratedFromCloud(value);
  }, []);
  const historySeededRef = useRef(false);
  const lastRootBackPressRef = useRef(0);
  const activeViewRef = useRef<AppView>(activeView);
  const currentUserRef = useRef<AppUser | null>(currentUser);
  const repairsRef = useRef<RepairTicket[]>(repairs);

  useEffect(() => {
    activeViewRef.current = activeView;
  }, [activeView]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    repairsRef.current = repairs;
  }, [repairs]);

  useEffect(() => {
    if (typeof window === 'undefined' || !authToken) return;
    try {
      window.sessionStorage.setItem(SESSION_STORAGE_KEYS.view, activeView);
    } catch {
      // Ignore storage access errors
    }
  }, [activeView, authToken]);

  useEffect(() => {
    if (!incomingAddonPayload) return;
    try {
      window.sessionStorage.setItem(
        'techflow_pending_addon_payload_v1',
        JSON.stringify(incomingAddonPayload)
      );
    } catch {
      // Ignore storage errors
    }
    stripAddonQueryParamsFromUrl();
    if (authToken && currentUser && canAccessView(currentUser, 'staff')) {
      setActiveView('staff');
    }
  }, [incomingAddonPayload, authToken, currentUser]);

  // Listen for live cross-app diagnostic sync via BroadcastChannel / postMessage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ingestRawPayload = (raw: unknown) => {
      if (!raw || typeof raw !== 'object') return;
      const obj = raw as Record<string, unknown>;
      if (obj.type !== 'TECHFLOW_DIAG_SYNC' && !obj.sourceApp && !obj.source_app) return;
      const body = (obj.payload && typeof obj.payload === 'object' ? obj.payload : obj) as Record<string, unknown>;
      const rawSource = String(body.sourceApp ?? body.source_app ?? '').trim().toLowerCase();
      const sourceApp: 'enghelper' | 'obd2' | null =
        rawSource === 'enghelper' || rawSource === 'field_diag' || rawSource === 'field-diag'
          ? 'enghelper'
          : rawSource === 'obd2' || rawSource === 'obd2_scanner' || rawSource === 'obd2-scanner'
            ? 'obd2'
            : null;
      const jobId = String(body.jobId ?? body.job_id ?? '').trim();
      const summary = String(body.summary ?? '').trim();
      if (!sourceApp || !jobId || !summary) return;
      setIncomingAddonPayload({
        jobId,
        sourceApp,
        summary,
        timestamp: String(body.timestamp || new Date().toISOString()),
        ...(Array.isArray(body.dtcCodes) ? { dtcCodes: body.dtcCodes.map(String) } : {}),
        ...(Array.isArray(body.recommendedParts) ? { recommendedParts: body.recommendedParts.map(String) } : {}),
        ...(typeof body.reportUrl === 'string' && /^https?:\/\//i.test(body.reportUrl)
          ? { reportUrl: body.reportUrl }
          : {}),
      });
    };

    const onMessage = (event: MessageEvent) => {
      ingestRawPayload(event.data);
    };
    window.addEventListener('message', onMessage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('techflow_unified_sync_v1');
        channel.onmessage = (event) => ingestRawPayload(event.data);
      } catch {
        channel = null;
      }
    }
    return () => {
      window.removeEventListener('message', onMessage);
      channel?.close();
    };
  }, []);

  const showToast = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToastType(type);
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, type === 'error' ? 7000 : 4500);
  }, []);

  // Register PWA Service Worker with live version-update detection for mobile/installed apps
  useEffect(() => {
    let intervalId: number | null = null;
    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          setPwaUpdateAvailable(true);
        },
        onRegisteredSW(_swUrl, registration) {
          if (registration) {
            intervalId = window.setInterval(() => {
              if (navigator.onLine) {
                registration.update().catch(() => {});
              }
            }, 30 * 60 * 1000);
          }
        },
      });
      pwaUpdateFnRef.current = updateSW;
    } catch {
      // Ignore SW registration failure in restricted environments
    }
    return () => {
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, []);

  const handleInstallAppClick = useCallback(() => {
    if (isInstallable) {
      void install();
    } else if (!isInstalled) {
      setIosInstallGuideOpen(true);
    }
  }, [install, isInstallable, isInstalled]);

  // Sync browser document title & CSS primary theme color with active White-Label company brand
  useEffect(() => {
    if (typeof document !== 'undefined') {
      if (branding.companyName) {
        document.title = `${branding.companyName} — ระบบแจ้งซ่อมและจัดการงานช่าง`;
      }
      const primary = /^#[0-9A-Fa-f]{6}$/.test(branding.primaryColor || '')
        ? branding.primaryColor!
        : '#0B3D91';
      document.documentElement.style.setProperty('--brand-primary', primary);
    }
  }, [branding.companyName, branding.primaryColor]);

  // Load initial Auth Status & White-Label Branding silently with short timeout (never blocks initial render)
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);
    (async () => {
      try {
        const [authRes, brandRes] = await Promise.all([
          fetch('/api/auth/status', { signal: controller.signal }).catch(() => null),
          fetch('/api/branding', { signal: controller.signal }).catch(() => null),
        ]);
        if (authRes && authRes.ok && active) {
          const status = (await authRes.json()) as AuthStatus;
          setAuthStatus(status);
          if (status.branding) {
            setBranding(status.branding);
          }
          if (status.suspended) {
            setSystemSuspended({
              message:
                status.suspendedMessage ||
                'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์',
            });
          }
        }
        if (brandRes && brandRes.ok && active) {
          const bData = (await brandRes.json()) as {
            branding?: CompanyBranding;
            suspended?: boolean;
            suspendedMessage?: string;
          };
          if (bData.branding) {
            setBranding(bData.branding);
          }
          if (bData.suspended) {
            setSystemSuspended({
              message:
                bData.suspendedMessage ||
                'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์',
            });
          }
        }
      } catch {
        // Keep optimistic defaults when offline or slow
      } finally {
        window.clearTimeout(timeoutId);
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, []);

  const handleCheckSuspensionStatus = useCallback(async () => {
    setCheckingSuspended(true);
    try {
      const res = await fetch('/api/branding?probe=1', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as {
        branding?: CompanyBranding;
        suspended?: boolean;
        suspendedMessage?: string;
      };
      if (data.branding) {
        setBranding(data.branding);
      }
      if (data.suspended) {
        setSystemSuspended({
          message:
            data.suspendedMessage ||
            'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์',
        });
      } else {
        setSystemSuspended(null);
        showToast('ระบบกลับมาเปิดใช้งานตามปกติแล้ว กรุณาเข้าสู่ระบบ');
      }
    } catch {
      showToast('ไม่สามารถตรวจสอบสถานะคลาวด์ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setCheckingSuspended(false);
    }
  }, [showToast]);

  const authHeaders = useCallback((token: string) => {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  }, []);

  const handleLogout = useCallback(
    (notice?: string) => {
      const tokenToLogout = authToken;
      const isForcedSessionLogout = Boolean(notice);
      if (isForcedSessionLogout && isLocalRbacFallbackSession(tokenToLogout)) {
        return;
      }
      if (
        !isForcedSessionLogout &&
        tokenToLogout &&
        tokenToLogout !== 'offline-verified' &&
        !tokenToLogout.startsWith('local-jwt-') &&
        typeof navigator !== 'undefined' &&
        navigator.onLine
      ) {
        // Explicit user logout records Check-out timestamp & total work duration in Attendance_Logs
        void fetch('/api/auth/logout', {
          method: 'POST',
          headers: authHeaders(tokenToLogout),
          body: JSON.stringify({}),
          keepalive: true,
        }).catch(() => {});
      }
      if (!isForcedSessionLogout) {
        try {
          localStorage.removeItem('techflow_staff_session');
          localStorage.removeItem('staff_session');
        } catch {
          // Ignore storage access restrictions
        }
      }
      setAuthToken(null);
      setCurrentUser(null);
      setAppUsers([]);
      setRepairs([]);
      setProducts([]);
      setTransactions([]);
      setPmSchedules([]);
      setAssets([]);
      setEmployees([]);
      setActiveEmployeeId('');
      setAttendanceLogs([]);
      setActiveAttendanceLog(null);
      setQuotations([]);
      setInvoices([]);
      setContracts([]);
      setPayments([]);
      setExpenses([]);
      setProfitReport(null);
      setLineLogs([]);
      setSelectedHistoryTicket(null);
      setQuickCreateOpen(false);
      setConfirmBackupOpen(false);
      setActiveView('home');
      markHydratedFromCloud(false);
      historySeededRef.current = false;
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.removeItem(SESSION_STORAGE_KEYS.view);
        } catch {
          // Ignore storage cleanup errors
        }
        const cleanUrl = `${window.location.pathname}${window.location.search}`;
        replaceGalaxyHistory({}, cleanUrl);
      }
      setLogoutNotice(
        notice || 'ออกจากระบบและบันทึกเวลาออกงาน (Check-out) เรียบร้อยแล้ว'
      );
    },
    [authHeaders, authToken, markHydratedFromCloud]
  );

  const navigateTo = useCallback(
    (view: AppView, options?: { replace?: boolean }) => {
      if (currentUser && !canAccessView(currentUser, view)) {
        showToast('บัญชีของคุณไม่ได้รับสิทธิ์เข้าถึงเมนูนี้ กรุณาติดต่อ Admin');
        return;
      }
      const prevView = activeViewRef.current;
      const currentState = readGalaxyHistoryState();

      setQuickCreateOpen(false);
      setConfirmBackupOpen(false);
      if (view !== 'portal') {
        setSelectedHistoryTicket(null);
      }

      if (typeof window !== 'undefined' && authToken) {
        const nextState: GalaxyHistoryState = { galaxyApp: true, view };
        const nextUrl = buildViewHashUrl(view);
        if (options?.replace || currentState?.overlay === 'quickCreate') {
          replaceGalaxyHistory(nextState, nextUrl);
        } else if (view !== prevView || currentState?.subPanel || currentState?.overlay) {
          pushGalaxyHistory(nextState, nextUrl);
        }
      }

      startTransition(() => {
        setActiveView(view);
      });
      if (typeof window !== 'undefined' && window.scrollY > 0) {
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    [authToken, currentUser, showToast]
  );

  const openQuickCreateSheet = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
      return;
    }
    setQuickCreateOpen((prev) => {
      if (prev) {
        if (readGalaxyHistoryState()?.overlay === 'quickCreate') {
          window.history.back();
        }
        return false;
      }
      pushGalaxyHistory({
        galaxyApp: true,
        view: activeViewRef.current,
        overlay: 'quickCreate',
      });
      return true;
    });
  }, []);

  const closeQuickCreateSheet = useCallback(() => {
    if (readGalaxyHistoryState()?.overlay === 'quickCreate') {
      window.history.back();
      return;
    }
    setQuickCreateOpen(false);
  }, []);

  const handleSelectHistoryTicket = useCallback((ticket: RepairTicket | null) => {
    if (ticket) {
      const currentState = readGalaxyHistoryState();
      const nextState: GalaxyHistoryState = {
        galaxyApp: true,
        view: 'portal',
        subPanel: 'history-detail',
        subId: ticket.id,
      };
      if (currentState?.subPanel === 'history-detail') {
        replaceGalaxyHistory(nextState);
      } else {
        pushGalaxyHistory(nextState);
      }
      setSelectedHistoryTicket(ticket);
      return;
    }
    if (readGalaxyHistoryState()?.subPanel === 'history-detail') {
      window.history.back();
      return;
    }
    setSelectedHistoryTicket(null);
  }, []);

  // Seed browser history guard once per authenticated session so mobile Back never ejects or reloads the app
  useEffect(() => {
    if (!authToken || typeof window === 'undefined') {
      historySeededRef.current = false;
      return;
    }
    if (historySeededRef.current) return;

    const user = currentUserRef.current;
    const requestedView = parseViewFromLocation() || activeViewRef.current;
    const safeInitialView =
      user && !canAccessView(user, requestedView)
        ? getFirstAllowedView(user)
        : requestedView;

    if (safeInitialView !== activeViewRef.current) {
      setActiveView(safeInitialView);
    }

    const existingState = readGalaxyHistoryState();
    const targetUrl = buildViewHashUrl(safeInitialView);
    if (!existingState?.galaxyApp) {
      replaceGalaxyHistory({ galaxyGuard: true, view: safeInitialView }, targetUrl);
      pushGalaxyHistory({ galaxyApp: true, view: safeInitialView }, targetUrl);
    }
    historySeededRef.current = true;
  }, [authToken]);

  // Handle Mobile Hardware / Gesture Back & Browser Forward cleanly via popstate
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const onPopState = (event: PopStateEvent) => {
      const state = (event.state && typeof event.state === 'object'
        ? (event.state as GalaxyHistoryState)
        : null);

      // Unauthenticated Public Customer Portal <-> Lock Screen navigation
      if (!authToken) {
        if (state?.galaxyPublicCustomer) {
          setPublicCustomerMode(true);
        } else if (publicCustomerMode) {
          setPublicCustomerMode(false);
        }
        return;
      }

      // Sync app-level overlays with popped history state
      setQuickCreateOpen(state?.overlay === 'quickCreate');
      setConfirmBackupOpen(state?.overlay === 'backupConfirm');

      // Sync TrackingHistory detail selection with popped history state
      if (state?.subPanel === 'history-detail' && state.subId) {
        const matched = repairsRef.current.find((r) => r.id === state.subId) || null;
        setSelectedHistoryTicket(matched);
      } else {
        setSelectedHistoryTicket(null);
      }

      const user = currentUserRef.current;
      const rootView = getFirstAllowedView(user);

      // Normal in-app view navigation (Back / Forward between visited views)
      if (state?.galaxyApp && isValidAppView(state.view)) {
        const allowedView =
          user && !canAccessView(user, state.view) ? rootView : state.view;
        const viewChanged = allowedView !== activeViewRef.current;
        startTransition(() => {
          setActiveView(allowedView);
        });
        if (viewChanged && window.scrollY > 0) {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
        return;
      }

      // Reached root guard entry — prevent accidental exit or reload on mobile Back
      if (activeViewRef.current !== rootView) {
        startTransition(() => {
          setActiveView(rootView);
        });
        pushGalaxyHistory({ galaxyApp: true, view: rootView }, buildViewHashUrl(rootView));
        if (window.scrollY > 0) {
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
        return;
      }

      const now = Date.now();
      if (now - lastRootBackPressRef.current < 2200) {
        // User intentionally pressed Back twice within 2.2s -> allow leaving
        lastRootBackPressRef.current = 0;
        return;
      }

      lastRootBackPressRef.current = now;
      pushGalaxyHistory({ galaxyApp: true, view: rootView }, buildViewHashUrl(rootView));
      showToast('อยู่ที่หน้าหลักแล้ว (กดย้อนกลับอีกครั้งเพื่อออกจากแอป)');
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [authToken, publicCustomerMode, showToast]);

  // Keep activeView strictly within the logged-in user's permitted views
  useEffect(() => {
    if (currentUser && !canAccessView(currentUser, activeView)) {
      const fallbackView = getFirstAllowedView(currentUser);
      setActiveView(fallbackView);
      if (authToken) {
        replaceGalaxyHistory({ galaxyApp: true, view: fallbackView }, buildViewHashUrl(fallbackView));
      }
    }
  }, [currentUser, activeView, authToken]);

  // Cache-first + single /api/bootstrap round-trip for instant, non-blocking hydration
  const loadAppData = useCallback(
    async (token: string) => {
      // 1) Immediately hydrate from IndexedDB cache so UI is never blank while syncing
      const [queue, cachedRepairs, cachedStock, cachedEmp, cachedQt, cachedUtil, cachedPm] = await Promise.all([
        getOfflineSyncQueue(),
        getCachedRepairsOffline(),
        getCachedStockOffline(),
        getCachedEmployeesOffline(),
        getCachedQuotationsOffline(),
        getCachedUtilitiesOffline(),
        getCachedPmSchedulesOffline(),
      ]);
      setPendingOfflineCount(queue.length);

      if (cachedRepairs.length > 0) {
        setRepairs((prev) => (prev.length === 0 ? cachedRepairs : prev));
      }
      if (cachedStock.products.length > 0) {
        setProducts((prev) => (prev.length === 0 ? cachedStock.products : prev));
        setTransactions((prev) => (prev.length === 0 ? cachedStock.transactions : prev));
      }
      if (cachedEmp.employees.length > 0) {
        setEmployees((prev) => (prev.length === 0 ? cachedEmp.employees : prev));
        setActiveEmployeeId((prev) => prev || cachedEmp.activeEmployeeId);
      }
      if (cachedQt.length > 0) {
        setQuotations((prev) => (prev.length === 0 ? cachedQt : prev));
      }
      if (cachedUtil.meters.length > 0 || cachedUtil.readings.length > 0) {
        setUtilityMeters((prev) => (prev.length === 0 ? cachedUtil.meters : prev));
        setUtilityReadings((prev) => (prev.length === 0 ? cachedUtil.readings : prev));
      }
      if (cachedPm.length > 0) {
        setPmSchedules((prev) => (prev.length === 0 ? cachedPm : prev));
      }

      if (!navigator.onLine || token === 'offline-verified') {
        return null;
      }

      // 2) Fetch fresh workspace snapshot in ONE single HTTP round-trip with timeout
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 8000);
      try {
        const bootRes = await fetch('/api/bootstrap', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
          signal: controller.signal,
        });

        if (bootRes.status === 503) {
          const err = (await bootRes.json().catch(() => ({}))) as {
            suspended?: boolean;
            error?: string;
          };
          if (err.suspended) {
            setSystemSuspended({
              message: err.error || 'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์',
            });
            setAuthToken(null);
            return null;
          }
        }

        if (bootRes.status === 401 || bootRes.status === 403) {
          const err = (await bootRes.json().catch(() => ({}))) as {
            error?: string;
            forceLogout?: boolean;
          };
          if (!isLocalRbacFallbackSession(token)) {
            handleLogout(err.error || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
          }
          return null;
        }

        if (bootRes.ok) {
          const data = (await bootRes.json()) as {
            currentUser?: AppUser;
            users?: AppUser[];
            repairs: RepairTicket[];
            backupConfig?: CloudBackupConfig;
            branding?: CompanyBranding;
            products: StockProduct[];
            transactions: StockTransaction[];
            pmSchedules?: PMSchedule[];
            assets?: AssetRecord[];
            utilityMeters?: UtilityMeter[];
            utilityReadings?: UtilityMeterReading[];
            contracts?: MAContract[];
            employees: Employee[];
            activeEmployeeId: string;
            attendanceLogs?: AttendanceLog[];
            activeAttendanceLog?: AttendanceLog | null;
            attendancePolicy?: AttendancePolicy;
            workShifts?: WorkShift[];
            departments?: DepartmentConfig[];
            attendanceArchiveStats?: AttendanceArchiveStats;
            systemVersionLogs?: SystemVersionLogEntry[];
            quotations: Quotation[];
            invoices?: InvoiceRecord[];
            payments?: PaymentRecord[];
            expenses?: JobExpense[];
            warehouses?: WarehouseLocation[];
            purchaseRequests?: PurchaseRequest[];
            auditLogs?: AuditLogEntry[];
            pushPref?: PushNotificationPrefs | null;
            mobileNotifications?: MobileNotificationItem[];
            line: {
              configured: boolean;
              deliveryMode?: LineDeliveryMode;
              logs: LineNotificationLog[];
            };
            impactBaseline?: ImpactBaselineConfig;
          };

          if (data.branding) {
            setBranding(data.branding);
          }
          if (data.impactBaseline) {
            setImpactBaseline(data.impactBaseline);
          }
          if (data.currentUser) {
            setCurrentUser(data.currentUser);
          }
          if (Array.isArray(data.users)) {
            setAppUsers(data.users);
          }
          setRepairs(data.repairs || []);
          if (data.backupConfig) setBackupConfig(data.backupConfig);
          setProducts(data.products || []);
          setTransactions(data.transactions || []);
          if (Array.isArray(data.pmSchedules)) {
            setPmSchedules(data.pmSchedules);
          }
          if (Array.isArray(data.assets)) {
            setAssets(data.assets);
          }
          if (Array.isArray(data.utilityMeters)) {
            setUtilityMeters(data.utilityMeters);
          }
          if (Array.isArray(data.utilityReadings)) {
            setUtilityReadings(data.utilityReadings);
          }
          if (Array.isArray(data.contracts)) {
            setContracts(data.contracts);
          }
          setEmployees(data.employees || []);
          setActiveEmployeeId(data.activeEmployeeId || '');
          if (Array.isArray(data.attendanceLogs)) {
            setAttendanceLogs(data.attendanceLogs);
          }
          if (data.activeAttendanceLog !== undefined) {
            setActiveAttendanceLog(data.activeAttendanceLog || null);
          }
          if (data.attendancePolicy) {
            setAttendancePolicy(data.attendancePolicy);
          }
          if (Array.isArray(data.workShifts) && data.workShifts.length > 0) {
            setWorkShifts(data.workShifts);
          }
          if (Array.isArray(data.departments) && data.departments.length > 0) {
            setDepartments(data.departments);
          }
          if (data.attendanceArchiveStats) {
            setAttendanceArchiveStats(data.attendanceArchiveStats);
          }
          if (Array.isArray(data.systemVersionLogs)) {
            setSystemVersionLogs(data.systemVersionLogs);
          }
          setQuotations(data.quotations || []);
          setInvoices(Array.isArray(data.invoices) ? data.invoices : []);
          setPayments(Array.isArray(data.payments) ? data.payments : []);
          setExpenses(Array.isArray(data.expenses) ? data.expenses : []);
          if (Array.isArray(data.warehouses) && data.warehouses.length > 0) {
            setWarehouses(data.warehouses);
          }
          if (Array.isArray(data.purchaseRequests)) {
            setPurchaseRequests(data.purchaseRequests);
          }
          if (Array.isArray(data.auditLogs)) {
            setAuditLogs(data.auditLogs);
          }
          if (data.pushPref !== undefined) {
            setPushPref(data.pushPref);
          }
          if (Array.isArray(data.mobileNotifications)) {
            setMobileNotifications(data.mobileNotifications);
          }
          if (data.line) {
            setLineConfigured(data.line.configured);
            setLineDeliveryMode(
              data.line.deliveryMode || (data.line.configured ? 'broadcast' : 'unconfigured')
            );
            setLineLogs(data.line.logs || []);
          }

          // Persist offline caches in background without blocking React render
          let loadedRepairs = data.repairs || [];
          let loadedProducts = data.products || [];
          let loadedTxs = data.transactions || [];
          let loadedEmps = data.employees || [];
          let loadedQts = data.quotations || [];
          let loadedPmSchedules = data.pmSchedules || [];
          let loadedUtilityMeters = data.utilityMeters || [];
          let loadedUtilityReadings = data.utilityReadings || [];

          // Zero-State / Incognito Protection:
          // เมื่อเปิดเว็บครั้งแรก (localStorage ว่าง / โหมด Incognito / ข้อมูลเริ่มต้น) และเชื่อม Google Sheets ไว้
          // ให้สั่ง Pull ดึงข้อมูลจริงลงมาอย่างเดียวก่อน และจะปลดล็อก hasHydratedFromCloud = true เมื่อ Pull สำเร็จเท่านั้น
          let hadLocalHydrationMarker = false;
          if (typeof window !== 'undefined') {
            try {
              hadLocalHydrationMarker = Boolean(window.localStorage.getItem('galaxy_cloud_hydrated_v1'));
            } catch {
              hadLocalHydrationMarker = false;
            }
          }
          const isLocalStorageEmpty =
            !hadLocalHydrationMarker || (cachedRepairs.length === 0 && cachedEmp.employees.length <= 1);
          const effectiveGasUrlOnBoot =
            data.backupConfig?.gasWebAppUrl ||
            (isConfiguredGasWebAppUrl(getEffectiveGasUrl()) ? getEffectiveGasUrl() : '');
          const hasGasConfigured = Boolean(effectiveGasUrlOnBoot);
          const isBootstrapZeroState = loadedEmps.length <= 1 || loadedRepairs.length === 0;
          const mustPullFromCloudFirst =
            hasGasConfigured && (isLocalStorageEmpty || !data.backupConfig?.lastPullAt || isBootstrapZeroState);

          if (mustPullFromCloudFirst) {
            markHydratedFromCloud(false);
            try {
              const pullRes = await fetch('/api/gas/pull', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({}),
                cache: 'no-store',
              });
              const pullData = (await pullRes.json().catch(() => ({}))) as {
                ok?: boolean;
                repairs?: RepairTicket[];
                products?: StockProduct[];
                transactions?: StockTransaction[];
                employees?: Employee[];
                attendanceLogs?: AttendanceLog[];
                workShifts?: WorkShift[];
                departments?: DepartmentConfig[];
                attendanceArchiveStats?: AttendanceArchiveStats;
                quotations?: Quotation[];
                pmSchedules?: PMSchedule[];
                assets?: AssetRecord[];
                utilityMeters?: UtilityMeter[];
                utilityReadings?: UtilityMeterReading[];
                contracts?: MAContract[];
                warehouses?: WarehouseLocation[];
                purchaseRequests?: PurchaseRequest[];
                backupConfig?: CloudBackupConfig;
                branding?: CompanyBranding;
                error?: string;
              };
              if (pullRes.ok && pullData.ok) {
                if (pullData.branding) setBranding(pullData.branding);
                if (Array.isArray(pullData.repairs)) {
                  loadedRepairs = pullData.repairs;
                  setRepairs(pullData.repairs);
                }
                if (Array.isArray(pullData.products)) {
                  loadedProducts = pullData.products;
                  setProducts(pullData.products);
                }
                if (Array.isArray(pullData.transactions)) {
                  loadedTxs = pullData.transactions;
                  setTransactions(pullData.transactions);
                }
                if (Array.isArray(pullData.employees)) {
                  loadedEmps = pullData.employees;
                  setEmployees(pullData.employees);
                }
                if (Array.isArray(pullData.attendanceLogs)) setAttendanceLogs(pullData.attendanceLogs);
                if (Array.isArray(pullData.workShifts) && pullData.workShifts.length > 0) {
                  setWorkShifts(pullData.workShifts);
                }
                if (Array.isArray(pullData.departments) && pullData.departments.length > 0) {
                  setDepartments(pullData.departments);
                }
                if (pullData.attendanceArchiveStats) setAttendanceArchiveStats(pullData.attendanceArchiveStats);
                if (Array.isArray(pullData.quotations)) {
                  loadedQts = pullData.quotations;
                  setQuotations(pullData.quotations);
                }
                if (Array.isArray(pullData.pmSchedules)) {
                  loadedPmSchedules = pullData.pmSchedules;
                  setPmSchedules(pullData.pmSchedules);
                }
                if (Array.isArray(pullData.assets)) setAssets(pullData.assets);
                if (Array.isArray(pullData.utilityMeters)) {
                  loadedUtilityMeters = pullData.utilityMeters;
                  setUtilityMeters(pullData.utilityMeters);
                }
                if (Array.isArray(pullData.utilityReadings)) {
                  loadedUtilityReadings = pullData.utilityReadings;
                  setUtilityReadings(pullData.utilityReadings);
                }
                if (Array.isArray(pullData.contracts)) setContracts(pullData.contracts);
                if (Array.isArray(pullData.warehouses) && pullData.warehouses.length > 0) {
                  setWarehouses(pullData.warehouses);
                }
                if (Array.isArray(pullData.purchaseRequests)) setPurchaseRequests(pullData.purchaseRequests);
                if (pullData.backupConfig) setBackupConfig(pullData.backupConfig);

                try {
                  safeStorageSet('galaxy_cloud_hydrated_v1', new Date().toISOString());
                } catch {
                  // Ignore storage restrictions in strict Incognito mode
                }
                markHydratedFromCloud(true);
              } else {
                // Keep hasHydratedFromCloud = false so no Auto-Sync or Push can overwrite Google Sheets
                markHydratedFromCloud(false);
                showToast(
                  pullData.error ||
                    'ดึงข้อมูลจาก Google Sheets ไม่สำเร็จ — ระบบล็อกการ Auto-Sync ไว้ชั่วคราวเพื่อป้องกันการเขียนทับข้อมูลจริง',
                  'error'
                );
              }
            } catch {
              markHydratedFromCloud(false);
              showToast(
                'ไม่สามารถดึงข้อมูลจาก Google Sheets ได้ — ระบบล็อกการ Auto-Sync/Push ไว้เพื่อป้องกันการเขียนทับข้อมูลจริง',
                'error'
              );
            }
          } else {
            // Standalone mode (no GAS URL) or already cloud-hydrated with real non-empty data
            markHydratedFromCloud(true);
          }

          void Promise.all([
            cacheRepairsOffline(loadedRepairs),
            cacheStockOffline(loadedProducts, loadedTxs),
            cacheEmployeesOffline(loadedEmps, data.activeEmployeeId || ''),
            cacheQuotationsOffline(loadedQts),
            cacheUtilitiesOffline(loadedUtilityMeters, loadedUtilityReadings),
            cachePmSchedulesOffline(loadedPmSchedules),
          ]).catch(() => {});

          return {
            repairs: loadedRepairs,
            products: loadedProducts,
            transactions: loadedTxs,
            employees: loadedEmps,
            quotations: loadedQts,
          };
        }
      } catch {
        // Already hydrated from IndexedDB cache above
      } finally {
        window.clearTimeout(timeoutId);
      }
      return null;
    },
    [handleLogout, markHydratedFromCloud, showToast]
  );

  // Subscribe reactively to IndexedDB offline sync queue so banner count is always accurate
  useEffect(() => {
    return subscribeOfflineSyncQueue((items) => {
      setPendingOfflineItems(items);
      setPendingOfflineCount(items.length);
    });
  }, []);

  // Flush offline sync queue FIFO when reconnected (claim -> update -> create -> stock)
  const flushOfflineQueue = useCallback(
    async (token: string) => {
      if (!navigator.onLine || token === 'offline-verified') return;
      if (isFlushingQueueRef.current) return;
      const queue = await getOfflineSyncQueue();
      if (queue.length === 0) return;

      isFlushingQueueRef.current = true;
      setIsFlushingOfflineQueue(true);
      let syncedCount = 0;

      try {
        const res = await fetch('/api/sync/batch', {
          method: 'POST',
          headers: authHeaders(token),
          body: JSON.stringify({ actions: queue }),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const body = (await res.json()) as {
          results?: Array<{
            client_event_id?: string;
            status?: string;
            server_sync_version?: number;
            error?: string;
          }>;
        };
        const resultByEventId = new Map(
          (body.results || []).map((result) => [result.client_event_id, result])
        );
        for (const item of queue) {
          const result = resultByEventId.get(item.client_event_id);
          if (!result || result.status === 'INVALID') {
            await updateOfflineSyncItem({
              ...item,
              retryCount: (item.retryCount || 0) + 1,
              lastError: result?.error || 'Invalid sync response',
            });
            break;
          }
          if (result.status === 'CONFLICT') {
            setOfflineConflict({
              item,
              serverVersion: Number(result.server_sync_version) || item.sync_version,
            });
            break;
          }
          if (result.status === 'APPLIED' || result.status === 'DUPLICATE') {
            await removeOfflineSyncItem(item.id);
            syncedCount += 1;
          }
        }

        if (syncedCount > 0) {
          const notificationManager = new PwaSyncPushNotificationManager(
            normalizePushPrefs(pushPref)
          );
          void notificationManager.notify(
            'sync_complete',
            'ซิงก์ข้อมูลออฟไลน์เสร็จสิ้น',
            `ส่งข้อมูลค้าง ${syncedCount} รายการขึ้น Server เรียบร้อยแล้ว`,
            { url: '/' }
          );
          const snapshot = await loadAppData(token);
          showToast(`ซิงก์ข้อมูลค้างส่ง (${syncedCount} รายการ) ขึ้น Google Sheets เรียบร้อยแล้ว`);
          if (snapshot) {
            maybeAutoBackup(
              snapshot.repairs,
              snapshot.products,
              snapshot.transactions,
              snapshot.employees,
              snapshot.quotations
            );
          }
        }
      } catch {
        const retryDelay = calculateExponentialBackoffMs(queue[0]?.retryCount || 0);
        await new Promise((resolve) => window.setTimeout(resolve, retryDelay));
        for (const item of queue) {
          await updateOfflineSyncItem({
            ...item,
            retryCount: (item.retryCount || 0) + 1,
            lastError: 'เครือข่ายไม่เสถียร (จะลองซิงก์ใหม่อัตโนมัติ)',
          });
        }
      } finally {
        isFlushingQueueRef.current = false;
        setIsFlushingOfflineQueue(false);
      }
    },
    [authHeaders, handleLogout, loadAppData, pushPref, showToast]
  );

  const resolveOfflineConflict = useCallback(
    async (forceOverwrite: boolean) => {
      if (!offlineConflict || !authToken || authToken === 'offline-verified') return;
      if (!forceOverwrite) {
        await removeOfflineSyncItem(offlineConflict.item.id);
        setOfflineConflict(null);
        return;
      }
      try {
        const res = await fetch('/api/sync/batch', {
          method: 'POST',
          headers: authHeaders(authToken),
          body: JSON.stringify({
            actions: [{
              ...offlineConflict.item,
              sync_version: offlineConflict.serverVersion + 1,
              force: true,
            }],
          }),
        });
        const body = (await res.json()) as {
          results?: Array<{ status?: string }>;
        };
        if (res.ok && body.results?.[0]?.status === 'APPLIED') {
          await removeOfflineSyncItem(offlineConflict.item.id);
          showToast('บังคับเขียนทับข้อมูลสำเร็จ');
        } else {
          showToast('ไม่สามารถบังคับเขียนทับได้ กรุณาลองใหม่', 'error');
          return;
        }
      } catch {
        showToast('ไม่สามารถเชื่อมต่อ Server เพื่อเขียนทับข้อมูล', 'error');
        return;
      }
      setOfflineConflict(null);
    },
    [authHeaders, authToken, offlineConflict, showToast]
  );

  const refreshSharedRepairs = useCallback(
    async (token: string) => {
      if (!navigator.onLine || token === 'offline-verified') return;
      try {
        const res = await fetch('/api/repairs', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (res.status === 401 || res.status === 403) {
          const err = (await res.json().catch(() => ({}))) as {
            error?: string;
            forceLogout?: boolean;
          };
          if (err.forceLogout && !isLocalRbacFallbackSession(token)) {
            handleLogout(err.error || 'เซสชันหมดอายุหรือถูกระงับสิทธิ์ กรุณาเข้าสู่ระบบใหม่');
          }
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          repairs?: RepairTicket[];
          backupConfig?: CloudBackupConfig;
        };
        if (Array.isArray(data.repairs)) {
          setRepairs(data.repairs);
          void cacheRepairsOffline(data.repairs).catch(() => {});
        }
        if (data.backupConfig) {
          setBackupConfig(data.backupConfig);
        }
      } catch {
        // Ignore transient network hiccups during background sync
      }
    },
    [handleLogout]
  );

  const refreshSharedStock = useCallback(
    async (token: string) => {
      if (!navigator.onLine || !token || token === 'offline-verified' || isLocalFallbackAuthToken(token)) return;
      try {
        const res = await fetch('/api/stock', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          products?: StockProduct[];
          transactions?: StockTransaction[];
        };
        if (Array.isArray(data.products) && Array.isArray(data.transactions)) {
          setProducts(data.products);
          setTransactions(data.transactions);
          void cacheStockOffline(data.products, data.transactions).catch(() => {});
        }
      } catch {
        // Ignore transient network hiccups during background sync
      }
    },
    []
  );

  const refreshSharedEmployeesAndAttendance = useCallback(
    async (token: string) => {
      if (!navigator.onLine || token === 'offline-verified') return;
      try {
        const [empRes, attRes] = await Promise.all([
          fetch('/api/employees', {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          }),
          fetch('/api/attendance', {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          }),
        ]);
        if (empRes.ok) {
          const empData = (await empRes.json()) as {
            employees?: Employee[];
            activeEmployeeId?: string;
          };
          if (Array.isArray(empData.employees)) {
            setEmployees(empData.employees);
            const nextActive = empData.activeEmployeeId || '';
            if (nextActive) setActiveEmployeeId(nextActive);
            void cacheEmployeesOffline(empData.employees, nextActive).catch(() => {});
          }
        }
        if (attRes.ok) {
          const attData = (await attRes.json()) as {
            logs?: AttendanceLog[];
            activeLog?: AttendanceLog | null;
            policy?: AttendancePolicy;
          };
          if (Array.isArray(attData.logs)) {
            setAttendanceLogs(attData.logs);
          }
          if (attData.activeLog !== undefined) {
            setActiveAttendanceLog(attData.activeLog || null);
          }
          if (attData.policy) {
            setAttendancePolicy(attData.policy);
          }
        }
      } catch {
        // Ignore transient network hiccups during background sync
      }
    },
    []
  );

  useEffect(() => {
    if (authToken) {
      loadAppData(authToken);
    }
  }, [authToken, loadAppData]);

  // Keep repair status counts, stock counts, and employees/attendance identical in real time across devices
  useEffect(() => {
    if (!authToken || !isOnline || authToken === 'offline-verified') return;

    const handleVisibleRefresh = () => {
      if (document.visibilityState === 'visible') {
        void refreshSharedRepairs(authToken);
        void refreshSharedStock(authToken);
        if (activeView === 'employees') {
          void refreshSharedEmployeesAndAttendance(authToken);
        }
      }
    };

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshSharedRepairs(authToken);
        if (activeView === 'strack' || activeView === 'home' || activeView === 'summary') {
          void refreshSharedStock(authToken);
        }
        if (activeView === 'employees') {
          void refreshSharedEmployeesAndAttendance(authToken);
        }
      }
    }, 15_000);

    window.addEventListener('focus', handleVisibleRefresh);
    document.addEventListener('visibilitychange', handleVisibleRefresh);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibleRefresh);
      document.removeEventListener('visibilitychange', handleVisibleRefresh);
    };
  }, [
    activeView,
    authToken,
    isOnline,
    refreshSharedEmployeesAndAttendance,
    refreshSharedRepairs,
    refreshSharedStock,
  ]);

  // Refresh latest shared repair, stock, and employee/attendance data whenever switching views
  useEffect(() => {
    if (!authToken || !isOnline || authToken === 'offline-verified') return;
    if (
      activeView === 'home' ||
      activeView === 'staff' ||
      activeView === 'portal' ||
      activeView === 'summary'
    ) {
      void refreshSharedRepairs(authToken);
    }
    if (activeView === 'strack' || activeView === 'home' || activeView === 'summary') {
      void refreshSharedStock(authToken);
    }
    if (activeView === 'employees') {
      void refreshSharedEmployeesAndAttendance(authToken);
    }
  }, [
    activeView,
    authToken,
    isOnline,
    refreshSharedEmployeesAndAttendance,
    refreshSharedRepairs,
    refreshSharedStock,
  ]);

  useEffect(() => {
    // ห้ามสั่ง Auto-Sync / Push คิวออฟไลน์เด็ดขาด ตราบใดที่ hasHydratedFromCloud ยังเป็น false
    if (!authToken || !isOnline || authToken === 'offline-verified' || !hasHydratedFromCloud) return;
    void flushOfflineQueue(authToken);

    const handleReconnectSync = () => {
      if (navigator.onLine && hasHydratedFromCloudRef.current) {
        void flushOfflineQueue(authToken);
      }
    };
    const unsubscribeSwSync = subscribeSwSyncTrigger(handleReconnectSync);
    window.addEventListener('focus', handleReconnectSync);

    const retryInterval = window.setInterval(() => {
      if (navigator.onLine && hasHydratedFromCloudRef.current && pendingOfflineCount > 0) {
        void flushOfflineQueue(authToken);
      }
    }, 20_000);

    return () => {
      unsubscribeSwSync();
      window.removeEventListener('focus', handleReconnectSync);
      window.clearInterval(retryInterval);
    };
  }, [authToken, isOnline, hasHydratedFromCloud, pendingOfflineCount, flushOfflineQueue]);

  // Enterprise AI, Smart Route, Multi-Warehouse, PR/PO, Slip Verification, Audit Logs & Push Handlers
  const handleRequestAiPredictiveInsights = async (runAi: boolean): Promise<{
    assetRisks: PredictiveAssetRisk[];
    utilityForecasts: UtilityForecastItem[];
    aiSummary?: PredictiveAiSummary | null;
    aiError?: string;
    generatedAt?: string;
  }> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่ออินเทอร์เน็ตก่อนวิเคราะห์ด้วย AI');
    }
    const res = await fetch('/api/ai/predictive-insights', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ runAi }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'ไม่สามารถวิเคราะห์ข้อมูลพยากรณ์ได้');
    return data;
  };

  const handleAiTriageTicket = async (payload: {
    ticketId: string;
    description: string;
    category?: string;
    location?: string;
  }): Promise<AiTicketTriageResult> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่ออินเทอร์เน็ตก่อนใช้ AI สรุปอาการ');
    }
    const res = await fetch('/api/ai/triage-ticket', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.triage) throw new Error(data.error || 'ไม่สามารถวิเคราะห์อาการด้วย AI ได้');
    return data.triage as AiTicketTriageResult;
  };

  const handleOptimizeRoute = async (payload: {
    originLat?: number;
    originLng?: number;
    department?: string;
  }): Promise<RouteOptimizationResult> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('ต้องเชื่อมต่อออนไลน์เพื่อคำนวณเส้นทางจากเซิร์ฟเวอร์');
    }
    const res = await fetch('/api/route/optimize', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.route) throw new Error(data.error || 'คำนวณเส้นทางไม่สำเร็จ');
    return data.route as RouteOptimizationResult;
  };

  const handleGenerateMaRecurring = async (
    billingMonth?: string
  ): Promise<{ createdCount: number; billingMonth: string }> => {
    if (!authToken) throw new Error('กรุณาเข้าสู่ระบบ');
    const res = await fetch('/api/invoices/generate-ma-recurring', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ billingMonth }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'ออกบิลรอบสัญญา MA อัตโนมัติไม่สำเร็จ');
    if (Array.isArray(data.invoices)) setInvoices(data.invoices);
    return { createdCount: Number(data.createdCount || 0), billingMonth: String(data.billingMonth || '') };
  };

  const handleVerifySlip = async (payload: {
    invoiceId: string;
    expectedAmount: number;
    imageDataUrl: string;
    autoRecordPayment: boolean;
  }): Promise<{ verification: SlipVerificationResult; recordedPayment: unknown }> => {
    if (!authToken) throw new Error('กรุณาเข้าสู่ระบบ');
    const res = await fetch('/api/payments/verify-slip', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.verification) throw new Error(data.error || 'ตรวจสอบสลิปไม่สำเร็จ');
    if (Array.isArray(data.invoices)) setInvoices(data.invoices);
    if (Array.isArray(data.payments)) setPayments(data.payments);
    return { verification: data.verification, recordedPayment: data.recordedPayment };
  };

  const handleCreateWarehouse = async (payload: {
    code: string;
    name: string;
    type: WarehouseType;
    assignedTechnician?: string;
    address?: string;
  }) => {
    if (!authToken) throw new Error('กรุณาเข้าสู่ระบบ');
    const res = await fetch('/api/warehouses', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'เพิ่มคลังไม่สำเร็จ');
    if (Array.isArray(data.warehouses)) setWarehouses(data.warehouses);
  };

  const handleDeleteWarehouse = async (id: string) => {
    if (!authToken) throw new Error('กรุณาเข้าสู่ระบบ');
    const res = await fetch(`/api/warehouses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'ลบคลังไม่สำเร็จ');
    if (Array.isArray(data.warehouses)) setWarehouses(data.warehouses);
  };

  const handleTransferStock = async (payload: {
    sku: string;
    fromWarehouseId: string;
    toWarehouseId: string;
    qty: number;
    note?: string;
  }) => {
    if (!authToken) throw new Error('กรุณาเข้าสู่ระบบ');
    const res = await fetch('/api/stock/transfer', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'โอนย้ายสต็อกไม่สำเร็จ');
    if (Array.isArray(data.products)) setProducts(data.products);
    if (Array.isArray(data.transactions)) setTransactions(data.transactions);
  };

  const handleAutoCreatePr = async (warehouseId: string) => {
    if (!authToken) throw new Error('กรุณาเข้าสู่ระบบ');
    const res = await fetch('/api/procurement/auto-pr', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ warehouseId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'สร้างใบขอซื้ออัตโนมัติไม่สำเร็จ');
    if (Array.isArray(data.purchaseRequests)) setPurchaseRequests(data.purchaseRequests);
  };

  const handleUpdatePrStatus = async (
    id: string,
    payload: { status: PurchaseRequestStatus; supplierName?: string; note?: string }
  ) => {
    if (!authToken) throw new Error('กรุณาเข้าสู่ระบบ');
    if (payload.status === 'APPROVED') {
      const request = purchaseRequests.find((item) => item.id === id);
      const checkerName = currentUser?.name?.trim() || currentUser?.id || '';
      const role = resolveApprovalRole(remotePolicy, currentUser);
      if (
        !request ||
        !canApproveItem(request.requestedBy, checkerName, role, request.totalAmount)
      ) {
        throw new Error('ไม่สามารถอนุมัติรายการนี้: ต้องเป็นผู้ตรวจสอบคนอื่นและอยู่ในวงเงินสิทธิ์');
      }
    }
    const res = await fetch(`/api/procurement/prs/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'อัปเดตสถานะ PR/PO ไม่สำเร็จ');
    if (Array.isArray(data.purchaseRequests)) setPurchaseRequests(data.purchaseRequests);
    if (Array.isArray(data.products)) setProducts(data.products);
    if (Array.isArray(data.transactions)) setTransactions(data.transactions);
  };

  const handleRefreshAuditLogs = async () => {
    if (!authToken) return;
    const res = await fetch('/api/audit-logs', { headers: authHeaders(authToken) });
    const data = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(data.auditLogs)) {
      setAuditLogs(data.auditLogs);
    }
  };

  const handleResetStandardDepartments = async () => {
    if (!authToken) throw new Error('กรุณาเข้าสู่ระบบ');
    const res = await fetch('/api/departments/reset-standard', {
      method: 'POST',
      headers: authHeaders(authToken),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'โหลดแผนกมาตรฐานไม่สำเร็จ');
    if (Array.isArray(data.departments)) setDepartments(data.departments);
  };

  const pushPrefRef = useRef<PushNotificationPrefs>(normalizePushPrefs(pushPref));
  useEffect(() => {
    pushPrefRef.current = normalizePushPrefs(pushPref);
  }, [pushPref]);

  const handleSavePushPref = async (pref: PushNotificationPrefs) => {
    const normalized = normalizePushPrefs(pref);
    setPushPref(normalized);
    pushPrefRef.current = normalized;
    if (!authToken || authToken === 'offline-verified') return;
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(normalized),
    }).catch(() => {});
  };

  // Real-time Mobile Rich Notification Stream (Authenticated SSE over fetch — no token in URL)
  useEffect(() => {
    if (!authToken || authToken === 'offline-verified' || !isOnline) return;
    let cancelled = false;
    let fallbackTimer: number | null = null;
    let controller: AbortController | null = null;
    let usingFallback = false;

    const pollNotificationsFallback = async () => {
      if (cancelled || !usingFallback) return;
      try {
        const res = await fetch('/api/bootstrap', {
          headers: authHeaders(authToken),
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as { mobileNotifications?: MobileNotificationItem[] };
        if (Array.isArray(data.mobileNotifications)) {
          setMobileNotifications((prev) => {
            const merged = new Map(prev.map((item) => [item.id, item]));
            for (const item of data.mobileNotifications || []) merged.set(item.id, item);
            return Array.from(merged.values()).slice(0, 80);
          });
        }
      } catch {
        // Polling fallback remains quiet until the next interval.
      }
    };

    const startFallback = () => {
      if (cancelled || usingFallback) return;
      usingFallback = true;
      controller?.abort();
      void pollNotificationsFallback();
      fallbackTimer = window.setInterval(() => {
        void pollNotificationsFallback();
      }, 30_000);
    };

    const connectStream = async () => {
      if (cancelled || usingFallback) return;
      controller = new AbortController();
      try {
        const res = await fetch('/api/notifications/stream', {
          headers: {
            ...authHeaders(authToken),
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          throw new Error(`SSE HTTP ${res.status}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const dataLines = frame
              .split('\n')
              .filter((line) => line.startsWith('data:'))
              .map((line) => line.slice(5).trim());
            if (dataLines.length === 0) continue;
            try {
              const rawParsed = safeJsonParse<
                { type?: string; item?: MobileNotificationItem } | MobileNotificationItem | null
              >(dataLines.join('\n'), null);
              if (!rawParsed || typeof rawParsed !== 'object') continue;
              const incoming: MobileNotificationItem | null =
                'type' in rawParsed && rawParsed.type === 'notification' && rawParsed.item
                  ? rawParsed.item
                  : 'id' in rawParsed && 'title' in rawParsed && 'message' in rawParsed
                    ? (rawParsed as MobileNotificationItem)
                    : null;
              if (incoming) {
                setMobileNotifications((prev) => {
                  const deduped = prev.filter((x) => x.id !== incoming.id);
                  return [incoming, ...deduped].slice(0, 80);
                });
                const prefs = pushPrefRef.current;
                if (isNotificationEnabledForPrefs(incoming.eventType, prefs)) {
                  const isUrgent = incoming.priority === 'urgent';
                  setActiveBannerNotification(incoming);
                  if (prefs.sound !== false) {
                    playMobileAlertChime(isUrgent);
                  }
                  if (prefs.vibrate !== false) {
                    triggerMobileVibration(isUrgent);
                  }
                  if (
                    typeof Notification !== 'undefined' &&
                    Notification.permission === 'granted'
                  ) {
                    void showNativePwaNotification(incoming.title, incoming.message, {
                      tag: incoming.id,
                      url: '/',
                      targetView: incoming.targetView || 'home',
                      imageUrl: incoming.imageUrl,
                      urgent: isUrgent,
                      vibrate: prefs.vibrate !== false,
                    });
                  }
                }
              }
            } catch {
              // Ignore keepalive comments or malformed SSE frames
            }
          }
        }
      } catch {
        if (!cancelled) startFallback();
      }
    };

    void connectStream();

    return () => {
      cancelled = true;
      if (fallbackTimer !== null) window.clearInterval(fallbackTimer);
      controller?.abort();
    };
  }, [authToken, isOnline]);

  const unreadMobileNotificationCount = useMemo(() => {
    if (!currentUser) return 0;
    return mobileNotifications.filter((n) => !(n.readBy || []).includes(currentUser.id)).length;
  }, [mobileNotifications, currentUser]);

  // Sync unread count to installed PWA App Icon Badge on mobile home screens
  useEffect(() => {
    syncMobileAppBadge(unreadMobileNotificationCount);
  }, [unreadMobileNotificationCount]);

  // Deep-link directly to target module when user taps an OS phone notification
  useEffect(() => {
    return subscribeSwNotificationClick((targetView) => {
      if (!currentUser) return;
      if (isValidAppView(targetView) && canAccessView(currentUser, targetView)) {
        navigateTo(targetView);
      }
    });
  }, [currentUser]);

  const handleMarkAllNotificationsRead = useCallback(async () => {
    if (!currentUser) return;
    setMobileNotifications((prev) =>
      prev.map((item) => {
        const currentReadBy = item.readBy || [];
        return currentReadBy.includes(currentUser.id)
          ? item
          : { ...item, readBy: [...currentReadBy, currentUser.id] };
      })
    );
    if (!authToken || authToken === 'offline-verified') return;
    await fetch('/api/notifications/read', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ all: true }),
    }).catch(() => {});
  }, [authToken, currentUser]);

  const handleClearMobileNotifications = useCallback(async () => {
    if (!authToken || authToken === 'offline-verified') {
      setMobileNotifications([]);
      return;
    }
    const res = await fetch('/api/notifications/clear', {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    if (res.ok) {
      setMobileNotifications([]);
      setActiveBannerNotification(null);
    }
  }, [authToken]);

  const handleSendTestMobileAlert = useCallback(
    async (payload?: { title?: string; message?: string; imageUrl?: string }) => {
      if (!authToken || authToken === 'offline-verified') {
        const localItem: MobileNotificationItem = {
          id: `NOTI-LOCAL-${Date.now()}`,
          timestamp: new Date().toISOString(),
          eventType: 'test',
          title: payload?.title || 'ทดสอบแถบแจ้งเตือนบนมือถือ (ออฟไลน์)',
          message:
            payload?.message || 'แสดงผลแถบหน้าต่างข้อความและรูปภาพบนหน้าจอมือถือทันที (ยกเลิก LINE แล้ว)',
          imageUrl: payload?.imageUrl || branding.logoUrl || '/pwa-512x512.png',
          targetView: 'home',
          priority: 'normal',
          readBy: [],
        };
        setMobileNotifications((prev) => [localItem, ...prev].slice(0, 80));
        setActiveBannerNotification(localItem);
        return;
      }
      const res = await fetch('/api/notifications/test', {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify(payload || {}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        item?: MobileNotificationItem;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'ส่งทดสอบแจ้งเตือนไม่สำเร็จ');
      }
      if (data.item) {
        setMobileNotifications((prev) => {
          const deduped = prev.filter((x) => x.id !== data.item!.id);
          return [data.item!, ...deduped].slice(0, 80);
        });
        setActiveBannerNotification(data.item);
      }
    },
    [authToken, branding.logoUrl]
  );

  const handleSelectMobileNotification = useCallback(
    (item: MobileNotificationItem) => {
      if (currentUser && !(item.readBy || []).includes(currentUser.id)) {
        setMobileNotifications((prev) =>
          prev.map((n) =>
            n.id === item.id ? { ...n, readBy: [...(n.readBy || []), currentUser.id] } : n
          )
        );
        if (authToken && authToken !== 'offline-verified') {
          void fetch('/api/notifications/read', {
            method: 'POST',
            headers: authHeaders(authToken),
            body: JSON.stringify({ id: item.id }),
          }).catch(() => {});
        }
      }
      setNotificationDrawerOpen(false);
      const matchedTicket = resolveNotificationRelatedTicket(item, repairs);
      const referencedTicketCode = (item.workOrderCode || item.ticketId || '').trim();
      if (referencedTicketCode && !matchedTicket) {
        reportActionError(
          new Error(
            `ไม่พบข้อมูลใบงาน ${referencedTicketCode} ในระบบ (อาจถูกลบหรือยังไม่ได้ดึงข้อมูลล่าสุดจาก Google Sheets)`
          ),
          { actionName: 'เปิดใบงานจากแจ้งเตือน' }
        );
        return;
      }
      const target: AppView = item.targetView || (matchedTicket ? 'staff' : 'home');
      if (currentUser && canAccessView(currentUser, target)) {
        if (target === 'portal' && matchedTicket) {
          setSelectedHistoryTicket(matchedTicket);
        }
        navigateTo(target);
      } else if (matchedTicket && currentUser && canAccessView(currentUser, 'portal')) {
        setSelectedHistoryTicket(matchedTicket);
        navigateTo('portal');
      } else if (currentUser && canAccessView(currentUser, 'home')) {
        navigateTo('home');
      }
    },
    [authToken, currentUser, repairs]
  );

  // Server automatically syncs all saves to Google Apps Script Web App URL in the background
  const maybeAutoBackup = (
    _nextRepairs?: RepairTicket[],
    _nextProducts?: StockProduct[],
    _nextTransactions?: StockTransaction[],
    _nextEmployees?: Employee[],
    _nextQuotations?: Quotation[]
  ) => {
    // Handled reliably server-side via scheduleGasAutoSync() on every mutation
  };

  const handleSubmitRepair = async (
    input: RepairFormSubmitPayload
  ): Promise<{ mode: 'SERVER_SYNCED' | 'LOCAL_DEVICE_ONLY'; syncLabel: string }> => {
    const actorUser = currentUserRef.current || currentUser;
    const adapter = createCoreDataAdapter({ authToken: authToken || '' });
    const result = await adapter.submitRepairTicket(input, {
      id: actorUser?.id || 'STAFF',
      name: actorUser?.name || input.name || 'เจ้าหน้าที่',
      role: actorUser?.orgRole || actorUser?.accessRole || 'Staff',
    });

    if (result.forceLogout) {
      handleLogout(result.forceLogoutReason);
      throw new Error(result.forceLogoutReason || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
    }

    const nextRepairs = [result.ticket, ...repairs];
    setRepairs(nextRepairs);
    await cacheRepairsOffline(nextRepairs);

    const compactAlertItem = buildRepairSubmitNotification(result.ticket);
    setActiveBannerNotification(compactAlertItem);
    setMobileNotifications((prev) => [compactAlertItem, ...prev].slice(0, 120));

    if (result.mode === 'LOCAL_DEVICE_ONLY') {
      await enqueueOfflineSync({
        id: result.ticket.id,
        kind: 'create_repair',
        label: `แจ้งซ่อมใหม่: ${input.department} (${input.issueGroup})`,
        payload: { ...input },
        createdAt: new Date().toISOString(),
      });
      showToast(
        `บันทึกใบแจ้งซ่อม ${result.ticket.id} เรียบร้อย [${result.syncLabel}] — จะซิงก์ขึ้นคลาวด์อัตโนมัติเมื่อเชื่อมต่อได้`
      );
    } else {
      if (result.lineLog) {
        setLineLogs((prev) => [result.lineLog!, ...prev]);
      }
      maybeAutoBackup(nextRepairs, products, transactions, employees, quotations);
      showToast(`ส่งใบแจ้งซ่อม ${result.ticket.id} เรียบร้อย [${result.syncLabel}]`);
    }

    return { mode: result.mode, syncLabel: result.syncLabel };
  };

  const handleUpdateJob = async (
    id: string,
    updates: RepairJobUpdatePayload
  ) => {
    if (!isOnline || !authToken || authToken === 'offline-verified') {
      const nowStr = formatThaiDateTime();
      const nextRepairs = repairs.map((r) => {
        if (r.id !== id) return r;
        return {
          ...r,
          ...updates,
          completedAt: updates.status === 'ดำเนินการเสร็จสิ้น' ? r.completedAt || nowStr : '',
          syncState: 'pending' as const,
          updatedAt: new Date().toISOString(),
          history: [
            ...r.history,
            {
              id: `H-${Date.now()}`,
              timestamp: nowStr,
              status: updates.status,
              technician: updates.technician,
              note: updates.note || `อัปเดตสถานะเป็น ${updates.status} (ออฟไลน์)`,
              actor: updates.technician || 'เจ้าหน้าที่ช่าง',
            },
          ],
        };
      });
      setRepairs(nextRepairs);
      await cacheRepairsOffline(nextRepairs);
      await enqueueOfflineSync({
        id: `upd-${id}-${Date.now()}`,
        kind: 'update_repair',
        label: `อัปเดตงาน ${id} → ${updates.status}`,
        payload: { ticketId: id, ...updates },
        createdAt: new Date().toISOString(),
      });
      showToast(`บันทึกการอัปเดตงาน ${id} ในคิวออฟไลน์แล้ว (รอซิงก์เมื่อออนไลน์)`);
      return;
    }

    try {
      const res = await fetch(`/api/repairs/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: authHeaders(authToken),
        body: JSON.stringify(updates),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string; forceLogout?: boolean };
        if (err.forceLogout) handleLogout(err.error);
        throw new Error(err.error || 'อัปเดตสถานะงานไม่สำเร็จ');
      }
      const data = (await res.json()) as {
        ticket: RepairTicket;
        lineLog?: LineNotificationLog | null;
      };
      const mergedTicket: RepairTicket = {
        ...data.ticket,
        ...(updates.workflowStage ? { workflowStage: updates.workflowStage } : {}),
        ...(updates.subStatus !== undefined ? { subStatus: updates.subStatus } : {}),
        ...(updates.building !== undefined ? { building: updates.building } : {}),
        ...(updates.floor !== undefined ? { floor: updates.floor } : {}),
        ...(updates.locationDetail !== undefined ? { locationDetail: updates.locationDetail } : {}),
        ...(updates.rootCause !== undefined ? { rootCause: updates.rootCause } : {}),
        ...(updates.resolutionSummary !== undefined
          ? { resolutionSummary: updates.resolutionSummary }
          : {}),
        ...(updates.startedAt ? { startedAt: updates.startedAt } : {}),
        ...(updates.closedAt !== undefined ? { closedAt: updates.closedAt } : {}),
        ...(updates.workOrderCode !== undefined ? { workOrderCode: updates.workOrderCode } : {}),
        ...(updates.riskLevel !== undefined ? { riskLevel: updates.riskLevel } : {}),
        ...(updates.lotoWpRef !== undefined ? { lotoWpRef: updates.lotoWpRef } : {}),
        ...(updates.lotoPadlockCode !== undefined
          ? { lotoPadlockCode: updates.lotoPadlockCode }
          : {}),
        ...(updates.lotoLockStatus !== undefined ? { lotoLockStatus: updates.lotoLockStatus } : {}),
        ...(updates.lotoRecord ? { lotoRecord: updates.lotoRecord } : {}),
      };
      const nextRepairs = repairs.map((r) => (r.id === id ? mergedTicket : r));
      setRepairs(nextRepairs);
      if (selectedHistoryTicket?.id === id) {
        setSelectedHistoryTicket(mergedTicket);
      }
      await cacheRepairsOffline(nextRepairs);
      if (data.lineLog) {
        setLineLogs((prev) => [data.lineLog!, ...prev]);
      }
      maybeAutoBackup(nextRepairs, products, transactions, employees, quotations);
    } catch (err) {
      if (err instanceof TypeError || !navigator.onLine) {
        const nowStr = formatThaiDateTime();
        const nextRepairs = repairs.map((r) =>
          r.id !== id
            ? r
            : {
                ...r,
                ...updates,
                completedAt: updates.status === 'ดำเนินการเสร็จสิ้น' ? r.completedAt || nowStr : '',
                syncState: 'pending' as const,
                updatedAt: new Date().toISOString(),
              }
        );
        setRepairs(nextRepairs);
        await cacheRepairsOffline(nextRepairs);
        await enqueueOfflineSync({
          id: `upd-${id}-${Date.now()}`,
          kind: 'update_repair',
          label: `อัปเดตงาน ${id} → ${updates.status}`,
          payload: { ticketId: id, ...updates },
          createdAt: new Date().toISOString(),
        });
        showToast(`สัญญาณขาดหาย — บันทึกอัปเดตงาน ${id} ลงคิวออฟไลน์แล้ว`);
        return;
      }
      throw err;
    }
  };

  const handleDeleteJob = async (id: string) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อลบใบแจ้งซ่อม');
    }
    const res = await fetch(`/api/repairs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ลบใบแจ้งซ่อมไม่สำเร็จ');
    }
    const nextRepairs = repairs.filter((r) => r.id !== id);
    setRepairs(nextRepairs);
    if (selectedHistoryTicket?.id === id) {
      setSelectedHistoryTicket(null);
    }
    await cacheRepairsOffline(nextRepairs);
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    showToast(`ลบใบแจ้งซ่อม ${id} และซิงก์ Google Sheets เรียบร้อยแล้ว`);
  };

  const handleStockTransaction = async (txInput: StockTransactionSubmitPayload) => {
    const queueStockOffline = async () => {
      const targetProd = products.find((p) => p.sku === txInput.sku);
      if (!targetProd) {
        throw new Error('ไม่พบรหัสอะไหล่นี้ในแคชออฟไลน์');
      }
      const isDeduct =
        txInput.type === 'OUT' || (txInput.type === 'ADJUST' && txInput.adjustDirection === 'SUB');
      if (isDeduct && txInput.qty > targetProd.qty) {
        throw new Error(
          `เบิกไม่ได้ ยอดคงเหลือ (${targetProd.qty} ${targetProd.unit}) ไม่พอสำหรับ (${txInput.qty})`
        );
      }
      const signedQty = isDeduct ? -txInput.qty : txInput.qty;
      const newQty = targetProd.qty + signedQty;
      const clientRequestId =
        txInput.clientRequestId || `OFF-STK-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const nowStr = formatThaiDateTime();
      const offlineTx: StockTransaction = {
        id: `OFF-TX-${Date.now().toString().slice(-5)}`,
        timestamp: nowStr,
        type: txInput.type,
        sku: targetProd.sku,
        productName: targetProd.name,
        unit: targetProd.unit || 'ชิ้น',
        branch: targetProd.branch,
        qty: txInput.qty,
        signedQty,
        qtyBefore: targetProd.qty,
        newQty,
        user: txInput.user || currentUser?.name || 'เจ้าหน้าที่',
        refType: txInput.refType || 'MANUAL',
        ref: txInput.ref || 'OFFLINE',
        status: 'ACTIVE',
        note: txInput.note,
        clientRequestId,
        syncState: 'pending',
      };
      const nextProducts = products.map((p) =>
        p.sku === targetProd.sku
          ? {
              ...p,
              qty: newQty,
              stockStatus: (newQty <= 0 ? 'OUT_OF_STOCK' : newQty <= p.min ? 'LOW_STOCK' : 'NORMAL') as StockProduct['stockStatus'],
            }
          : p
      );
      const nextTxs = [offlineTx, ...transactions];
      setProducts(nextProducts);
      setTransactions(nextTxs);
      await cacheStockOffline(nextProducts, nextTxs);
      await enqueueOfflineSync({
        id: clientRequestId,
        kind: 'stock_tx',
        label: `${txInput.type === 'OUT' ? 'เบิกอะไหล่' : txInput.type === 'IN' ? 'รับเข้าอะไหล่' : 'ปรับสต็อก'} ${targetProd.name} (${signedQty > 0 ? `+${signedQty}` : signedQty})`,
        payload: { ...txInput, clientRequestId },
        createdAt: new Date().toISOString(),
      });
      showToast(`บันทึก${txInput.type === 'OUT' ? 'เบิกอะไหล่' : 'รายการสต็อก'} ${targetProd.sku} ลงคิวออฟไลน์แล้ว`);
      return { duplicatePrevented: false, alertSuppressed: false };
    };

    if (!isOnline || !authToken || authToken === 'offline-verified') {
      return await queueStockOffline();
    }

    try {
      const res = await fetch('/api/stock/transaction', {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify(txInput),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string; forceLogout?: boolean };
        if (err.forceLogout) handleLogout(err.error);
        throw new Error(err.error || 'ทำรายการสต็อกไม่สำเร็จ');
      }
      const data = (await res.json()) as {
        product?: StockProduct;
        transaction?: StockTransaction;
        products?: StockProduct[];
        transactions?: StockTransaction[];
        duplicatePrevented?: boolean;
        alertSuppressed?: boolean;
        lineLog?: LineNotificationLog | null;
      };
      const nextProducts = Array.isArray(data.products)
        ? data.products
        : data.product
          ? products.map((p) => (p.sku === data.product!.sku ? data.product! : p))
          : products;
      const nextTxs = Array.isArray(data.transactions)
        ? data.transactions
        : data.transaction && !transactions.some((t) => t.id === data.transaction!.id)
          ? [data.transaction, ...transactions]
          : transactions;
      setProducts(nextProducts);
      setTransactions(nextTxs);
      await cacheStockOffline(nextProducts, nextTxs);
      if (data.lineLog) {
        setLineLogs((prev) => [data.lineLog!, ...prev]);
      }
      maybeAutoBackup(repairs, nextProducts, nextTxs, employees, quotations);
      return {
        duplicatePrevented: data.duplicatePrevented,
        alertSuppressed: data.alertSuppressed,
      };
    } catch (err) {
      if (err instanceof TypeError || !navigator.onLine) {
        return await queueStockOffline();
      }
      throw err;
    }
  };

  const handleSaveStockProduct = async (
    product: StockProduct,
    originalSku?: string,
    adjustReason?: string,
    idempotencyKey?: string
  ): Promise<{ mode: 'BACKEND' | 'LOCAL_FALLBACK'; deduplicated: boolean }> => {
    const adapter = createCoreDataAdapter({ authToken: authToken || '' });
    const actor = {
      id: currentUser?.id || 'ADMIN',
      name: loggedInDisplayName || currentUser?.name || 'Admin',
      role: currentUser?.accessRole || 'Admin',
    };

    try {
      const result = await adapter.upsertStockProduct(
        {
          product,
          existingProducts: products,
          existingTransactions: transactions,
          originalSku,
          adjustReason,
          idempotencyKey,
        },
        actor
      );
      setProducts(result.products);
      setTransactions(result.transactions);
      if (result.lineLog) {
        setLineLogs((prev) => [result.lineLog!, ...prev]);
      }
      await cacheStockOffline(result.products, result.transactions);
      maybeAutoBackup(repairs, result.products, result.transactions, employees, quotations);
      return { mode: result.mode, deduplicated: result.deduplicated };
    } catch (err) {
      const apiErr = err as Error & { forceLogout?: boolean };
      if (apiErr?.forceLogout) {
        handleLogout(apiErr.message);
      }
      throw err;
    }
  };

  const handleDeleteStockProduct = async (sku: string) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อลบอะไหล่');
    }
    const res = await fetch(`/api/stock/products/${encodeURIComponent(sku)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      products?: StockProduct[];
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.products) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ลบรายการอะไหล่ไม่สำเร็จ');
    }
    setProducts(data.products);
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    await cacheStockOffline(data.products, transactions);
    maybeAutoBackup(repairs, data.products, transactions, employees, quotations);
  };

  const handleVoidStockTransaction = async (txId: string, reason: string) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อยกเลิกรายการสต็อก');
    }
    const res = await fetch(`/api/stock/transactions/${encodeURIComponent(txId)}/void`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ reason }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      products?: StockProduct[];
      transactions?: StockTransaction[];
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.products || !data.transactions) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ยกเลิกรายการ (VOID) ไม่สำเร็จ');
    }
    setProducts(data.products);
    setTransactions(data.transactions);
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    await cacheStockOffline(data.products, data.transactions);
  };

  const handleEditStockTransaction = async (
    txId: string,
    patch: { ref?: string; refType?: StockRefType; note?: string; editReason: string }
  ) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อแก้ไขประวัติสต็อก');
    }
    const res = await fetch(`/api/stock/transactions/${encodeURIComponent(txId)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as {
      transactions?: StockTransaction[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.transactions) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'แก้ไขรายการประวัติสต็อกไม่สำเร็จ');
    }
    setTransactions(data.transactions);
    await cacheStockOffline(products, data.transactions);
  };

  const handleSendStockDigest = async () => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อส่งแจ้งเตือนสรุปสต็อกต่ำ');
    }
    const res = await fetch('/api/line/stock-digest', {
      method: 'POST',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      outCount?: number;
      lowCount?: number;
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ส่งแจ้งเตือนสรุปสต็อกต่ำไม่สำเร็จ');
    }
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    return {
      outCount: data.outCount ?? 0,
      lowCount: data.lowCount ?? 0,
    };
  };

  const handleSaveGasUrl = async (gasWebAppUrl: string) => {
    const trimmed = (gasWebAppUrl || '').trim();
    saveEffectiveGasUrl(trimmed);
    if (!authToken || authToken === 'offline-verified') {
      setBackupConfig((prev) => ({ ...prev, gasWebAppUrl: trimmed || null }));
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        reportOfflineLocalSaved(
          'บันทึก Apps Script URL',
          'บันทึก URL ไว้ในเครื่องแล้ว — รอซิงก์กับเซิร์ฟเวอร์เมื่อมีสัญญาณ'
        );
        return;
      }
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อตั้งค่า Google Apps Script');
    }
    const res = await safeFetchJson<{
      backupConfig?: CloudBackupConfig;
      error?: string;
      forceLogout?: boolean;
    }>('/api/gas/config', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ gasWebAppUrl: trimmed }),
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
    });
    if (!res.ok || !res.data?.backupConfig) {
      if (res.data?.forceLogout) handleLogout(res.data.error);
      reportActionError(new Error(res.error || 'บันทึก Web App URL ไม่สำเร็จ'), {
        actionName: 'บันทึก Apps Script URL',
        httpStatus: res.status,
        contentType: res.contentType,
        savedLocally: Boolean(trimmed),
      });
      throw new Error(res.error || 'บันทึก Web App URL ไม่สำเร็จ');
    }
    setBackupConfig(res.data.backupConfig);
    try {
      const lineRes = await safeFetchJson<{
        configured?: boolean;
        deliveryMode?: LineDeliveryMode;
      }>('/api/line/status', {
        headers: authHeaders(authToken),
        timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      });
      if (lineRes.ok && lineRes.data) {
        setLineConfigured(Boolean(lineRes.data.configured));
        if (lineRes.data.deliveryMode) setLineDeliveryMode(lineRes.data.deliveryMode);
      }
    } catch {
      // Ignore transient refresh failure
    }
  };

  const handleTestGasConnection = async (gasWebAppUrl?: string) => {
    const effectiveUrl = (gasWebAppUrl || backupConfig.gasWebAppUrl || getEffectiveGasUrl()).trim();
    if (!isConfiguredGasWebAppUrl(effectiveUrl)) {
      const msg = 'ยังไม่ได้ตั้งค่า Apps Script URL';
      reportActionError(new Error(msg), { actionName: 'ทดสอบเชื่อมต่อ Apps Script' });
      throw new Error(msg);
    }
    if (!authToken || authToken === 'offline-verified') {
      const msg = 'กรุณาเชื่อมต่อออนไลน์เพื่อทดสอบการเชื่อมต่อ';
      reportActionError(new Error(msg), {
        actionName: 'ทดสอบเชื่อมต่อ Apps Script',
        isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : true,
      });
      throw new Error(msg);
    }
    setIsSyncing(true);
    try {
      const res = await safeFetchJson<{
        ok?: boolean;
        suspended?: boolean;
        spreadsheetName?: string;
        latencyMs?: number;
        tabs?: string[];
        backupConfig?: CloudBackupConfig;
        branding?: CompanyBranding;
        error?: string;
        forceLogout?: boolean;
      }>('/api/gas/test', {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify({ gasWebAppUrl: effectiveUrl }),
        timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      });
      const data = res.data || {};
      if (res.status === 503 && data.suspended) {
        setSystemSuspended({
          message: data.error || 'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์',
        });
        setAuthToken(null);
        throw new Error(data.error || 'ระบบถูกระงับการใช้งานชั่วคราว');
      }
      if (!res.ok || !data.ok) {
        if (data.forceLogout) handleLogout(data.error);
        const errMsg = res.error || data.error || 'ทดสอบเชื่อมต่อ Google Apps Script ไม่สำเร็จ';
        reportActionError(new Error(errMsg), {
          actionName: 'ทดสอบเชื่อมต่อ Apps Script',
          httpStatus: res.status,
          contentType: res.contentType,
        });
        throw new Error(errMsg);
      }
      if (data.backupConfig) {
        setBackupConfig(data.backupConfig);
      }
      if (data.branding) {
        setBranding(data.branding);
      }
      return {
        spreadsheetName: data.spreadsheetName || 'ระบบงานช่าง',
        latencyMs: data.latencyMs || 0,
        tabs: data.tabs || [],
      };
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePullFromGas = async () => {
    const effectiveUrl = (backupConfig.gasWebAppUrl || getEffectiveGasUrl()).trim();
    if (!isConfiguredGasWebAppUrl(effectiveUrl)) {
      const msg = 'ยังไม่ได้ตั้งค่า Apps Script URL';
      reportActionError(new Error(msg), { actionName: 'ดึงข้อมูลจาก Google Sheets (Pull)' });
      throw new Error(msg);
    }
    if (!authToken || authToken === 'offline-verified') {
      const msg = 'กรุณาเชื่อมต่อออนไลน์เพื่อดึงข้อมูลจาก Google Apps Script';
      reportActionError(new Error(msg), {
        actionName: 'ดึงข้อมูลจาก Google Sheets (Pull)',
        isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : true,
      });
      throw new Error(msg);
    }
    setIsSyncing(true);
    try {
      const res = await safeFetchJson<{
        ok?: boolean;
        suspended?: boolean;
        counts?: { repairs: number; products: number; transactions: number; quotations: number };
        repairs?: RepairTicket[];
        products?: StockProduct[];
        transactions?: StockTransaction[];
        employees?: Employee[];
        attendanceLogs?: AttendanceLog[];
        workShifts?: WorkShift[];
        departments?: DepartmentConfig[];
        attendanceArchiveStats?: AttendanceArchiveStats;
        quotations?: Quotation[];
        pmSchedules?: PMSchedule[];
        assets?: AssetRecord[];
        utilityMeters?: UtilityMeter[];
        utilityReadings?: UtilityMeterReading[];
        contracts?: MAContract[];
        warehouses?: WarehouseLocation[];
        purchaseRequests?: PurchaseRequest[];
        backupConfig?: CloudBackupConfig;
        branding?: CompanyBranding;
        error?: string;
        forceLogout?: boolean;
      }>('/api/gas/pull', {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify({ gasWebAppUrl: effectiveUrl }),
        timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      });
      const data = res.data || {};
      if (res.status === 503 && data.suspended) {
        setSystemSuspended({
          message: data.error || 'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์',
        });
        setAuthToken(null);
        throw new Error(data.error || 'ระบบถูกระงับการใช้งานชั่วคราว');
      }
      if (!res.ok || !data.ok) {
        if (data.forceLogout) handleLogout(data.error);
        const errMsg = res.error || data.error || 'ดึงข้อมูลจาก Google Apps Script ไม่สำเร็จ';
        reportActionError(new Error(errMsg), {
          actionName: 'ดึงข้อมูลจาก Google Sheets (Pull)',
          httpStatus: res.status,
          contentType: res.contentType,
        });
        throw new Error(errMsg);
      }
      if (data.branding) {
        setBranding(data.branding);
      }
      if (data.repairs) {
        setRepairs(data.repairs);
        await cacheRepairsOffline(data.repairs);
      }
      if (data.products && data.transactions) {
        setProducts(data.products);
        setTransactions(data.transactions);
        await cacheStockOffline(data.products, data.transactions);
      }
      if (data.employees) {
        setEmployees(data.employees);
        await cacheEmployeesOffline(data.employees, activeEmployeeId);
      }
      if (Array.isArray(data.attendanceLogs)) {
        setAttendanceLogs(data.attendanceLogs);
      }
      if (Array.isArray(data.workShifts) && data.workShifts.length > 0) {
        setWorkShifts(data.workShifts);
      }
      if (Array.isArray(data.departments) && data.departments.length > 0) {
        setDepartments(data.departments);
      }
      if (data.attendanceArchiveStats) {
        setAttendanceArchiveStats(data.attendanceArchiveStats);
      }
      if (data.quotations) {
        setQuotations(data.quotations);
        await cacheQuotationsOffline(data.quotations);
      }
      if (Array.isArray(data.pmSchedules)) {
        setPmSchedules(data.pmSchedules);
        await cachePmSchedulesOffline(data.pmSchedules);
      }
      if (Array.isArray(data.assets)) setAssets(data.assets);
      if (Array.isArray(data.utilityMeters)) setUtilityMeters(data.utilityMeters);
      if (Array.isArray(data.utilityReadings)) setUtilityReadings(data.utilityReadings);
      if (Array.isArray(data.contracts)) setContracts(data.contracts);
      if (Array.isArray(data.warehouses) && data.warehouses.length > 0) setWarehouses(data.warehouses);
      if (Array.isArray(data.purchaseRequests)) setPurchaseRequests(data.purchaseRequests);
      if (data.backupConfig) {
        setBackupConfig(data.backupConfig);
      }
      try {
        safeStorageSet('galaxy_cloud_hydrated_v1', new Date().toISOString());
      } catch {
        // Ignore storage restrictions in Incognito
      }
      markHydratedFromCloud(true);
      const counts = data.counts || { repairs: 0, products: 0, transactions: 0, quotations: 0 };
      showToast(
        `ดึงข้อมูลผ่าน Apps Script สำเร็จ (งานซ่อม ${counts.repairs} · อะไหล่ ${counts.products} · ใบเสนอราคา ${counts.quotations})`
      );
      return counts;
    } finally {
      setIsSyncing(false);
    }
  };

  // Auto-Bootstrap Sync: When app opens with a valid GAS URL and 0 employees (e.g. after Clear Site Data / Incognito),
  // automatically pull latest employees from Google Sheets once (18s timeout, release loading in finally, real ActionStatusToast on failure).
  useEffect(() => {
    if (autoBootstrapEmployeesRanRef.current) return;
    if (!authToken) return;
    if (employees.length > 0) return;

    const effectiveUrl = (backupConfig.gasWebAppUrl || getEffectiveGasUrl()).trim();
    if (!isConfiguredGasWebAppUrl(effectiveUrl)) return;

    autoBootstrapEmployeesRanRef.current = true;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      reportActionError(new Error('ไม่มีสัญญาณอินเทอร์เน็ต ไม่สามารถดึงรายชื่อพนักงานอัตโนมัติได้'), {
        actionName: 'ดึงรายชื่อพนักงานอัตโนมัติ (Auto-Bootstrap)',
        isOffline: true,
      });
      return;
    }

    let cancelled = false;
    setIsSyncing(true);
    void (async () => {
      try {
        const res = await safeFetchJson<{
          ok?: boolean;
          employees?: Employee[];
          departments?: DepartmentConfig[];
          workShifts?: WorkShift[];
          repairs?: RepairTicket[];
          backupConfig?: CloudBackupConfig;
          error?: string;
        }>('/api/gas/pull', {
          method: 'POST',
          headers: authHeaders(authToken),
          body: JSON.stringify({ gasWebAppUrl: effectiveUrl, reason: 'auto_bootstrap_employees' }),
          timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
        });
        if (cancelled) return;
        if (!res.ok || !res.data?.ok) {
          reportActionError(
            new Error(res.error || res.data?.error || 'ดึงรายชื่อพนักงานอัตโนมัติจาก Google Sheets ไม่สำเร็จ'),
            {
              actionName: 'ดึงรายชื่อพนักงานอัตโนมัติ (Auto-Bootstrap)',
              httpStatus: res.status,
              contentType: res.contentType,
            }
          );
          return;
        }
        if (Array.isArray(res.data.employees) && res.data.employees.length > 0) {
          setEmployees(res.data.employees);
          await cacheEmployeesOffline(res.data.employees, activeEmployeeId);
        }
        if (Array.isArray(res.data.departments) && res.data.departments.length > 0) {
          setDepartments(res.data.departments);
        }
        if (Array.isArray(res.data.workShifts) && res.data.workShifts.length > 0) {
          setWorkShifts(res.data.workShifts);
        }
        if (Array.isArray(res.data.repairs) && res.data.repairs.length > 0 && repairs.length === 0) {
          setRepairs(res.data.repairs);
          await cacheRepairsOffline(res.data.repairs);
        }
        if (res.data.backupConfig) {
          setBackupConfig(res.data.backupConfig);
        }
        markHydratedFromCloud(true);
        const empCount = res.data.employees?.length || 0;
        if (empCount > 0) {
          reportActionStatus({
            actionName: 'ดึงรายชื่อพนักงานอัตโนมัติ (Auto-Bootstrap)',
            category: 'SUCCESS',
            tone: 'success',
            headline: `ซิงก์รายชื่อพนักงานจาก Google Sheets อัตโนมัติแล้ว ${(Number(empCount) || 0).toLocaleString('th-TH')} คน`,
          });
        }
      } catch (err) {
        if (!cancelled) {
          reportActionError(err, {
            actionName: 'ดึงรายชื่อพนักงานอัตโนมัติ (Auto-Bootstrap)',
          });
        }
      } finally {
        if (!cancelled) {
          setIsSyncing(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authToken, employees.length, backupConfig.gasWebAppUrl]);

  const handleCleanupUnusedTabs = async () => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อตรวจสอบแท็บ Google Sheet');
    }
    const res = await fetch('/api/gas/cleanup-tabs', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      deletedTabs?: string[];
      skippedNonEmptyTabs?: string[];
      keptTabs?: string[];
      unusedTabsDetected?: string[];
      needsCodeGsUpdate?: boolean;
      message?: string;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ตรวจสอบ/ลบแท็บว่างบน Google Sheet ไม่สำเร็จ');
    }
    return {
      deletedTabs: data.deletedTabs || [],
      skippedNonEmptyTabs: data.skippedNonEmptyTabs || [],
      keptTabs: data.keptTabs || [],
      unusedTabsDetected: data.unusedTabsDetected || [],
      needsCodeGsUpdate: data.needsCodeGsUpdate,
      message: data.message,
    };
  };

  const handleUpgradeSystemVersion = async (payload: {
    version: string;
    note: string;
  }): Promise<SystemUpgradeResult> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่ออัปเวอร์ชันระบบ');
    }
    const res = await fetch('/api/system/upgrade-version', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as SystemUpgradeResult & {
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'อัปเวอร์ชันระบบไม่สำเร็จ');
    }
    if (Array.isArray(data.versionHistory)) {
      setSystemVersionLogs(data.versionHistory);
    } else if (data.logEntry) {
      setSystemVersionLogs((prev) => [data.logEntry, ...prev]);
    }
    showToast(`อัปเวอร์ชันระบบเป็น ${data.version} เรียบร้อยแล้ว`);
    return data;
  };

  const handleRunLoadTest = async (concurrency: 10 | 25 | 50): Promise<LoadTestResult> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อทดสอบโหลดระบบ');
    }
    const res = await fetch('/api/diagnostics/load-test', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ concurrency }),
    });
    const data = (await res.json().catch(() => ({}))) as LoadTestResult & {
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ทดสอบโหลดระบบไม่สำเร็จ');
    }
    return data;
  };

  const handleRunDataAudit = async (): Promise<DataIntegrityAuditResult> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อตรวจสุขภาพข้อมูลระบบ');
    }
    const res = await fetch('/api/diagnostics/audit', {
      method: 'POST',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as DataIntegrityAuditResult & {
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ตรวจสอบความสมบูรณ์ของข้อมูลไม่สำเร็จ');
    }
    return data;
  };

  const handleRunSmokeTest = async (): Promise<SmokeTestResult> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อรัน E2E Smoke Test');
    }
    const res = await fetch('/api/diagnostics/smoke-test', {
      method: 'POST',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as SmokeTestResult & {
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'รัน E2E Smoke Test ไม่สำเร็จ');
    }
    return data;
  };

  const handleSaveDiagnosticsReport = async (
    note: string
  ): Promise<SaveDiagnosticsReportResult> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึกรายงานตรวจรับระบบ');
    }
    const res = await fetch('/api/diagnostics/save-report', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ note }),
    });
    const data = (await res.json().catch(() => ({}))) as SaveDiagnosticsReportResult & {
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'บันทึกรายงานตรวจรับระบบไม่สำเร็จ');
    }
    if (Array.isArray(data.versionHistory)) {
      setSystemVersionLogs(data.versionHistory);
    } else if (data.logEntry) {
      setSystemVersionLogs((prev) => [data.logEntry, ...prev]);
    }
    showToast(`บันทึกรายงานตรวจรับระบบ (${data.logEntry.version}) ลง System_Version_Log แล้ว`);
    return data;
  };

  const handleSaveBranding = async (nextBranding: CompanyBranding) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึกข้อมูลแบรนด์องค์กร');
    }
    const res = await fetch('/api/branding', {
      method: 'PUT',
      headers: authHeaders(authToken),
      body: JSON.stringify(nextBranding),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      suspended?: boolean;
      branding?: CompanyBranding;
      gasSynced?: boolean;
      gasError?: string;
      error?: string;
      forceLogout?: boolean;
    };
    if (res.status === 503 && data.suspended) {
      setSystemSuspended({
        message: data.error || 'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์',
      });
      setAuthToken(null);
      throw new Error(data.error || 'ระบบถูกระงับการใช้งานชั่วคราว');
    }
    if (!res.ok || !data.ok || !data.branding) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'บันทึกข้อมูลแบรนด์ไม่สำเร็จ');
    }
    setBranding(data.branding);
    showToast(`อัปเดตแบรนด์องค์กรเป็น "${data.branding.companyName}" เรียบร้อยแล้ว`);
    return {
      branding: data.branding,
      gasSynced: data.gasSynced,
      gasError: data.gasError,
    };
  };

  const handleSaveIndustryProfile = async (nextProfile: IndustryProfileConfig) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึก Industry Pack');
    }
    const normalized = normalizeIndustryProfileConfig(nextProfile);
    const res = await fetch('/api/industry-profile', {
      method: 'PUT',
      headers: authHeaders(authToken),
      body: JSON.stringify(normalized),
    });
    const data = (await res.json().catch(() => ({}))) as {
      industryProfile?: IndustryProfileConfig;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.industryProfile) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'บันทึก Industry Pack ไม่สำเร็จ');
    }
    setIndustryProfile(normalizeIndustryProfileConfig(data.industryProfile));
    showToast('บันทึก Industry Profile และเทมเพลตองค์กรเรียบร้อยแล้ว');
  };

  const handleSaveImpactBaseline = async (nextBaseline: ImpactBaselineConfig) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึกเกณฑ์ Baseline ขององค์กร');
    }
    const res = await fetch('/api/analytics/impact-baseline', {
      method: 'PUT',
      headers: authHeaders(authToken),
      body: JSON.stringify(nextBaseline),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      impactBaseline?: ImpactBaselineConfig;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ok || !data.impactBaseline) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'บันทึกค่า Baseline ไม่สำเร็จ');
    }
    setImpactBaseline(data.impactBaseline);
    showToast('บันทึกเกณฑ์มาตรฐาน Baseline ก่อนใช้ระบบเรียบร้อยแล้ว');
    return data.impactBaseline;
  };

  const handleUploadBrandingLogo = async (dataUrl: string) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่ออัปโหลดโลโก้องค์กร');
    }
    const res = await fetch('/api/branding/logo', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ dataUrl }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      logoUrl?: string;
      branding?: CompanyBranding;
      gasSynced?: boolean;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ok || !data.logoUrl || !data.branding) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'อัปโหลดโลโก้ไม่สำเร็จ');
    }
    setBranding(data.branding);
    showToast('อัปโหลดโลโก้องค์กรเรียบร้อยแล้ว');
    return { logoUrl: data.logoUrl, branding: data.branding, gasSynced: data.gasSynced };
  };

  const handleFactoryReset = async (
    mode: 'full' | 'users_only' | 'new_client',
    confirmPhrase: string,
    options?: { initialPin?: string; ownerKey?: string }
  ): Promise<SystemFactoryResetResult> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อรีเซ็ตระบบเริ่มนับ 1 ใหม่');
    }
    const res = await fetch('/api/system/factory-reset', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({
        mode,
        confirmPhrase,
        initialPin: options?.initialPin,
        ownerKey: options?.ownerKey,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as SystemFactoryResetResult & {
      suspended?: boolean;
      error?: string;
      forceLogout?: boolean;
    };
    if (res.status === 503 && data.suspended) {
      setSystemSuspended({
        message: data.error || 'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์',
      });
      setAuthToken(null);
      throw new Error(data.error || 'ระบบถูกระงับการใช้งานชั่วคราว');
    }
    if (!res.ok || !data.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'รีเซ็ตเริ่มนับ 1 ใหม่ไม่สำเร็จ');
    }

    if (mode === 'full' || mode === 'new_client') {
      await clearAllOfflineCache();
      setRepairs([]);
      setProducts([]);
      setTransactions([]);
      setPmSchedules([]);
      setAssets([]);
      setContracts([]);
      setQuotations([]);
      setInvoices([]);
      setPayments([]);
      setExpenses([]);
      setProfitReport(null);
      setAttendanceLogs([]);
      setActiveAttendanceLog(null);
      setLineLogs([]);
      setPendingOfflineCount(0);
      setSelectedHistoryTicket(null);
      setBackupConfig((prev) => ({
        ...prev,
        lastBackupCount: 0,
        lastBackupAt: data.gasOk ? new Date().toISOString() : prev.lastBackupAt,
      }));
    }

    if (data.token) {
      setAuthToken(data.token);
    }
    if (data.adminUser) {
      setCurrentUser(data.adminUser);
    }
    if (Array.isArray(data.users)) {
      setAppUsers(data.users);
    }
    if (Array.isArray(data.employees)) {
      setEmployees(data.employees);
      void cacheEmployeesOffline(data.employees, data.activeEmployeeId || 'EMP-ADMIN');
    }
    if (data.activeEmployeeId) {
      setActiveEmployeeId(data.activeEmployeeId);
    }
    if (Array.isArray(data.versionHistory)) {
      setSystemVersionLogs(data.versionHistory);
    }

    showToast(
      mode === 'new_client'
        ? 'รีเซ็ตส่งมอบลูกค้าใหม่สำเร็จ (รหัส 4 ตัวเป็น 2569 · เหลือ Admin PIN 9999 · Owner_Billing = ACTIVE)'
        : mode === 'full'
          ? 'รีเซ็ตเริ่มนับ 1 ใหม่เรียบร้อยแล้ว (เหลือเฉพาะ Admin USR-ADMIN · PIN 9999)'
          : 'รีเซ็ตผู้ใช้งานเหลือ Admin (USR-ADMIN · PIN 9999) คนเดียวเรียบร้อยแล้ว'
    );
    return data;
  };

  const handleSaveAttendancePolicy = async (policy: AttendancePolicy) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึกกติกาเวลาเข้างาน');
    }
    const res = await fetch('/api/attendance/policy', {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(policy),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      policy?: AttendancePolicy;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.policy) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'บันทึกกติกาเวลาเข้างานไม่สำเร็จ');
    }
    setAttendancePolicy(data.policy);
    showToast(
      `อัปเดตกติกาเข้างาน: เริ่ม ${data.policy.shiftStart} น. (ผ่อนผัน ${data.policy.graceMinutes} นาที)`
    );
  };

  const checkBackupOverwriteSafety = (): { allowed: boolean; message?: string } => {
    if (!hasHydratedFromCloudRef.current) {
      return {
        allowed: false,
        message:
          'บล็อกการส่งข้อมูลสำรอง: ระบบยังดึงข้อมูลจริงจาก Google Sheets ไม่เสร็จสมบูรณ์ กรุณากด "ดึงข้อมูลจากชีต (Pull)" ก่อนเพื่อป้องกันการเขียนทับข้อมูลจริง',
      };
    }
    const onlyDefaultAdmin =
      employees.length <= 1 &&
      (employees.length === 0 ||
        employees.every(
          (e) =>
            e.id === 'EMP-ADMIN' ||
            e.userId === 'USR-ADMIN' ||
            e.name.trim().toLowerCase() === 'admin'
        ));
    if (employees.length <= 1 || onlyDefaultAdmin || repairs.length === 0) {
      return {
        allowed: false,
        message:
          'BLOCKED_EMPTY_OVERWRITE: บล็อกการส่งข้อมูลสำรองทันทีเพื่อป้องกันการทับข้อมูลจริง (พบพนักงาน ≤ 1 คน หรือข้อมูลใบงานเป็น 0 รายการ) กรุณากด "ดึงข้อมูลจากชีต (Pull)" ก่อน',
      };
    }
    return { allowed: true };
  };

  const handleRequestBackupToSheet = () => {
    if (!backupConfig.gasWebAppUrl) {
      navigateTo('settings');
      showToast('กรุณาวาง Google Apps Script Web App URL ก่อนสำรองข้อมูล', 'error');
      return;
    }
    const safety = checkBackupOverwriteSafety();
    if (!safety.allowed) {
      showToast(
        safety.message || 'BLOCKED_EMPTY_OVERWRITE: ป้องกันการเขียนทับข้อมูลจริงด้วยค่าเริ่มต้น',
        'error'
      );
      return;
    }
    setConfirmBackupOpen(true);
  };

  const handleConfirmBackup = async () => {
    if (!authToken || authToken === 'offline-verified') {
      showToast('กรุณาเชื่อมต่อออนไลน์ก่อนสำรองข้อมูล', 'error');
      setConfirmBackupOpen(false);
      return;
    }
    const safety = checkBackupOverwriteSafety();
    if (!safety.allowed) {
      showToast(
        safety.message || 'BLOCKED_EMPTY_OVERWRITE: ป้องกันการเขียนทับข้อมูลจริงด้วยค่าเริ่มต้น',
        'error'
      );
      setConfirmBackupOpen(false);
      return;
    }
    setIsSyncing(true);
    try {
      const res = await fetch('/api/gas/sync', {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        success?: boolean;
        updatedCount?: number;
        backupConfig?: CloudBackupConfig;
        error?: string;
        forceLogout?: boolean;
      };
      if (!res.ok || !data.ok || data.success === false) {
        if (data.forceLogout) handleLogout(data.error);
        throw new Error(data.error || 'สำรองข้อมูลไปยัง Google Apps Script ไม่สำเร็จ');
      }
      if (data.backupConfig) {
        setBackupConfig(data.backupConfig);
      }
      showToast(
        `สำรองข้อมูลลง "${data.backupConfig?.spreadsheetName || 'ระบบงานช่าง'}" ผ่าน Apps Script สำเร็จ (${data.updatedCount ?? repairs.length} งานซ่อม)`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'สำรองข้อมูลไม่สำเร็จ', 'error');
    } finally {
      setIsSyncing(false);
      setConfirmBackupOpen(false);
    }
  };

  const handleRefreshUsers = async () => {
    if (!isOnline || !authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่ออินเทอร์เน็ตเพื่อดึงรายชื่อผู้ใช้งาน');
    }
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 18000);
    const res = await fetch('/api/users', {
      headers: authHeaders(authToken),
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timeoutId));
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      users?: AppUser[];
      sheetUsersSynced?: boolean;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !Array.isArray(data.users)) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ดึงรายชื่อผู้ใช้งานไม่สำเร็จ');
    }
    setAppUsers(data.users);
    if (typeof data.sheetUsersSynced === 'boolean') {
      setSheetUsersSynced(data.sheetUsersSynced);
    }
  };

  const handleCreateUser = async (payload: UserFormPayload & { pin: string }): Promise<string> => {
    const cleanedPin = normalizePinString(payload.pin);
    if (!isValidPinFormat(cleanedPin)) {
      throw new Error('รหัส PIN ต้องเป็นตัวเลข 4–6 หลักเท่านั้น (เช่น 0619 หรือ 482916)');
    }
    if (!isOnline || !authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่ออินเทอร์เน็ตเพื่อเพิ่มผู้ใช้งาน');
    }
    const safePayload = { ...payload, pin: cleanedPin };
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 18000);
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(safePayload),
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timeoutId));
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      user?: AppUser;
      createdEmployee?: Employee | null;
      employees?: Employee[];
      syncedToSheet?: boolean;
      lineLog?: LineNotificationLog;
      message?: string;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.user) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(
        data.error ||
          (res.status === 409
            ? 'ชื่อผู้ใช้งานหรือรหัส PIN ซ้ำกับพนักงานคนอื่นในระบบ'
            : res.status === 403
              ? 'บัญชีของคุณไม่มีสิทธิ์เพิ่มผู้ใช้งาน (403 Forbidden)'
              : `เพิ่มผู้ใช้งานไม่สำเร็จ (HTTP ${Number(res.status) || 0})`)
      );
    }
    try {
      registerLocalEmployeePin({
        userId: data.user.id,
        userName: data.user.name,
        pin: cleanedPin,
        accessRole: data.user.accessRole,
        department: payload.department,
        permissions: data.user.permissions,
        syncMode: 'SYNCED_BACKEND',
      });
    } catch {
      // Ignore local hash sync collision if already stored
    }
    setAppUsers((prev) => [...prev, data.user!]);
    if (Array.isArray(data.employees)) {
      setEmployees(data.employees);
      void cacheEmployeesOffline(data.employees, activeEmployeeId).catch(() => {});
    } else if (data.createdEmployee) {
      const nextEmps = [...employees, data.createdEmployee];
      setEmployees(nextEmps);
      void cacheEmployeesOffline(nextEmps, activeEmployeeId).catch(() => {});
    }
    if (data.lineLog) setLineLogs((prev) => [data.lineLog!, ...prev]);
    if (data.syncedToSheet) setSheetUsersSynced(true);
    const actorUser = currentUserRef.current || currentUser;
    if (actorUser) {
      const adapter = createCoreDataAdapter({ authToken: authToken || '' });
      void adapter
        .appendAuditEvent({
          actor: {
            id: actorUser.id,
            name: actorUser.name,
            role: actorUser.orgRole || actorUser.accessRole,
          },
          action: 'USER_CREATE',
          targetType: 'USER',
          targetId: data.user.id,
          targetUserName: data.user.name,
          summary: `เพิ่มผู้ใช้งาน "${data.user.name}" (${data.user.accessRole})`,
          after: `accessRole=${data.user.accessRole}, active=${data.user.active}`,
          severity: data.user.accessRole === 'Admin' ? 'WARNING' : 'INFO',
        })
        .catch(() => {});
    }
    return data.message || `เพิ่มบัญชี "${data.user.name}" เรียบร้อยแล้ว`;
  };

  const handleUpdateUser = async (
    id: string,
    payload: Partial<UserFormPayload>
  ): Promise<string> => {
    const cleanedPin = payload.pin !== undefined ? normalizePinString(payload.pin) : '';
    if (cleanedPin && !isValidPinFormat(cleanedPin)) {
      throw new Error('รหัส PIN ใหม่ต้องเป็นตัวเลข 4–6 หลักเท่านั้น (เช่น 0619 หรือ 482916)');
    }
    if (!isOnline || !authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่ออินเทอร์เน็ตเพื่อแก้ไขข้อมูลผู้ใช้งาน');
    }
    const safePayload =
      payload.pin !== undefined ? { ...payload, pin: cleanedPin || undefined } : payload;
    const prevUser = appUsers.find((u) => u.id === id);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 18000);
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(safePayload),
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timeoutId));
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      user?: AppUser;
      employees?: Employee[];
      syncedToSheet?: boolean;
      lineLog?: LineNotificationLog;
      message?: string;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.user) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(
        data.error ||
          (res.status === 409
            ? 'รหัส PIN นี้ซ้ำกับพนักงานคนอื่นในระบบ'
            : res.status === 403
              ? 'บัญชีของคุณไม่มีสิทธิ์แก้ไขข้อมูลผู้ใช้งาน (403 Forbidden)'
              : `อัปเดตข้อมูลผู้ใช้งานไม่สำเร็จ (HTTP ${Number(res.status) || 0})`)
      );
    }
    if (cleanedPin) {
      try {
        registerLocalEmployeePin({
          userId: data.user.id,
          userName: data.user.name,
          pin: cleanedPin,
          accessRole: data.user.accessRole,
          permissions: data.user.permissions,
          syncMode: 'SYNCED_BACKEND',
        });
      } catch {
        // Ignore local hash sync collision
      }
    }
    setAppUsers((prev) => prev.map((u) => (u.id === id ? data.user! : u)));
    if (Array.isArray(data.employees)) {
      setEmployees(data.employees);
      void cacheEmployeesOffline(data.employees, activeEmployeeId).catch(() => {});
    }
    if (currentUser?.id === id) {
      setCurrentUser(data.user);
    }
    if (data.lineLog) setLineLogs((prev) => [data.lineLog!, ...prev]);
    if (data.syncedToSheet) setSheetUsersSynced(true);
    const actorUser = currentUserRef.current || currentUser;
    if (actorUser) {
      const adapter = createCoreDataAdapter({ authToken: authToken || '' });
      void adapter
        .appendAuditEvent({
          actor: {
            id: actorUser.id,
            name: actorUser.name,
            role: actorUser.orgRole || actorUser.accessRole,
          },
          action: 'USER_UPDATE',
          targetType: 'USER',
          targetId: data.user.id,
          targetUserName: data.user.name,
          summary: `อัปเดตบัญชี "${data.user.name}" (${prevUser?.accessRole || '-'} -> ${data.user.accessRole})${cleanedPin ? ' · อัปเดต PIN (Hash)' : ''}`,
          before: prevUser ? `accessRole=${prevUser.accessRole}, active=${prevUser.active}` : undefined,
          after: `accessRole=${data.user.accessRole}, active=${data.user.active}`,
          severity: data.user.accessRole === 'Admin' ? 'WARNING' : 'INFO',
        })
        .catch(() => {});
    }
    return data.message || `อัปเดตข้อมูล "${data.user.name}" เรียบร้อยแล้ว`;
  };

  const handleDeleteUser = async (id: string): Promise<string> => {
    if (!isOnline || !authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่ออินเทอร์เน็ตเพื่อลบบัญชีผู้ใช้งาน');
    }
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 18000);
    const res = await fetch(`/api/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
      signal: controller.signal,
    }).finally(() => window.clearTimeout(timeoutId));
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      lineLog?: LineNotificationLog;
      message?: string;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ลบบัญชีผู้ใช้งานไม่สำเร็จ');
    }
    setAppUsers((prev) => prev.filter((u) => u.id !== id));
    if (data.lineLog) setLineLogs((prev) => [data.lineLog!, ...prev]);
    return data.message || 'ลบบัญชีผู้ใช้งานเรียบร้อยแล้ว';
  };

  const handleChangeMyPin = async (
    currentPin: string,
    newPin: string
  ): Promise<{ message: string; syncMode: PinSyncMode }> => {
    const validation = validatePersonalPinChange(currentPin, newPin);
    if (!validation.ok) {
      throw new Error(validation.error);
    }
    const { currentPin: cleanedCurrent, newPin: cleanedNew } = validation;

    const actorUser = currentUserRef.current || currentUser;
    if (!actorUser) {
      throw new Error('ไม่พบข้อมูลบัญชีผู้ใช้งานปัจจุบัน กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
    }

    const adapter = createCoreDataAdapter({ authToken: authToken || '' });
    const auditActor = {
      id: actorUser.id,
      name: actorUser.name,
      role: actorUser.orgRole || actorUser.accessRole,
    };

    const applyLocalFallbackPinChange = async (): Promise<{
      message: string;
      syncMode: PinSyncMode;
    }> => {
      const localRes = changeLocalFallbackPin({
        userId: actorUser.id,
        userName: actorUser.name,
        currentPin: cleanedCurrent,
        newPin: cleanedNew,
      });

      const updatedUser: AppUser = {
        ...actorUser,
        hasPin: true,
        mustChangePin: false,
        temporaryPinExpiresAt: undefined,
        pinSyncMode: 'LOCAL_DEVICE_ONLY',
        updatedAt: localRes.updatedAt,
      };
      setAuthToken(localRes.token);
      setCurrentUser(updatedUser);
      setAppUsers((prev) => prev.map((u) => (u.id === updatedUser.id ? updatedUser : u)));
      safeStorageSet('techflow_staff_session', {
        token: localRes.token,
        user: updatedUser,
        role: updatedUser.orgRole || updatedUser.accessRole,
        name: updatedUser.name,
      });

      await adapter.recordPersonalPinChangeAudit(
        {
          targetUserId: updatedUser.id,
          targetUserName: updatedUser.name,
          syncMode: 'LOCAL_DEVICE_ONLY',
          clearedTemporaryPin: Boolean(actorUser.mustChangePin || localRes.clearedTemporaryPin),
        },
        auditActor
      );

      return {
        message: 'บันทึกรหัส PIN ใหม่ (4–6 หลัก) เรียบร้อยแล้ว — Local Device Only (ยังไม่ได้เชื่อม Backend Auth)',
        syncMode: 'LOCAL_DEVICE_ONLY',
      };
    };

    const isLocalSession =
      !authToken || isLocalFallbackAuthToken(authToken) || !isOnline;

    if (isLocalSession) {
      return applyLocalFallbackPinChange();
    }

    const isDefaultAdminAccount = actorUser.id === 'USR-ADMIN' || actorUser.id === 'EMP-ADMIN';

    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 18000);
      const res = await fetch('/api/auth/change-my-pin', {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify({ currentPasscode: cleanedCurrent, passcode: cleanedNew }),
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timeoutId));

      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        user?: AppUser;
        lineLog?: LineNotificationLog;
        message?: string;
        error?: string;
        forceLogout?: boolean;
      };

      if (res.ok && data.token) {
        const wasTemporary = Boolean(actorUser.mustChangePin);
        const syncedUser: AppUser = {
          ...(data.user || actorUser),
          hasPin: true,
          mustChangePin: false,
          temporaryPinExpiresAt: undefined,
          pinSyncMode: 'SYNCED_BACKEND',
        };
        markLocalPinSynced({
          userId: syncedUser.id,
          userName: syncedUser.name,
          newPin: cleanedNew,
          syncMode: 'SYNCED_BACKEND',
        });
        setAuthToken(data.token);
        setCurrentUser(syncedUser);
        setAppUsers((prev) => prev.map((u) => (u.id === syncedUser.id ? syncedUser : u)));
        if (data.lineLog) setLineLogs((prev) => [data.lineLog!, ...prev]);

        await adapter.recordPersonalPinChangeAudit(
          {
            targetUserId: syncedUser.id,
            targetUserName: syncedUser.name,
            syncMode: 'SYNCED_BACKEND',
            clearedTemporaryPin: wasTemporary,
          },
          auditActor
        );

        return {
          message:
            data.message ||
            'เปลี่ยนรหัส PIN ส่วนตัว (4–6 หลัก) และซิงก์กับเซิร์ฟเวอร์เรียบร้อยแล้ว (Synced to Server/Worker)',
          syncMode: 'SYNCED_BACKEND',
        };
      }

      // Explicit validation / wrong-current-PIN / duplicate-PIN errors must be reported clearly
      const serverErr = typeof data.error === 'string' ? data.error.trim() : '';
      const isWrongCurrentPin =
        res.status === 401 && /PIN เดิมไม่ถูกต้อง|รหัสผ่านเดิมไม่ถูกต้อง|รหัส PIN เดิม/i.test(serverErr);
      if (isWrongCurrentPin) {
        throw new Error('รหัส PIN เดิมไม่ถูกต้อง');
      }
      if (res.status === 409) {
        throw new Error(serverErr || 'รหัส PIN ใหม่นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณาใช้รหัสอื่น');
      }
      if (res.status === 400) {
        throw new Error(serverErr || 'รหัส PIN ใหม่ต้องเป็นตัวเลข 4–6 หลัก');
      }

      // Allow USR-ADMIN / fallback accounts to save PIN locally when Backend Auth returns 401/403/404/5xx
      if (isDefaultAdminAccount && (res.status === 401 || res.status === 403 || res.status === 404 || res.status >= 500)) {
        return applyLocalFallbackPinChange();
      }

      if (data.forceLogout) handleLogout(serverErr || undefined);
      throw new Error(mapPinChangeHttpError(res.status, serverErr));
    } catch (err) {
      if (
        err instanceof Error &&
        /รหัส PIN เดิม|รหัส PIN ใหม่|ถูกใช้งานโดยพนักงานคนอื่น|ถูกระงับ/.test(err.message)
      ) {
        throw err;
      }
      // Network/Abort fallback for USR-ADMIN or when backend auth endpoint is unavailable
      if (isDefaultAdminAccount) {
        return applyLocalFallbackPinChange();
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('หมดเวลาเชื่อมต่อเซิร์ฟเวอร์ กรุณาลองใหม่อีกครั้ง');
      }
      throw new Error(
        err instanceof Error && err.message
          ? err.message
          : 'ไม่สามารถเชื่อมต่อ Backend Auth เพื่อเปลี่ยนรหัส PIN ได้'
      );
    }
  };

  const handleCreateEmployee = async (input: EmployeeUnifiedCreatePayload): Promise<string> => {
    const trimmedName = (input.name || '').trim();
    const trimmedDept = (input.department || '').trim();
    const cleanedPin = normalizePinString(input.pin);
    if (!trimmedName || !trimmedDept) {
      throw new Error('กรุณาระบุชื่อ-นามสกุล และแผนกของพนักงานให้ครบถ้วน');
    }
    if (!input.createWithoutPin && !isValidPinFormat(cleanedPin)) {
      throw new Error('กรุณากำหนดรหัส PIN เข้าสู่ระบบเป็นตัวเลข 4–6 หลักเท่านั้น (เช่น 0619 หรือ 482916)');
    }
    const dupEmp = employees.find(
      (e) => e.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (dupEmp) {
      throw new Error(
        `มีรายชื่อพนักงาน "${dupEmp.name}" (${dupEmp.code}) อยู่ในระบบแล้ว กรุณาใช้ชื่ออื่นหรือแก้ไขรายการเดิม`
      );
    }

    const actorUser = currentUserRef.current || currentUser;
    const adapter = createCoreDataAdapter({ authToken: authToken || '' });
    const auditActor = {
      id: actorUser?.id || 'ADMIN',
      name: actorUser?.name || 'Admin',
      role: actorUser?.orgRole || actorUser?.accessRole || 'Admin',
    };

    const applyLocalCreateEmployee = async (): Promise<string> => {
      if (!input.createWithoutPin && isLocalPinDuplicate(cleanedPin)) {
        throw new Error('รหัส PIN นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณากำหนดรหัส PIN อื่น');
      }
      let maxNum = 0;
      for (const emp of employees) {
        const m = emp.id.match(/EMP-(\d+)/);
        if (m) {
          const parsed = parseInt(m[1], 10);
          if (!Number.isNaN(parsed) && parsed > maxNum) maxNum = parsed;
        }
      }
      const nextNum = maxNum + 1;
      const nowIso = new Date().toISOString();
      const userId = `USR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const newEmp: Employee = {
        id: `EMP-${String(nextNum).padStart(3, '0')}`,
        code: `${input.accessRole === 'Admin' ? 'ADM' : 'STF'}-${String(nextNum).padStart(2, '0')}`,
        name: trimmedName,
        role: input.role,
        roles: input.roles,
        department: trimmedDept,
        branch: input.branch?.trim() || undefined,
        phone: (input.phone || '').trim(),
        specialty: (input.specialty || '').trim() || 'งานซ่อมบำรุงทั่วไป',
        status: input.status || 'พร้อมปฏิบัติงาน',
        hasPasscode: !input.createWithoutPin && Boolean(cleanedPin),
        hasLoginPin: !input.createWithoutPin && Boolean(cleanedPin),
        userId,
        accessRole: input.accessRole,
        accountActive: input.active !== false,
        permissions: [...input.permissions],
        granular: input.granular,
        shiftId: input.shiftId || undefined,
        createdAt: nowIso,
      };
      const newAppUser: AppUser = {
        id: userId,
        name: trimmedName,
        accessRole: input.accessRole,
        department: trimmedDept,
        active: input.active !== false,
        permissions: [...input.permissions],
        granular: input.granular,
        hasPin: !input.createWithoutPin && Boolean(cleanedPin),
        pinSyncMode: 'LOCAL_DEVICE_ONLY',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      if (!input.createWithoutPin && cleanedPin) {
        registerLocalEmployeePin({
          userId,
          userName: trimmedName,
          pin: cleanedPin,
          accessRole: input.accessRole,
          department: trimmedDept,
          permissions: input.permissions,
          syncMode: 'LOCAL_DEVICE_ONLY',
        });
      }

      const nextEmps = [...employees, newEmp];
      setEmployees(nextEmps);
      setAppUsers((prev) => [...prev, newAppUser]);
      await cacheEmployeesOffline(nextEmps, activeEmployeeId);
      await adapter.appendAuditEvent({
        actor: auditActor,
        action: 'EMPLOYEE_CREATE',
        targetType: 'USER',
        targetId: newEmp.id,
        targetUserName: newEmp.name,
        summary: `เพิ่มพนักงาน "${newEmp.name}" (${newEmp.department} · ${newEmp.accessRole}) [Local Device Only]`,
        after: `accessRole=${newEmp.accessRole}, active=${newEmp.accountActive}, hasPin=${newEmp.hasPasscode}`,
        severity: newEmp.accessRole === 'Admin' ? 'WARNING' : 'INFO',
      });
      return `เพิ่มพนักงาน "${newEmp.name}" เรียบร้อยแล้ว — Local Device Only (ยังไม่ได้เชื่อม Backend Auth)`;
    };

    const isLocalSession =
      !authToken || isLocalFallbackAuthToken(authToken) || !isOnline || Boolean(input.createWithoutPin);
    if (isLocalSession) {
      return applyLocalCreateEmployee();
    }

    const isFallbackAdmin = actorUser?.id === 'USR-ADMIN' || actorUser?.id === 'EMP-ADMIN';
    const safeBody = { ...input, name: trimmedName, department: trimmedDept, pin: cleanedPin };

    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 18000);
      const res = await fetch('/api/employees', {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify(safeBody),
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timeoutId));

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = (isJson ? await res.json().catch(() => ({})) : {}) as {
        employee?: Employee;
        employees?: Employee[];
        users?: AppUser[];
        departments?: DepartmentConfig[];
        lineLog?: LineNotificationLog | null;
        error?: string;
        forceLogout?: boolean;
      };

      if (res.ok && isJson && data.employee) {
        const next = Array.isArray(data.employees) ? data.employees : [...employees, data.employee];
        setEmployees(next);
        if (Array.isArray(data.users)) {
          setAppUsers(data.users);
        }
        if (Array.isArray(data.departments) && data.departments.length > 0) {
          setDepartments(data.departments);
        }
        if (data.lineLog) {
          setLineLogs((prev) => [data.lineLog!, ...prev]);
        }
        if (cleanedPin && data.employee.userId) {
          try {
            registerLocalEmployeePin({
              userId: data.employee.userId,
              userName: data.employee.name,
              pin: cleanedPin,
              accessRole: data.employee.accessRole,
              department: data.employee.department,
              permissions: data.employee.permissions,
              syncMode: 'SYNCED_BACKEND',
            });
          } catch {
            // Keep server as source of truth
          }
        }
        await cacheEmployeesOffline(next, activeEmployeeId);
        maybeAutoBackup(repairs, products, transactions, next, quotations);
        await adapter.appendAuditEvent({
          actor: auditActor,
          action: 'EMPLOYEE_CREATE',
          targetType: 'USER',
          targetId: data.employee.id,
          targetUserName: data.employee.name,
          summary: `เพิ่มพนักงาน "${data.employee.name}" (${data.employee.department} · ${data.employee.accessRole || input.accessRole}) [Synced to Server/Worker]`,
          after: `accessRole=${data.employee.accessRole || input.accessRole}, active=${data.employee.accountActive !== false}`,
          severity: input.accessRole === 'Admin' ? 'WARNING' : 'INFO',
        });
        return `เพิ่มพนักงาน "${data.employee.name}" พร้อมตั้งกะทำงาน PIN 4–6 หลัก และซิงก์แผนก/สิทธิ์เรียบร้อยแล้ว (Synced to Server/Worker)`;
      }

      if (res.status === 400 || res.status === 409) {
        throw new Error(
          data.error ||
            (res.status === 409
              ? 'ชื่อพนักงานหรือรหัส PIN ซ้ำกับข้อมูลที่มีอยู่ในระบบ'
              : 'ข้อมูลพนักงานหรือรูปแบบรหัส PIN (4–6 หลัก) ไม่ถูกต้อง')
        );
      }

      if ((!isJson || res.status === 404 || res.status >= 500 || (isFallbackAdmin && (res.status === 401 || res.status === 403)))) {
        return applyLocalCreateEmployee();
      }

      if (res.status === 403) {
        throw new Error(data.error || 'บัญชีของคุณไม่มีสิทธิ์เพิ่มพนักงาน (403 Forbidden)');
      }
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(
        data.error ||
          (res.status === 401
            ? 'เซสชันหมดอายุ (401) กรุณาเข้าสู่ระบบใหม่อีกครั้ง'
            : `เพิ่มพนักงานไม่สำเร็จ (HTTP ${Number(res.status) || 0})`)
      );
    } catch (err) {
      if (
        err instanceof Error &&
        /มีรายชื่อพนักงาน|ซ้ำกับ|4–6 หลัก|ไม่ถูกต้อง|ไม่มีสิทธิ์|เซสชันหมดอายุ|เบอร์โทรศัพท์/.test(err.message)
      ) {
        throw err;
      }
      if (isFallbackAdmin) {
        return applyLocalCreateEmployee();
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('หมดเวลาการเชื่อมต่อเซิร์ฟเวอร์ (18 วินาที) กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
      }
      throw new Error(
        err instanceof Error && err.message
          ? err.message
          : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อเพิ่มพนักงานได้'
      );
    }
  };

  const handleUpdateEmployee = async (
    id: string,
    patch: EmployeeUnifiedUpdatePayload
  ): Promise<string> => {
    const cleanedPin = patch.pin !== undefined ? normalizePinString(patch.pin) : '';
    if (cleanedPin && !isValidPinFormat(cleanedPin)) {
      throw new Error('รหัส PIN ใหม่ต้องเป็นตัวเลข 4–6 หลักเท่านั้น (เช่น 0619 หรือ 482916)');
    }
    const existingEmp = employees.find((e) => e.id === id);
    if (patch.name) {
      const dupEmp = employees.find(
        (e) => e.id !== id && e.name.trim().toLowerCase() === patch.name!.trim().toLowerCase()
      );
      if (dupEmp) {
        throw new Error(
          `มีรายชื่อพนักงาน "${dupEmp.name}" (${dupEmp.code}) อยู่ในระบบแล้ว กรุณาใช้ชื่ออื่น`
        );
      }
    }

    const actorUser = currentUserRef.current || currentUser;
    const adapter = createCoreDataAdapter({ authToken: authToken || '' });
    const auditActor = {
      id: actorUser?.id || 'ADMIN',
      name: actorUser?.name || 'Admin',
      role: actorUser?.orgRole || actorUser?.accessRole || 'Admin',
    };

    const applyLocalUpdateEmployee = async (): Promise<string> => {
      if (!existingEmp) {
        throw new Error('ไม่พบข้อมูลพนักงานที่ต้องการแก้ไข');
      }
      const targetUid = existingEmp.userId || existingEmp.id;
      if (cleanedPin && isLocalPinDuplicate(cleanedPin, targetUid)) {
        throw new Error('รหัส PIN นี้ถูกใช้งานโดยพนักงานคนอื่นแล้ว กรุณากำหนดรหัส PIN อื่น');
      }
      const updatedEmp: Employee = {
        ...existingEmp,
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.role !== undefined ? { role: patch.role } : {}),
        ...(patch.roles !== undefined ? { roles: patch.roles } : {}),
        ...(patch.department !== undefined ? { department: patch.department.trim() } : {}),
        ...(patch.branch !== undefined ? { branch: patch.branch } : {}),
        ...(patch.phone !== undefined ? { phone: patch.phone.trim() } : {}),
        ...(patch.specialty !== undefined ? { specialty: patch.specialty.trim() } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.shiftId !== undefined ? { shiftId: patch.shiftId } : {}),
        ...(patch.accessRole !== undefined ? { accessRole: patch.accessRole } : {}),
        ...(patch.active !== undefined ? { accountActive: patch.active } : {}),
        ...(patch.permissions !== undefined ? { permissions: [...patch.permissions] } : {}),
        ...(patch.granular !== undefined ? { granular: patch.granular } : {}),
        ...(cleanedPin ? { hasPasscode: true, hasLoginPin: true } : {}),
      };
      if (cleanedPin) {
        registerLocalEmployeePin({
          userId: targetUid,
          userName: updatedEmp.name,
          pin: cleanedPin,
          accessRole: updatedEmp.accessRole,
          department: updatedEmp.department,
          permissions: updatedEmp.permissions,
          syncMode: 'LOCAL_DEVICE_ONLY',
        });
      }
      const next = employees.map((e) => (e.id === id ? updatedEmp : e));
      setEmployees(next);
      await cacheEmployeesOffline(next, activeEmployeeId);
      await adapter.appendAuditEvent({
        actor: auditActor,
        action: 'EMPLOYEE_UPDATE',
        targetType: 'USER',
        targetId: updatedEmp.id,
        targetUserName: updatedEmp.name,
        summary: `อัปเดตข้อมูลและสิทธิ์พนักงาน "${updatedEmp.name}" (${existingEmp.accessRole || 'Staff'} -> ${updatedEmp.accessRole || 'Staff'}) [Local Device Only]`,
        before: `accessRole=${existingEmp.accessRole || 'Staff'}, active=${existingEmp.accountActive !== false}`,
        after: `accessRole=${updatedEmp.accessRole || 'Staff'}, active=${updatedEmp.accountActive !== false}`,
        severity: updatedEmp.accessRole === 'Admin' ? 'WARNING' : 'INFO',
      });
      return `อัปเดตข้อมูลและสิทธิ์ของ "${updatedEmp.name}" เรียบร้อยแล้ว — Local Device Only (ยังไม่ได้เชื่อม Backend Auth)`;
    };

    const isLocalSession = !authToken || isLocalFallbackAuthToken(authToken) || !isOnline;
    if (isLocalSession) {
      return applyLocalUpdateEmployee();
    }

    const isFallbackAdmin = actorUser?.id === 'USR-ADMIN' || actorUser?.id === 'EMP-ADMIN';
    const safePatch = patch.pin !== undefined ? { ...patch, pin: cleanedPin || undefined } : patch;

    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 18000);
      const res = await fetch(`/api/employees/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: authHeaders(authToken),
        body: JSON.stringify(safePatch),
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timeoutId));

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = (isJson ? await res.json().catch(() => ({})) : {}) as {
        employee?: Employee;
        employees?: Employee[];
        users?: AppUser[];
        departments?: DepartmentConfig[];
        lineLog?: LineNotificationLog | null;
        error?: string;
        forceLogout?: boolean;
      };

      if (res.ok && isJson && data.employee) {
        const next = Array.isArray(data.employees)
          ? data.employees
          : employees.map((e) => (e.id === id ? data.employee! : e));
        setEmployees(next);
        if (Array.isArray(data.users)) {
          setAppUsers(data.users);
        }
        if (Array.isArray(data.departments) && data.departments.length > 0) {
          setDepartments(data.departments);
        }
        if (data.lineLog) {
          setLineLogs((prev) => [data.lineLog!, ...prev]);
        }
        if (cleanedPin && (data.employee.userId || data.employee.id)) {
          try {
            registerLocalEmployeePin({
              userId: data.employee.userId || data.employee.id,
              userName: data.employee.name,
              pin: cleanedPin,
              accessRole: data.employee.accessRole,
              department: data.employee.department,
              permissions: data.employee.permissions,
              syncMode: 'SYNCED_BACKEND',
            });
          } catch {
            // Keep server as source of truth
          }
        }
        await cacheEmployeesOffline(next, activeEmployeeId);
        maybeAutoBackup(repairs, products, transactions, next, quotations);
        await adapter.appendAuditEvent({
          actor: auditActor,
          action: 'EMPLOYEE_UPDATE',
          targetType: 'USER',
          targetId: data.employee.id,
          targetUserName: data.employee.name,
          summary: `อัปเดตข้อมูลและสิทธิ์พนักงาน "${data.employee.name}" (${existingEmp?.accessRole || 'Staff'} -> ${data.employee.accessRole || 'Staff'}) [Synced to Server/Worker]`,
          before: existingEmp
            ? `accessRole=${existingEmp.accessRole || 'Staff'}, active=${existingEmp.accountActive !== false}`
            : undefined,
          after: `accessRole=${data.employee.accessRole || 'Staff'}, active=${data.employee.accountActive !== false}`,
          severity: data.employee.accessRole === 'Admin' ? 'WARNING' : 'INFO',
        });
        return `อัปเดตข้อมูลและสิทธิ์ของ "${data.employee.name}" เรียบร้อยแล้ว (Synced to Server/Worker)`;
      }

      if (res.status === 400 || res.status === 409) {
        throw new Error(
          data.error ||
            (res.status === 409
              ? 'ชื่อพนักงานหรือรหัส PIN ซ้ำกับข้อมูลที่มีอยู่ในระบบ'
              : 'ข้อมูลที่แก้ไขหรือรูปแบบรหัส PIN ไม่ถูกต้อง')
        );
      }

      if ((!isJson || res.status === 404 || res.status >= 500 || (isFallbackAdmin && (res.status === 401 || res.status === 403)))) {
        return applyLocalUpdateEmployee();
      }

      if (res.status === 403) {
        throw new Error(data.error || 'บัญชีของคุณไม่มีสิทธิ์แก้ไขข้อมูลพนักงาน (403 Forbidden)');
      }
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(
        data.error ||
          (res.status === 401
            ? 'เซสชันหมดอายุ (401) กรุณาเข้าสู่ระบบใหม่อีกครั้ง'
            : `แก้ไขข้อมูลพนักงานไม่สำเร็จ (HTTP ${Number(res.status) || 0})`)
      );
    } catch (err) {
      if (
        err instanceof Error &&
        /มีรายชื่อพนักงาน|ซ้ำกับ|4–6 หลัก|ไม่ถูกต้อง|ไม่มีสิทธิ์|เซสชันหมดอายุ|เบอร์โทรศัพท์/.test(err.message)
      ) {
        throw err;
      }
      if (isFallbackAdmin) {
        return applyLocalUpdateEmployee();
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('หมดเวลาการเชื่อมต่อเซิร์ฟเวอร์ (18 วินาที) กรุณาลองใหม่อีกครั้ง');
      }
      throw new Error(
        err instanceof Error && err.message
          ? err.message
          : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อแก้ไขข้อมูลพนักงานได้'
      );
    }
  };

  const handleSetEmployeePasscode = async (id: string, passcode: string): Promise<string> => {
    const cleanedPin = normalizePinString(passcode);
    if (!isValidPinFormat(cleanedPin)) {
      throw new Error('รหัส PIN เข้าสู่ระบบต้องเป็นตัวเลข 4–6 หลักเท่านั้น (เช่น 0619 หรือ 482916)');
    }
    const existingEmp = employees.find((e) => e.id === id);
    const actorUser = currentUserRef.current || currentUser;
    const adapter = createCoreDataAdapter({ authToken: authToken || '' });
    const auditActor = {
      id: actorUser?.id || 'ADMIN',
      name: actorUser?.name || 'Admin',
      role: actorUser?.orgRole || actorUser?.accessRole || 'Admin',
    };

    const applyLocalSetPasscode = async (): Promise<string> => {
      if (!existingEmp) throw new Error('ไม่พบข้อมูลพนักงานที่ระบุ');
      const targetUid = existingEmp.userId || existingEmp.id;
      registerLocalEmployeePin({
        userId: targetUid,
        userName: existingEmp.name,
        pin: cleanedPin,
        accessRole: existingEmp.accessRole,
        department: existingEmp.department,
        permissions: existingEmp.permissions,
        syncMode: 'LOCAL_DEVICE_ONLY',
      });
      const updatedEmp: Employee = { ...existingEmp, hasPasscode: true, hasLoginPin: true };
      const next = employees.map((e) => (e.id === id ? updatedEmp : e));
      setEmployees(next);
      await cacheEmployeesOffline(next, activeEmployeeId);
      await adapter.appendAuditEvent({
        actor: auditActor,
        action: 'EMPLOYEE_PIN_UPDATE',
        targetType: 'USER',
        targetId: updatedEmp.id,
        targetUserName: updatedEmp.name,
        summary: `อัปเดตรหัส PIN พนักงาน "${updatedEmp.name}" [Local Device Only · Hash Only]`,
        after: 'pinStatus=SET, syncMode=LOCAL_DEVICE_ONLY',
        severity: 'WARNING',
      });
      return `อัปเดตรหัส PIN (4–6 หลัก) ของ "${updatedEmp.name}" เรียบร้อยแล้ว — Local Device Only`;
    };

    const isLocalSession = !authToken || isLocalFallbackAuthToken(authToken) || !isOnline;
    if (isLocalSession) {
      return applyLocalSetPasscode();
    }

    const isFallbackAdmin = actorUser?.id === 'USR-ADMIN' || actorUser?.id === 'EMP-ADMIN';
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 18000);
      const res = await fetch(`/api/employees/${encodeURIComponent(id)}/passcode`, {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify({ passcode: cleanedPin }),
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timeoutId));

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = (isJson ? await res.json().catch(() => ({})) : {}) as {
        employee?: Employee;
        users?: AppUser[];
        lineLog?: LineNotificationLog | null;
        error?: string;
        forceLogout?: boolean;
      };

      if (res.ok && isJson && data.employee) {
        const next = employees.map((e) => (e.id === id ? data.employee! : e));
        setEmployees(next);
        if (Array.isArray(data.users)) {
          setAppUsers(data.users);
        }
        if (data.lineLog) {
          setLineLogs((prev) => [data.lineLog!, ...prev]);
        }
        try {
          registerLocalEmployeePin({
            userId: data.employee.userId || data.employee.id,
            userName: data.employee.name,
            pin: cleanedPin,
            accessRole: data.employee.accessRole,
            department: data.employee.department,
            permissions: data.employee.permissions,
            syncMode: 'SYNCED_BACKEND',
          });
        } catch {
          // Server is source of truth
        }
        await cacheEmployeesOffline(next, activeEmployeeId);
        maybeAutoBackup(repairs, products, transactions, next, quotations);
        await adapter.appendAuditEvent({
          actor: auditActor,
          action: 'EMPLOYEE_PIN_UPDATE',
          targetType: 'USER',
          targetId: data.employee.id,
          targetUserName: data.employee.name,
          summary: `อัปเดตรหัส PIN พนักงาน "${data.employee.name}" [Synced to Server/Worker · Hash Only]`,
          after: 'pinStatus=SET, syncMode=SYNCED_BACKEND',
          severity: 'WARNING',
        });
        return `อัปเดตรหัส PIN (4–6 หลัก) ของ "${data.employee.name}" และซิงก์ Google Sheet เรียบร้อยแล้ว`;
      }

      if (res.status === 400 || res.status === 409) {
        throw new Error(
          data.error ||
            (res.status === 409
              ? 'รหัส PIN นี้ซ้ำกับพนักงานคนอื่นในระบบ กรุณากำหนดรหัส PIN อื่น'
              : 'รหัส PIN เข้าสู่ระบบต้องเป็นตัวเลข 4–6 หลักเท่านั้น')
        );
      }
      if ((!isJson || res.status === 404 || res.status >= 500 || (isFallbackAdmin && (res.status === 401 || res.status === 403)))) {
        return applyLocalSetPasscode();
      }
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || `ตั้งรหัส PIN พนักงานไม่สำเร็จ (HTTP ${Number(res.status) || 0})`);
    } catch (err) {
      if (err instanceof Error && /ซ้ำกับ|4–6 หลัก|ไม่พบข้อมูล|ไม่มีสิทธิ์/.test(err.message)) {
        throw err;
      }
      if (isFallbackAdmin) {
        return applyLocalSetPasscode();
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('หมดเวลาการเชื่อมต่อเซิร์ฟเวอร์ (18 วินาที) กรุณาลองใหม่อีกครั้ง');
      }
      throw new Error(err instanceof Error && err.message ? err.message : 'ตั้งรหัส PIN พนักงานไม่สำเร็จ');
    }
  };

  const handleDeleteEmployee = async (id: string) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อลบข้อมูลพนักงาน');
    }
    const res = await fetch(`/api/employees/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      activeEmployeeId?: string;
      employees?: Employee[];
      users?: AppUser[];
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ลบข้อมูลพนักงานไม่สำเร็จ');
    }
    const next = Array.isArray(data.employees)
      ? data.employees
      : employees.filter((e) => e.id !== id);
    const nextActiveId = data.activeEmployeeId || next[0]?.id || '';
    setEmployees(next);
    if (Array.isArray(data.users)) {
      setAppUsers(data.users);
    }
    setActiveEmployeeId(nextActiveId);
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    await cacheEmployeesOffline(next, nextActiveId);
    maybeAutoBackup(repairs, products, transactions, next, quotations);
  };

  const handleSetActiveEmployee = async (id: string, passcode?: string) => {
    if (!authToken || authToken === 'offline-verified') {
      setActiveEmployeeId(id);
      await cacheEmployeesOffline(employees, id);
      return;
    }
    const res = await fetch('/api/employees/active', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ employeeId: id, passcode }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      activeEmployeeId?: string;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.activeEmployeeId) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'สลับผู้ใช้งานไม่สำเร็จ');
    }
    setActiveEmployeeId(data.activeEmployeeId);
    await cacheEmployeesOffline(employees, data.activeEmployeeId);
    const matched = employees.find((e) => e.id === data.activeEmployeeId);
    if (matched) {
      showToast(`สลับผู้ใช้งานปัจจุบันเป็น "${matched.name}" แล้ว`);
    }
  };

  const handleAttendanceCheckIn = async () => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึกเวลาเข้างาน');
    }
    const res = await fetch('/api/attendance/checkin', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      activeLog?: AttendanceLog | null;
      logs?: AttendanceLog[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'บันทึกเวลาเข้างานไม่สำเร็จ');
    }
    if (Array.isArray(data.logs)) setAttendanceLogs(data.logs);
    setActiveAttendanceLog(data.activeLog || null);
  };

  const handleAttendanceCheckOut = async (note?: string) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึกเวลาออกงาน');
    }
    const res = await fetch('/api/attendance/checkout', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(note ? { note } : {}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      closedLog?: AttendanceLog | null;
      logs?: AttendanceLog[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'บันทึกเวลาออกงานไม่สำเร็จ');
    }
    if (Array.isArray(data.logs)) setAttendanceLogs(data.logs);
    setActiveAttendanceLog(null);
  };

  const handleRequestAttendanceAdjust = async (
    logId: string,
    payload: { requestedLogoutAt: string; requestedNote: string }
  ) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อส่งคำขอปรับเวลา');
    }
    const res = await fetch(`/api/attendance/${encodeURIComponent(logId)}/request-adjust`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      logs?: AttendanceLog[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ส่งคำขอปรับเวลาไม่สำเร็จ');
    }
    if (Array.isArray(data.logs)) setAttendanceLogs(data.logs);
  };

  const handleAdminUpdateAttendance = async (
    logId: string,
    payload: {
      loginAt: string;
      logoutAt: string;
      status: AttendanceStatus;
      note: string;
      shiftId?: string;
    }
  ) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อแก้ไขเวลาเข้า-ออกงาน');
    }
    const res = await fetch(`/api/attendance/${encodeURIComponent(logId)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      log?: AttendanceLog;
      logs?: AttendanceLog[];
      archiveStats?: AttendanceArchiveStats;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'แก้ไขเวลาเข้า-ออกงานไม่สำเร็จ');
    }
    if (Array.isArray(data.logs)) {
      setAttendanceLogs(data.logs);
      const myNewActive =
        data.logs.find(
          (l) =>
            l.status === 'WORKING' &&
            currentUser &&
            (l.userId === currentUser.id ||
              l.employeeId === currentUser.id ||
              l.employeeName.trim().toLowerCase() === currentUser.name.trim().toLowerCase())
        ) || null;
      setActiveAttendanceLog(myNewActive);
    }
    if (data.archiveStats) {
      setAttendanceArchiveStats(data.archiveStats);
    }
  };

  // Work Shifts CRUD (Work_Shifts)
  const handleCreateShift = async (payload: WorkShiftDraftPayload) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อเพิ่มกะทำงาน');
    }
    const res = await fetch('/api/shifts', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      shifts?: WorkShift[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'เพิ่มกะทำงานไม่สำเร็จ');
    }
    if (Array.isArray(data.shifts)) {
      setWorkShifts(data.shifts);
    }
    showToast(`เพิ่มกะ "${payload.name}" เรียบร้อย`);
  };

  const handleUpdateShift = async (id: string, payload: Partial<WorkShiftDraftPayload>) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อแก้ไขกะทำงาน');
    }
    const res = await fetch(`/api/shifts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      shifts?: WorkShift[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'แก้ไขกะทำงานไม่สำเร็จ');
    }
    if (Array.isArray(data.shifts)) {
      setWorkShifts(data.shifts);
    }
    showToast('บันทึกการแก้ไขกะทำงานเรียบร้อย');
  };

  const handleDeleteShift = async (id: string) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อลบกะทำงาน');
    }
    const res = await fetch(`/api/shifts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      shifts?: WorkShift[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ลบกะทำงานไม่สำเร็จ');
    }
    if (Array.isArray(data.shifts)) {
      setWorkShifts(data.shifts);
    }
    showToast('ลบกะทำงานเรียบร้อย');
  };

  // Attendance Auto-Archive (> 500 rows -> Attendance_Logs_Archive)
  const handleRunAttendanceArchive = async () => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อสั่งจัดเก็บ Archive');
    }
    const res = await fetch('/api/attendance/archive', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ maxRows: ATTENDANCE_ARCHIVE_THRESHOLD }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      movedCount?: number;
      gasMovedCount?: number;
      gasMessage?: string;
      logs?: AttendanceLog[];
      stats?: AttendanceArchiveStats;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ย้ายประวัติลง Archive ไม่สำเร็จ');
    }
    if (Array.isArray(data.logs)) {
      setAttendanceLogs(data.logs);
    }
    if (data.stats) {
      setAttendanceArchiveStats(data.stats);
    }
    const moved = data.movedCount || 0;
    const gasMoved = data.gasMovedCount || 0;
    showToast(
      moved > 0 || gasMoved > 0
        ? `จัดเก็บ Archive สำเร็จ (เซิร์ฟเวอร์ ${moved} แถว · ชีต ${gasMoved} แถว)`
        : 'ตรวจสอบประวัติ Attendance_Logs แล้ว (ยังไม่เกิน 500 แถว)'
    );
    return {
      movedCount: moved,
      gasMovedCount: gasMoved,
      gasMessage: data.gasMessage || '',
    };
  };

  const handleFetchArchivedAttendance = async (): Promise<AttendanceLog[]> => {
    if (!authToken || authToken === 'offline-verified') {
      return [];
    }
    const res = await fetch('/api/attendance/archive', {
      headers: { Authorization: `Bearer ${authToken}` },
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => ({}))) as {
      archivedLogs?: AttendanceLog[];
      stats?: AttendanceArchiveStats;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'โหลดประวัติ Archive ไม่สำเร็จ');
    }
    if (data.stats) {
      setAttendanceArchiveStats(data.stats);
    }
    return Array.isArray(data.archivedLogs) ? data.archivedLogs : [];
  };

  // Auto Department & Permission Sync CRUD
  const handleCreateDepartment = async (payload: DepartmentDraftPayload) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อเพิ่มแผนก');
    }
    const res = await fetch('/api/departments', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      departments?: DepartmentConfig[];
      gasSynced?: boolean;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'เพิ่มแผนกไม่สำเร็จ');
    }
    if (Array.isArray(data.departments)) {
      setDepartments(data.departments);
    }
    showToast(`เพิ่มแผนก "${payload.name}" และซิงก์ Settings อัตโนมัติแล้ว`);
    return { gasSynced: data.gasSynced };
  };

  const handleUpdateDepartment = async (
    id: string,
    payload: Partial<DepartmentDraftPayload>
  ) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อแก้ไขแผนก');
    }
    const res = await fetch(`/api/departments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      departments?: DepartmentConfig[];
      employees?: Employee[];
      updatedMembersCount?: number;
      gasSynced?: boolean;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'แก้ไขแผนกไม่สำเร็จ');
    }
    if (Array.isArray(data.departments)) {
      setDepartments(data.departments);
    }
    if (Array.isArray(data.employees)) {
      setEmployees(data.employees);
    }
    showToast('อัปเดตแผนกและซิงก์สิทธิ์ลง Settings เรียบร้อย');
    return {
      updatedMembersCount: data.updatedMembersCount || 0,
      gasSynced: data.gasSynced,
    };
  };

  const handleDeleteDepartment = async (id: string) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อลบแผนก');
    }
    const res = await fetch(`/api/departments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      departments?: DepartmentConfig[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ลบแผนกไม่สำเร็จ');
    }
    if (Array.isArray(data.departments)) {
      setDepartments(data.departments);
    }
    showToast('ลบแผนกและอัปเดต Settings เรียบร้อย');
  };

  const handleCreateQuotation = async (input: QuotationCreateInput): Promise<Quotation> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึกใบเสนอราคา');
    }
    const res = await fetch('/api/quotations', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => ({}))) as {
      quotation?: Quotation;
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.quotation) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'สร้างใบเสนอราคาไม่สำเร็จ');
    }
    const next = [data.quotation, ...quotations];
    setQuotations(next);
    await cacheQuotationsOffline(next);
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    await maybeAutoBackup(repairs, products, transactions, employees, next);
    return data.quotation;
  };

  const handleUpdateQuotation = async (
    id: string,
    patch: QuotationPatchInput
  ): Promise<Quotation> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อแก้ไขใบเสนอราคา');
    }
    const res = await fetch(`/api/quotations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as {
      quotation?: Quotation;
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.quotation) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'อัปเดตใบเสนอราคาไม่สำเร็จ');
    }
    const next = quotations.map((q) => (q.id === id ? data.quotation! : q));
    setQuotations(next);
    await cacheQuotationsOffline(next);
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    await maybeAutoBackup(repairs, products, transactions, employees, next);
    return data.quotation;
  };

  const handleDeleteQuotation = async (id: string): Promise<void> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อลบใบเสนอราคา');
    }
    const res = await fetch(`/api/quotations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ลบใบเสนอราคาไม่สำเร็จ');
    }
    const next = quotations.filter((q) => q.id !== id);
    setQuotations(next);
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    await cacheQuotationsOffline(next);
    maybeAutoBackup(repairs, products, transactions, employees, next);
  };

  // --- Phase 1: Repair Before/After Photos & Customer Signature ---
  const handleUploadRepairMedia = async (
    id: string,
    payload: { kind: 'before' | 'after'; dataUrl: string }
  ): Promise<{ uploadedToDrive: boolean }> => {
    const queueMediaOffline = async (): Promise<{ uploadedToDrive: boolean }> => {
      const labelKind = payload.kind === 'before' ? 'รูปก่อนซ่อม' : 'รูปหลังซ่อม';
      const nextRepairs = repairs.map((r) => {
        if (r.id !== id) return r;
        const nextBefore =
          payload.kind === 'before'
            ? [...(r.beforePhotoUrls || []), payload.dataUrl]
            : r.beforePhotoUrls;
        const nextAfter =
          payload.kind === 'after'
            ? [...(r.afterPhotoUrls || []), payload.dataUrl]
            : r.afterPhotoUrls;
        return {
          ...r,
          beforePhotoUrls: nextBefore,
          afterPhotoUrls: nextAfter,
          syncState: 'pending' as const,
          updatedAt: new Date().toISOString(),
        };
      });
      setRepairs(nextRepairs);
      const updatedTicket = nextRepairs.find((r) => r.id === id);
      if (selectedHistoryTicket?.id === id && updatedTicket) {
        setSelectedHistoryTicket(updatedTicket);
      }
      await cacheRepairsOffline(nextRepairs);
      await enqueueOfflineSync({
        id: `media-${id}-${payload.kind}-${Date.now()}`,
        kind: 'upload_media',
        label: `แนบ${labelKind} (${id})`,
        payload: { ticketId: id, kind: payload.kind, dataUrl: payload.dataUrl },
        createdAt: new Date().toISOString(),
      });
      showToast(`เก็บ${labelKind}ของงาน ${id} ในคิวออฟไลน์แล้ว (จะอัปโหลดขึ้น Drive อัตโนมัติเมื่อต่อเน็ตได้)`);
      return { uploadedToDrive: false };
    };

    if (!isOnline || !authToken || authToken === 'offline-verified') {
      return await queueMediaOffline();
    }

    try {
      const res = await fetch(`/api/repairs/${encodeURIComponent(id)}/media`, {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ticket?: RepairTicket;
        uploadedToDrive?: boolean;
        lineLog?: LineNotificationLog | null;
        error?: string;
        forceLogout?: boolean;
      };
      if (!res.ok || !data.ticket) {
        if (data.forceLogout) handleLogout(data.error);
        throw new Error(data.error || 'อัปโหลดรูปภาพไม่สำเร็จ');
      }
      const nextRepairs = repairs.map((r) => (r.id === id ? data.ticket! : r));
      setRepairs(nextRepairs);
      if (selectedHistoryTicket?.id === id) {
        setSelectedHistoryTicket(data.ticket);
      }
      if (data.lineLog) {
        setLineLogs((prev) => [data.lineLog!, ...prev]);
      }
      await cacheRepairsOffline(nextRepairs);
      return { uploadedToDrive: Boolean(data.uploadedToDrive) };
    } catch (err) {
      if (err instanceof TypeError || !navigator.onLine) {
        return await queueMediaOffline();
      }
      throw err;
    }
  };

  const handleClaimJob = async (id: string): Promise<void> => {
    const actorUser = currentUserRef.current || currentUser;
    const matchedEmp =
      currentEmployeeRecord ||
      employees.find(
        (emp) =>
          emp.id === actorUser?.id ||
          (actorUser?.name &&
            emp.name.trim().toLowerCase() === actorUser.name.trim().toLowerCase())
      );
    const matchedEmpRoles = matchedEmp
      ? Array.isArray(matchedEmp.roles) && matchedEmp.roles.length > 0
        ? matchedEmp.roles
        : [matchedEmp.role]
      : [];
    const claimActorProfile = {
      id: actorUser?.id || matchedEmp?.id || '',
      name: actorUser?.name || matchedEmp?.name || '',
      orgRole: actorUser?.orgRole || remotePolicy?.role || matchedEmp?.role,
      role: matchedEmp?.role || actorUser?.orgRole,
      roles: matchedEmpRoles,
      accessRole: actorUser?.accessRole,
      department: matchedEmp?.department || actorUser?.department,
    };

    if (!canClaimRepairJob(claimActorProfile)) {
      const currentRoleLabel =
        claimActorProfile.orgRole ||
        claimActorProfile.role ||
        claimActorProfile.department ||
        claimActorProfile.accessRole ||
        'ไม่ระบุ';
      const msg = `สิทธิ์ไม่ถึง (Role ปัจจุบัน: ${currentRoleLabel} — เฉพาะสตาฟช่าง/หัวหน้าช่าง/รองหัวหน้าช่างเท่านั้น)`;
      reportRbacDenied(
        'รับงานซ่อม',
        String(currentRoleLabel),
        'เฉพาะสตาฟช่าง/หัวหน้าช่าง/รองหัวหน้าช่างเท่านั้น'
      );
      showToast(msg, 'error');
      throw new Error(msg);
    }

    const targetTicket =
      repairs.find((r) => r.id === id || (r.workOrderCode && r.workOrderCode === id)) || null;
    const adapter = createCoreDataAdapter({ authToken: authToken || '' });
    let result;
    try {
      result = await adapter.claimRepairTicket(
        {
          ticketId: targetTicket?.id || id,
          ticket: targetTicket,
          actorUser: claimActorProfile,
          matchedEmployeeId: matchedEmp?.id || actorUser?.id,
        },
        {
          id: actorUser?.id || matchedEmp?.id || 'TECH',
          name: actorUser?.name || matchedEmp?.name || 'เจ้าหน้าที่ช่าง',
          role: claimActorProfile.orgRole || claimActorProfile.role || 'TECH',
        }
      );
    } catch (err) {
      reportActionError(err, { actionName: 'รับงานซ่อม' });
      throw err;
    }

    if (result.forceLogout) {
      handleLogout(result.forceLogoutReason);
      throw new Error(result.forceLogoutReason || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
    }

    const claimedTicket = result.ticket;
    const nextRepairs = repairs.some((r) => r.id === claimedTicket.id)
      ? repairs.map((r) => (r.id === claimedTicket.id ? claimedTicket : r))
      : [claimedTicket, ...repairs];
    setRepairs(nextRepairs);
    if (selectedHistoryTicket?.id === claimedTicket.id) {
      setSelectedHistoryTicket(claimedTicket);
    }
    await cacheRepairsOffline(nextRepairs);

    if (result.mode === 'LOCAL_DEVICE_ONLY') {
      await enqueueOfflineSync({
        id: `claim-${claimedTicket.id}-${Date.now()}`,
        kind: 'claim_repair',
        label: `รับงาน ${claimedTicket.workOrderCode || claimedTicket.id} (${claimedTicket.technician})`,
        payload: { ticketId: claimedTicket.id },
        createdAt: new Date().toISOString(),
      });
      const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isOfflineNow) {
        reportOfflineLocalSaved(
          'รับงานซ่อม',
          `รับงาน ${claimedTicket.workOrderCode || claimedTicket.id} โดย ${claimedTicket.technician}`
        );
      } else {
        reportActionStatus({
          actionName: 'รับงานซ่อม',
          category: 'INFO',
          tone: 'warning',
          headline: `รับงาน ${claimedTicket.workOrderCode || claimedTicket.id} สำเร็จ — บันทึกในเครื่องแล้ว (Local Device Only) — รอซิงก์เมื่อมีสัญญาณ`,
          savedLocally: true,
        });
      }
      showToast(
        `รับงาน ${claimedTicket.workOrderCode || claimedTicket.id} เรียบร้อยแล้ว [${result.syncLabel}]`
      );
    } else {
      if (result.lineLog) {
        setLineLogs((prev) => [result.lineLog!, ...prev]);
      }
      showToast(
        `รับงาน ${claimedTicket.workOrderCode || claimedTicket.id} และผูกสิทธิ์กับรหัสของคุณเรียบร้อยแล้ว`
      );
    }
  };

  const handleRequestBackup = async (
    id: string,
    payload: { reason: string; targetEmployeeId?: string }
  ): Promise<void> => {
    const queueBackupOffline = async () => {
      const nowStr = formatThaiDateTime();
      const actorName = currentUser?.name || 'เจ้าหน้าที่ช่าง';
      const targetEmp = payload.targetEmployeeId
        ? employees.find((e) => e.id === payload.targetEmployeeId)
        : undefined;
      const nextRepairs = repairs.map((r) => {
        if (r.id !== id) return r;
        return {
          ...r,
          backupRequest: {
            id: `BKP-OFF-${Date.now()}`,
            requestedById: currentUser?.id,
            requestedByName: actorName,
            requestedAt: nowStr,
            reason: payload.reason,
            targetEmployeeId: targetEmp?.id,
            targetEmployeeName: targetEmp?.name,
            status: targetEmp ? ('RESOLVED' as const) : ('OPEN' as const),
          },
          syncState: 'pending' as const,
          updatedAt: new Date().toISOString(),
        };
      });
      setRepairs(nextRepairs);
      await cacheRepairsOffline(nextRepairs);
      await enqueueOfflineSync({
        id: `backup-${id}-${Date.now()}`,
        kind: 'request_backup',
        label: targetEmp
          ? `เรียกกำลังเสริม ${targetEmp.name} (${id})`
          : `ประกาศเรียกกำลังเสริม (${id})`,
        payload: {
          ticketId: id,
          reason: payload.reason,
          targetEmployeeId: payload.targetEmployeeId,
        },
        createdAt: new Date().toISOString(),
      });
      showToast(`บันทึกคำขอเรียกกำลังเสริมงาน ${id} ในคิวออฟไลน์แล้ว (จะส่งแจ้งเตือนในแอปทันทีเมื่อต่อเน็ตได้)`);
    };

    if (!isOnline || !authToken || authToken === 'offline-verified') {
      await queueBackupOffline();
      return;
    }

    try {
      const res = await fetch(`/api/repairs/${encodeURIComponent(id)}/backup`, {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ticket?: RepairTicket;
        lineLog?: LineNotificationLog | null;
        error?: string;
        forceLogout?: boolean;
      };
      if (!res.ok || !data.ticket) {
        if (data.forceLogout) handleLogout(data.error);
        throw new Error(data.error || 'ไม่สามารถส่งคำขอเรียกกำลังเสริมได้');
      }
      const nextRepairs = repairs.map((r) => (r.id === id ? data.ticket! : r));
      setRepairs(nextRepairs);
      if (selectedHistoryTicket?.id === id) {
        setSelectedHistoryTicket(data.ticket);
      }
      if (data.lineLog) {
        setLineLogs((prev) => [data.lineLog!, ...prev]);
      }
      await cacheRepairsOffline(nextRepairs);
      showToast(
        payload.targetEmployeeId
          ? `เพิ่มกำลังเสริมและส่งแจ้งเตือนด่วนสำหรับงาน ${id} แล้ว`
          : `ประกาศเรียกกำลังเสริมด่วนสำหรับงาน ${id} แจ้งทีมช่างในแอปแล้ว`
      );
    } catch (err) {
      if (err instanceof TypeError || !navigator.onLine) {
        await queueBackupOffline();
        return;
      }
      throw err;
    }
  };

  const handleJoinBackup = async (id: string): Promise<void> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อเข้าร่วมเป็นกำลังเสริม');
    }
    const res = await fetch(`/api/repairs/${encodeURIComponent(id)}/backup/join`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ticket?: RepairTicket;
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ticket) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ไม่สามารถเข้าร่วมเป็นกำลังเสริมได้');
    }
    const nextRepairs = repairs.map((r) => (r.id === id ? data.ticket! : r));
    setRepairs(nextRepairs);
    if (selectedHistoryTicket?.id === id) {
      setSelectedHistoryTicket(data.ticket);
    }
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    await cacheRepairsOffline(nextRepairs);
    showToast(`เข้าร่วมเป็นกำลังเสริมในงาน ${id} เรียบร้อยแล้ว คุณสามารถร่วมแก้ไขงานได้ทันที`);
  };

  const handleCloseBackup = async (id: string, removeMemberKey?: string): Promise<void> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อจัดการกำลังเสริม');
    }
    const res = await fetch(`/api/repairs/${encodeURIComponent(id)}/backup/close`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(removeMemberKey ? { removeMemberKey } : {}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ticket?: RepairTicket;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ticket) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ไม่สามารถจัดการสถานะกำลังเสริมได้');
    }
    const nextRepairs = repairs.map((r) => (r.id === id ? data.ticket! : r));
    setRepairs(nextRepairs);
    if (selectedHistoryTicket?.id === id) {
      setSelectedHistoryTicket(data.ticket);
    }
    await cacheRepairsOffline(nextRepairs);
    showToast(
      removeMemberKey
        ? `ถอนสิทธิ์กำลังเสริมในงาน ${id} เรียบร้อยแล้ว`
        : `ปิดประกาศเรียกกำลังเสริมของงาน ${id} แล้ว`
    );
  };

  const handleReleaseJob = async (id: string): Promise<void> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อปลดล็อกคืนงาน');
    }
    const res = await fetch(`/api/repairs/${encodeURIComponent(id)}/release`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ticket?: RepairTicket;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ticket) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ไม่สามารถปลดล็อกคืนงานได้');
    }
    const nextRepairs = repairs.map((r) => (r.id === id ? data.ticket! : r));
    setRepairs(nextRepairs);
    if (selectedHistoryTicket?.id === id) {
      setSelectedHistoryTicket(data.ticket);
    }
    await cacheRepairsOffline(nextRepairs);
    showToast(`ปลดล็อกใบงาน ${id} เรียบร้อยแล้ว ช่างคนอื่นสามารถกดรับงานใหม่ได้`);
  };

  const handleSaveRepairSignature = async (
    id: string,
    payload: { signedByName: string; dataUrl: string; rating?: number; feedback?: string }
  ): Promise<{ uploadedToDrive: boolean }> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึกลายเซ็นลูกค้า');
    }
    const res = await fetch(`/api/repairs/${encodeURIComponent(id)}/signature`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ticket?: RepairTicket;
      uploadedToDrive?: boolean;
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ticket) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'บันทึกลายเซ็นไม่สำเร็จ');
    }
    const nextRepairs = repairs.map((r) => (r.id === id ? data.ticket! : r));
    setRepairs(nextRepairs);
    if (selectedHistoryTicket?.id === id) {
      setSelectedHistoryTicket(data.ticket);
    }
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    await cacheRepairsOffline(nextRepairs);
    showToast(
      payload.rating
        ? `บันทึกลายเซ็นและคะแนนความพึงพอใจ (${payload.rating} ดาว) งาน ${id} เรียบร้อยแล้ว`
        : `บันทึกลายเซ็นรับมอบงาน ${id} เรียบร้อยแล้ว`
    );
    return { uploadedToDrive: Boolean(data.uploadedToDrive) };
  };

  // --- One-Click Parts Usage inside Repair Job ---
  const handleWithdrawPartForJob = async (payload: {
    jobId: string;
    sku: string;
    qty: number;
    note?: string;
    idempotencyKey?: string;
  }) => {
    await handleStockTransaction({
      sku: payload.sku,
      type: 'OUT',
      qty: payload.qty,
      refType: 'JOB',
      ref: payload.jobId,
      user: loggedInDisplayName,
      note: payload.note || `เบิกใช้อะไหล่สำหรับใบงาน ${payload.jobId}`,
      clientRequestId:
        payload.idempotencyKey || `JOB-${payload.jobId}-${payload.sku}-${Date.now()}`,
    });
    showToast(
      `เบิกอะไหล่ ${payload.sku} จำนวน ${(Number(payload.qty) || 0).toLocaleString('th-TH')} ชิ้น ผูกใบงาน ${payload.jobId} เรียบร้อยแล้ว`
    );
  };

  const handleReturnPartForJob = async (payload: {
    jobId: string;
    sku: string;
    qty: number;
    note?: string;
    idempotencyKey?: string;
  }) => {
    await handleStockTransaction({
      sku: payload.sku,
      type: 'IN',
      qty: payload.qty,
      refType: 'JOB',
      ref: payload.jobId,
      user: loggedInDisplayName,
      note: payload.note || `คืนอะไหล่จากใบงาน ${payload.jobId}`,
      clientRequestId:
        payload.idempotencyKey || `RET-${payload.jobId}-${payload.sku}-${Date.now()}`,
    });
    showToast(
      `คืนอะไหล่ ${payload.sku} จำนวน ${(Number(payload.qty) || 0).toLocaleString('th-TH')} ชิ้น เข้าคลังหลักเรียบร้อยแล้ว`
    );
  };

  // --- Preventive Maintenance (PM_Schedules) ---
  const handleCreatePm = async (payload: {
    title: string;
    assetId?: string;
    department: string;
    branch?: string;
    issueGroup: string;
    frequencyDays: number;
    nextDueDate: string;
    scheduledDaysOfMonth?: number[];
    assignedTechnician?: string;
    checklistNote?: string;
    industryType?: IndustryType;
    templateId?: string;
    customFields?: Record<string, string>;
  }): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') {
      showToast('กรุณาเชื่อมต่อออนไลน์เพื่อสร้างแผนบำรุงรักษา (PM)');
      return false;
    }
    const res = await fetch('/api/pm', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      pm?: PMSchedule;
      pmSchedules?: PMSchedule[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'สร้างแผนบำรุงรักษาไม่สำเร็จ');
      return false;
    }
    if (Array.isArray(data.pmSchedules)) {
      setPmSchedules(data.pmSchedules);
      await cachePmSchedulesOffline(data.pmSchedules);
    } else if (data.pm) {
      setPmSchedules((prev) => {
        const next = [data.pm!, ...prev];
        void cachePmSchedulesOffline(next);
        return next;
      });
    }
    showToast(`สร้างแผนบำรุงรักษา ${data.pm?.title || ''} เรียบร้อยแล้ว`);
    return true;
  };

  const handleBatchImportPm = async (
    items: PmImportRow[]
  ): Promise<{
    ok: boolean;
    createdCount?: number;
    updatedCount?: number;
    deduplicatedCount?: number;
    syncLabel?: string;
    error?: string;
  }> => {
    const actorUser = currentUserRef.current || currentUser;
    const adapter = createCoreDataAdapter({ authToken: authToken || '' });
    const result = await adapter.batchImportPmSchedules(items, pmSchedules, {
      id: actorUser?.id || 'ADMIN',
      name: actorUser?.name || 'Admin',
      role: actorUser?.orgRole || actorUser?.accessRole || 'Admin',
    });
    if (result.forceLogout) {
      handleLogout(result.error);
      return { ok: false, error: result.error || 'เซสชันหมดอายุ' };
    }
    if (!result.ok) {
      return { ok: false, error: result.error || 'นำเข้าแผนบำรุงรักษาไม่สำเร็จ' };
    }
    setPmSchedules(result.pmSchedules);
    await cachePmSchedulesOffline(result.pmSchedules);
    showToast(
      `นำเข้าแผน PM สำเร็จ (เพิ่มใหม่ ${result.createdCount} / อัปเดต ${result.updatedCount} รายการ) [${result.syncLabel}]`
    );
    return {
      ok: true,
      createdCount: result.createdCount,
      updatedCount: result.updatedCount,
      deduplicatedCount: result.deduplicatedCount,
      syncLabel: result.syncLabel,
    };
  };

  const handleUpdatePm = async (
    id: string,
    payload: Partial<{
      title: string;
      assetId: string;
      department: string;
      branch: string;
      issueGroup: string;
      frequencyDays: number;
      nextDueDate: string;
      scheduledDaysOfMonth: number[];
      assignedTechnician: string;
      checklistNote: string;
      status: PMStatus;
      industryType: IndustryType;
      templateId: string;
      customFields: Record<string, string>;
    }>
  ): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') {
      showToast('กรุณาเชื่อมต่อออนไลน์เพื่อแก้ไขแผนบำรุงรักษา');
      return false;
    }
    const res = await fetch(`/api/pm/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      pm?: PMSchedule;
      pmSchedules?: PMSchedule[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'อัปเดตแผนบำรุงรักษาไม่สำเร็จ');
      return false;
    }
    if (Array.isArray(data.pmSchedules)) {
      setPmSchedules(data.pmSchedules);
    } else if (data.pm) {
      setPmSchedules((prev) => prev.map((p) => (p.id === id ? data.pm! : p)));
    }
    showToast('อัปเดตแผนบำรุงรักษาเรียบร้อยแล้ว');
    return true;
  };

  const handleDeletePm = async (id: string): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') return false;
    const res = await fetch(`/api/pm/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      pmSchedules?: PMSchedule[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'ลบแผนบำรุงรักษาไม่สำเร็จ');
      return false;
    }
    setPmSchedules(Array.isArray(data.pmSchedules) ? data.pmSchedules : pmSchedules.filter((p) => p.id !== id));
    showToast('ลบแผนบำรุงรักษาเรียบร้อยแล้ว');
    return true;
  };

  const handleConvertPmToJob = async (id: string): Promise<string | null> => {
    if (!authToken || authToken === 'offline-verified') {
      showToast('กรุณาเชื่อมต่อออนไลน์เพื่อสร้างใบงานจากแผน PM');
      return null;
    }
    const res = await fetch(`/api/pm/${encodeURIComponent(id)}/convert-to-job`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ticket?: RepairTicket;
      pm?: PMSchedule;
      pmSchedules?: PMSchedule[];
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ticket) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'สร้างใบงานจากแผน PM ไม่สำเร็จ');
      return null;
    }
    const nextRepairs = [data.ticket, ...repairs];
    setRepairs(nextRepairs);
    await cacheRepairsOffline(nextRepairs);
    if (Array.isArray(data.pmSchedules)) {
      setPmSchedules(data.pmSchedules);
    } else if (data.pm) {
      setPmSchedules((prev) => prev.map((p) => (p.id === id ? data.pm! : p)));
    }
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    showToast(`สร้างใบงานซ่อม ${data.ticket.id} จากแผน PM และเลื่อนรอบถัดไปเรียบร้อยแล้ว`);
    return data.ticket.id;
  };

  const handleCompletePmChecklist = async (
    id: string,
    payload: {
      checkedItems: string[];
      totalItems: number;
      note?: string;
      completedDate: string;
      photoDataUrl?: string;
    }
  ): Promise<boolean> => {
    const queuePmOffline = async () => {
      const target = pmSchedules.find((p) => p.id === id);
      const nextPms = pmSchedules.map((p) =>
        p.id === id
          ? {
              ...p,
              lastCompletedAt: payload.completedDate,
              updatedAt: new Date().toISOString(),
            }
          : p
      );
      setPmSchedules(nextPms);
      await cachePmSchedulesOffline(nextPms);
      await enqueueOfflineSync({
        id: `pm-done-${id}-${Date.now()}`,
        kind: 'complete_pm',
        label: `ตรวจเช็ก PM ${target?.title || id}`,
        payload: { pmId: id, ...payload },
        createdAt: new Date().toISOString(),
      });
      showToast(`เก็บผลตรวจเช็ก PM ${target?.title || id} ในคิวออฟไลน์แล้ว (จะซิงก์ทันทีเมื่อต่อเน็ตได้)`);
      return true;
    };

    if (!isOnline || !authToken || authToken === 'offline-verified') {
      return await queuePmOffline();
    }
    try {
      const res = await fetch(`/api/pm/${encodeURIComponent(id)}/complete`, {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ticket?: RepairTicket;
        pmSchedules?: PMSchedule[];
        lineLog?: LineNotificationLog | null;
        error?: string;
        forceLogout?: boolean;
      };
      if (!res.ok) {
        if (data.forceLogout) handleLogout(data.error);
        showToast(data.error || 'บันทึกตรวจเช็ก PM ไม่สำเร็จ');
        return false;
      }
      if (data.ticket) {
        const nextRepairs = [data.ticket, ...repairs];
        setRepairs(nextRepairs);
        await cacheRepairsOffline(nextRepairs);
      }
      if (Array.isArray(data.pmSchedules)) {
        setPmSchedules(data.pmSchedules);
        await cachePmSchedulesOffline(data.pmSchedules);
      }
      if (data.lineLog) {
        setLineLogs((prev) => [data.lineLog!, ...prev]);
      }
      showToast('บันทึกผลตรวจเช็ก PM ดิจิทัล & เลื่อนรอบถัดไปเรียบร้อยแล้ว');
      return true;
    } catch (err) {
      if (err instanceof TypeError || !navigator.onLine) {
        return await queuePmOffline();
      }
      showToast('บันทึกตรวจเช็ก PM ไม่สำเร็จ');
      return false;
    }
  };

  // --- Utility Meters & Readings (น้ำ-ไฟ) ---
  const handleCreateMeter = async (payload: {
    code?: string;
    name: string;
    type: UtilityMeterType;
    location: string;
    unit?: string;
    unitRate: number;
    lastReading: number;
    warningThreshold?: number;
    note?: string;
  }): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') {
      showToast('กรุณาเชื่อมต่อออนไลน์เพื่อเพิ่มจุดมิเตอร์ใหม่');
      return false;
    }
    const res = await fetch('/api/utilities/meters', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      meter?: UtilityMeter;
      meters?: UtilityMeter[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'เพิ่มจุดมิเตอร์ไม่สำเร็จ');
      return false;
    }
    const nextMeters = Array.isArray(data.meters)
      ? data.meters
      : data.meter
        ? [data.meter, ...utilityMeters]
        : utilityMeters;
    setUtilityMeters(nextMeters);
    await cacheUtilitiesOffline(nextMeters, utilityReadings);
    showToast(`เพิ่มจุดมิเตอร์ ${data.meter?.name || ''} เรียบร้อยแล้ว`);
    return true;
  };

  const handleSeedDefaultMeters = async (): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') {
      showToast('กรุณาเชื่อมต่อออนไลน์เพื่อสร้างมิเตอร์ตั้งต้น');
      return false;
    }
    const res = await fetch('/api/utilities/meters/seed-defaults', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      meters?: UtilityMeter[];
      error?: string;
    };
    if (!res.ok) {
      showToast(data.error || 'สร้างมิเตอร์ตั้งต้นไม่สำเร็จ');
      return false;
    }
    if (Array.isArray(data.meters)) {
      setUtilityMeters(data.meters);
      await cacheUtilitiesOffline(data.meters, utilityReadings);
    }
    showToast('สร้างมิเตอร์ตั้งต้น (ไฟฟ้าหลัก + ประปาหลัก) เรียบร้อยแล้ว');
    return true;
  };

  const handleUpdateMeter = async (
    id: string,
    payload: Partial<{
      name: string;
      location: string;
      unitRate: number;
      warningThreshold: number | null;
      status: 'ACTIVE' | 'INACTIVE';
      note: string;
    }>
  ): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') {
      showToast('กรุณาเชื่อมต่อออนไลน์เพื่อแก้ไขข้อมูลมิเตอร์');
      return false;
    }
    const res = await fetch(`/api/utilities/meters/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      meters?: UtilityMeter[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'แก้ไขมิเตอร์ไม่สำเร็จ');
      return false;
    }
    if (Array.isArray(data.meters)) {
      setUtilityMeters(data.meters);
      await cacheUtilitiesOffline(data.meters, utilityReadings);
    }
    showToast('อัปเดตข้อมูลมิเตอร์เรียบร้อยแล้ว');
    return true;
  };

  const handleDeleteMeter = async (id: string): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') return false;
    const res = await fetch(`/api/utilities/meters/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      meters?: UtilityMeter[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'ลบจุดมิเตอร์ไม่สำเร็จ');
      return false;
    }
    if (Array.isArray(data.meters)) {
      setUtilityMeters(data.meters);
      await cacheUtilitiesOffline(data.meters, utilityReadings);
    }
    showToast('ลบจุดมิเตอร์เรียบร้อยแล้ว');
    return true;
  };

  const handleRecordReading = async (payload: {
    meterId: string;
    currentReading?: number;
    readingDate: string;
    allowRollover?: boolean;
    note?: string;
    photoDataUrl?: string;
    ocrRawReading?: string;
    status?: 'PENDING_OCR';
  }): Promise<boolean> => {
    const targetMeter = utilityMeters.find((m) => m.id === payload.meterId);
    const isPendingOcr = payload.status === 'PENDING_OCR';
    const queueReadingOffline = async () => {
      if (!targetMeter) return false;
      const currentReading = isPendingOcr ? 0 : Number(payload.currentReading);
      if (!isPendingOcr && (!Number.isFinite(currentReading) || currentReading < 0)) return false;
      const usage = Math.max(
        0,
        Number(
          (currentReading < targetMeter.lastReading && payload.allowRollover
            ? currentReading
            : currentReading - targetMeter.lastReading
          ).toFixed(2)
        )
      );
      const optimisticReading: UtilityMeterReading = {
        id: `RD-OFF-${Date.now()}`,
        meterId: targetMeter.id,
        meterCode: targetMeter.code,
        meterName: targetMeter.name,
        meterType: targetMeter.type,
        location: targetMeter.location,
        readingDate: payload.readingDate,
        previousReading: targetMeter.lastReading,
        currentReading,
        usage,
        unit: targetMeter.unit,
        unitRate: targetMeter.unitRate,
        estimatedCost: Number((usage * targetMeter.unitRate).toFixed(2)),
        anomalyFlag:
          targetMeter.warningThreshold && usage >= targetMeter.warningThreshold
            ? 'HIGH_SPIKE'
            : 'NORMAL',
        photoUrl: payload.photoDataUrl,
        ocrRawReading: payload.ocrRawReading,
        status: isPendingOcr ? 'PENDING_OCR' : 'RECORDED',
        recordedBy: currentUser?.name || 'เจ้าหน้าที่',
        note: payload.note,
        syncState: 'pending',
        createdAt: new Date().toISOString(),
      };
      const nextMeters = isPendingOcr
        ? utilityMeters
        : utilityMeters.map((m) =>
            m.id === targetMeter.id
              ? { ...m, lastReading: currentReading, lastReadingDate: payload.readingDate }
              : m
          );
      const nextReadings = [optimisticReading, ...utilityReadings];
      setUtilityMeters(nextMeters);
      setUtilityReadings(nextReadings);
      await cacheUtilitiesOffline(nextMeters, nextReadings);
      if (!isPendingOcr) {
        await enqueueOfflineSync({
          id: `util-${targetMeter.id}-${Date.now()}`,
          kind: 'utility_reading',
          label: `จดมิเตอร์ ${targetMeter.code} (${currentReading} ${targetMeter.unit})`,
          payload: { ...payload, currentReading },
          createdAt: new Date().toISOString(),
        });
      }
      showToast(
        isPendingOcr
          ? `บันทึก ${targetMeter.code} เป็น PENDING_OCR แล้ว รอกรอกเลขยืนยัน`
          : `บันทึกเลขมิเตอร์ ${targetMeter.code} ในคิวออฟไลน์แล้ว (จะซิงก์ขึ้นชีตทันทีเมื่อต่อเน็ตได้)`
      );
      return true;
    };

    if (isPendingOcr) return await queueReadingOffline();

    if (!isOnline || !authToken || authToken === 'offline-verified') {
      return await queueReadingOffline();
    }

    try {
      const res = await fetch('/api/utilities/readings', {
        method: 'POST',
        headers: authHeaders(authToken),
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reading?: UtilityMeterReading;
        meters?: UtilityMeter[];
        readings?: UtilityMeterReading[];
        lineLog?: LineNotificationLog | null;
        error?: string;
        forceLogout?: boolean;
      };
      if (!res.ok) {
        if (data.forceLogout) handleLogout(data.error);
        throw new Error(data.error || 'บันทึกเลขมิเตอร์ไม่สำเร็จ');
      }
      const nextMeters = Array.isArray(data.meters) ? data.meters : utilityMeters;
      const nextReadings: UtilityMeterReading[] = (
        Array.isArray(data.readings) ? data.readings : utilityReadings
      ).map((reading) =>
        reading.id === data.reading?.id
          ? {
              ...reading,
              ocrRawReading: payload.ocrRawReading,
              status: (payload.status || 'RECORDED') as UtilityMeterReading['status'],
            }
          : reading
      );
      setUtilityMeters(nextMeters);
      setUtilityReadings(nextReadings);
      await cacheUtilitiesOffline(nextMeters, nextReadings);
      if (data.lineLog) {
        setLineLogs((prev) => [data.lineLog!, ...prev]);
      }
      showToast(
        data.reading?.anomalyFlag === 'HIGH_SPIKE'
          ? `บันทึกเลขมิเตอร์แล้ว · ⚠️ ตรวจพบยอดใช้พุ่งผิดปกติและแจ้งเตือน LINE แล้ว`
          : `บันทึกเลขมิเตอร์ ${data.reading?.meterCode || ''} เรียบร้อยแล้ว (+${data.reading?.usage ?? 0} ${data.reading?.unit || ''})`
      );
      return true;
    } catch (err) {
      if (err instanceof TypeError || !navigator.onLine) {
        return await queueReadingOffline();
      }
      throw err;
    }
  };

  const handleUpdateReading = async (payload: {
    id: string;
    currentReading: number;
    actor: string;
    timestamp: string;
  }): Promise<boolean> => {
    const target = utilityReadings.find((reading) => reading.id === payload.id);
    if (!target) return false;
    const usage = Number(Math.max(0, payload.currentReading - target.previousReading).toFixed(2));
    const updatedReading: UtilityMeterReading = {
      ...target,
      currentReading: payload.currentReading,
      usage,
      estimatedCost: Number((usage * target.unitRate).toFixed(2)),
      status: 'RECORDED',
      editHistory: [
        ...(target.editHistory || []),
        {
          before: target.currentReading,
          after: payload.currentReading,
          actor: payload.actor,
          timestamp: payload.timestamp,
        },
      ],
    };
    const nextReadings = utilityReadings.map((reading) =>
      reading.id === payload.id ? updatedReading : reading
    );
    const latestForMeter = nextReadings
      .filter((reading) => reading.meterId === target.meterId)
      .sort((a, b) =>
        `${b.readingDate}-${b.createdAt}`.localeCompare(`${a.readingDate}-${a.createdAt}`)
      )[0];
    const nextMeters =
      latestForMeter?.id === payload.id
        ? utilityMeters.map((meter) =>
            meter.id === target.meterId
              ? {
                  ...meter,
                  lastReading: payload.currentReading,
                  lastReadingDate: target.readingDate,
                  updatedAt: payload.timestamp,
                }
              : meter
          )
        : utilityMeters;
    setUtilityReadings(nextReadings);
    setUtilityMeters(nextMeters);
    await cacheUtilitiesOffline(nextMeters, nextReadings);
    showToast('ยืนยันเลขมิเตอร์และบันทึกประวัติการแก้แล้ว');
    return true;
  };

  const handleDeleteReading = async (id: string): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') return false;
    const res = await fetch(`/api/utilities/readings/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      meters?: UtilityMeter[];
      readings?: UtilityMeterReading[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'ลบรายการจดมิเตอร์ไม่สำเร็จ');
      return false;
    }
    const nextMeters = Array.isArray(data.meters) ? data.meters : utilityMeters;
    const nextReadings = Array.isArray(data.readings) ? data.readings : utilityReadings;
    setUtilityMeters(nextMeters);
    setUtilityReadings(nextReadings);
    await cacheUtilitiesOffline(nextMeters, nextReadings);
    showToast('ลบรายการจดมิเตอร์และปรับเลขมิเตอร์ล่าสุดเรียบร้อยแล้ว');
    return true;
  };

  const handleSendExecutiveLineSummary = async (monthKey: string): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') {
      showToast('กรุณาเชื่อมต่อออนไลน์เพื่อส่งรายงานผู้บริหารผ่าน LINE');
      return false;
    }
    const res = await fetch('/api/reports/executive-line-summary', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ monthKey }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'ส่งรายงานสรุปผู้บริหารไม่สำเร็จ');
      return false;
    }
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    showToast('ส่งรายงานสรุปผู้บริหาร (ซ่อม + PM + น้ำ/ไฟ) เข้ากลุ่ม LINE เรียบร้อยแล้ว');
    return true;
  };

  const handleSendPmDueAlert = async () => {
    if (!authToken || authToken === 'offline-verified') {
      showToast('กรุณาเชื่อมต่อออนไลน์เพื่อส่งแจ้งเตือน PM');
      return;
    }
    const res = await fetch('/api/pm/due-alert', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      sentCount?: number;
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'ส่งแจ้งเตือน PM ผ่าน LINE ไม่สำเร็จ');
      return;
    }
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
    showToast(
      data.sentCount
        ? `ส่งสรุปแผน PM ใกล้ครบกำหนด (${data.sentCount} รายการ) ผ่าน LINE เรียบร้อยแล้ว`
        : 'ไม่มีแผน PM ที่ครบกำหนดหรือใกล้ถึงกำหนดใน 7 วันนี้'
    );
  };

  // --- Asset QR Tag Registry (Assets) ---
  const handleCreateAsset = async (payload: {
    code?: string;
    name: string;
    category: string;
    department: string;
    locationDetail?: string;
    brandModel?: string;
    serialNumber?: string;
    installedDate?: string;
    warrantyUntil?: string;
    notes?: string;
  }): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') {
      showToast('กรุณาเชื่อมต่อออนไลน์เพื่อเพิ่มทะเบียนเครื่องจักร/อุปกรณ์');
      return false;
    }
    const res = await fetch('/api/assets', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      asset?: AssetRecord;
      assets?: AssetRecord[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'เพิ่มทะเบียนเครื่องจักร/อุปกรณ์ไม่สำเร็จ');
      return false;
    }
    if (Array.isArray(data.assets)) {
      setAssets(data.assets);
    } else if (data.asset) {
      setAssets((prev) => [data.asset!, ...prev]);
    }
    showToast(`เพิ่มทะเบียนอุปกรณ์ ${data.asset?.name || ''} พร้อมรหัส QR เรียบร้อยแล้ว`);
    return true;
  };

  const handleUpdateAsset = async (
    id: string,
    payload: Partial<{
      code: string;
      name: string;
      category: string;
      department: string;
      locationDetail: string;
      brandModel: string;
      serialNumber: string;
      status: AssetStatus;
      notes: string;
    }>
  ): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') {
      showToast('กรุณาเชื่อมต่อออนไลน์เพื่ออัปเดตทะเบียนอุปกรณ์');
      return false;
    }
    const res = await fetch(`/api/assets/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      asset?: AssetRecord;
      assets?: AssetRecord[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'อัปเดตทะเบียนอุปกรณ์ไม่สำเร็จ');
      return false;
    }
    if (Array.isArray(data.assets)) {
      setAssets(data.assets);
    } else if (data.asset) {
      setAssets((prev) => prev.map((a) => (a.id === id ? data.asset! : a)));
    }
    showToast('อัปเดตทะเบียนอุปกรณ์เรียบร้อยแล้ว');
    return true;
  };

  const handleDeleteAsset = async (id: string): Promise<boolean> => {
    if (!authToken || authToken === 'offline-verified') return false;
    const res = await fetch(`/api/assets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      assets?: AssetRecord[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      showToast(data.error || 'ลบทะเบียนอุปกรณ์ไม่สำเร็จ');
      return false;
    }
    setAssets(Array.isArray(data.assets) ? data.assets : assets.filter((a) => a.id !== id));
    showToast('ลบทะเบียนอุปกรณ์เรียบร้อยแล้ว');
    return true;
  };

  // --- GPS On-Site Check-in / Check-out ---
  const handleGpsStampRepair = async (
    id: string,
    payload: { type: 'checkin' | 'checkout'; lat: number; lng: number; accuracy?: number }
  ) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึกพิกัด GPS');
    }
    const res = await fetch(`/api/repairs/${encodeURIComponent(id)}/gps`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      ticket?: RepairTicket;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.ticket) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'บันทึกพิกัด GPS ไม่สำเร็จ');
    }
    setRepairs((prev) => prev.map((r) => (r.id === id ? data.ticket! : r)));
  };

  // --- Billing Invoices / Billing Notes / Tax Invoices & AR Aging ---
  const handleCreateInvoice = async (payload: {
    documentType: InvoiceDocumentType;
    quotationId?: string;
    customerName: string;
    customerCompany?: string;
    customerAddress?: string;
    customerPhone?: string;
    customerTaxId?: string;
    projectTitle: string;
    items: Array<{ description: string; qty: number; unit: string; unitPrice: number }>;
    discountPercent: number;
    vatEnabled: boolean;
    whtRate: number;
    issueDate: string;
    dueDate: string;
    paymentInfo?: string;
    notes?: string;
  }) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อออกเอกสารใบแจ้งหนี้');
    }
    const res = await fetch('/api/invoices', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      invoices?: InvoiceRecord[];
      invoice?: InvoiceRecord;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ออกเอกสารไม่สำเร็จ');
    }
    if (Array.isArray(data.invoices)) setInvoices(data.invoices);
    else if (data.invoice) setInvoices((prev) => [data.invoice!, ...prev]);
    showToast(`ออกเอกสาร ${data.invoice?.id || ''} เรียบร้อยแล้ว`);
  };

  const handleUpdateInvoice = async (
    id: string,
    patch: { paidAmount?: number; status?: string; dueDate?: string; notes?: string }
  ) => {
    if (!authToken || authToken === 'offline-verified') return;
    const res = await fetch(`/api/invoices/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as {
      invoices?: InvoiceRecord[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'อัปเดตสถานะใบแจ้งหนี้ไม่สำเร็จ');
    }
    if (Array.isArray(data.invoices)) setInvoices(data.invoices);
    showToast('อัปเดตสถานะการรับชำระเรียบร้อยแล้ว');
  };

  const handleDeleteInvoice = async (id: string) => {
    if (!authToken || authToken === 'offline-verified') return;
    const res = await fetch(`/api/invoices/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      invoices?: InvoiceRecord[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ลบเอกสารไม่สำเร็จ');
    }
    setInvoices(Array.isArray(data.invoices) ? data.invoices : invoices.filter((i) => i.id !== id));
    showToast('ลบเอกสารใบแจ้งหนี้เรียบร้อยแล้ว');
  };

  const handleSendInvoiceOverdueAlert = async () => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อส่งแจ้งเตือนยอดค้างชำระ');
    }
    const res = await fetch('/api/invoices/overdue-alert', {
      method: 'POST',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      overdueCount?: number;
      unpaidCount?: number;
      lineLog?: LineNotificationLog;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ส่งแจ้งเตือนยอดค้างชำระไม่สำเร็จ');
    }
    if (data.lineLog) setLineLogs((prev) => [data.lineLog!, ...prev]);
    return { ok: true, overdueCount: data.overdueCount || 0, unpaidCount: data.unpaidCount || 0 };
  };

  // --- Annual Maintenance Contracts (MA) ---
  const handleCreateContract = async (payload: {
    contractNo?: string;
    customerName: string;
    customerCompany?: string;
    customerPhone?: string;
    title: string;
    startDate: string;
    endDate: string;
    annualFee: number;
    visitQuota: number;
    slaHours: number;
    notes?: string;
  }) => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อเพิ่มสัญญา MA');
    }
    const res = await fetch('/api/contracts', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      contracts?: MAContract[];
      contract?: MAContract;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'เพิ่มสัญญา MA ไม่สำเร็จ');
    }
    if (Array.isArray(data.contracts)) setContracts(data.contracts);
    else if (data.contract) setContracts((prev) => [data.contract!, ...prev]);
    showToast(`บันทึกสัญญา ${data.contract?.contractNo || ''} เรียบร้อยแล้ว`);
  };

  const handleUpdateContract = async (id: string, patch: Partial<MAContract>) => {
    if (!authToken || authToken === 'offline-verified') return;
    const res = await fetch(`/api/contracts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: authHeaders(authToken),
      body: JSON.stringify(patch),
    });
    const data = (await res.json().catch(() => ({}))) as {
      contracts?: MAContract[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'อัปเดตสัญญา MA ไม่สำเร็จ');
    }
    if (Array.isArray(data.contracts)) setContracts(data.contracts);
    showToast('อัปเดตข้อมูลสัญญา MA เรียบร้อยแล้ว');
  };

  const handleDeleteContract = async (id: string) => {
    if (!authToken || authToken === 'offline-verified') return;
    const res = await fetch(`/api/contracts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      contracts?: MAContract[];
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ลบสัญญา MA ไม่สำเร็จ');
    }
    setContracts(Array.isArray(data.contracts) ? data.contracts : contracts.filter((c) => c.id !== id));
    showToast('ลบสัญญา MA เรียบร้อยแล้ว');
  };

  const handleSendContractExpiringAlert = async () => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อส่งแจ้งเตือนสัญญา MA ใกล้หมดอายุ');
    }
    const res = await fetch('/api/contracts/expiring-alert', {
      method: 'POST',
      headers: authHeaders(authToken),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      expiringCount?: number;
      lineLog?: LineNotificationLog;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ส่งแจ้งเตือนสัญญา MA ใกล้หมดอายุไม่สำเร็จ');
    }
    if (data.lineLog) setLineLogs((prev) => [data.lineLog!, ...prev]);
    return { ok: true, expiringCount: data.expiringCount || 0 };
  };

  // --- Phase 2: Quotation PDF, Shareable Customer Link & Payments Ledger ---
  const handleGenerateQuotationPdf = async (
    id: string
  ): Promise<{ publicViewToken: string; pdfShareUrl: string | null; uploadedToDrive: boolean }> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อสร้าง PDF และลิงก์ลูกค้า');
    }
    const res = await fetch(`/api/quotations/${encodeURIComponent(id)}/pdf`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      quotation?: Quotation;
      publicViewToken?: string;
      pdfShareUrl?: string | null;
      uploadedToDrive?: boolean;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.quotation || !data.publicViewToken) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'สร้าง PDF / ลิงก์แชร์ไม่สำเร็จ');
    }
    const next = quotations.map((q) => (q.id === id ? data.quotation! : q));
    setQuotations(next);
    await cacheQuotationsOffline(next);
    return {
      publicViewToken: data.publicViewToken,
      pdfShareUrl: data.pdfShareUrl || null,
      uploadedToDrive: Boolean(data.uploadedToDrive),
    };
  };

  const handleRecordPayment = async (payload: {
    quotationId: string;
    paymentType: PaymentType;
    paymentMethod: PaymentMethod;
    amount: number;
    note?: string;
  }): Promise<void> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึกรับชำระเงิน');
    }
    const res = await fetch('/api/payments', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      payment?: PaymentRecord;
      quotation?: Quotation;
      lineLog?: LineNotificationLog | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.payment) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'บันทึกรับชำระเงินไม่สำเร็จ');
    }
    setPayments((prev) => [data.payment!, ...prev]);
    if (data.quotation) {
      const nextQts = quotations.map((q) => (q.id === data.quotation!.id ? data.quotation! : q));
      setQuotations(nextQts);
      await cacheQuotationsOffline(nextQts);
    }
    if (data.lineLog) {
      setLineLogs((prev) => [data.lineLog!, ...prev]);
    }
  };

  const handleVoidPayment = async (paymentId: string, reason?: string): Promise<void> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อยกเลิกรายการชำระเงิน');
    }
    const res = await fetch(`/api/payments/${encodeURIComponent(paymentId)}/void`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({ reason }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      payment?: PaymentRecord;
      quotation?: Quotation | null;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.payment) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ยกเลิกรายการชำระเงินไม่สำเร็จ');
    }
    setPayments((prev) => prev.map((p) => (p.id === paymentId ? data.payment! : p)));
    if (data.quotation) {
      const nextQts = quotations.map((q) => (q.id === data.quotation!.id ? data.quotation! : q));
      setQuotations(nextQts);
      await cacheQuotationsOffline(nextQts);
    }
    showToast(`ยกเลิกรายการชำระเงิน ${paymentId} เรียบร้อยแล้ว`);
  };

  const handleGenerateReceiptPdf = async (
    paymentId: string
  ): Promise<{ receiptPdfUrl: string | null; publicViewToken: string; uploadedToDrive: boolean }> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อสร้างใบเสร็จ PDF');
    }
    const res = await fetch(`/api/payments/${encodeURIComponent(paymentId)}/receipt-pdf`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      payment?: PaymentRecord;
      receiptPdfUrl?: string | null;
      publicViewToken?: string;
      uploadedToDrive?: boolean;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.payment) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'สร้างใบเสร็จ PDF ไม่สำเร็จ');
    }
    setPayments((prev) => prev.map((p) => (p.id === paymentId ? data.payment! : p)));
    return {
      receiptPdfUrl: data.receiptPdfUrl || null,
      publicViewToken: data.publicViewToken || '',
      uploadedToDrive: Boolean(data.uploadedToDrive),
    };
  };

  // --- Phase 3: Admin Profit Summary & Job Expenses ---
  const handleRefreshProfitReport = useCallback(
    async (range: { from?: string; to?: string }) => {
      if (!authToken || authToken === 'offline-verified') return;
      setLoadingProfit(true);
      try {
        const params = new URLSearchParams();
        if (range.from) params.set('from', range.from);
        if (range.to) params.set('to', range.to);
        const query = params.toString() ? `?${params.toString()}` : '';
        const res = await fetch(`/api/finance/profit-summary${query}`, {
          headers: { Authorization: `Bearer ${authToken}` },
          cache: 'no-store',
        });
        const data = (await res.json().catch(() => ({}))) as {
          report?: ProfitSummaryReport;
          error?: string;
          forceLogout?: boolean;
        };
        if (!res.ok) {
          if (data.forceLogout) handleLogout(data.error);
          return;
        }
        if (data.report) {
          setProfitReport(data.report);
        }
      } finally {
        setLoadingProfit(false);
      }
    },
    [authToken, handleLogout]
  );

  const handleCreateExpense = async (payload: {
    jobId: string;
    category: JobExpenseCategory;
    description: string;
    amount: number;
  }): Promise<void> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อบันทึกต้นทุนงาน');
    }
    const res = await fetch('/api/expenses', {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      expense?: JobExpense;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.expense) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'บันทึกต้นทุนไม่สำเร็จ');
    }
    setExpenses((prev) => [data.expense!, ...prev]);
    await handleRefreshProfitReport({});
  };

  const handleVoidExpense = async (id: string): Promise<void> => {
    if (!authToken || authToken === 'offline-verified') {
      throw new Error('กรุณาเชื่อมต่อออนไลน์เพื่อยกเลิกรายการต้นทุน');
    }
    const res = await fetch(`/api/expenses/${encodeURIComponent(id)}/void`, {
      method: 'POST',
      headers: authHeaders(authToken),
      body: JSON.stringify({}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      expense?: JobExpense;
      error?: string;
      forceLogout?: boolean;
    };
    if (!res.ok || !data.expense) {
      if (data.forceLogout) handleLogout(data.error);
      throw new Error(data.error || 'ยกเลิกรายการต้นทุนไม่สำเร็จ');
    }
    setExpenses((prev) => prev.map((e) => (e.id === id ? data.expense! : e)));
    await handleRefreshProfitReport({});
  };

  const activeEmployee = employees.find((e) => e.id === activeEmployeeId) || employees[0];
  const loggedInDisplayName = currentUser?.name || activeEmployee?.name || 'ผู้ใช้งาน';
  const isAdmin = currentUser?.accessRole === 'Admin';
  const isDeptHead = currentUser?.accessRole === 'Dept Head';
  const canViewFinancials = isAdmin || Boolean(currentUser?.granular?.canViewFinancials);
  const visibleBottomNav = NAV_ITEMS.filter((item) => canAccessView(currentUser, item.id));
  const hasAnyPermission =
    isAdmin || Boolean(currentUser && currentUser.permissions && currentUser.permissions.length > 0);

  const currentEmployeeRecord = useMemo(() => {
    if (!currentUser) return undefined;
    const myUid = (currentUser.id || '').trim().toLowerCase();
    const myName = (currentUser.name || '').trim().toLowerCase();
    return employees.find(
      (e) =>
        (e.userId && e.userId.trim().toLowerCase() === myUid) ||
        (myUid && e.id.trim().toLowerCase() === myUid) ||
        (myName && e.name.trim().toLowerCase() === myName)
    );
  }, [currentUser, employees]);

  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    repairs.forEach((r) => {
      if (r.branch && r.branch.trim()) set.add(r.branch.trim());
    });
    employees.forEach((e) => {
      if (e.branch && e.branch.trim()) set.add(e.branch.trim());
    });
    products.forEach((p) => {
      if (p.branch && p.branch.trim()) set.add(p.branch.trim());
    });
    pmSchedules.forEach((p) => {
      if (p.branch && p.branch.trim()) set.add(p.branch.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [repairs, employees, products, pmSchedules]);

  const urgentJobsSummary = useMemo(() => {
    let unassignedPendingCount = 0;
    let openBackupCount = 0;
    for (const r of repairs) {
      if (r.status === 'ดำเนินการเสร็จสิ้น') continue;
      const isUnassigned = !r.claimedByUserId && !r.claimedByEmployeeId && !r.technician?.trim();
      if (isUnassigned && r.status === 'รอดำเนินการ') {
        unassignedPendingCount += 1;
      }
      if (r.backupRequest?.status === 'OPEN') {
        openBackupCount += 1;
      }
    }
    return {
      unassignedPendingCount,
      openBackupCount,
      urgentJobsCount: unassignedPendingCount + openBackupCount,
    };
  }, [repairs]);

  // Auto-load Admin financial profit summary when opening Summary Report view
  useEffect(() => {
    if (isAdmin && authToken && authToken !== 'offline-verified' && activeView === 'summary') {
      void handleRefreshProfitReport({});
    }
  }, [isAdmin, authToken, activeView, handleRefreshProfitReport]);

  // Fail-Closed SaaS Suspension Overlay (when Owner_Billing.System_Status === 'SUSPENDED')
  if (systemSuspended) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F7FB] px-4 py-10 text-slate-900">
        <div className="w-full max-w-md rounded-3xl border border-red-200 bg-white p-7 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <p className="mt-4 text-xs font-bold uppercase tracking-wider text-slate-400">
            {branding.companyName}
          </p>
          <h1 className="mt-1.5 text-lg font-extrabold text-slate-900">
            ระงับการใช้งานระบบชั่วคราว
          </h1>
          <p className="mt-2.5 rounded-2xl border border-red-100 bg-red-50/70 px-4 py-3 text-sm leading-relaxed text-red-800">
            {systemSuspended.message}
          </p>
          <p className="mt-3 text-xs text-slate-500">
            ข้อมูลทั้งหมดในฐานข้อมูลของท่านยังคงถูกเก็บรักษาไว้อย่างปลอดภัย ไม่มีการลบหรือแก้ไขข้อมูลใด ๆ
          </p>
          <button
            type="button"
            disabled={checkingSuspended}
            onClick={() => void handleCheckSuspensionStatus()}
            className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${checkingSuspended ? 'animate-spin' : ''}`} />
            {checkingSuspended ? 'กำลังตรวจสอบสถานะระบบ...' : 'ตรวจสอบสถานะอีกครั้ง'}
          </button>
        </div>
      </div>
    );
  }

  // Public shareable Quotation / Receipt view (?doc=<token>) — accessible without login
  if (publicDocToken) {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        <PublicDocumentView
          token={publicDocToken}
          branding={branding}
          onExitToApp={() => {
            setPublicDocToken(null);
            if (typeof window !== 'undefined') {
              const url = new URL(window.location.href);
              url.searchParams.delete('doc');
              window.history.replaceState({}, '', url.pathname + url.search);
            }
          }}
        />
      </Suspense>
    );
  }

  if (!authToken && publicCustomerMode) {
    return (
      <Suspense fallback={<ViewLoadingFallback />}>
        <CustomerRepairView
          isOnline={isOnline}
          isStandalonePublic={true}
          branding={branding}
          onExitToStaff={() => {
            setLockScreenInitialMode('staff');
            setPublicCustomerMode(false);
            if (typeof window !== 'undefined') {
              const url = new URL(window.location.href);
              const hadCustomerParams =
                url.searchParams.has('mode') ||
                url.searchParams.has('asset') ||
                url.searchParams.has('asset_id');
              if (hadCustomerParams) {
                url.searchParams.delete('mode');
                url.searchParams.delete('asset');
                url.searchParams.delete('asset_id');
                window.history.replaceState({}, '', url.pathname + url.search);
              } else if (readGalaxyHistoryState()?.galaxyPublicCustomer) {
                window.history.back();
              }
            }
          }}
        />
      </Suspense>
    );
  }

  if (!authToken) {
    return (
      <AppLockScreen
        authStatus={authStatus}
        branding={branding}
        isOnline={isOnline}
        logoutNotice={logoutNotice}
        initialMode={lockScreenInitialMode}
        onSuspended={(message) => {
          setSystemSuspended({ message });
        }}
        onUnlocked={(token, user, synced, attendance) => {
          setLogoutNotice(null);
          setLockScreenInitialMode('customer');
          historySeededRef.current = false;
          const effectiveUser = user ? applyRemotePolicyToUser(user, remotePolicy) : undefined;
          const initialView = effectiveUser ? getFirstAllowedView(effectiveUser) : 'home';
          if (effectiveUser) {
            setCurrentUser(effectiveUser);
            setActiveView(initialView);
          }
          setAuthToken(token);
          if (typeof synced === 'boolean') {
            setSheetUsersSynced(synced);
          }
          if (attendance?.activeLog) {
            setActiveAttendanceLog(attendance.activeLog);
          }
          if (attendance?.autoClosedLogs && attendance.autoClosedLogs.length > 0) {
            showToast(
              `ปิดรอบทำงานค้างจากวันก่อนอัตโนมัติ (AUTO_CLOSED) ${attendance.autoClosedLogs.length} รายการ และเปิดรอบการทำงานวันนี้แล้ว`
            );
          } else if (attendance?.activeLog && !attendance.reusedExisting) {
            showToast(
              `ลงเวลาเข้างานอัตโนมัติสำเร็จ (${attendance.activeLog.loginAt.slice(11, 16)} น.)`
            );
          }
        }}
        onOpenCustomerPortal={() => {
          pushGalaxyHistory({ galaxyPublicCustomer: true });
          setPublicCustomerMode(true);
        }}
      />
    );
  }

  return (
    <div className="app-main-shell min-h-[100dvh] min-w-0 overflow-x-clip bg-[#F4F7FB] text-slate-900">
      <div className="flex min-h-[100dvh]">
        {/* Desktop Sidebar */}
        <aside className="no-print hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-white p-5 lg:flex">
          <div>
            <div className="flex items-center gap-3 px-2 pb-6">
              <img
                src={branding.logoUrl || '/icon.svg'}
                alt={branding.companyName}
                referrerPolicy="no-referrer"
                className="h-10 w-10 rounded-xl object-contain bg-white border border-slate-100 p-0.5"
              />
              <div className="min-w-0">
                <div className="truncate text-base font-extrabold leading-tight text-slate-900">
                  {branding.companyName}
                </div>
                <div className="truncate text-[11px] font-medium text-slate-500">
                  {branding.companySubtitle || 'Service & Cloud Sync'}
                </div>
              </div>
            </div>

            <nav aria-label="เมนูหลัก" className="space-y-1">
              {NAV_ITEMS.filter((item) => canAccessView(currentUser, item.id)).map(
                ({ id, label, Icon }) => {
                  const isActive = activeView === id;
                  const showUrgentBadge = id === 'staff' && urgentJobsSummary.urgentJobsCount > 0;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => navigateTo(id)}
                      style={isActive ? { backgroundColor: branding.primaryColor || '#0B3D91' } : undefined}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-3.5 text-sm font-semibold transition ${
                        isActive
                          ? 'text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{label}</span>
                      </span>
                      {showUrgentBadge && (
                        <span
                          data-testid="staff-nav-urgent-badge"
                          className="inline-flex min-w-[22px] items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-extrabold text-white shadow-xs"
                        >
                          {urgentJobsSummary.urgentJobsCount > 99
                            ? '99+'
                            : urgentJobsSummary.urgentJobsCount}
                        </span>
                      )}
                    </button>
                  );
                }
              )}

              {canAccessView(currentUser, 'quotations') && (
                <button
                  type="button"
                  onClick={() => navigateTo('quotations')}
                  style={activeView === 'quotations' ? { backgroundColor: branding.primaryColor || '#0B3D91' } : undefined}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition ${
                    activeView === 'quotations'
                      ? 'text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="h-4 w-4" />
                  <span>ใบเสนอราคา &amp; วางบิล</span>
                </button>
              )}

              {canAccessView(currentUser, 'employees') && (
                <button
                  type="button"
                  onClick={() => navigateTo('employees')}
                  style={
                    activeView === 'employees' || activeView === 'users'
                      ? { backgroundColor: branding.primaryColor || '#0B3D91' }
                      : undefined
                  }
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition ${
                    activeView === 'employees' || activeView === 'users'
                      ? 'text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Users className="h-4 w-4" />
                  <span>พนักงานและสิทธิ์ใช้งาน</span>
                </button>
              )}

              {canAccessView(currentUser, 'form') && (
                <button
                  type="button"
                  onClick={() => navigateTo('form')}
                  style={activeView === 'form' ? { backgroundColor: branding.primaryColor || '#0B3D91' } : undefined}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition ${
                    activeView === 'form'
                      ? 'text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Wrench className="h-4 w-4" />
                  <span>แจ้งซ่อม (เจ้าหน้าที่)</span>
                </button>
              )}

              {canAccessView(currentUser, 'customer') && (
                <button
                  type="button"
                  onClick={() => navigateTo('customer')}
                  style={activeView === 'customer' ? { backgroundColor: branding.primaryColor || '#0B3D91' } : undefined}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition ${
                    activeView === 'customer'
                      ? 'text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <UserPlus className="h-4 w-4" />
                  <span>ฟอร์มแจ้งซ่อมลูกค้า</span>
                </button>
              )}

              {canAccessView(currentUser, 'settings') && (
                <button
                  type="button"
                  onClick={() => navigateTo('settings')}
                  style={activeView === 'settings' ? { backgroundColor: branding.primaryColor || '#0B3D91' } : undefined}
                  className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition ${
                    activeView === 'settings'
                      ? 'text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Settings className="h-4 w-4" />
                  <span>ความปลอดภัยและคลาวด์</span>
                </button>
              )}
            </nav>
          </div>

          <div className="space-y-2 border-t border-slate-100 pt-4">
            {canAccessView(currentUser, 'settings') && (
              <button
                type="button"
                onClick={() => navigateTo('settings')}
                className={`flex min-h-[42px] w-full flex-col items-start justify-center rounded-xl border px-3 py-1.5 text-left transition ${
                  backupConfig.gasWebAppUrl
                    ? 'border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50'
                    : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/70'
                }`}
              >
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
                    backupConfig.gasWebAppUrl ? 'text-emerald-800' : 'text-slate-700'
                  }`}
                >
                  <Cloud className="h-3.5 w-3.5" />
                  {backupConfig.gasWebAppUrl
                    ? 'Apps Script เชื่อมต่อแล้ว'
                    : 'ตั้งค่า Apps Script URL'}
                </span>
                <span
                  className={`w-full truncate text-[11px] ${
                    backupConfig.gasWebAppUrl ? 'text-emerald-700' : 'text-slate-500'
                  }`}
                >
                  {backupConfig.gasWebAppUrl
                    ? `${backupConfig.spreadsheetName || 'ระบบงานช่าง'} พร้อมซิงก์อัตโนมัติ`
                    : 'วาง Web App URL เพื่อเชื่อมชีต'}
                </span>
              </button>
            )}
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={install}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[#1565C0]/30 bg-blue-50/70 px-3 text-xs font-bold text-[#0B3D91] hover:bg-blue-100/60"
              >
                <Download className="h-4 w-4" />
                ติดตั้งแอปลงเครื่อง
              </button>
            )}
            <button
              type="button"
              onClick={() => handleLogout()}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:border-red-200 hover:text-red-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              ออกจากระบบ ({loggedInDisplayName})
            </button>
          </div>
        </aside>

        {/* Main Viewport Column */}
        <div className="flex min-w-0 flex-1 flex-col print:pb-0">
          {/* Clean, Steady Top App Bar (Zero mobile icon clutter, safe-area aware) */}
          <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md pt-safe">
            <div className="flex h-14 items-center justify-between gap-2 px-3.5 lg:h-16 lg:px-8">
              <div className="flex min-w-0 items-center gap-2.5">
                <img
                  src={branding.logoUrl || '/icon.svg'}
                  alt={branding.companyName}
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 shrink-0 rounded-xl border border-slate-100 bg-white object-contain p-0.5 lg:hidden"
                />
                <h1 className="truncate text-[15px] font-bold tracking-tight text-slate-900 lg:text-lg">
                  {VIEW_TITLES[activeView]}
                </h1>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                {!isOnline && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                    <WifiOff className="h-4 w-4" />
                    <span className="hidden sm:inline">ออฟไลน์</span>
                  </span>
                )}

                {/* Quick In-App Guide Button (Contextual Help, Non-Intrusive) */}
                {currentUser && (
                  <button
                    type="button"
                    data-testid="quick-guide-trigger"
                    onClick={() => {
                      setQuickGuideTopic(null);
                      setQuickGuideOpen(true);
                    }}
                    aria-label="เปิดคู่มือการใช้งานย่อ"
                    title="คู่มือการใช้งานย่อ (Quick Guide)"
                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-600 transition hover:bg-[#F4F7FB] hover:text-[#0B3D91] lg:h-10 lg:w-10 cursor-pointer"
                  >
                    <HelpCircle className="h-[18px] w-[18px]" />
                  </button>
                )}

                {/* Notification Bell (44x44 touch target on phones) */}
                {currentUser && (
                  <button
                    type="button"
                    onClick={() => setNotificationDrawerOpen(true)}
                    aria-label="ศูนย์แจ้งเตือนข้อความและรูปภาพ"
                    className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200/90 bg-white text-slate-700 transition hover:bg-[#F4F7FB] hover:text-[#0B3D91] lg:h-10 lg:w-10 cursor-pointer"
                  >
                    <Bell className="h-[18px] w-[18px]" />
                    {unreadMobileNotificationCount > 0 && (
                      <span className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-bold text-white tabular-nums">
                        {unreadMobileNotificationCount > 99 ? '99+' : unreadMobileNotificationCount}
                      </span>
                    )}
                  </button>
                )}

                {/* Logged-in User Identity Chip (Tappable on mobile to open Quick Menu & Attendance) */}
                {currentUser && (
                  <button
                    type="button"
                    data-testid="logged-in-user-badge"
                    onClick={openQuickCreateSheet}
                    className="inline-flex min-h-[44px] max-w-[140px] items-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50/80 px-2.5 text-xs transition hover:bg-slate-100 sm:max-w-none lg:min-h-[40px] lg:cursor-default lg:hover:bg-slate-50/80"
                  >
                    <ShieldCheck
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isAdmin ? 'text-[#0B3D91]' : 'text-emerald-700'
                      }`}
                    />
                    <span className="truncate font-bold text-slate-900">{currentUser.name}</span>
                    {activeAttendanceLog?.status === 'WORKING' && (
                      <span
                        className="h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                        title={`กำลังปฏิบัติงาน (เข้างาน ${activeAttendanceLog.loginAt})`}
                      />
                    )}
                    <span
                      className={`hidden rounded px-1.5 py-0.5 text-[10px] font-bold sm:inline ${
                        isAdmin ? 'bg-[#0B3D91] text-white' : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {currentUser.accessRole}
                    </span>
                  </button>
                )}

                {canAccessView(currentUser, 'form') && (
                  <button
                    type="button"
                    onClick={() => navigateTo('form')}
                    className="hidden min-h-[40px] items-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#1565C0] lg:inline-flex whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    แจ้งซ่อมใหม่
                  </button>
                )}

                {/* Explicit Logout Button (Clean 44px icon button on phones, labeled on desktop) */}
                <button
                  type="button"
                  data-testid="logout-btn"
                  onClick={() => handleLogout()}
                  aria-label="ออกจากระบบ"
                  className="inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-white text-xs font-bold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 sm:w-auto sm:px-3.5 lg:h-10 whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">ออกจากระบบ</span>
                </button>
              </div>
            </div>
          </header>

          {currentUser && (
            <div
              role="status"
              aria-live="polite"
              className={`no-print border-b px-3.5 py-2 text-xs lg:px-8 ${
                offlineSyncState === 'DLQ_CONFLICT'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : offlineSyncState === 'CLOUD_ACKED'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              <div className="mx-auto flex max-w-7xl items-center gap-2 font-semibold">
                {offlineSyncState === 'DLQ_CONFLICT' ? (
                  <>
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>ค้างใน DLQ — ต้องตรวจสอบข้อมูลก่อนซิงก์ใหม่</span>
                  </>
                ) : offlineSyncState === 'CLOUD_ACKED' ? (
                  <>
                    <Cloud className="h-4 w-4 shrink-0" />
                    <span>ซิงก์ขึ้นคลาวด์แล้ว</span>
                  </>
                ) : (
                  <>
                    <RefreshCw
                      className={`h-4 w-4 shrink-0 ${
                        offlineSyncState === 'SYNCING' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>
                      {offlineSyncState === 'SYNCING'
                        ? 'กำลังซิงก์ข้อมูลออฟไลน์...'
                        : `รอซิงก์ (${pendingOfflineCount} รายการ)`}
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {/* PWA Live New-Version Banner (One-tap update on smartphones & desktop) */}
          {pwaUpdateAvailable && (
            <div
              role="status"
              className="no-print border-b border-blue-200 bg-[#0B3D91] px-3.5 py-2 text-white lg:px-8"
            >
              <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 text-xs">
                <span className="font-semibold">
                  {pendingOfflineCount > 0
                    ? `มีเวอร์ชันใหม่แต่กำลังล็อกอัปเดตจนกว่าจะซิงก์คิว ${pendingOfflineCount} รายการ`
                    : 'มีแอปเวอร์ชันใหม่พร้อมใช้งานแล้ว แตะเพื่ออัปเดตทันที'}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pendingOfflineCount > 0}
                    onClick={() => {
                      if (pwaUpdateFnRef.current) {
                        void pwaUpdateFnRef.current(true);
                      } else {
                        window.location.reload();
                      }
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-3 text-xs font-bold text-[#0B3D91] hover:bg-blue-50 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    อัปเดตเลย
                  </button>
                  <button
                    type="button"
                    aria-label="ปิดแถบอัปเดต"
                    onClick={() => setPwaUpdateAvailable(false)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-blue-100 hover:bg-white/10"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {offlineConflict && (
            <div
              role="dialog"
              aria-modal="true"
              className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4"
            >
              <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
                <h2 className="text-base font-bold text-slate-900">พบข้อมูลชนกัน</h2>
                <p className="mt-2 text-sm text-slate-600">
                  Server มีข้อมูลเวอร์ชัน {offlineConflict.serverVersion} แล้ว
                  ขณะที่รายการค้างส่งเป็นเวอร์ชัน {offlineConflict.item.sync_version}
                  เลือกใช้ข้อมูลล่าสุดของ Server หรือบังคับเขียนทับ
                </p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => void resolveOfflineConflict(false)}
                    className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
                  >
                    ใช้ข้อมูลล่าสุดของ Server
                  </button>
                  <button
                    type="button"
                    onClick={() => void resolveOfflineConflict(true)}
                    className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-700"
                  >
                    บังคับเขียนทับ
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Compact In-App Urgent Alert Strip */}
          {urgentJobsSummary.urgentJobsCount > 0 &&
            urgentJobsSummary.urgentJobsCount !== urgentAlertDismissedCount &&
            canAccessView(currentUser, 'staff') && (
              <div
                role="alert"
                data-testid="urgent-jobs-alert-bar"
                className="no-print relative z-30 pointer-events-auto border-b border-red-200 bg-red-50/95 px-3.5 py-1.5 text-red-950 lg:px-8"
              >
                <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                    <p className="truncate font-bold text-red-900">
                      {urgentJobsSummary.unassignedPendingCount > 0 && (
                        <span>งานใหม่รอรับ {urgentJobsSummary.unassignedPendingCount}</span>
                      )}
                      {urgentJobsSummary.openBackupCount > 0 && (
                        <span>
                          {urgentJobsSummary.unassignedPendingCount > 0 ? ' · ' : ''}
                          ขอกำลังเสริม {urgentJobsSummary.openBackupCount}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      data-testid="urgent-jobs-view-button"
                      onClick={() => {
                        navigateTo('staff');
                        setUrgentJobsFocusSignal((prev) => prev + 1);
                      }}
                      className="relative z-10 pointer-events-auto touch-manipulation min-h-[34px] rounded-lg bg-red-600 px-3 text-[11px] font-bold text-white hover:bg-red-700 active:bg-red-800 whitespace-nowrap cursor-pointer"
                    >
                      ดูงาน ({urgentJobsSummary.urgentJobsCount})
                    </button>
                    <button
                      type="button"
                      aria-label="ซ่อนแถบแจ้งเตือนด่วนชั่วคราว"
                      onClick={() => setUrgentAlertDismissedCount(urgentJobsSummary.urgentJobsCount)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

          {/* Mandatory Temporary Reset PIN Banner */}
          {currentUser?.mustChangePin && (
            <div
              role="alert"
              data-testid="temporary-pin-mandatory-banner"
              className="no-print border-b border-amber-300 bg-amber-50 px-3.5 py-2.5 lg:px-8"
            >
              <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2 text-xs text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="font-bold">
                      คุณเข้าสู่ระบบด้วยรหัส PIN ชั่วคราว (Temporary Reset PIN) — บังคับตั้งรหัส PIN ถาวร 4–6 หลักใหม่ทันที
                    </p>
                    {currentUser.temporaryPinExpiresAt && (
                      <p className="text-[11px] text-amber-800">
                        รหัสชั่วคราวหมดอายุเวลา{' '}
                        {new Date(currentUser.temporaryPinExpiresAt).toLocaleString('th-TH')}
                      </p>
                    )}
                  </div>
                </div>
                {activeView !== 'settings' && (
                  <button
                    type="button"
                    onClick={() => navigateTo('settings')}
                    className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-xl bg-amber-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-800 whitespace-nowrap"
                  >
                    ตั้งรหัส PIN ถาวรใหม่ทันที
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Persistent Offline / Pending Sync Queue Banner */}
          {(!isOnline || pendingOfflineCount > 0 || isFlushingOfflineQueue) && (
            <div
              role="status"
              aria-live="polite"
              data-testid="offline-sync-banner"
              className={`no-print border-b px-3.5 py-1.5 lg:px-8 ${
                !isOnline
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-blue-200 bg-blue-50 text-[#0B3D91]'
              }`}
            >
              <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-2">
                  {!isOnline ? (
                    <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                  ) : (
                    <RefreshCw
                      className={`h-3.5 w-3.5 shrink-0 text-[#1565C0] ${
                        isFlushingOfflineQueue ? 'animate-spin' : ''
                      }`}
                    />
                  )}
                  <span className="truncate font-semibold">
                    {isFlushingOfflineQueue
                      ? `กำลังซิงก์คิวค้างส่ง (${pendingOfflineCount})...`
                      : pendingOfflineCount > 0
                        ? `${!isOnline ? 'ออฟไลน์ · ' : ''}รอซิงก์ ${pendingOfflineCount} รายการ`
                        : 'โหมดออฟไลน์ · บันทึกคิวอัตโนมัติ'}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {pendingOfflineCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowOfflineQueueDetail((v) => !v)}
                      className="min-h-[30px] rounded-lg border border-current/20 bg-white/80 px-2.5 text-[11px] font-bold hover:bg-white whitespace-nowrap cursor-pointer"
                    >
                      {showOfflineQueueDetail ? 'ซ่อน' : `คิว (${pendingOfflineCount})`}
                    </button>
                  )}
                  {isOnline && pendingOfflineCount > 0 && authToken && authToken !== 'offline-verified' && (
                    <button
                      type="button"
                      disabled={isFlushingOfflineQueue}
                      onClick={() => void flushOfflineQueue(authToken)}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-[#0B3D91] px-2.5 text-[11px] font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className={`h-3 w-3 ${isFlushingOfflineQueue ? 'animate-spin' : ''}`} />
                      ซิงก์
                    </button>
                  )}
                </div>
              </div>

              {showOfflineQueueDetail && pendingOfflineItems.length > 0 && (
                <div className="mx-auto mt-2 max-w-7xl rounded-xl border border-current/15 bg-white/95 p-2.5 text-[11px] text-slate-700">
                  <ul className="space-y-1">
                    {pendingOfflineItems.slice(0, 8).map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-2 py-0.5">
                        <span className="truncate font-semibold text-slate-800">
                          • {item.label || item.kind}
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-mono text-[10px] text-slate-500">
                            {item.lastError ? item.lastError : 'รอส่งขึ้นชีต'}
                          </span>
                          <button
                            type="button"
                            disabled={isFlushingOfflineQueue}
                            onClick={() => void removeOfflineSyncItem(item.id)}
                            title="นำรายการนี้ออกจากคิว"
                            className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 cursor-pointer"
                          >
                            ลบ
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {pendingOfflineItems.length > 8 && (
                    <p className="mt-1 text-[10px] text-slate-500">
                      และอีก {pendingOfflineItems.length - 8} รายการ...
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Toast Feedback Banner */}
          {toastMsg && (
            <div className="no-print mx-auto mt-3 w-full max-w-7xl px-3.5 lg:px-8">
              <div
                role={toastType === 'error' ? 'alert' : 'status'}
                className={`rounded-2xl border px-4 py-2.5 text-xs font-semibold ${
                  toastType === 'error'
                    ? 'border-red-300 bg-red-50 text-red-900'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                }`}
              >
                {toastMsg}
              </div>
            </div>
          )}

          {/* Main Content Container (Generous mobile safe-area clearance above bottom bar) */}
          <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 py-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] lg:px-8 lg:py-6 lg:pb-8 print:max-w-none print:p-0">
            {!hasAnyPermission ? (
              <div className="mx-auto mt-10 max-w-md rounded-2xl border border-amber-200 bg-white p-6 text-center shadow-xs">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <h2 className="mt-4 text-base font-bold text-slate-900">
                  ยังไม่ได้กำหนดสิทธิ์เมนูสำหรับบัญชีนี้
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  บัญชี <strong className="text-slate-900">{loggedInDisplayName}</strong> ยังไม่ได้รับสิทธิ์เข้าถึงเมนูใดๆ กรุณาติดต่อ Admin เพื่อเปิดสิทธิ์เมนูที่ต้องการ
                </p>
                <button
                  type="button"
                  onClick={() => handleLogout()}
                  className="mt-5 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-5 py-2 text-xs font-bold text-white hover:bg-[#1565C0]"
                >
                  <LogOut className="h-4 w-4" />
                  ออกจากระบบ
                </button>
              </div>
            ) : (
              <>
                {activeView === 'home' && canAccessView(currentUser, 'home') && (
                  <DashboardView
                    repairs={repairs}
                    products={products}
                    transactions={transactions}
                    lineLogs={lineLogs}
                    backupConfig={backupConfig}
                    branding={branding}
                    gasConnected={Boolean(backupConfig.gasWebAppUrl)}
                    isOnline={isOnline}
                    pendingOfflineCount={pendingOfflineCount}
                    isSyncing={isSyncing}
                    hasBiometric={authStatus.hasBiometric}
                    isInstallable={isInstallable}
                    isInstalled={isInstalled}
                    isIOS={isIOS}
                    activeEmployeeName={loggedInDisplayName}
                    onRenameDisplayName={(nextName) => {
                      const clean = nextName.trim();
                      if (!clean) return;
                      setCurrentUser((prev) => (prev ? { ...prev, name: clean } : prev));
                      showToast(`เปลี่ยนชื่อแสดงผลเป็น "${clean}" เรียบร้อยแล้ว`);
                    }}
                    employeesCount={employees.length}
                    departmentsCount={departments.length}
                    assetsCount={assets.length}
                    quotationsCount={quotations.length}
                    isAdminOrHead={isAdmin || isDeptHead}
                    canAccessView={(view) => canAccessView(currentUser, view)}
                    onNavigate={navigateTo}
                    onOpenQuickGuide={() => {
                      setQuickGuideTopic('setup_rbac');
                      setQuickGuideOpen(true);
                    }}
                    onPullFromGas={async () => {
                      await handlePullFromGas();
                    }}
                    onSyncBackup={handleRequestBackupToSheet}
                    onInstallApp={handleInstallAppClick}
                    onSelectTicketHistory={(ticket) => {
                      setSelectedHistoryTicket(ticket);
                      navigateTo('portal');
                    }}
                  />
                )}

                <Suspense fallback={<ViewLoadingFallback />}>
                  {activeView === 'form' && canAccessView(currentUser, 'form') && (
                    <RepairFormView
                      isOnline={isOnline}
                      defaultReporterName={loggedInDisplayName}
                      defaultCompany={branding.companyName}
                      assets={assets}
                      quotations={quotations}
                      departmentOptions={mergedDepartmentOptions}
                      branchOptions={branchOptions}
                      existingWorkOrderCodes={repairs.map((r) => r.workOrderCode || r.id)}
                      industryProfile={industryProfile}
                      onSubmitRepair={handleSubmitRepair}
                      onCancel={() => navigateTo(getFirstAllowedView(currentUser))}
                    />
                  )}

                  {activeView === 'customer' && canAccessView(currentUser, 'customer') && (
                    <CustomerRepairView
                      isOnline={isOnline}
                      isStandalonePublic={false}
                      branding={branding}
                      onExitToStaff={() => navigateTo(getFirstAllowedView(currentUser))}
                      onTicketSubmitted={() => {
                        if (authToken) {
                          void loadAppData(authToken);
                        }
                      }}
                    />
                  )}

                  {(activeView === 'employees' || activeView === 'users') &&
                    canAccessView(currentUser, 'employees') && (
                      <EmployeesView
                        employees={employees}
                        activeEmployeeId={activeEmployeeId}
                        repairs={repairs}
                        currentUser={currentUser}
                        authToken={authToken || ''}
                        branding={branding}
                        attendanceLogs={attendanceLogs}
                        activeAttendanceLog={activeAttendanceLog}
                        attendancePolicy={attendancePolicy}
                        workShifts={workShifts}
                        departments={departments}
                        archiveStats={attendanceArchiveStats}
                        isAdmin={isAdmin}
                        onRefreshData={
                          authToken
                            ? () => refreshSharedEmployeesAndAttendance(authToken)
                            : undefined
                        }
                        onSaveAttendancePolicy={isAdmin ? handleSaveAttendancePolicy : undefined}
                        onCreateShift={isAdmin ? handleCreateShift : undefined}
                        onUpdateShift={isAdmin ? handleUpdateShift : undefined}
                        onDeleteShift={isAdmin ? handleDeleteShift : undefined}
                        onRunAttendanceArchive={isAdmin ? handleRunAttendanceArchive : undefined}
                        onFetchArchivedAttendance={handleFetchArchivedAttendance}
                        onCreateEmployee={handleCreateEmployee}
                        onUpdateEmployee={handleUpdateEmployee}
                        onSetEmployeePasscode={handleSetEmployeePasscode}
                        onDeleteEmployee={handleDeleteEmployee}
                        onSetActiveEmployee={handleSetActiveEmployee}
                        onCheckIn={handleAttendanceCheckIn}
                        onCheckOut={handleAttendanceCheckOut}
                        onRequestAttendanceAdjust={handleRequestAttendanceAdjust}
                        onAdminUpdateAttendance={handleAdminUpdateAttendance}
                      />
                    )}

                  {activeView === 'staff' && canAccessView(currentUser, 'staff') && (() => {
                    const matchedEmp = currentEmployeeRecord;
                    const activeRepair = repairs.find(
                      (repair) => repair.status !== 'ดำเนินการเสร็จสิ้น'
                    );
                    const matchedEmpRoles = matchedEmp
                      ? Array.isArray(matchedEmp.roles) && matchedEmp.roles.length > 0
                        ? matchedEmp.roles
                        : [matchedEmp.role]
                      : [];
                    const effectiveOperationalRole = normalizeOperationalRole({
                      role: matchedEmp?.role,
                      roles: matchedEmpRoles,
                      userName: currentUser?.name,
                      accessRole: currentUser?.accessRole,
                      remoteRole: remotePolicy?.role || null,
                      isAdmin,
                    });
                    const effectiveDepartment = resolveDefaultDepartmentForRole(
                      effectiveOperationalRole,
                      matchedEmp?.department
                    );
                    const canOverrideJobLock =
                      isAdmin ||
                      isDeptHead ||
                      effectiveOperationalRole === 'CHIEF_ENG' ||
                      effectiveOperationalRole === 'MANAGER' ||
                      effectiveOperationalRole === 'PRESIDENT' ||
                      matchedEmpRoles.some(
                        (r) =>
                          r === 'ผู้ดูแลระบบ' ||
                          r === 'หัวหน้าช่าง' ||
                          r === 'หัวหน้าช่างอาคาร' ||
                          r === 'หัวหน้าแผนกช่าง'
                      );

                    return (
                      <div className="space-y-6">
                        <TechnicianOSView
                          syncState={offlineSyncState}
                          workOrderCode={activeRepair?.id || ''}
                          assetCode={activeRepair?.assetId || ''}
                          authToken={authToken || ''}
                          companyName={branding.companyName}
                          repairs={repairs}
                          pmSchedules={pmSchedules}
                          products={products}
                          transactions={transactions}
                          assets={assets}
                          employees={employees}
                          operationalRole={effectiveOperationalRole}
                          currentDepartment={effectiveDepartment}
                          currentUserName={loggedInDisplayName}
                          isAdmin={isAdmin}
                          onWithdrawPartForJob={handleWithdrawPartForJob}
                          onReturnPartForJob={handleReturnPartForJob}
                          onOpenQuickRepair={() => navigateTo('form')}
                          onOpenQuotations={
                            canAccessView(currentUser, 'quotations')
                              ? () => navigateTo('quotations')
                              : undefined
                          }
                          onNotify={showToast}
                          focusWorkSignal={urgentJobsFocusSignal}
                        />
                        <MeterOcrScanner />
                        <StaffJobsView
                          focusPendingJobsSignal={urgentJobsFocusSignal}
                          repairs={repairs}
                          employees={employees}
                          products={products}
                          transactions={transactions}
                          pmSchedules={pmSchedules}
                          assets={assets}
                          utilityMeters={utilityMeters}
                          utilityReadings={utilityReadings}
                          contracts={contracts}
                          isAdmin={isAdmin}
                          isOnline={isOnline}
                          authToken={authToken || ''}
                          currentUserId={currentUser?.id}
                          currentEmployeeId={matchedEmp?.id}
                          currentUserRole={currentUser?.accessRole}
                          currentUserOrgRole={
                            currentUser?.orgRole || remotePolicy?.role || matchedEmp?.role || ''
                          }
                          currentUserDepartment={matchedEmp?.department || currentUser?.department || ''}
                          canClaimJobs={canClaimRepairJob({
                            id: currentUser?.id,
                            name: currentUser?.name,
                            orgRole: currentUser?.orgRole || remotePolicy?.role || matchedEmp?.role,
                            role: matchedEmp?.role || currentUser?.orgRole,
                            roles: matchedEmpRoles,
                            accessRole: currentUser?.accessRole,
                            department: matchedEmp?.department || currentUser?.department,
                          })}
                          canOverrideJobLock={canOverrideJobLock}
                          currentUserName={loggedInDisplayName}
                          companyName={branding.companyName}
                          departmentOptions={mergedDepartmentOptions}
                          industryProfile={industryProfile}
                          onBatchImportPm={handleBatchImportPm}
                          onClaimJob={
                            canClaimRepairJob({
                              id: currentUser?.id,
                              name: currentUser?.name,
                              orgRole:
                                currentUser?.orgRole || remotePolicy?.role || matchedEmp?.role,
                              role: matchedEmp?.role || currentUser?.orgRole,
                              roles: matchedEmpRoles,
                              accessRole: currentUser?.accessRole,
                              department: matchedEmp?.department || currentUser?.department,
                            })
                              ? handleClaimJob
                              : undefined
                          }
                          onRequestBackup={handleRequestBackup}
                          onJoinBackup={handleJoinBackup}
                          onCloseBackup={handleCloseBackup}
                          onReleaseJob={canOverrideJobLock ? handleReleaseJob : undefined}
                          onGpsStamp={handleGpsStampRepair}
                          onUpdateJob={handleUpdateJob}
                          onDeleteJob={isAdmin ? handleDeleteJob : undefined}
                          onUploadMedia={handleUploadRepairMedia}
                          onSaveSignature={handleSaveRepairSignature}
                          onWithdrawPartForJob={handleWithdrawPartForJob}
                          onReturnPartForJob={handleReturnPartForJob}
                          onCreatePm={handleCreatePm}
                          onUpdatePm={handleUpdatePm}
                          onDeletePm={isAdmin ? handleDeletePm : undefined}
                          onConvertPmToJob={handleConvertPmToJob}
                          onCompletePmChecklist={handleCompletePmChecklist}
                          onSendPmDueAlert={handleSendPmDueAlert}
                          onCreateMeter={handleCreateMeter}
                          onSeedDefaultMeters={handleSeedDefaultMeters}
                          onUpdateMeter={handleUpdateMeter}
                          onDeleteMeter={isAdmin ? handleDeleteMeter : undefined}
                          onRecordReading={handleRecordReading}
                          onUpdateReading={handleUpdateReading}
                          onDeleteReading={isAdmin ? handleDeleteReading : undefined}
                          onOpenExecutiveReport={
                            canAccessView(currentUser, 'summary') ? () => navigateTo('summary') : undefined
                          }
                          onCreateAsset={handleCreateAsset}
                          onUpdateAsset={handleUpdateAsset}
                          onDeleteAsset={isAdmin ? handleDeleteAsset : undefined}
                          onCreateContract={handleCreateContract}
                          onUpdateContract={handleUpdateContract}
                          onDeleteContract={isAdmin ? handleDeleteContract : undefined}
                          onSendContractExpiringAlert={handleSendContractExpiringAlert}
                          onAiTriageTicket={handleAiTriageTicket}
                          onOptimizeRoute={handleOptimizeRoute}
                          packageTier={branding.packageTier}
                          currentUserGranular={currentUser?.granular}
                          incomingAddonPayload={incomingAddonPayload}
                          onConsumeIncomingAddonPayload={() => {
                            setIncomingAddonPayload(null);
                            try {
                              window.sessionStorage.removeItem('techflow_pending_addon_payload_v1');
                            } catch {
                              // Ignore storage errors
                            }
                          }}
                        />
                      </div>
                    );
                  })()}

                  {activeView === 'portal' && canAccessView(currentUser, 'portal') && (
                    <TrackingHistoryView
                      repairs={repairs}
                      employees={employees}
                      selectedTicket={selectedHistoryTicket}
                      isAdmin={isAdmin}
                      onSelectTicket={handleSelectHistoryTicket}
                      onUpdateJob={isAdmin ? handleUpdateJob : undefined}
                      onDeleteJob={isAdmin ? handleDeleteJob : undefined}
                    />
                  )}

                  {activeView === 'strack' && canAccessView(currentUser, 'strack') && (
                    <StockCenterView
                      products={products}
                      transactions={transactions}
                      repairs={repairs}
                      employees={employees}
                      assets={assets}
                      authToken={authToken || ''}
                      activeUserId={currentUser?.id}
                      activeUserName={loggedInDisplayName}
                      activeUserRole={currentUser?.accessRole}
                      isAdmin={isAdmin}
                      canViewFinancials={canViewFinancials}
                      warehouses={warehouses}
                      purchaseRequests={purchaseRequests}
                      canApprovePR={isAdmin || Boolean(currentUser?.granular?.canApprovePR)}
                      onCreateWarehouse={handleCreateWarehouse}
                      onDeleteWarehouse={handleDeleteWarehouse}
                      onTransferStock={handleTransferStock}
                      onAutoCreatePr={handleAutoCreatePr}
                      onUpdatePrStatus={handleUpdatePrStatus}
                      onSaveProduct={handleSaveStockProduct}
                      onDeleteProduct={handleDeleteStockProduct}
                      onSubmitTransaction={handleStockTransaction}
                      onNotify={showToast}
                      onVoidTransaction={isAdmin ? handleVoidStockTransaction : undefined}
                      onEditTransaction={isAdmin ? handleEditStockTransaction : undefined}
                      onSendStockDigest={isAdmin ? handleSendStockDigest : undefined}
                    />
                  )}

                  {activeView === 'quotations' && canAccessView(currentUser, 'quotations') && (
                    <QuotationsView
                      quotations={quotations}
                      invoices={isAdmin || currentUser?.granular?.canViewFinancials ? invoices : []}
                      repairs={repairs}
                      products={products}
                      payments={isAdmin || currentUser?.granular?.canViewFinancials ? payments : []}
                      isAdmin={isAdmin || Boolean(currentUser?.granular?.canViewFinancials)}
                      activeEmployeeName={loggedInDisplayName}
                      branding={branding}
                      isOnline={isOnline}
                      onCreateQuotation={handleCreateQuotation}
                      onUpdateQuotation={handleUpdateQuotation}
                      onDeleteQuotation={handleDeleteQuotation}
                      onCreateInvoice={isAdmin || currentUser?.granular?.canViewFinancials ? handleCreateInvoice : undefined}
                      onUpdateInvoice={isAdmin || currentUser?.granular?.canViewFinancials ? handleUpdateInvoice : undefined}
                      onDeleteInvoice={isAdmin ? handleDeleteInvoice : undefined}
                      onSendInvoiceOverdueAlert={isAdmin ? handleSendInvoiceOverdueAlert : undefined}
                      onGenerateMaRecurring={isAdmin || currentUser?.granular?.canViewFinancials ? handleGenerateMaRecurring : undefined}
                      onVerifySlip={isAdmin || currentUser?.granular?.canViewFinancials ? handleVerifySlip : undefined}
                      onGenerateQuotationPdf={handleGenerateQuotationPdf}
                      onRecordPayment={isAdmin ? handleRecordPayment : undefined}
                      onVoidPayment={isAdmin ? handleVoidPayment : undefined}
                      onGenerateReceiptPdf={isAdmin ? handleGenerateReceiptPdf : undefined}
                    />
                  )}

                  {activeView === 'summary' && canAccessView(currentUser, 'summary') && (
                    <SummaryReportView
                      repairs={repairs}
                      quotations={quotations}
                      products={products}
                      transactions={transactions}
                      assets={assets}
                      pmSchedules={pmSchedules}
                      utilityMeters={utilityMeters}
                      utilityReadings={utilityReadings}
                      branding={branding}
                      isAdmin={isAdmin}
                      isDeptHead={isDeptHead}
                      impactBaseline={impactBaseline}
                      onSaveImpactBaseline={
                        isAdmin || isDeptHead ? handleSaveImpactBaseline : undefined
                      }
                      profitReport={isAdmin ? profitReport : null}
                      expenses={isAdmin ? expenses : []}
                      loadingProfit={loadingProfit}
                      onRefreshProfitReport={isAdmin ? handleRefreshProfitReport : undefined}
                      onCreateExpense={isAdmin ? handleCreateExpense : undefined}
                      onVoidExpense={isAdmin ? handleVoidExpense : undefined}
                      onSendExecutiveLineSummary={handleSendExecutiveLineSummary}
                      onRequestAiPredictiveInsights={handleRequestAiPredictiveInsights}
                      onNavigateStock={
                        canAccessView(currentUser, 'strack') ? () => navigateTo('strack') : undefined
                      }
                    />
                  )}

                  {activeView === 'settings' &&
                    currentUser &&
                    canAccessView(currentUser, 'settings') && (
                      <SettingsCloudView
                        currentUser={currentUser}
                        currentUserDepartment={
                          currentEmployeeRecord?.department || currentUser.department || ''
                        }
                        authToken={authToken || ''}
                        authStatus={authStatus}
                        branding={branding}
                        backupConfig={backupConfig}
                        departments={departments}
                        employees={employees}
                        workShifts={workShifts}
                        onCreateDepartment={isAdmin ? handleCreateDepartment : undefined}
                        onUpdateDepartment={isAdmin ? handleUpdateDepartment : undefined}
                        onDeleteDepartment={isAdmin ? handleDeleteDepartment : undefined}
                        onResetStandardDepartments={isAdmin ? handleResetStandardDepartments : undefined}
                        auditLogs={auditLogs}
                        onRefreshAuditLogs={handleRefreshAuditLogs}
                        industryProfile={industryProfile}
                        onSaveIndustryProfile={isAdmin ? handleSaveIndustryProfile : undefined}
                        pushPref={pushPref}
                        onSavePushPref={handleSavePushPref}
                        mobileNotifications={mobileNotifications}
                        onSendTestMobileAlert={handleSendTestMobileAlert}
                        onClearMobileNotifications={
                          isAdmin ? handleClearMobileNotifications : undefined
                        }
                        lineConfigured={lineConfigured}
                        lineDeliveryMode={lineDeliveryMode}
                        lineLogs={lineLogs}
                        isSyncing={isSyncing}
                        isInstallable={isInstallable}
                        isInstalled={isInstalled}
                        isIOS={isIOS}
                        onChangeMyPin={handleChangeMyPin}
                        onOpenUserManagement={isAdmin ? () => navigateTo('employees') : undefined}
                        onSaveBranding={isAdmin ? handleSaveBranding : undefined}
                        onUploadBrandingLogo={isAdmin ? handleUploadBrandingLogo : undefined}
                        onRegisterBiometric={async () => {
                          const result = await registerDeviceBiometric(authToken, undefined, branding);
                          setAuthStatus((prev) => ({
                            ...prev,
                            hasBiometric: true,
                            biometricCount: result.biometricCount,
                          }));
                        }}
                        onRemoveBiometric={async () => {
                          const res = await fetch('/api/auth/webauthn/remove', {
                            method: 'POST',
                            headers: authHeaders(authToken),
                          });
                          const data = (await res.json().catch(() => ({}))) as {
                            hasBiometric?: boolean;
                            biometricCount?: number;
                            error?: string;
                            forceLogout?: boolean;
                          };
                          if (!res.ok) {
                            if (data.forceLogout) handleLogout(data.error);
                            throw new Error(data.error || 'ยกเลิก Biometric ไม่สำเร็จ');
                          }
                          setAuthStatus((prev) => ({
                            ...prev,
                            hasBiometric: Boolean(data.hasBiometric),
                            biometricCount: typeof data.biometricCount === 'number' ? data.biometricCount : 0,
                          }));
                        }}
                        onLogout={() => handleLogout()}
                        onSaveGasUrl={handleSaveGasUrl}
                        onTestGasConnection={handleTestGasConnection}
                        onPullFromGas={handlePullFromGas}
                        onRequestBackupToSheet={handleRequestBackupToSheet}
                        onToggleAutoBackup={async (enabled) => {
                          const next = { ...backupConfig, autoBackupEnabled: enabled };
                          setBackupConfig(next);
                          if (authToken !== 'offline-verified') {
                            const res = await fetch('/api/workspace/backup-meta', {
                              method: 'POST',
                              headers: authHeaders(authToken),
                              body: JSON.stringify(next),
                            });
                            if (!res.ok) {
                              const err = (await res.json().catch(() => ({}))) as {
                                error?: string;
                                forceLogout?: boolean;
                              };
                              if (err.forceLogout) handleLogout(err.error);
                            }
                          }
                        }}
                        onCleanupUnusedTabs={isAdmin ? handleCleanupUnusedTabs : undefined}
                        systemVersionLogs={systemVersionLogs}
                        onUpgradeSystemVersion={isAdmin ? handleUpgradeSystemVersion : undefined}
                        onRunLoadTest={isAdmin ? handleRunLoadTest : undefined}
                        onRunDataAudit={isAdmin ? handleRunDataAudit : undefined}
                        onRunSmokeTest={isAdmin ? handleRunSmokeTest : undefined}
                        onSaveDiagnosticsReport={isAdmin ? handleSaveDiagnosticsReport : undefined}
                        onFactoryReset={isAdmin ? handleFactoryReset : undefined}
                        onTestLineNotify={async () => {
                          const res = await fetch('/api/line/test', {
                            method: 'POST',
                            headers: authHeaders(authToken),
                          });
                          const data = (await res.json().catch(() => ({}))) as {
                            lineLog?: LineNotificationLog;
                            error?: string;
                            forceLogout?: boolean;
                          };
                          if (!res.ok || !data.lineLog) {
                            if (data.forceLogout) handleLogout(data.error);
                            throw new Error(data.error || 'ทดสอบส่งแจ้งเตือนไม่สำเร็จ');
                          }
                          setLineLogs((prev) => [data.lineLog!, ...prev]);
                          return data.lineLog;
                        }}
                        onSendOverdueAlert={async () => {
                          const res = await fetch('/api/line/overdue-alert', {
                            method: 'POST',
                            headers: authHeaders(authToken),
                          });
                          const data = (await res.json().catch(() => ({}))) as {
                            overdueCount?: number;
                            lineLog?: LineNotificationLog;
                            error?: string;
                            forceLogout?: boolean;
                          };
                          if (!res.ok || !data.lineLog) {
                            if (data.forceLogout) handleLogout(data.error);
                            throw new Error(data.error || 'ส่งแจ้งเตือนงานค้าง >48 ชม. ไม่สำเร็จ');
                          }
                          setLineLogs((prev) => [data.lineLog!, ...prev]);
                          return { overdueCount: data.overdueCount ?? 0, lineLog: data.lineLog };
                        }}
                        onSendDailySummary={async () => {
                          const res = await fetch('/api/line/daily-summary', {
                            method: 'POST',
                            headers: authHeaders(authToken),
                          });
                          const data = (await res.json().catch(() => ({}))) as {
                            lineLog?: LineNotificationLog;
                            error?: string;
                            forceLogout?: boolean;
                          };
                          if (!res.ok || !data.lineLog) {
                            if (data.forceLogout) handleLogout(data.error);
                            throw new Error(data.error || 'ส่งสรุปยอดประจำวันไม่สำเร็จ');
                          }
                          setLineLogs((prev) => [data.lineLog!, ...prev]);
                          return data.lineLog;
                        }}
                        onClearLineLogs={
                          isAdmin
                            ? async () => {
                                const res = await fetch('/api/line/logs/clear', {
                                  method: 'POST',
                                  headers: authHeaders(authToken),
                                });
                                const data = (await res.json().catch(() => ({}))) as {
                                  localClearedCount?: number;
                                  sheetCleared?: boolean;
                                  sheetClearedRows?: number;
                                  gasMessage?: string;
                                  error?: string;
                                  forceLogout?: boolean;
                                };
                                if (!res.ok) {
                                  if (data.forceLogout) handleLogout(data.error);
                                  throw new Error(data.error || 'ล้างประวัติแจ้งเตือนไม่สำเร็จ');
                                }
                                setLineLogs([]);
                                showToast(data.gasMessage || 'ล้างประวัติแจ้งเตือนเรียบร้อยแล้ว');
                                return {
                                  localClearedCount: data.localClearedCount ?? 0,
                                  sheetCleared: Boolean(data.sheetCleared),
                                  sheetClearedRows: data.sheetClearedRows ?? 0,
                                  gasMessage: data.gasMessage || 'ล้างประวัติแจ้งเตือนเรียบร้อยแล้ว',
                                };
                              }
                            : undefined
                        }
                        onInstallApp={install}
                      />
                    )}

                </Suspense>
              </>
            )}
          </main>
        </div>
      </div>

      {/* Mobile Quick-Menu & Account Bottom Sheet (Triggered by center + button or User Chip) */}
      {quickCreateOpen && currentUser && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end bg-slate-900/45 backdrop-blur-xs lg:hidden"
          onClick={closeQuickCreateSheet}
        >
          <div
            className="max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />
            <div className="flex items-center justify-between pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">เมนูด่วนและบัญชีผู้ใช้</h3>
                <p className="text-[11px] text-slate-500">
                  {currentUser.name} · {currentUser.accessRole}
                </p>
              </div>
              <button
                type="button"
                aria-label="ปิดเมนูด่วน"
                onClick={closeQuickCreateSheet}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Active Shift Status inside Sheet (keeps mobile screen uncluttered!) */}
            {activeAttendanceLog?.status === 'WORKING' && (
              <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5">
                <div className="min-w-0 text-xs text-emerald-950">
                  <div className="flex items-center gap-1.5 font-bold">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    กำลังปฏิบัติงาน
                  </div>
                  <div className="font-mono text-[11px] text-emerald-800 tabular-nums">
                    เข้างาน {activeAttendanceLog.loginAt.slice(11, 16)} น.
                  </div>
                </div>
                {canAccessView(currentUser, 'employees') && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuickCreateOpen(false);
                      navigateTo('employees');
                    }}
                    className="min-h-[38px] shrink-0 rounded-xl border border-emerald-300 bg-white px-3 text-xs font-bold text-emerald-900"
                  >
                    ลงเวลาออกงาน
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              {canAccessView(currentUser, 'form') && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickCreateOpen(false);
                    navigateTo('form');
                  }}
                  className="flex min-h-[54px] items-center gap-3 rounded-2xl bg-[#0B3D91] px-3.5 py-3 text-left text-xs font-bold text-white active:scale-[0.98]"
                >
                  <Wrench className="h-4.5 w-4.5 shrink-0" />
                  แจ้งซ่อมใหม่
                </button>
              )}
              {canAccessView(currentUser, 'staff') && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickCreateOpen(false);
                    navigateTo('staff');
                  }}
                  className="relative flex min-h-[54px] items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-xs font-bold text-slate-900 active:scale-[0.98]"
                >
                  <ClipboardList className="h-4.5 w-4.5 shrink-0 text-[#0B3D91]" />
                  <span>จัดการงานช่าง</span>
                  {urgentJobsSummary.urgentJobsCount > 0 && (
                    <span className="ml-auto inline-flex min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white tabular-nums">
                      {urgentJobsSummary.urgentJobsCount > 99 ? '99+' : urgentJobsSummary.urgentJobsCount}
                    </span>
                  )}
                </button>
              )}
              {canAccessView(currentUser, 'strack') && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickCreateOpen(false);
                    navigateTo('strack');
                  }}
                  className="flex min-h-[54px] items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-xs font-bold text-slate-900 active:scale-[0.98]"
                >
                  <Package className="h-4.5 w-4.5 shrink-0 text-sky-700" />
                  เบิก/รับอะไหล่
                </button>
              )}
              {canAccessView(currentUser, 'quotations') && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickCreateOpen(false);
                    navigateTo('quotations');
                  }}
                  className="flex min-h-[54px] items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-xs font-bold text-slate-900 active:scale-[0.98]"
                >
                  <FileText className="h-4.5 w-4.5 shrink-0 text-emerald-700" />
                  เสนอราคา / วางบิล
                </button>
              )}
              {canAccessView(currentUser, 'employees') && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickCreateOpen(false);
                    navigateTo('employees');
                  }}
                  className="flex min-h-[54px] items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-xs font-bold text-slate-900 active:scale-[0.98]"
                >
                  <Users className="h-4.5 w-4.5 shrink-0 text-indigo-700" />
                  ทีมช่าง / ลงเวลา
                </button>
              )}
              {canAccessView(currentUser, 'summary') && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickCreateOpen(false);
                    navigateTo('summary');
                  }}
                  className="flex min-h-[54px] items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-xs font-bold text-slate-900 active:scale-[0.98]"
                >
                  <BarChart3 className="h-4.5 w-4.5 shrink-0 text-[#1565C0]" />
                  สรุปและรายงาน
                </button>
              )}
              {canAccessView(currentUser, 'customer') && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickCreateOpen(false);
                    navigateTo('customer');
                  }}
                  className="flex min-h-[54px] items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-xs font-bold text-slate-900 active:scale-[0.98]"
                >
                  <UserPlus className="h-4.5 w-4.5 shrink-0 text-cyan-700" />
                  ฟอร์มลูกค้า
                </button>
              )}
              {canAccessView(currentUser, 'settings') && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickCreateOpen(false);
                    navigateTo('settings');
                  }}
                  className="flex min-h-[54px] items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-xs font-bold text-slate-900 active:scale-[0.98]"
                >
                  <Settings className="h-4.5 w-4.5 shrink-0 text-slate-700" />
                  ตั้งค่าและคลาวด์
                </button>
              )}
            </div>

            {/* Mobile PWA Install Action (Supports modern iOS Safari & Android Chrome) */}
            {!isInstalled && (
              <button
                type="button"
                onClick={() => {
                  setQuickCreateOpen(false);
                  handleInstallAppClick();
                }}
                className="mt-3 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-blue-200 bg-blue-50/70 px-4 text-xs font-bold text-[#0B3D91] active:scale-[0.99]"
              >
                <Download className="h-4 w-4" />
                {isIOS ? 'วิธีติดตั้งแอปลงหน้าจอ iPhone / iPad' : 'ติดตั้งแอปลงหน้าจอมือถือ (PWA)'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile PWA Install Guide Modal (iOS Safari / Android Chrome instructions) */}
      {iosInstallGuideOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setIosInstallGuideOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl bg-white p-5 pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))] shadow-2xl sm:rounded-3xl sm:pb-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                ติดตั้งแอปลงหน้าจอมือถือ
              </h3>
              <button
                type="button"
                aria-label="ปิดคู่มือการติดตั้ง"
                onClick={() => setIosInstallGuideOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-600">
              ติดตั้งเป็นแอปเต็มหน้าจอ เปิดใช้งานไวเหมือนแอปจริง และรองรับการรับแจ้งเตือนบนมือถือ
            </p>
            <ol className="mt-4 space-y-2.5 text-xs text-slate-800">
              {isIOS ? (
                <>
                  <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B3D91] font-mono text-[11px] font-bold text-white">
                      1
                    </span>
                    <span>
                      เปิดเว็บนี้ด้วยเบราว์เซอร์ <strong>Safari</strong> บน iPhone หรือ iPad
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B3D91] font-mono text-[11px] font-bold text-white">
                      2
                    </span>
                    <span>
                      แตะปุ่ม <strong>แชร์ (Share)</strong> ด้านล่างหน้าจอ แล้วเลือก{' '}
                      <strong>&ldquo;เพิ่มไปยังหน้าจอโฮม&rdquo; (Add to Home Screen)</strong>
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B3D91] font-mono text-[11px] font-bold text-white">
                      3
                    </span>
                    <span>
                      แตะ <strong>เพิ่ม (Add)</strong> เพื่อสร้างไอคอน {branding.companyName} บนหน้าจอหลัก
                    </span>
                  </li>
                </>
              ) : (
                <>
                  <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B3D91] font-mono text-[11px] font-bold text-white">
                      1
                    </span>
                    <span>
                      เปิดด้วย <strong>Google Chrome</strong> หรือเบราว์เซอร์หลักบน Android
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0B3D91] font-mono text-[11px] font-bold text-white">
                      2
                    </span>
                    <span>
                      แตะปุ่มเมนู <strong>⋮ มุมขวาบน</strong> แล้วเลือก{' '}
                      <strong>&ldquo;ติดตั้งแอป&rdquo; (Install app)</strong> หรือ{' '}
                      <strong>&ldquo;เพิ่มลงในหน้าจอหลัก&rdquo;</strong>
                    </span>
                  </li>
                </>
              )}
            </ol>
            <button
              type="button"
              onClick={() => setIosInstallGuideOpen(false)}
              className="mt-4 flex min-h-[46px] w-full items-center justify-center rounded-2xl bg-[#0B3D91] text-sm font-bold text-white hover:bg-[#1565C0]"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Thumb-Zone Navigation (Safe-area ready for iPhone & Android gesture bars) */}
      {visibleBottomNav.length > 0 && (
        <nav
          aria-label="แถบนำทางมือถือ"
          className="no-print fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200/90 bg-white/95 backdrop-blur-md pb-safe lg:hidden"
        >
          <div className="flex h-[60px] items-center justify-around px-1.5">
            {visibleBottomNav.slice(0, 2).map(({ id, label, Icon }) => {
              const isActive = activeView === id;
              const showUrgentBadge = id === 'staff' && urgentJobsSummary.urgentJobsCount > 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigateTo(id)}
                  className={`relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] transition active:scale-95 ${
                    isActive ? 'font-bold text-[#0B3D91]' : 'font-medium text-slate-500'
                  }`}
                >
                  {isActive && (
                    <span className="absolute top-0.5 h-0.5 w-6 rounded-full bg-[#0B3D91]" />
                  )}
                  <span className="relative inline-flex">
                    <Icon className="h-[21px] w-[21px]" />
                    {showUrgentBadge && (
                      <span className="absolute -right-2.5 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[9px] font-extrabold text-white tabular-nums">
                        {urgentJobsSummary.urgentJobsCount > 99 ? '99+' : urgentJobsSummary.urgentJobsCount}
                      </span>
                    )}
                  </span>
                  <span className="truncate leading-tight">{label}</span>
                </button>
              );
            })}

            <button
              type="button"
              aria-label="เปิดเมนูด่วน"
              onClick={openQuickCreateSheet}
              className="mx-1 flex h-11 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#0B3D91] text-white shadow-sm transition active:scale-95"
            >
              <Plus className="h-5 w-5" />
            </button>

            {visibleBottomNav.slice(2, 4).map(({ id, label, Icon }) => {
              const isActive = activeView === id;
              const showUrgentBadge = id === 'staff' && urgentJobsSummary.urgentJobsCount > 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigateTo(id)}
                  className={`relative flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] transition active:scale-95 ${
                    isActive ? 'font-bold text-[#0B3D91]' : 'font-medium text-slate-500'
                  }`}
                >
                  {isActive && (
                    <span className="absolute top-0.5 h-0.5 w-6 rounded-full bg-[#0B3D91]" />
                  )}
                  <span className="relative inline-flex">
                    <Icon className="h-[21px] w-[21px]" />
                    {showUrgentBadge && (
                      <span className="absolute -right-2.5 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[9px] font-extrabold text-white tabular-nums">
                        {urgentJobsSummary.urgentJobsCount > 99 ? '99+' : urgentJobsSummary.urgentJobsCount}
                      </span>
                    )}
                  </span>
                  <span className="truncate leading-tight">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Explicit User Confirmation Dialog before mutating Google Sheet data */}
      <ConfirmDialog
        open={confirmBackupOpen}
        title={`ยืนยันการซิงก์ข้อมูลไปยัง Google Sheet "${backupConfig.spreadsheetName || 'ระบบงานช่าง'}"`}
        description={`ระบบจะส่งข้อมูลงานซ่อมทั้งหมด ข้อมูลคลังอะไหล่ ใบเสนอราคา และตารางสรุป Pivot ผ่าน Google Apps Script Web App URL ไปยังชีต "${backupConfig.spreadsheetName || 'ระบบงานช่าง'}"`}
        details={[
          `ปลายทาง: ${backupConfig.spreadsheetName || 'ระบบงานช่าง'}`,
          `รายการแจ้งซ่อมที่จะบันทึก: ${repairs.length} รายการ`,
          `รายการอะไหล่คงคลัง: ${products.length} รายการ`,
          `รายการใบเสนอราคา: ${quotations.length} ฉบับ`,
          'การดำเนินการนี้จะอัปเดตข้อมูลในชีต การตอบแบบฟอร์ม 1, ชีตสถานะ, Stock, Quotations และ Outstanding Task',
        ]}
        confirmLabel="ยืนยันสำรองข้อมูล"
        cancelLabel="ยกเลิก"
        busy={isSyncing}
        onConfirm={handleConfirmBackup}
        onCancel={() => setConfirmBackupOpen(false)}
      />

      {/* Compact Floating Job Alert Card + Zoom Detail Modal (All Departments) */}
      <MobileNotificationBanner
        activeItem={activeBannerNotification}
        relatedTicket={resolveNotificationRelatedTicket(activeBannerNotification, repairs)}
        canClaimJob={(() => {
          const matchedEmp = currentEmployeeRecord;
          const matchedEmpRoles = matchedEmp
            ? Array.isArray(matchedEmp.roles) && matchedEmp.roles.length > 0
              ? matchedEmp.roles
              : [matchedEmp.role]
            : [];
          return canClaimRepairJob({
            id: currentUser?.id,
            name: currentUser?.name,
            orgRole: currentUser?.orgRole || remotePolicy?.role || matchedEmp?.role,
            role: matchedEmp?.role || currentUser?.orgRole,
            roles: matchedEmpRoles,
            accessRole: currentUser?.accessRole,
            department: matchedEmp?.department || currentUser?.department,
          });
        })()}
        onClaimJob={handleClaimJob}
        onDismiss={() => setActiveBannerNotification(null)}
        onOpen={handleSelectMobileNotification}
      />

      {/* Mobile Notification History Drawer */}
      <MobileNotificationDrawer
        open={notificationDrawerOpen}
        onClose={() => setNotificationDrawerOpen(false)}
        notifications={mobileNotifications}
        currentUserId={currentUser?.id || ''}
        isAdmin={isAdmin}
        pushPref={pushPref}
        onSavePushPref={handleSavePushPref}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onClearAll={isAdmin ? handleClearMobileNotifications : undefined}
        onSelectNotification={handleSelectMobileNotification}
      />

      {/* Contextual In-App Quick Guide Drawer */}
      <QuickGuideDrawer
        open={quickGuideOpen}
        activeView={activeView}
        initialTopic={quickGuideTopic}
        userRole={currentUser?.accessRole}
        packageTier={branding.packageTier}
        canAccessView={(view) => canAccessView(currentUser, view)}
        onNavigate={navigateTo}
        onClose={() => setQuickGuideOpen(false)}
      />
    </div>
  );
}


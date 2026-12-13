import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Link2,
  LogOut,
  QrCode,
  RefreshCw,
  Rocket,
  RotateCcw,
  ScanFace,
  ShieldCheck,
  Smartphone,
  Trash2,
  Unlink,
  UserCog,
} from 'lucide-react';
import {
  DEFAULT_COMPANY_BRANDING,
  type AppUser,
  type AuditLogEntry,
  type AuthStatus,
  type CloudBackupConfig,
  type CompanyBranding,
  type DataIntegrityAuditResult,
  type DepartmentConfig,
  type Employee,
  type IndustryProfileConfig,
  type LineDeliveryMode,
  type LineNotificationLog,
  type LoadTestResult,
  type MobileNotificationItem,
  type SaveDiagnosticsReportResult,
  type SmokeTestResult,
  type SystemFactoryResetResult,
  type SystemUpgradeResult,
  type SystemVersionLogEntry,
  type WorkShift,
} from '../types';
import { DEFAULT_WORK_SHIFTS } from '../utils/shiftOtLogic';
import {
  INDUSTRY_TYPES,
  normalizeIndustryProfileConfig,
  resolveIndustryTemplate,
} from '../utils/industryPacks';
import { ADDON_PACKAGE_FLAGS, PACKAGE_TIER_META } from '../utils/addonBridge';
import type { PackageTier } from '../types';
import { isBiometricSupported } from '../services/webauthnClient';
import { GAS_CODE_TEMPLATE } from '../utils/gasScriptTemplate';
import {
  getNativeNotificationPermission,
  isBackgroundSyncSupported,
  normalizePushPrefs,
  requestNativeNotificationPermission,
  showNativePwaNotification,
  type PushNotificationPrefs,
} from '../services/pwaSyncPush';
import { AuditLogsPanel } from './AuditLogsPanel';
import { ConfirmDialog } from './ConfirmDialog';
import { CustomerQrPosterCard } from './CustomerQrPosterCard';
import { DepartmentSyncPanel, type DepartmentDraftPayload } from './DepartmentSyncPanel';
import { EnterpriseDiagnosticsSection } from './EnterpriseDiagnosticsSection';
import { FactoryResetDialog } from './FactoryResetDialog';
import { OwnerConsolePanel } from './OwnerConsolePanel';
import {
  pushGalaxyHistory,
  readGalaxyHistoryState,
  replaceGalaxyHistory,
  type GalaxyHistoryState,
} from '../utils/appHistory';
import {
  getLocalPinRecord,
  isLocalFallbackAuthToken,
  sanitizePinInput,
  validatePersonalPinChange,
  type PinSyncMode,
} from '../utils/pinSecurity';
import {
  getGovernanceTierLabel,
  resolveGovernanceTier,
} from '../utils/orgRoleHelper';
import {
  DEFAULT_GAS_PROD_URL,
  getEffectiveGasUrl,
  getEffectiveGasUrlInfo,
  isConfiguredGasWebAppUrl,
  resetEffectiveGasUrlToDefault,
  saveEffectiveGasUrl,
} from '../config/defaultEndpoints';
import {
  reportActionError,
  reportActionStatus,
  reportValidationError,
} from '../utils/actionFeedback';

interface SettingsCloudViewProps {
  currentUser: AppUser;
  currentUserDepartment?: string;
  authToken?: string;
  authStatus: AuthStatus;
  branding?: CompanyBranding;
  backupConfig: CloudBackupConfig;
  lineConfigured: boolean;
  lineDeliveryMode?: LineDeliveryMode;
  lineLogs: LineNotificationLog[];
  isSyncing: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onChangeMyPin: (
    currentPin: string,
    newPin: string
  ) => Promise<{ message: string; syncMode: PinSyncMode } | string | void>;
  onOpenUserManagement?: () => void;
  onRegisterBiometric: () => Promise<void>;
  onRemoveBiometric: () => Promise<void>;
  onLogout: () => void;
  onSaveGasUrl: (gasWebAppUrl: string) => Promise<void>;
  onTestGasConnection: (gasWebAppUrl?: string) => Promise<{
    spreadsheetName: string;
    latencyMs: number;
    tabs: string[];
  }>;
  onPullFromGas: () => Promise<{
    repairs: number;
    products: number;
    transactions: number;
    quotations: number;
  }>;
  onRequestBackupToSheet: () => void;
  onToggleAutoBackup: (enabled: boolean) => Promise<void>;
  onCleanupUnusedTabs?: () => Promise<{
    deletedTabs: string[];
    skippedNonEmptyTabs: string[];
    keptTabs: string[];
    unusedTabsDetected: string[];
    needsCodeGsUpdate?: boolean;
    message?: string;
  }>;
  systemVersionLogs?: SystemVersionLogEntry[];
  onUpgradeSystemVersion?: (payload: {
    version: string;
    note: string;
  }) => Promise<SystemUpgradeResult>;
  onRunLoadTest?: (concurrency: 10 | 25 | 50) => Promise<LoadTestResult>;
  onRunDataAudit?: () => Promise<DataIntegrityAuditResult>;
  onRunSmokeTest?: () => Promise<SmokeTestResult>;
  onSaveDiagnosticsReport?: (note: string) => Promise<SaveDiagnosticsReportResult>;
  onFactoryReset?: (
    mode: 'full' | 'users_only' | 'new_client',
    confirmPhrase: string,
    options?: { initialPin?: string; ownerKey?: string }
  ) => Promise<SystemFactoryResetResult>;
  onSaveBranding?: (
    branding: CompanyBranding
  ) => Promise<{ branding: CompanyBranding; gasSynced?: boolean; gasError?: string } | void>;
  onUploadBrandingLogo?: (
    dataUrl: string
  ) => Promise<{ logoUrl: string; branding: CompanyBranding; gasSynced?: boolean }>;
  onTestLineNotify: () => Promise<LineNotificationLog | void>;
  onSendOverdueAlert?: () => Promise<{ overdueCount: number; lineLog: LineNotificationLog }>;
  onSendDailySummary?: () => Promise<LineNotificationLog>;
  onClearLineLogs?: () => Promise<{
    localClearedCount: number;
    sheetCleared: boolean;
    sheetClearedRows: number;
    gasMessage: string;
  }>;
  onInstallApp: () => void;
  departments?: DepartmentConfig[];
  employees?: Employee[];
  workShifts?: WorkShift[];
  onCreateDepartment?: (
    payload: DepartmentDraftPayload
  ) => Promise<{ gasSynced?: boolean } | void>;
  onUpdateDepartment?: (
    id: string,
    payload: Partial<DepartmentDraftPayload>
  ) => Promise<{ updatedMembersCount?: number; gasSynced?: boolean } | void>;
  onDeleteDepartment?: (id: string) => Promise<void>;
  onResetStandardDepartments?: () => Promise<void>;
  auditLogs?: AuditLogEntry[];
  onRefreshAuditLogs?: () => Promise<void>;
  industryProfile?: IndustryProfileConfig;
  onSaveIndustryProfile?: (profile: IndustryProfileConfig) => Promise<void>;
  pushPref?: PushNotificationPrefs | null;
  onSavePushPref?: (pref: PushNotificationPrefs) => Promise<void>;
  mobileNotifications?: MobileNotificationItem[];
  onSendTestMobileAlert?: (payload?: {
    title?: string;
    message?: string;
    imageUrl?: string;
  }) => Promise<void>;
  onClearMobileNotifications?: () => Promise<void>;
}

export const SettingsCloudView: React.FC<SettingsCloudViewProps> = ({
  currentUser,
  currentUserDepartment = '',
  authToken = '',
  authStatus,
  branding = DEFAULT_COMPANY_BRANDING,
  backupConfig,
  lineConfigured,
  lineDeliveryMode = 'unconfigured',
  lineLogs,
  isSyncing,
  isInstallable,
  isInstalled,
  isIOS,
  onChangeMyPin,
  onOpenUserManagement,
  onRegisterBiometric,
  onRemoveBiometric,
  onLogout,
  onSaveGasUrl,
  onTestGasConnection,
  onPullFromGas,
  onRequestBackupToSheet,
  onToggleAutoBackup,
  onCleanupUnusedTabs,
  systemVersionLogs = [],
  onUpgradeSystemVersion,
  onRunLoadTest,
  onRunDataAudit,
  onRunSmokeTest,
  onSaveDiagnosticsReport,
  onFactoryReset,
  onSaveBranding,
  onUploadBrandingLogo,
  onTestLineNotify,
  onSendOverdueAlert,
  onSendDailySummary,
  onClearLineLogs,
  onInstallApp,
  departments = [],
  employees = [],
  workShifts = DEFAULT_WORK_SHIFTS,
  onCreateDepartment,
  onUpdateDepartment,
  onDeleteDepartment,
  onResetStandardDepartments,
  auditLogs = [],
  onRefreshAuditLogs,
  industryProfile,
  onSaveIndustryProfile,
  pushPref,
  onSavePushPref,
  mobileNotifications = [],
  onSendTestMobileAlert,
  onClearMobileNotifications,
}) => {
  const isAdmin = currentUser.accessRole === 'Admin';
  const effectiveDepartment = currentUserDepartment || currentUser.department || '';
  const governanceTier = resolveGovernanceTier({
    id: currentUser.id,
    name: currentUser.name,
    orgRole: currentUser.orgRole,
    accessRole: currentUser.accessRole,
    department: effectiveDepartment,
  });
  const canOpenGovernancePanel =
    governanceTier === 'OWNER_ADMIN' ||
    governanceTier === 'BUILDING_MANAGER' ||
    governanceTier === 'DEPT_HEAD';
  const canViewAuditLogs = isAdmin || Boolean(currentUser.granular?.canViewAuditLogs);
  const localPinMeta = getLocalPinRecord(currentUser.id);
  const activeLocalTempExpiry =
    localPinMeta?.isTemporary &&
    localPinMeta.tempExpiresAt &&
    Date.parse(localPinMeta.tempExpiresAt) > Date.now()
      ? localPinMeta.tempExpiresAt
      : undefined;
  const mustChangeTempPin = Boolean(currentUser.mustChangePin || activeLocalTempExpiry);
  const tempPinExpiresAt = currentUser.temporaryPinExpiresAt || activeLocalTempExpiry;
  const [pinSyncMode, setPinSyncMode] = useState<PinSyncMode>(() => {
    if (currentUser.pinSyncMode) return currentUser.pinSyncMode;
    if (isLocalFallbackAuthToken(authToken)) return 'LOCAL_DEVICE_ONLY';
    if (localPinMeta?.syncMode) return localPinMeta.syncMode;
    return authToken ? 'SYNCED_BACKEND' : 'LOCAL_DEVICE_ONLY';
  });
  useEffect(() => {
    if (currentUser.pinSyncMode) {
      setPinSyncMode(currentUser.pinSyncMode);
    } else if (isLocalFallbackAuthToken(authToken)) {
      setPinSyncMode('LOCAL_DEVICE_ONLY');
    } else if (authToken) {
      setPinSyncMode('SYNCED_BACKEND');
    }
  }, [authToken, currentUser.pinSyncMode]);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getNativeNotificationPermission()
  );
  const [localPushPref, setLocalPushPref] = useState<PushNotificationPrefs>(() =>
    normalizePushPrefs(pushPref)
  );
  const [industryDraft, setIndustryDraft] = useState<IndustryProfileConfig>(
    normalizeIndustryProfileConfig(industryProfile)
  );
  const [industrySaving, setIndustrySaving] = useState(false);
  const [industryMessage, setIndustryMessage] = useState<string | null>(null);
  useEffect(() => {
    setIndustryDraft(normalizeIndustryProfileConfig(industryProfile));
  }, [industryProfile]);
  useEffect(() => {
    if (pushPref) {
      setLocalPushPref(normalizePushPrefs(pushPref));
    }
  }, [pushPref]);
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const effectiveBranding = branding || DEFAULT_COMPANY_BRANDING;
  const [brandForm, setBrandForm] = useState<CompanyBranding>(effectiveBranding);
  const [busyBrand, setBusyBrand] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [brandMsg, setBrandMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [confirmClearLineLogsOpen, setConfirmClearLineLogsOpen] = useState(false);
  const [clearingLineLogs, setClearingLineLogs] = useState(false);

  useEffect(() => {
    setBrandForm(effectiveBranding);
  }, [
    effectiveBranding.companyName,
    effectiveBranding.companySubtitle,
    effectiveBranding.companyAddress,
    effectiveBranding.companyPhone,
    effectiveBranding.companyTaxId,
    effectiveBranding.promptPayId,
    effectiveBranding.logoUrl,
    effectiveBranding.primaryColor,
    effectiveBranding.packageTier,
  ]);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [showPinText, setShowPinText] = useState(false);
  const effectiveGasInfo = getEffectiveGasUrlInfo();
  const activeDisplayGasUrl = (backupConfig.gasWebAppUrl || effectiveGasInfo.url || '').trim();
  const [gasUrlInput, setGasUrlInput] = useState(
    backupConfig.gasWebAppUrl || (effectiveGasInfo.isConfigured ? effectiveGasInfo.url : '')
  );
  const [showGasCode, setShowGasCode] = useState(false);
  const [copiedGasCode, setCopiedGasCode] = useState(false);
  const [busyGas, setBusyGas] = useState(false);
  const [secMsg, setSecMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [cloudMsg, setCloudMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [lineMsg, setLineMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [busySec, setBusySec] = useState(false);
  const [busyLine, setBusyLine] = useState(false);

  // Admin System Version Upgrade states
  const [upgradeVersion, setUpgradeVersion] = useState(() => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value || '2026';
    const m = parts.find((p) => p.type === 'month')?.value || '11';
    const d = parts.find((p) => p.type === 'day')?.value || '23';
    return `v${y}.${m}.${d}-attendance-stock`;
  });
  const [upgradeNote, setUpgradeNote] = useState(
    'ตรวจสอบและอัปเดตโครงสร้างชีตหลัก (Employees, Stock_Products, Stock_Transactions, Attendance_Logs, System_Version_Log)'
  );
  const [upgradeConfirmOpen, setUpgradeConfirmOpen] = useState(false);
  const [busyUpgrade, setBusyUpgrade] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [upgradeResult, setUpgradeResult] = useState<SystemUpgradeResult | null>(null);

  // Admin Fresh-Start / Client Handover Factory Reset states
  const [factoryResetOpen, setFactoryResetOpen] = useState(false);
  const [factoryResetMode, setFactoryResetMode] = useState<'full' | 'new_client'>('full');
  const [busyFactoryReset, setBusyFactoryReset] = useState(false);
  const [factoryResetError, setFactoryResetError] = useState<string | null>(null);
  const [factoryResetResult, setFactoryResetResult] = useState<SystemFactoryResetResult | null>(
    null
  );

  // Grouped Settings Hub Navigation State
  type SettingsSectionKey =
    | 'security'
    | 'branding'
    | 'industry'
    | 'departments'
    | 'audit_logs'
    | 'owner_console'
    | 'cloud'
    | 'line'
    | 'diagnostics'
    | 'upgrade'
    | 'reset'
    | 'pwa'
    | 'qr';
  const [activeSection, setActiveSection] = useState<SettingsSectionKey>('security');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);

  const isSettingsSectionKey = (val: unknown): val is SettingsSectionKey =>
    typeof val === 'string' &&
    [
      'security',
      'branding',
      'industry',
      'departments',
      'audit_logs',
      'owner_console',
      'cloud',
      'line',
      'diagnostics',
      'upgrade',
      'reset',
      'pwa',
      'qr',
    ].includes(val);

  // Sync mobile Settings detail panel with browser history so pressing Back returns to the settings hub
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const initialState = readGalaxyHistoryState();
    if (initialState?.subPanel === 'settings-detail' && isSettingsSectionKey(initialState.subId)) {
      setActiveSection(initialState.subId);
      setMobileDetailOpen(true);
    }

    const onPopState = (event: PopStateEvent) => {
      const state =
        event.state && typeof event.state === 'object'
          ? (event.state as GalaxyHistoryState)
          : null;
      if (state?.subPanel === 'settings-detail' && isSettingsSectionKey(state.subId)) {
        setActiveSection(state.subId);
        setMobileDetailOpen(true);
      } else {
        setMobileDetailOpen(false);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const selectSection = (key: SettingsSectionKey) => {
    setActiveSection(key);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      const curr = readGalaxyHistoryState();
      const nextState: GalaxyHistoryState = {
        galaxyApp: true,
        view: 'settings',
        subPanel: 'settings-detail',
        subId: key,
      };
      if (curr?.subPanel === 'settings-detail') {
        replaceGalaxyHistory(nextState);
      } else {
        pushGalaxyHistory(nextState);
      }
      setMobileDetailOpen(true);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const closeMobileDetail = () => {
    if (readGalaxyHistoryState()?.subPanel === 'settings-detail') {
      window.history.back();
      return;
    }
    setMobileDetailOpen(false);
  };

  useEffect(() => {
    const info = getEffectiveGasUrlInfo();
    setGasUrlInput(backupConfig.gasWebAppUrl || (info.isConfigured ? info.url : ''));
  }, [backupConfig.gasWebAppUrl]);

  const bioSupported = isBiometricSupported();

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecMsg(null);
    const validation = validatePersonalPinChange(currentPin, newPin);
    if (!validation.ok) {
      setSecMsg({ text: validation.error, isError: true });
      return;
    }
    const { currentPin: cleanedCurrent, newPin: cleanedNew } = validation;
    setBusySec(true);
    try {
      const result = await onChangeMyPin(cleanedCurrent, cleanedNew);
      setCurrentPin('');
      setNewPin('');
      if (result && typeof result === 'object') {
        setPinSyncMode(result.syncMode);
        setSecMsg({
          text:
            result.message ||
            'เปลี่ยนรหัส PIN ส่วนตัว (ตัวเลข 4–6 หลัก) เรียบร้อยแล้ว',
        });
      } else {
        setSecMsg({
          text:
            (typeof result === 'string' && result) ||
            'เปลี่ยนรหัส PIN ส่วนตัว (ตัวเลข 4–6 หลัก) เรียบร้อยแล้ว',
        });
      }
    } catch (err) {
      setSecMsg({
        text:
          err instanceof Error && err.message.trim()
            ? err.message
            : 'ไม่สามารถเชื่อมต่อระบบเพื่อตรวจสอบหรือบันทึกรหัส PIN ใหม่ได้',
        isError: true,
      });
    } finally {
      setBusySec(false);
    }
  };

  const handleBioRegister = async () => {
    setSecMsg(null);
    setBusySec(true);
    try {
      await onRegisterBiometric();
      setSecMsg({ text: 'ลงทะเบียนลายนิ้วมือ / Face ID สำหรับบัญชีของคุณเรียบร้อยแล้ว' });
    } catch (err) {
      setSecMsg({
        text: err instanceof Error ? err.message : 'ลงทะเบียน Biometric ไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusySec(false);
    }
  };

  const handleBioRemove = async () => {
    setSecMsg(null);
    setBusySec(true);
    try {
      await onRemoveBiometric();
      setSecMsg({ text: 'ยกเลิกการปลดล็อกด้วยลายนิ้วมือ / Face ID แล้ว' });
    } catch (err) {
      setSecMsg({
        text: err instanceof Error ? err.message : 'ไม่สามารถลบข้อมูล Biometric ได้',
        isError: true,
      });
    } finally {
      setBusySec(false);
    }
  };

  const handleSaveAndTestGasUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloudMsg(null);
    const trimmed = gasUrlInput.trim();
    if (!trimmed) {
      const msg =
        'กรุณาวาง Web App URL ของ Google Apps Script (ขึ้นต้นด้วย https://script.google.com/macros/s/...)';
      setCloudMsg({ text: msg, isError: true });
      reportValidationError('บันทึกและทดสอบเชื่อมต่อ Apps Script URL', ['Google Apps Script Web App URL'], msg);
      return;
    }
    setBusyGas(true);
    try {
      saveEffectiveGasUrl(trimmed);
      await onSaveGasUrl(trimmed);
      const testRes = await onTestGasConnection(trimmed);
      const okMsg = `เชื่อมต่อ Google Apps Script สำเร็จ (${testRes.spreadsheetName} · ${(Number(testRes.latencyMs) || 0).toLocaleString('th-TH')} ms)`;
      setCloudMsg({ text: okMsg });
      reportActionStatus({
        actionName: 'บันทึกและทดสอบเชื่อมต่อ Apps Script URL',
        category: 'SUCCESS',
        tone: 'success',
        headline: okMsg,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'เชื่อมต่อ Google Apps Script ไม่สำเร็จ';
      setCloudMsg({ text: msg, isError: true });
      reportActionError(err, { actionName: 'บันทึกและทดสอบเชื่อมต่อ Apps Script URL' });
    } finally {
      setBusyGas(false);
    }
  };

  const handleResetGasUrlToDefault = async () => {
    setCloudMsg(null);
    setBusyGas(true);
    try {
      const restoredUrl = resetEffectiveGasUrlToDefault();
      setGasUrlInput(restoredUrl);
      if (isConfiguredGasWebAppUrl(restoredUrl)) {
        await onSaveGasUrl(restoredUrl);
        const msg = `คืนค่าเริ่มต้น (Default PROD) สำเร็จ: ${restoredUrl}`;
        setCloudMsg({ text: msg });
        reportActionStatus({
          actionName: 'คืนค่าเริ่มต้น (Default PROD)',
          category: 'SUCCESS',
          tone: 'success',
          headline: msg,
        });
      } else {
        const msg = `คืนค่าเริ่มต้นเป็น "${restoredUrl}" แล้ว (ยังเป็นค่า Placeholder — กรุณาวางลิงก์ /exec จริงของ PROD)`;
        setCloudMsg({ text: msg, isError: true });
        reportActionStatus({
          actionName: 'คืนค่าเริ่มต้น (Default PROD)',
          category: 'SERVER_ERROR',
          tone: 'warning',
          headline: '⚠️ ยังไม่ได้ตั้งค่า Apps Script URL',
          detail: msg,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'คืนค่าเริ่มต้น (Default PROD) ไม่สำเร็จ';
      setCloudMsg({ text: msg, isError: true });
      reportActionError(err, { actionName: 'คืนค่าเริ่มต้น (Default PROD)' });
    } finally {
      setBusyGas(false);
    }
  };

  const handleDisconnectGasUrl = async () => {
    setCloudMsg(null);
    setBusyGas(true);
    try {
      saveEffectiveGasUrl('');
      await onSaveGasUrl('');
      const fallback = getEffectiveGasUrl();
      setGasUrlInput(isConfiguredGasWebAppUrl(fallback) ? fallback : '');
      setCloudMsg({ text: 'ยกเลิกการเชื่อมต่อ Google Apps Script Web App URL เรียบร้อยแล้ว' });
    } catch (err) {
      setCloudMsg({
        text: err instanceof Error ? err.message : 'ไม่สามารถยกเลิกการเชื่อมต่อได้',
        isError: true,
      });
      reportActionError(err, { actionName: 'ยกเลิก Apps Script URL' });
    } finally {
      setBusyGas(false);
    }
  };

  const handleTestGas = async () => {
    setCloudMsg(null);
    const targetUrl = gasUrlInput.trim() || getEffectiveGasUrl();
    if (!isConfiguredGasWebAppUrl(targetUrl)) {
      const msg = 'ยังไม่ได้ตั้งค่า Apps Script URL (กรุณาวางลิงก์ https://script.google.com/macros/s/.../exec)';
      setCloudMsg({ text: msg, isError: true });
      reportActionError(new Error(msg), { actionName: 'ทดสอบเชื่อมต่อ Apps Script' });
      return;
    }
    setBusyGas(true);
    try {
      const res = await onTestGasConnection(targetUrl);
      const msg = `ทดสอบเชื่อมต่อสำเร็จ: "${res.spreadsheetName}" (ตอบกลับใน ${(Number(res.latencyMs) || 0).toLocaleString('th-TH')} ms)`;
      setCloudMsg({ text: msg });
      reportActionStatus({
        actionName: 'ทดสอบเชื่อมต่อ Apps Script',
        category: 'SUCCESS',
        tone: 'success',
        headline: msg,
      });
    } catch (err) {
      setCloudMsg({
        text: err instanceof Error ? err.message : 'ทดสอบเชื่อมต่อไม่สำเร็จ',
        isError: true,
      });
      reportActionError(err, { actionName: 'ทดสอบเชื่อมต่อ Apps Script' });
    } finally {
      setBusyGas(false);
    }
  };

  const handlePullGas = async () => {
    setCloudMsg(null);
    setBusyGas(true);
    try {
      const counts = await onPullFromGas();
      const msg = `ดึงข้อมูลล่าสุดจาก Google Apps Script สำเร็จ (งานซ่อม ${(Number(counts.repairs) || 0).toLocaleString('th-TH')} · อะไหล่ ${(Number(counts.products) || 0).toLocaleString('th-TH')} · ใบเสนอราคา ${(Number(counts.quotations) || 0).toLocaleString('th-TH')})`;
      setCloudMsg({ text: msg });
      reportActionStatus({
        actionName: 'ดึงข้อมูลจาก Google Sheets (Pull)',
        category: 'SUCCESS',
        tone: 'success',
        headline: msg,
      });
    } catch (err) {
      setCloudMsg({
        text: err instanceof Error ? err.message : 'ดึงข้อมูลจาก Google Apps Script ไม่สำเร็จ',
        isError: true,
      });
      reportActionError(err, { actionName: 'ดึงข้อมูลจาก Google Sheets (Pull)' });
    } finally {
      setBusyGas(false);
    }
  };

  const handleCleanupUnusedTabs = async () => {
    if (!onCleanupUnusedTabs) return;
    setCloudMsg(null);
    setBusyGas(true);
    try {
      const res = await onCleanupUnusedTabs();
      if (res.needsCodeGsUpdate) {
        setCloudMsg({
          text:
            res.message ||
            (res.unusedTabsDetected.length > 0
              ? `พบแท็บที่ไม่ได้ใช้งาน (${res.unusedTabsDetected.join(', ')}) กรุณาอัปเดตโค้ด Code.gs เวอร์ชันใหม่แล้วกด Deploy เพื่อลบอัตโนมัติ`
              : 'ไม่พบแท็บว่างที่ไม่ได้ใช้งาน ทุกแท็บหลักสมบูรณ์ครบถ้วน'),
          isError: res.unusedTabsDetected.length > 0,
        });
      } else if (res.deletedTabs.length > 0) {
        setCloudMsg({
          text: `ลบแท็บว่างที่ไม่ได้ใช้งานแล้ว ${res.deletedTabs.length} แท็บ (${res.deletedTabs.join(', ')}) · เก็บแท็บหลักครบ ${res.keptTabs.length} แท็บ`,
        });
      } else {
        setCloudMsg({
          text: `ตรวจสอบแล้วไม่พบแท็บว่างที่ไม่ได้ใช้งาน · แท็บหลักทั้ง ${res.keptTabs.length} แท็บสมบูรณ์ครบถ้วน`,
        });
      }
    } catch (err) {
      setCloudMsg({
        text: err instanceof Error ? err.message : 'ตรวจสอบและลบแท็บว่างไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusyGas(false);
    }
  };

  const handleCopyGasCode = async () => {
    try {
      await navigator.clipboard.writeText(GAS_CODE_TEMPLATE);
      setCopiedGasCode(true);
      window.setTimeout(() => setCopiedGasCode(false), 2500);
    } catch {
      setCloudMsg({ text: 'ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาลากคลุมโค้ดด้านล่างเพื่อคัดลอก', isError: true });
    }
  };

  const handleTestLine = async () => {
    setLineMsg(null);
    setBusyLine(true);
    try {
      const log = await onTestLineNotify();
      if (log && !log.delivered) {
        setLineMsg({
          text: log.detail || 'ไม่สามารถส่งทดสอบแจ้งเตือนในแอปได้',
          isError: true,
        });
      } else {
        setLineMsg({
          text: log?.detail || 'ส่งแถบแจ้งเตือนทดสอบไปยังมือถือและในแอปเรียบร้อยแล้ว',
        });
      }
    } catch (err) {
      setLineMsg({
        text: err instanceof Error ? err.message : 'ทดสอบแจ้งเตือนไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusyLine(false);
    }
  };

  const handleSendOverdueAlert = async () => {
    if (!onSendOverdueAlert) return;
    setLineMsg(null);
    setBusyLine(true);
    try {
      const res = await onSendOverdueAlert();
      if (!res.lineLog.delivered) {
        setLineMsg({
          text: res.lineLog.detail || 'ส่งแจ้งเตือนงานค้าง >48 ชม. ไม่สำเร็จ',
          isError: true,
        });
      } else {
        setLineMsg({
          text:
            res.overdueCount > 0
              ? `ส่งแถบแจ้งเตือนงานค้างเกิน 48 ชม. (${res.overdueCount} งาน) บนมือถือเรียบร้อยแล้ว`
              : 'ตรวจเช็กเรียบร้อยแล้ว (ไม่มีงานค้างเกิน 48 ชม.)',
        });
      }
    } catch (err) {
      setLineMsg({
        text: err instanceof Error ? err.message : 'ส่งแจ้งเตือนงานค้าง >48 ชม. ไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusyLine(false);
    }
  };

  const handleSendDailySummary = async () => {
    if (!onSendDailySummary) return;
    setLineMsg(null);
    setBusyLine(true);
    try {
      const log = await onSendDailySummary();
      if (!log.delivered) {
        setLineMsg({
          text: log.detail || 'ส่งสรุปยอดประจำวันไม่สำเร็จ',
          isError: true,
        });
      } else {
        setLineMsg({
          text: 'ส่งรายงานสรุปยอดประจำวัน (Daily Summary) แสดงบนแถบแจ้งเตือนเรียบร้อยแล้ว',
        });
      }
    } catch (err) {
      setLineMsg({
        text: err instanceof Error ? err.message : 'ส่งสรุปยอดประจำวันไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusyLine(false);
    }
  };

  const handleSaveBrandingForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveBranding) return;
    const trimmedName = brandForm.companyName.trim();
    if (!trimmedName) {
      setBrandMsg({ text: 'กรุณาระบุชื่อบริษัทหรือชื่อระบบ', isError: true });
      return;
    }
    setBrandMsg(null);
    setBusyBrand(true);
    try {
      const res = await onSaveBranding({
        companyName: trimmedName,
        companySubtitle: brandForm.companySubtitle.trim() || DEFAULT_COMPANY_BRANDING.companySubtitle,
        companyAddress: brandForm.companyAddress.trim(),
        companyPhone: brandForm.companyPhone.trim(),
        companyTaxId: brandForm.companyTaxId.trim(),
        promptPayId: (brandForm.promptPayId || '').trim(),
        logoUrl: brandForm.logoUrl || '',
        primaryColor: brandForm.primaryColor || '#0B3D91',
        packageTier: brandForm.packageTier || 'enterprise',
      });
      if (res && res.gasError) {
        setBrandMsg({
          text: `บันทึกข้อมูลแบรนด์ในระบบแล้ว แต่ซิงก์ขึ้น Google Sheets ไม่สำเร็จ: ${res.gasError}`,
          isError: true,
        });
      } else {
        setBrandMsg({
          text: res?.gasSynced
            ? 'บันทึกข้อมูลแบรนด์ โลโก้ และสีธีมลงระบบและ Google Sheets เรียบร้อยแล้ว'
            : 'บันทึกข้อมูลแบรนด์ โลโก้ และสีธีมในระบบเรียบร้อยแล้ว',
        });
      }
    } catch (err) {
      setBrandMsg({
        text: err instanceof Error ? err.message : 'บันทึกข้อมูลแบรนด์ไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setBusyBrand(false);
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadBrandingLogo) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setBrandMsg({ text: 'กรุณาเลือกไฟล์ภาพ PNG, JPG หรือ WEBP เท่านั้น', isError: true });
      return;
    }
    setBrandMsg(null);
    setUploadingLogo(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('อ่านไฟล์โลโก้ไม่สำเร็จ'));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error('ไฟล์รูปโลโก้ไม่ถูกต้อง'));
          img.onload = () => {
            const maxDim = 320;
            const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * scale));
            canvas.height = Math.max(1, Math.round(img.height * scale));
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(String(reader.result));
              return;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/png'));
          };
          img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      });
      const res = await onUploadBrandingLogo(dataUrl);
      setBrandForm((prev) => ({ ...prev, logoUrl: res.logoUrl }));
      setBrandMsg({
        text: res.gasSynced
          ? 'อัปโหลดโลโก้องค์กรและซิงก์ไปยัง Google Sheets เรียบร้อยแล้ว'
          : 'อัปโหลดโลโก้องค์กรเรียบร้อยแล้ว',
      });
    } catch (err) {
      setBrandMsg({
        text: err instanceof Error ? err.message : 'อัปโหลดโลโก้ไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const SECTION_TITLES: Record<SettingsSectionKey, string> = {
    security: 'ความปลอดภัยบัญชี & รหัส PIN',
    branding: 'ข้อมูลแบรนด์ โลโก้ & สีธีม (White-Label)',
    industry: 'Industry Profile & Template Engine',
    departments: 'แผนก & สิทธิ์อัตโนมัติ (Auto Sync)',
    audit_logs: 'ประวัติการตรวจสอบระบบ (Audit Logs)',
    owner_console: 'คอนโซลเจ้าของระบบ (SaaS Multi-Tenant)',
    cloud: 'เชื่อมต่อ Google Apps Script & ชีต',
    line: 'แจ้งเตือนบนมือถือ (แถบข้อความ + รูปภาพ)',
    diagnostics: 'ศูนย์ทดสอบความพร้อมและโหลดระบบ',
    upgrade: 'อัปเวอร์ชันและตรวจโครงสร้างชีตหลัก',
    reset: 'เริ่มนับ 1 ใหม่ & ส่งมอบลูกค้าใหม่',
    pwa: 'ติดตั้งแอปลงมือถือ & Push Notifications (PWA)',
    qr: 'QR Code ฟอร์มแจ้งซ่อมลูกค้า',
  };

  const toggleIndustryPack = (type: (typeof INDUSTRY_TYPES)[number]) => {
    setIndustryDraft((prev) => ({
      ...prev,
      enabledPacks: prev.enabledPacks.includes(type)
        ? prev.enabledPacks.filter((item) => item !== type)
        : [...prev.enabledPacks, type],
    }));
  };

  const updateIndustryOverride = (
    type: (typeof INDUSTRY_TYPES)[number],
    field: 'issueGroups' | 'defaultParts' | 'checklistItems',
    raw: string
  ) => {
    const values = raw
      .split('\n')
      .map((item) => item.trim())
      .filter(Boolean);
    setIndustryDraft((prev) => ({
      ...prev,
      templateOverrides: {
        ...prev.templateOverrides,
        [type]: {
          ...prev.templateOverrides[type],
          [field]: values,
        },
      },
    }));
  };

  const handleSaveIndustryProfile = async () => {
    if (!onSaveIndustryProfile) return;
    setIndustrySaving(true);
    setIndustryMessage(null);
    try {
      await onSaveIndustryProfile(industryDraft);
      setIndustryMessage('บันทึก Industry Profile เรียบร้อยแล้ว');
    } catch (err) {
      setIndustryMessage(err instanceof Error ? err.message : 'บันทึก Industry Profile ไม่สำเร็จ');
    } finally {
      setIndustrySaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left Grouped Settings Navigation Hub (Image 1 clean grouped list) */}
      <aside
        aria-label="เมนูการตั้งค่า"
        className={`space-y-4 lg:col-span-4 ${mobileDetailOpen ? 'hidden lg:block' : 'block'}`}
      >
        {/* Group 1: General & Account */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-2.5">
          <p className="px-3 pt-2 pb-1.5 text-xs font-semibold text-slate-400">
            ทั่วไปและบัญชี
          </p>
          <div className="divide-y divide-slate-100">
            <button
              type="button"
              onClick={() => selectSection('security')}
              className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                activeSection === 'security' ? 'bg-blue-50/80 text-[#0B3D91]' : 'hover:bg-slate-50'
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <KeyRound className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-slate-900">
                  ความปลอดภัย &amp; รหัส PIN
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  {currentUser.name} · {authStatus.hasBiometric ? 'PIN + Biometric' : 'รหัส PIN (4–6 หลัก)'}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
            </button>

            {isAdmin && onOpenUserManagement && (
              <button
                type="button"
                onClick={onOpenUserManagement}
                className="flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-slate-50"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0B3D91]">
                  <UserCog className="h-4.5 w-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-slate-900">
                    จัดการผู้ใช้งานและสิทธิ์
                  </span>
                  <span className="block truncate text-[11px] text-slate-500">
                    เพิ่ม/ลบพนักงานและตั้งรหัส PIN
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
              </button>
            )}

            <button
              type="button"
              onClick={() => selectSection('branding')}
              className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                activeSection === 'branding' ? 'bg-blue-50/80 text-[#0B3D91]' : 'hover:bg-slate-50'
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#0B3D91]">
                <Building2 className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-slate-900">
                  ข้อมูลแบรนด์และองค์กร
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  {effectiveBranding.companyName}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
            </button>

            {isAdmin && onSaveIndustryProfile && (
              <button
                type="button"
                onClick={() => selectSection('industry')}
                className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                  activeSection === 'industry' ? 'bg-blue-50/80 text-[#0B3D91]' : 'hover:bg-slate-50'
                }`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                  <Building2 className="h-4.5 w-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-slate-900">Industry Packs</span>
                  <span className="block truncate text-[11px] text-slate-500">
                    เปิดสายธุรกิจและปรับเทมเพลตองค์กร
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
              </button>
            )}

            <button
              type="button"
              onClick={() => selectSection('departments')}
              className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                activeSection === 'departments' ? 'bg-blue-50/80 text-[#0B3D91]' : 'hover:bg-slate-50'
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1565C0]">
                <ShieldCheck className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-slate-900">
                  แผนก &amp; สิทธิ์อัตโนมัติ (Auto Sync)
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  {departments.length} แผนก · อัปเดต Settings &amp; Dropdown ทันที
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
            </button>

            {canViewAuditLogs && (
              <button
                type="button"
                onClick={() => selectSection('audit_logs')}
                className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                  activeSection === 'audit_logs' ? 'bg-blue-50/80 text-[#0B3D91]' : 'hover:bg-slate-50'
                }`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#0B3D91]">
                  <Activity className="h-4.5 w-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-slate-900">
                    ประวัติตรวจสอบระบบ (Audit Logs)
                  </span>
                  <span className="block truncate text-[11px] text-slate-500">
                    {auditLogs.length} รายการ · ตรวจสอบย้อนหลังทุกการแก้ไข
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
              </button>
            )}

            {canOpenGovernancePanel && (
              <button
                type="button"
                onClick={() => selectSection('owner_console')}
                className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                  activeSection === 'owner_console' ? 'bg-blue-50/80 text-[#0B3D91]' : 'hover:bg-slate-50'
                }`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                  <Rocket className="h-4.5 w-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-slate-900">
                    {governanceTier === 'DEPT_HEAD'
                      ? 'จัดการผู้ใช้ในแผนก & คำขอรีเซ็ต PIN'
                      : 'คอนโซลเจ้าของระบบ & สิทธิ์ผู้ใช้ (RBAC)'}
                  </span>
                  <span className="block truncate text-[11px] text-slate-500">
                    {governanceTier === 'DEPT_HEAD'
                      ? 'จัดการรายชื่อแผนกและส่งคำขอรีเซ็ต PIN (Least Privilege)'
                      : 'ควบคุมบทบาทสิทธิ์ ออก PIN ชั่วคราว 15 นาที และ Audit'}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
              </button>
            )}

            <button
              type="button"
              onClick={() => selectSection('pwa')}
              className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                activeSection === 'pwa' ? 'bg-blue-50/80 text-[#0B3D91]' : 'hover:bg-slate-50'
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                <Smartphone className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-slate-900">
                  ติดตั้งแอปลงมือถือ (PWA)
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  {isInstalled ? 'ติดตั้งแล้วบนเครื่องนี้' : 'ใช้งานแบบแอปเต็มจอและออฟไลน์'}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
            </button>
          </div>
        </div>

        {/* Group 2: Cloud & Notifications */}
        <div className="rounded-3xl border border-slate-200/80 bg-white p-2.5">
          <p className="px-3 pt-2 pb-1.5 text-xs font-semibold text-slate-400">
            คลาวด์และการแจ้งเตือน
          </p>
          <div className="divide-y divide-slate-100">
            <button
              type="button"
              onClick={() => selectSection('cloud')}
              className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                activeSection === 'cloud' ? 'bg-blue-50/80 text-[#0B3D91]' : 'hover:bg-slate-50'
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                <Cloud className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-slate-900">
                  Google Apps Script &amp; ชีต
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  {backupConfig.gasWebAppUrl ? 'เชื่อมต่อแล้ว · Code.gs' : 'ตั้งค่า Web App URL'}
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
            </button>

            <button
              type="button"
              onClick={() => selectSection('line')}
              className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                activeSection === 'line' ? 'bg-blue-50/80 text-[#0B3D91]' : 'hover:bg-slate-50'
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0B3D91]">
                <Bell className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-slate-900">
                  แจ้งเตือนบนมือถือ (ข้อความ + รูปภาพ)
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  แถบหน้าต่างแจ้งเตือนพร้อมรูป · ยกเลิก LINE แล้ว
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
            </button>

            <button
              type="button"
              onClick={() => selectSection('qr')}
              className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                activeSection === 'qr' ? 'bg-blue-50/80 text-[#0B3D91]' : 'hover:bg-slate-50'
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700">
                <QrCode className="h-4.5 w-4.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-slate-900">
                  QR Code ฟอร์มแจ้งซ่อมลูกค้า
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  สร้างโปสเตอร์ A4 สำหรับติดหน้างาน
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
            </button>
          </div>
        </div>

        {/* Group 3: Admin Advanced Controls */}
        {isAdmin && (
          <div className="rounded-3xl border border-slate-200/80 bg-white p-2.5">
            <p className="px-3 pt-2 pb-1.5 text-xs font-semibold text-slate-400">
              ผู้ดูแลระบบขั้นสูง (Admin)
            </p>
            <div className="divide-y divide-slate-100">
              {onRunLoadTest && onRunDataAudit && onRunSmokeTest && onSaveDiagnosticsReport && (
                <button
                  type="button"
                  onClick={() => selectSection('diagnostics')}
                  className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                    activeSection === 'diagnostics'
                      ? 'bg-blue-50/80 text-[#0B3D91]'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1D63ED]">
                    <Activity className="h-4.5 w-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-slate-900">
                      ทดสอบโหลด &amp; ความพร้อมระบบ
                    </span>
                    <span className="block truncate text-[11px] text-slate-500">
                      Load Test · Data Audit · Smoke Test
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                </button>
              )}

              {onUpgradeSystemVersion && (
                <button
                  type="button"
                  onClick={() => selectSection('upgrade')}
                  className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                    activeSection === 'upgrade'
                      ? 'bg-blue-50/80 text-[#0B3D91]'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#0B3D91]">
                    <Rocket className="h-4.5 w-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-slate-900">
                      อัปเวอร์ชัน &amp; ตรวจชีตหลัก
                    </span>
                    <span className="block truncate text-[11px] text-slate-500">
                      {systemVersionLogs[0]?.version || 'System_Version_Log'}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" />
                </button>
              )}

              {onFactoryReset && (
                <button
                  type="button"
                  onClick={() => selectSection('reset')}
                  className={`flex min-h-[54px] w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                    activeSection === 'reset' ? 'bg-red-50 text-red-700' : 'hover:bg-red-50/50'
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                    <RotateCcw className="h-4.5 w-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-red-700">
                      เริ่มนับ 1 ใหม่ (ล้างข้อมูล)
                    </span>
                    <span className="block truncate text-[11px] text-red-600/80">
                      ล้างรายการเก่า &amp; เหลือ Admin คนเดียว
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-red-300" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Quick Sign Out Row */}
        <button
          type="button"
          onClick={onLogout}
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 text-xs font-bold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
        >
          <LogOut className="h-4 w-4" />
          ออกจากระบบ ({currentUser.name})
        </button>
      </aside>

      {/* Right Focused Active Panel */}
      <div
        className={`space-y-5 lg:col-span-8 ${mobileDetailOpen ? 'block' : 'hidden lg:block'}`}
      >
        {/* Mobile Back Header (Image 1 style) */}
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 lg:hidden">
          <button
            type="button"
            onClick={closeMobileDetail}
            className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-bold text-[#0B3D91]"
          >
            <ArrowLeft className="h-4 w-4" />
            ตั้งค่า
          </button>
          <span className="text-slate-300">/</span>
          <span className="truncate text-xs font-bold text-slate-900">
            {SECTION_TITLES[activeSection]}
          </span>
        </div>

        {/* 0. Auto Department & Permission Sync */}
        {activeSection === 'departments' && (
          <DepartmentSyncPanel
            departments={departments}
            workShifts={workShifts}
            employees={employees}
            isAdmin={isAdmin}
            onCreateDepartment={
              onCreateDepartment ||
              (async () => {
                throw new Error('ยังไม่พร้อมเชื่อมต่อ API บันทึกแผนก');
              })
            }
            onUpdateDepartment={
              onUpdateDepartment ||
              (async () => {
                throw new Error('ยังไม่พร้อมเชื่อมต่อ API แก้ไขแผนก');
              })
            }
            onDeleteDepartment={
              onDeleteDepartment ||
              (async () => {
                throw new Error('ยังไม่พร้อมเชื่อมต่อ API ลบแผนก');
              })
            }
            onResetStandardDepartments={onResetStandardDepartments}
          />
        )}

        {activeSection === 'audit_logs' && canViewAuditLogs && (
          <AuditLogsPanel logs={auditLogs} onRefresh={onRefreshAuditLogs} />
        )}

        {activeSection === 'industry' && isAdmin && onSaveIndustryProfile && (
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Industry Profile & Template Engine</h2>
              <p className="text-xs text-slate-500 mt-1">
                เปิดใช้งานสายธุรกิจพร้อมกันได้มากกว่า 1 แพ็ก และปรับเทมเพลตขององค์กร
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {INDUSTRY_TYPES.map((type) => {
                const enabled = industryDraft.enabledPacks.includes(type);
                const template = resolveIndustryTemplate(industryDraft, type);
                return (
                  <label
                    key={type}
                    className={`rounded-2xl border p-4 cursor-pointer ${
                      enabled ? 'border-blue-300 bg-blue-50/60' : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() => toggleIndustryPack(type)}
                      />
                      <span className="text-sm font-bold text-slate-900">{template.label}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-2">{template.templateId}</p>
                  </label>
                );
              })}
            </div>

            {industryDraft.enabledPacks.map((type) => {
              const template = resolveIndustryTemplate(industryDraft, type);
              const override = industryDraft.templateOverrides[type];
              return (
                <div key={type} className="rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="font-bold text-sm text-slate-900">{template.label}</div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {([
                      ['issueGroups', 'หมวดหมู่อาการเสีย'],
                      ['defaultParts', 'อะไหล่ตั้งต้น'],
                      ['checklistItems', 'เช็กลิสต์ PM / Repair'],
                    ] as const).map(([field, label]) => (
                      <label key={field} className="text-xs font-semibold text-slate-700">
                        {label}
                        <textarea
                          rows={5}
                          value={(override?.[field] || template[field]).join('\n')}
                          onChange={(e) => updateIndustryOverride(type, field, e.target.value)}
                          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-normal"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}

            {industryMessage && (
              <p className="text-xs font-medium text-slate-700">{industryMessage}</p>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                disabled={industrySaving || industryDraft.enabledPacks.length === 0}
                onClick={() => void handleSaveIndustryProfile()}
                className="rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
              >
                {industrySaving ? 'กำลังบันทึก...' : 'บันทึก Industry Profile'}
              </button>
            </div>
          </section>
        )}

        {/* 0b. White-Label Organization Branding */}
        {activeSection === 'branding' && (
          <section
            aria-label="ข้อมูลแบรนด์และองค์กร"
            className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6"
          >
            <div className="flex items-start gap-2.5 border-b border-slate-100 pb-4">
              <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0B3D91]" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  ข้อมูลแบรนด์และองค์กร (White-Label Settings)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  ชื่อบริษัทและข้อมูลองค์กรนี้จะนำไปใช้แสดงบนหัวแอป, ใบเสนอราคา A4, เอกสาร PDF/ใบเสร็จรับเงิน, โปสเตอร์ QR และแถบแจ้งเตือนบนมือถืออัตโนมัติ (ซิงก์กับแท็บ <strong className="font-mono text-slate-700">Settings</strong> บน Google Sheets)
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveBrandingForm} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="brand-company-name" className="block text-xs font-semibold text-slate-700">
                    ชื่อบริษัท / ชื่อระบบ *
                  </label>
                  <input
                    id="brand-company-name"
                    type="text"
                    value={brandForm.companyName}
                    disabled={!isAdmin || busyBrand}
                    onChange={(e) => setBrandForm((prev) => ({ ...prev, companyName: e.target.value }))}
                    placeholder="เช่น บริษัท เอ.บี.ซี. เซอร์วิส จำกัด"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:bg-slate-50 disabled:text-slate-600"
                  />
                </div>
                <div>
                  <label htmlFor="brand-company-subtitle" className="block text-xs font-semibold text-slate-700">
                    คำโปรย / ชื่อรองระบบ
                  </label>
                  <input
                    id="brand-company-subtitle"
                    type="text"
                    value={brandForm.companySubtitle}
                    disabled={!isAdmin || busyBrand}
                    onChange={(e) =>
                      setBrandForm((prev) => ({ ...prev, companySubtitle: e.target.value }))
                    }
                    placeholder="เช่น ระบบแจ้งซ่อม คลังอะไหล่ และบริหารงานช่างมืออาชีพ"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:bg-slate-50 disabled:text-slate-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="brand-company-address" className="block text-xs font-semibold text-slate-700">
                  ที่อยู่บริษัท (แสดงบนหัวเอกสาร A4 / PDF)
                </label>
                <input
                  id="brand-company-address"
                  type="text"
                  value={brandForm.companyAddress}
                  disabled={!isAdmin || busyBrand}
                  onChange={(e) =>
                    setBrandForm((prev) => ({ ...prev, companyAddress: e.target.value }))
                  }
                  placeholder="เช่น 99/9 ถนนสุขุมวิท แขวงคลองเตย เขตคลองเตย กรุงเทพฯ 10110"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="brand-company-phone" className="block text-xs font-semibold text-slate-700">
                    เบอร์โทรศัพท์ติดต่อ
                  </label>
                  <input
                    id="brand-company-phone"
                    type="text"
                    value={brandForm.companyPhone}
                    disabled={!isAdmin || busyBrand}
                    onChange={(e) =>
                      setBrandForm((prev) => ({ ...prev, companyPhone: e.target.value }))
                    }
                    placeholder="เช่น 02-123-4567 / 081-234-5678"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:bg-slate-50 disabled:text-slate-600"
                  />
                </div>
                <div>
                  <label htmlFor="brand-company-tax-id" className="block text-xs font-semibold text-slate-700">
                    เลขประจำตัวผู้เสียภาษี (Tax ID)
                  </label>
                  <input
                    id="brand-company-tax-id"
                    type="text"
                    value={brandForm.companyTaxId}
                    disabled={!isAdmin || busyBrand}
                    onChange={(e) =>
                      setBrandForm((prev) => ({ ...prev, companyTaxId: e.target.value }))
                    }
                    placeholder="เช่น 0105560000000"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:bg-slate-50 disabled:text-slate-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="brand-promptpay-id" className="block text-xs font-semibold text-slate-700">
                  รหัส PromptPay รับชำระเงิน (เบอร์โทร 10 หลัก หรือ Tax ID 13 หลัก — ใช้สร้าง Dynamic QR บนใบแจ้งหนี้)
                </label>
                <input
                  id="brand-promptpay-id"
                  type="text"
                  value={brandForm.promptPayId || ''}
                  disabled={!isAdmin || busyBrand}
                  onChange={(e) =>
                    setBrandForm((prev) => ({ ...prev, promptPayId: e.target.value }))
                  }
                  placeholder="เช่น 0812345678 หรือ 0105560000000"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:bg-slate-50 disabled:text-slate-600"
                />
              </div>

              {/* Logo Upload & Theme Primary Color */}
              <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    โลโก้บริษัท (PNG / JPG / WEBP)
                  </label>
                  <div className="flex items-center gap-3">
                    <img
                      src={brandForm.logoUrl || '/icon.svg'}
                      alt="โลโก้บริษัท"
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-xl border border-slate-200 bg-white object-contain p-1.5 shrink-0"
                    />
                    <div className="space-y-1.5">
                      {isAdmin && onUploadBrandingLogo && (
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                            <span>{uploadingLogo ? 'กำลังอัปโหลด...' : 'อัปโหลดโลโก้ใหม่'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              disabled={uploadingLogo || busyBrand}
                              onChange={handleLogoFileChange}
                              className="hidden"
                            />
                          </label>
                          {brandForm.logoUrl && (
                            <button
                              type="button"
                              onClick={() => setBrandForm((prev) => ({ ...prev, logoUrl: '' }))}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:text-red-600"
                            >
                              ใช้โลโก้เริ่มต้น
                            </button>
                          )}
                        </div>
                      )}
                      <p className="text-[11px] text-slate-500">
                        แสดงบนแถบเมนู หน้าล็อก หัวใบเสนอราคา/ใบแจ้งหนี้ A4 และโปสเตอร์ QR
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    สีธีมหลักขององค์กร (Primary Theme Color)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { hex: '#0B3D91', name: 'น้ำเงินกรมท่า (ค่าเริ่มต้น)' },
                      { hex: '#0F766E', name: 'เขียวเทอร์ควอยซ์' },
                      { hex: '#1D4ED8', name: 'น้ำเงินโคบอลต์' },
                      { hex: '#4338CA', name: 'น้ำเงินคราม' },
                      { hex: '#B45309', name: 'อำพันวิศวกรรม' },
                      { hex: '#1E293B', name: 'สเลทเข้ม' },
                    ].map((preset) => {
                      const active = (brandForm.primaryColor || '#0B3D91').toUpperCase() === preset.hex;
                      return (
                        <button
                          key={preset.hex}
                          type="button"
                          disabled={!isAdmin || busyBrand}
                          title={preset.name}
                          onClick={() => setBrandForm((prev) => ({ ...prev, primaryColor: preset.hex }))}
                          className={`h-8 w-8 rounded-lg border-2 transition ${
                            active ? 'border-slate-900 scale-105' : 'border-white ring-1 ring-slate-200'
                          }`}
                          style={{ backgroundColor: preset.hex }}
                        />
                      );
                    })}
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-mono text-slate-700">
                      <input
                        type="color"
                        disabled={!isAdmin || busyBrand}
                        value={brandForm.primaryColor || '#0B3D91'}
                        onChange={(e) =>
                          setBrandForm((prev) => ({ ...prev, primaryColor: e.target.value.toUpperCase() }))
                        }
                        className="h-5 w-5 cursor-pointer border-0 bg-transparent p-0"
                      />
                      <span>{(brandForm.primaryColor || '#0B3D91').toUpperCase()}</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Organization Package Tier & Add-on Module Policy (Audit-Logged) */}
              <div
                data-testid="org-package-tier-selector"
                className="rounded-2xl border border-blue-200/80 bg-[#F4F7FB]/80 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      แพ็กเกจองค์กร &amp; สิทธิ์เปิดใช้โมดูลเสริม (Add-on RBAC Policy)
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      ควบคุมสิทธิ์ระดับองค์กรสำหรับโมดูลวิเคราะห์ปัญหาหน้างานและ OBD2 (บันทึก Audit Log ทุกครั้งที่เปลี่ยน)
                    </p>
                  </div>
                  <span className="rounded-lg bg-white border border-blue-200 px-2.5 py-1 text-[11px] font-bold text-[#0B3D91]">
                    แพ็กเกจปัจจุบัน: {PACKAGE_TIER_META[brandForm.packageTier || 'enterprise'].label}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(['starter', 'pro', 'enterprise'] as PackageTier[]).map((tierKey) => {
                    const meta = PACKAGE_TIER_META[tierKey];
                    const flags = ADDON_PACKAGE_FLAGS[tierKey];
                    const selected = (brandForm.packageTier || 'enterprise') === tierKey;
                    return (
                      <button
                        key={tierKey}
                        type="button"
                        disabled={!isAdmin || busyBrand}
                        data-testid={`package-tier-opt-${tierKey}`}
                        onClick={() =>
                          setBrandForm((prev) => ({ ...prev, packageTier: tierKey }))
                        }
                        className={`flex flex-col justify-between rounded-xl border p-3 text-left transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-70 ${
                          selected
                            ? 'border-[#0B3D91] bg-white ring-1 ring-[#0B3D91]/20'
                            : 'border-slate-200 bg-white/70 hover:bg-white'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-1.5">
                            <span
                              className={`text-xs font-extrabold ${
                                selected ? 'text-[#0B3D91]' : 'text-slate-800'
                              }`}
                            >
                              {meta.label}
                            </span>
                            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              {meta.badge}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                            {meta.summary}
                          </p>
                        </div>
                        <div className="mt-2.5 flex flex-wrap gap-1 border-t border-slate-100 pt-2 text-[10px] font-semibold">
                          <span
                            className={`rounded px-1.5 py-0.5 ${
                              flags.enghelper
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-400 line-through'
                            }`}
                          >
                            วิเคราะห์หน้างาน
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 ${
                              flags.obd2
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-400 line-through'
                            }`}
                          >
                            OBD2
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live Document Header Preview */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  ตัวอย่างหัวกระดาษเอกสาร A4 &amp; แถบแจ้งเตือนมือถือ
                </p>
                <div
                  className="mt-2 flex items-start gap-3 border-b-2 pb-3"
                  style={{ borderColor: brandForm.primaryColor || '#0B3D91' }}
                >
                  <img
                    src={brandForm.logoUrl || '/icon.svg'}
                    alt="Preview"
                    referrerPolicy="no-referrer"
                    className="h-11 w-11 rounded-lg border border-slate-200 bg-white object-contain p-1 shrink-0"
                  />
                  <div>
                    <p
                      className="text-base font-extrabold"
                      style={{ color: brandForm.primaryColor || '#0B3D91' }}
                    >
                      {brandForm.companyName.trim() || DEFAULT_COMPANY_BRANDING.companyName}
                    </p>
                    <p className="text-xs text-slate-600">
                      {brandForm.companySubtitle.trim() || DEFAULT_COMPANY_BRANDING.companySubtitle}
                    </p>
                    {(brandForm.companyAddress.trim() ||
                      brandForm.companyPhone.trim() ||
                      brandForm.companyTaxId.trim()) && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        {[
                          brandForm.companyAddress.trim(),
                          brandForm.companyPhone.trim() ? `โทร. ${brandForm.companyPhone.trim()}` : '',
                          brandForm.companyTaxId.trim()
                            ? `เลขประจำตัวผู้เสียภาษี ${brandForm.companyTaxId.trim()}`
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {brandMsg && (
                <p
                  role="status"
                  className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                    brandMsg.isError ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {brandMsg.text}
                </p>
              )}

              {isAdmin && onSaveBranding ? (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="submit"
                    disabled={busyBrand || !brandForm.companyName.trim()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white disabled:opacity-60"
                    style={{ backgroundColor: brandForm.primaryColor || '#0B3D91' }}
                  >
                    <Check className="h-4 w-4" />
                    {busyBrand ? 'กำลังบันทึกข้อมูลแบรนด์...' : 'บันทึกข้อมูลแบรนด์ลงระบบ & ชีต'}
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถแก้ไขข้อมูลแบรนด์องค์กรได้
                </p>
              )}
            </form>
          </section>
        )}

        {/* 0B. Governance / SaaS Owner Multi-Tenant Console (Least Privilege Scoped) */}
        {activeSection === 'owner_console' && canOpenGovernancePanel && (
          <OwnerConsolePanel
            authToken={authToken}
            currentUser={{ ...currentUser, department: effectiveDepartment }}
          />
        )}

      {/* 1. Security: Personal 4-6 Digit PIN & Biometric + Least Privilege Scope */}
      {activeSection === 'security' && (
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#1565C0]" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ความปลอดภัยบัญชีผู้ใช้ ({currentUser.name} · {currentUser.accessRole})
              </h2>
              <p className="text-xs text-slate-500">
                เปลี่ยนรหัส PIN ส่วนตัว (ตัวเลข 4–6 หลัก) หรือตั้งค่าสแกนลายนิ้วมือ / ใบหน้าสำหรับบัญชีของคุณเท่านั้น
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            ออกจากระบบทันที
          </button>
        </div>

        {/* Mandatory Temporary Reset PIN Alert Banner */}
        {mustChangeTempPin && (
          <div
            role="alert"
            data-testid="settings-temp-pin-alert"
            className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-bold">
                บังคับตั้งรหัส PIN ถาวรใหม่ทันที — คุณล็อกอินด้วย PIN ชั่วคราว (Temporary Reset PIN)
              </p>
              <p className="mt-0.5 text-amber-900">
                กรุณากรอก PIN ชั่วคราวในช่อง &ldquo;รหัส PIN เดิม&rdquo; และตั้งรหัส PIN ถาวรใหม่เป็นตัวเลข 4–6 หลักที่ไม่ซ้ำกับรหัสเดิม
                {tempPinExpiresAt
                  ? ` (รหัสชั่วคราวหมดอายุเวลา ${new Date(tempPinExpiresAt).toLocaleString('th-TH')})`
                  : ''}
              </p>
            </div>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Personal 4-6 Digit PIN Change (Self-Service) */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <KeyRound className="h-4 w-4 text-slate-600" />
                เปลี่ยนรหัส PIN ส่วนตัว (ตัวเลข 4–6 หลัก)
              </h3>
              <button
                type="button"
                onClick={() => setShowPinText((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100"
              >
                {showPinText ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showPinText ? 'ซ่อน' : 'แสดง'}
              </button>
            </div>

            {/* Clear Sync Status Badge */}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span
                data-testid="pin-sync-mode-badge"
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  pinSyncMode === 'SYNCED_BACKEND'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                {pinSyncMode === 'SYNCED_BACKEND' ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" />
                    Synced to Server/Worker
                  </>
                ) : (
                  <>
                    <Smartphone className="h-3 w-3" />
                    Local Device Only (ยังไม่ได้เชื่อม Backend Auth)
                  </>
                )}
              </span>
              <span className="text-[11px] text-slate-500">
                Self-Service · เปลี่ยนได้เฉพาะบัญชีของคุณ
              </span>
            </div>

            <form onSubmit={handlePinSubmit} className="mt-3 space-y-3">
              <div>
                <label htmlFor="cur-pin-input" className="block text-xs font-semibold text-slate-600">
                  รหัส PIN เดิม (ตัวเลข 4–6 หลัก)
                </label>
                <input
                  id="cur-pin-input"
                  type={showPinText ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  value={currentPin}
                  onChange={(e) => setCurrentPin(sanitizePinInput(e.target.value))}
                  placeholder="กรอก PIN ปัจจุบัน 4–6 หลัก"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tracking-widest placeholder:font-sans placeholder:tracking-normal"
                />
              </div>
              <div>
                <label htmlFor="new-pin-input" className="block text-xs font-semibold text-slate-600">
                  รหัส PIN ใหม่ (ตัวเลข 4–6 หลัก และต้องไม่ซ้ำกับรหัสเดิมหรือพนักงานคนอื่น)
                </label>
                <input
                  id="new-pin-input"
                  type={showPinText ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  value={newPin}
                  onChange={(e) => setNewPin(sanitizePinInput(e.target.value))}
                  placeholder="กรอก PIN ใหม่ 4–6 หลัก"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tracking-widest placeholder:font-sans placeholder:tracking-normal"
                />
              </div>
              <button
                type="submit"
                disabled={busySec}
                className="min-h-[42px] rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
              >
                {busySec ? 'กำลังบันทึกรหัส PIN ใหม่...' : 'บันทึกรหัส PIN ใหม่'}
              </button>
            </form>
          </div>

          {/* Biometric Fingerprint / Face ID */}
          <div className="border-t border-slate-100 pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Fingerprint className="h-4 w-4 text-[#1565C0]" />
              <ScanFace className="h-4 w-4 text-[#1565C0]" />
              ปลดล็อกด้วยลายนิ้วมือ หรือสแกนใบหน้า (WebAuthn)
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              ใช้เซ็นเซอร์ลายนิ้วมือ, Touch ID, Face ID หรือ Windows Hello บนอุปกรณ์ของคุณเพื่อเข้าสู่ระบบด้วยบัญชี{' '}
              <strong className="text-slate-900">{currentUser.name}</strong> อย่างรวดเร็ว
            </p>

            <div className="mt-4 space-y-3">
              <div className="text-xs font-semibold text-slate-700">
                สถานะ:{' '}
                <span className={authStatus.hasBiometric ? 'text-emerald-700' : 'text-slate-500'}>
                  {authStatus.hasBiometric
                    ? `เปิดใช้งานแล้ว (${authStatus.biometricCount} อุปกรณ์)`
                    : 'ยังไม่ได้ลงทะเบียน'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleBioRegister}
                  disabled={busySec || !bioSupported}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  <Fingerprint className="h-4 w-4 text-[#1565C0]" />
                  {authStatus.hasBiometric ? 'เพิ่มอุปกรณ์สแกนนิ้ว/ใบหน้า' : 'ลงทะเบียนลายนิ้วมือ / Face ID'}
                </button>

                {authStatus.hasBiometric && (
                  <button
                    type="button"
                    onClick={handleBioRemove}
                    disabled={busySec}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    ยกเลิก Biometric
                  </button>
                )}
              </div>

              {!bioSupported && (
                <p className="text-xs text-amber-700">
                  เบราว์เซอร์ปัจจุบันไม่รองรับ WebAuthn Platform Authenticator
                </p>
              )}
            </div>
          </div>
        </div>

        {secMsg && (
          <p
            role="status"
            className={`mt-4 rounded-xl px-3.5 py-2.5 text-xs font-medium ${
              secMsg.isError ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'
            }`}
          >
            {secMsg.text}
          </p>
        )}

        {/* Least Privilege Governance Scope Banner & Shortcut */}
        <div className="mt-6 flex flex-col gap-3 rounded-xl border border-[#1565C0]/25 bg-blue-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <UserCog className="mt-0.5 h-5 w-5 shrink-0 text-[#0B3D91]" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                ขอบเขตสิทธิ์การจัดการผู้ใช้และ PIN: {getGovernanceTierLabel(governanceTier)}
              </h3>
              <p className="mt-0.5 text-xs text-slate-600">
                {governanceTier === 'OWNER_ADMIN'
                  ? 'จัดการได้ทุกบทบาท อนุมัติคำขอรีเซ็ต PIN จากหัวหน้าแผนก และออก PIN ชั่วคราว 4–6 หลัก (อายุ 15 นาที) แบบ Step-Up Confirmation โดยไม่แสดง PIN สดในตาราง'
                  : governanceTier === 'BUILDING_MANAGER'
                    ? 'จัดการบทบาทพนักงานระดับปฏิบัติการและหัวหน้าแผนก (ห้ามแก้ไข PRESIDENT/SUPER_ADMIN) และออก PIN ชั่วคราว 4–6 หลัก (15 นาที) พร้อมเหตุผลและ Step-Up Confirmation'
                    : governanceTier === 'DEPT_HEAD'
                      ? 'เพิ่ม/แก้ไขรายชื่อและสถานะพนักงานในแผนกตนเองได้ (ห้ามตั้ง PIN ให้ผู้อื่นโดยตรงและห้ามเปลี่ยน Role) — ส่งคำขอรีเซ็ต PIN ให้ผู้ดูแลพร้อมเหตุผลได้'
                      : 'บัญชีระดับปฏิบัติการสามารถเปลี่ยนรหัส PIN ส่วนตัว (4–6 หลัก) ของตนเองได้เท่านั้น (Self-Service)'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canOpenGovernancePanel && (
              <button
                type="button"
                onClick={() => selectSection('owner_console')}
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] whitespace-nowrap"
              >
                <ShieldCheck className="h-4 w-4" />
                {governanceTier === 'DEPT_HEAD'
                  ? 'เปิดหน้าจัดการแผนก & ขอรีเซ็ต PIN'
                  : 'เปิดหน้าจัดการสิทธิ์ & PIN (RBAC)'}
              </button>
            )}
            {governanceTier === 'OWNER_ADMIN' && onOpenUserManagement && (
              <button
                type="button"
                onClick={onOpenUserManagement}
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[#1565C0]/30 bg-white px-4 py-2 text-xs font-bold text-[#0B3D91] hover:bg-blue-50 whitespace-nowrap"
              >
                <UserCog className="h-4 w-4" />
                เปิดทะเบียนพนักงาน
              </button>
            )}
          </div>
        </div>
      </section>
      )}

      {/* 2. Google Apps Script Web App URL → Google Sheet "ระบบงานช่าง" */}
      {activeSection === 'cloud' && (
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Cloud className="h-5 w-5 text-[#1565C0]" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                เชื่อมต่อ Google Sheet &ldquo;{backupConfig.spreadsheetName || 'ระบบงานช่าง'}&rdquo; ผ่าน Google Apps Script Web App URL
              </h2>
              <p className="text-xs text-slate-500">
                ดึงข้อมูลและบันทึกอัตโนมัติลงชีต &ldquo;{backupConfig.spreadsheetName || 'ระบบงานช่าง'}&rdquo; โดยตรงผ่าน Web App URL โดยไม่ต้องเข้าสู่ระบบ Google หรือ Firebase Auth
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-xs font-bold ${
                backupConfig.gasWebAppUrl ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {backupConfig.gasWebAppUrl ? '● เชื่อมต่อ Web App URL แล้ว' : '● ยังไม่ได้ตั้งค่า URL'}
            </span>
            {backupConfig.gasWebAppUrl && (
              <button
                type="button"
                onClick={handleDisconnectGasUrl}
                disabled={busyGas || isSyncing}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Unlink className="h-3.5 w-3.5" />
                ยกเลิก URL
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 space-y-4">
          {/* Active Effective Apps Script URL Summary + Reset to Default PROD */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-slate-800">URL ที่ใช้งานอยู่ปัจจุบัน:</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    backupConfig.gasWebAppUrl || effectiveGasInfo.source === 'localStorage'
                      ? 'bg-blue-100 text-[#0B3D91]'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {backupConfig.gasWebAppUrl
                    ? 'Server / Config'
                    : effectiveGasInfo.source === 'localStorage'
                      ? 'localStorage'
                      : 'Default PROD'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleResetGasUrlToDefault()}
                disabled={busyGas || isSyncing}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                คืนค่าเริ่มต้น (Default PROD)
              </button>
            </div>
            <p className="break-all font-mono text-[11px] text-slate-700 bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
              {activeDisplayGasUrl || DEFAULT_GAS_PROD_URL}
            </p>
          </div>

          <form onSubmit={handleSaveAndTestGasUrl} className="space-y-2.5">
            <label htmlFor="gas-webapp-url" className="block text-xs font-semibold text-slate-700">
              Google Apps Script Web App URL (ลงท้ายด้วย /exec)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="gas-webapp-url"
                type="url"
                value={gasUrlInput}
                onChange={(e) => setGasUrlInput(e.target.value)}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20 sm:text-sm"
              />
              <button
                type="submit"
                disabled={busyGas || isSyncing || !gasUrlInput.trim()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-50 whitespace-nowrap"
              >
                <Link2 className="h-4 w-4" />
                {busyGas ? 'กำลังเชื่อมต่อ...' : 'บันทึกและทดสอบเชื่อมต่อ'}
              </button>
            </div>
          </form>

          <div className="flex flex-col gap-2 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p>
                ปลายทาง: <strong className="text-slate-900">{backupConfig.folderPath}</strong>
              </p>
              {backupConfig.lastBackupAt && (
                <p className="text-[11px] text-emerald-700 tabular-nums">
                  บันทึกล่าสุดลงชีต: {new Date(backupConfig.lastBackupAt).toLocaleString('th-TH')} ·{' '}
                  {backupConfig.lastBackupCount} งานซ่อม
                </p>
              )}
              {backupConfig.lastPullAt && (
                <p className="text-[11px] text-[#1565C0] tabular-nums">
                  ดึงข้อมูลล่าสุดจากชีต: {new Date(backupConfig.lastPullAt).toLocaleString('th-TH')}
                </p>
              )}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={backupConfig.autoBackupEnabled}
                onChange={(e) => onToggleAutoBackup(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
              />
              เปิดบันทึกอัตโนมัติลง &ldquo;{backupConfig.spreadsheetName || 'ระบบงานช่าง'}&rdquo; ทุกระบบเมื่อกดบันทึก (แจ้งซ่อม · งานช่าง · ลูกค้า · คลัง · พนักงาน · ใบเสนอราคา)
            </label>
          </div>

          {backupConfig.gasWebAppUrl && (
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handlePullGas}
                disabled={busyGas || isSyncing}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busyGas || isSyncing ? 'animate-spin' : ''}`} />
                ดึงข้อมูลล่าสุดจาก &ldquo;{backupConfig.spreadsheetName || 'ระบบงานช่าง'}&rdquo; (Pull)
              </button>

              <button
                type="button"
                onClick={onRequestBackupToSheet}
                disabled={busyGas || isSyncing}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60"
              >
                <Cloud className="h-3.5 w-3.5" />
                ส่งข้อมูลสำรองทั้งหมดไปยัง &ldquo;{backupConfig.spreadsheetName || 'ระบบงานช่าง'}&rdquo; (Sync)
              </button>

              <button
                type="button"
                onClick={handleTestGas}
                disabled={busyGas || isSyncing}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                ทดสอบการเชื่อมต่อ
              </button>

              {currentUser.accessRole === 'Admin' && onCleanupUnusedTabs && (
                <button
                  type="button"
                  onClick={handleCleanupUnusedTabs}
                  disabled={busyGas || isSyncing}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100/70 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  ตรวจสอบ/ลบชีตว่างที่ไม่ได้ใช้
                </button>
              )}

              {backupConfig.spreadsheetUrl && (
                <a
                  href={backupConfig.spreadsheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-[#1565C0] hover:bg-slate-50"
                >
                  เปิด Google Sheet
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}

          {cloudMsg && (
            <p
              role="status"
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                cloudMsg.isError ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              {cloudMsg.text}
            </p>
          )}

          {/* Copyable Google Apps Script Code.gs Setup Guide */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-[#0B3D91]" />
                <p className="text-xs font-bold text-slate-900">
                  โค้ด Google Apps Script (Code.gs) สำหรับวางในไฟล์ &ldquo;{backupConfig.spreadsheetName || 'ระบบงานช่าง'}&rdquo;
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyGasCode}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B3D91] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1565C0]"
                >
                  {copiedGasCode ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedGasCode ? 'คัดลอกโค้ดแล้ว' : 'คัดลอกโค้ด Code.gs'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGasCode((v) => !v)}
                  className="inline-flex min-h-[36px] items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {showGasCode ? 'ซ่อนโค้ด' : 'ดูโค้ดทั้งหมด'}
                </button>
              </div>
            </div>

            <ol className="mt-3 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-600">
              <li>เปิดไฟล์ Google Sheet ชื่อ <strong className="text-slate-900">{backupConfig.spreadsheetName || 'ระบบงานช่าง'}</strong> แล้วไปที่เมนู <strong className="text-slate-900">ส่วนขยาย (Extensions) → Apps Script</strong></li>
              <li>วางโค้ด <strong className="text-slate-900">Code.gs</strong> ด้านบนลงไปแทนของเดิม แล้วกดบันทึก</li>
              <li>(แนะนำเพื่อความปลอดภัย) ไปที่ <strong className="text-slate-900">Project Settings → Script Properties</strong> เพิ่มคีย์ <strong className="text-slate-900">OWNER_SECRET_KEY</strong> สำหรับล็อกคำสั่งล้างข้อมูล/ส่งมอบลูกค้าใหม่</li>
              <li>กดรันฟังก์ชัน <strong className="text-slate-900">setupSheets</strong> เพื่อสร้างและตรวจสอบหัวคอลัมน์ชีตหลักทั้งหมด (รวม <strong className="text-slate-900">Shift_Rosters, PM_Schedules, Settings</strong> และคอลัมน์ <strong className="text-slate-900">Branch</strong> แบบ Append-Only)</li>
              <li>กด <strong className="text-slate-900">ทำให้ใช้งานได้ (Deploy) → จัดการการทำให้ใช้งานได้ → แก้ไข → เวอร์ชันใหม่ (New version) → ทำให้ใช้งานได้</strong> (ดำเนินการในฐานะ: <strong className="text-slate-900">ฉัน (Me)</strong> · ผู้ที่มีสิทธิ์เข้าถึง: <strong className="text-slate-900">ทุกคน (Anyone)</strong>)</li>
            </ol>

            {showGasCode && (
              <pre className="mt-3 max-h-64 overflow-auto rounded-xl border border-slate-200 bg-slate-900 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100">
                {GAS_CODE_TEMPLATE}
              </pre>
            )}
          </div>
        </div>
      </section>
      )}

      {/* 2A. Admin-Only Enterprise Diagnostics & Load Test Center */}
      {activeSection === 'diagnostics' &&
        isAdmin &&
        onRunLoadTest &&
        onRunDataAudit &&
        onRunSmokeTest &&
        onSaveDiagnosticsReport && (
          <EnterpriseDiagnosticsSection
            spreadsheetName={backupConfig.spreadsheetName || 'ระบบงานช่าง'}
            companyName={effectiveBranding.companyName}
            hasGasUrl={Boolean(backupConfig.gasWebAppUrl)}
            onRunLoadTest={onRunLoadTest}
            onRunDataAudit={onRunDataAudit}
            onRunSmokeTest={onRunSmokeTest}
            onSaveReportToVersionLog={onSaveDiagnosticsReport}
          />
        )}

      {/* 2B. Admin-Only System Version Upgrade & Core Sheet Schema Verification */}
      {activeSection === 'upgrade' && isAdmin && onUpgradeSystemVersion && (
        <section
          aria-label="อัปเวอร์ชันระบบและตรวจสอบโครงสร้างชีตหลัก"
          className="rounded-3xl border border-[#0B3D91]/25 bg-white p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <Rocket className="mt-0.5 h-5 w-5 shrink-0 text-[#0B3D91]" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  อัปเวอร์ชันระบบและตรวจสอบโครงสร้างชีตหลัก (เฉพาะ Admin)
                </h2>
                <p className="text-xs text-slate-500">
                  ตรวจสอบและสร้าง/เติมหัวคอลัมน์ชีตหลักให้ครบ (Employees, Stock_Products, Stock_Transactions, Attendance_Logs) บันทึกประวัติลงแท็บ{' '}
                  <strong className="font-mono text-slate-700">System_Version_Log</strong> บน Google Sheet &ldquo;
                  {backupConfig.spreadsheetName || 'ระบบงานช่าง'}&rdquo; และส่งเรียก Apps Script อัตโนมัติ
                </p>
              </div>
            </div>
            {systemVersionLogs.length > 0 && (
              <span className="inline-flex shrink-0 items-center rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-mono text-xs font-bold text-[#0B3D91]">
                ล่าสุด: {systemVersionLogs[0].version}
              </span>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="sys-upgrade-version" className="block text-xs font-semibold text-slate-700">
                หมายเลขเวอร์ชัน (Version) *
              </label>
              <input
                id="sys-upgrade-version"
                data-testid="system-upgrade-version-input"
                type="text"
                value={upgradeVersion}
                disabled={busyUpgrade}
                onChange={(e) => {
                  setUpgradeVersion(e.target.value);
                  setUpgradeError(null);
                }}
                placeholder="เช่น v2026.11.23-attendance-stock"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
              />
            </div>

            <div>
              <label htmlFor="sys-upgrade-note" className="block text-xs font-semibold text-slate-700">
                หมายเหตุการอัปเดต (Release Note)
              </label>
              <input
                id="sys-upgrade-note"
                data-testid="system-upgrade-note-input"
                type="text"
                value={upgradeNote}
                disabled={busyUpgrade}
                onChange={(e) => setUpgradeNote(e.target.value)}
                placeholder="เช่น เพิ่มสรุปรายวัน/รายเดือน และอัปเดตหัวคอลัมน์ชีตหลัก"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">
              ระบบจะไม่ลบข้อมูลเดิมในทุกชีตหลัก และล็อกปุ่มอัตโนมัติระหว่างกำลังประมวลผลเพื่อป้องกันการกดซ้ำ
            </p>
            <button
              type="button"
              data-testid="system-upgrade-btn"
              disabled={busyUpgrade || !upgradeVersion.trim()}
              onClick={() => {
                setUpgradeError(null);
                const trimmedVer = upgradeVersion.trim();
                if (!/^[A-Za-z0-9._-]{3,60}$/.test(trimmedVer)) {
                  setUpgradeError(
                    'หมายเลขเวอร์ชันต้องยาว 3–60 ตัวอักษร และใช้เฉพาะตัวอักษรอังกฤษ ตัวเลข . _ - เท่านั้น'
                  );
                  return;
                }
                setUpgradeConfirmOpen(true);
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap"
            >
              <Rocket className="h-4 w-4" />
              {busyUpgrade ? 'กำลังอัปเวอร์ชันระบบ...' : 'อัปเวอร์ชันระบบ'}
            </button>
          </div>

          {upgradeError && (
            <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {upgradeError}
            </p>
          )}

          {upgradeResult && (
            <div
              role="status"
              data-testid="system-upgrade-result"
              className={`mt-4 rounded-xl border p-4 text-xs space-y-2 ${
                upgradeResult.gasOk || !upgradeResult.gasTriggered
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">
                  อัปเวอร์ชันสำเร็จ: <span className="font-mono">{upgradeResult.version}</span>
                </p>
                <span className="font-mono text-[11px] text-slate-600">
                  เวลาอัปเดต: {upgradeResult.upgradedAt} · โดย {upgradeResult.upgradedBy}
                </span>
              </div>
              <p>{upgradeResult.gasMessage}</p>
              <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
                <div className="rounded-lg bg-white/80 p-2.5 border border-slate-200/70">
                  <span className="block text-[10px] font-bold text-slate-500">ชีตที่สร้างใหม่</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {upgradeResult.createdSheets.length > 0
                      ? upgradeResult.createdSheets.join(', ')
                      : 'ไม่มี (มีชีตครบแล้ว)'}
                  </span>
                </div>
                <div className="rounded-lg bg-white/80 p-2.5 border border-slate-200/70">
                  <span className="block text-[10px] font-bold text-slate-500">คอลัมน์ที่เพิ่มใหม่</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {upgradeResult.addedColumns.length > 0
                      ? upgradeResult.addedColumns
                          .map((c) => `${c.sheet}: ${c.columns.join(', ')}`)
                          .join(' | ')
                      : 'หัวคอลัมน์ครบถ้วนแล้ว'}
                  </span>
                </div>
                <div className="rounded-lg bg-white/80 p-2.5 border border-slate-200/70">
                  <span className="block text-[10px] font-bold text-slate-500">ชีตหลักที่ตรวจสอบ</span>
                  <span className="font-mono text-[11px] text-slate-800">
                    {upgradeResult.checkedSheets.join(', ')}
                  </span>
                </div>
              </div>
            </div>
          )}

          {systemVersionLogs.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs font-bold text-slate-700">ประวัติการอัปเวอร์ชันล่าสุด (System_Version_Log)</p>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {systemVersionLogs.slice(0, 5).map((item, idx) => (
                  <div
                    key={`${item.version}-${item.upgradedAt}-${idx}`}
                    className="flex flex-col gap-1 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <span className="font-mono font-bold text-[#0B3D91]">{item.version}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="text-slate-700">{item.note}</span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {item.upgradedAt} · {item.upgradedBy}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <ConfirmDialog
            open={upgradeConfirmOpen}
            title="ยืนยันการอัปเวอร์ชันระบบ"
            description={`คุณต้องการอัปเวอร์ชันระบบเป็น "${upgradeVersion.trim()}" และตรวจสอบหัวคอลัมน์ชีตหลักบน Google Sheet "${backupConfig.spreadsheetName || 'ระบบงานช่าง'}" ใช่หรือไม่`}
            details={[
              `หมายเหตุ: ${upgradeNote.trim() || 'อัปเวอร์ชันและตรวจสอบโครงสร้างชีตหลัก'}`,
              'ตรวจสอบชีตหลัก: Employees, Stock_Products, Stock_Transactions, Attendance_Logs และ System_Version_Log',
              'จะไม่ลบข้อมูลเดิมในชีตใด ๆ และจะบันทึกประวัติลงแท็บ System_Version_Log',
            ]}
            confirmLabel="ยืนยันอัปเวอร์ชันทันที"
            cancelLabel="ยกเลิก"
            busy={busyUpgrade}
            onConfirm={async () => {
              if (busyUpgrade || !onUpgradeSystemVersion) return;
              setBusyUpgrade(true);
              setUpgradeError(null);
              try {
                const res = await onUpgradeSystemVersion({
                  version: upgradeVersion.trim(),
                  note: upgradeNote.trim(),
                });
                setUpgradeResult(res);
                setUpgradeConfirmOpen(false);
              } catch (err) {
                setUpgradeError(
                  err instanceof Error ? err.message : 'อัปเวอร์ชันระบบไม่สำเร็จ'
                );
                setUpgradeConfirmOpen(false);
              } finally {
                setBusyUpgrade(false);
              }
            }}
            onCancel={() => {
              if (!busyUpgrade) setUpgradeConfirmOpen(false);
            }}
          />
        </section>
      )}

      {/* 2C. Admin-Only Fresh-Start Factory Reset (เริ่มนับ 1 ใหม่ & เหลือ Admin คนเดียว) */}
      {activeSection === 'reset' && isAdmin && onFactoryReset && (
        <section
          aria-label="เริ่มนับ 1 ใหม่ (ล้างข้อมูลเก่า & เหลือ Admin คนเดียว)"
          className="rounded-3xl border border-red-200 bg-white p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 border-b border-red-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-2.5">
              <RotateCcw className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  เริ่มนับ 1 ใหม่ (ล้างข้อมูลเก่า &amp; เหลือ Admin คนเดียว)
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                  ล้างข้อมูลเก่าทั้งหมด (งานซ่อม, คลังอะไหล่/ประวัติรับเข้า-เบิกออก, ใบเสนอราคา, การเงิน, แผน PM, ทะเบียนทรัพย์สิน, ประวัติเข้า-ออกงาน,
                  แคชค้างในเครื่อง) และล้างบัญชีผู้ใช้อื่นให้เหลือเฉพาะ{' '}
                  <strong className="font-mono text-slate-900">Admin (USR-ADMIN · PIN 9999)</strong>{' '}
                  พร้อมคงหัวคอลัมน์ชีตหลักทั้ง 18 แท็บ (รวม <strong className="font-mono text-slate-900">Owner_Billing</strong>) การเชื่อมต่อ Google Apps Script และบันทึกจุดเริ่มต้นลง{' '}
                  <strong className="font-mono text-slate-900">System_Version_Log</strong>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="open-factory-reset-btn"
                disabled={busyFactoryReset}
                onClick={() => {
                  setFactoryResetError(null);
                  setFactoryResetMode('full');
                  setFactoryResetOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60 whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                เริ่มนับ 1 ใหม่
              </button>

              <button
                type="button"
                data-testid="open-new-client-reset-btn"
                disabled={busyFactoryReset}
                onClick={() => {
                  setFactoryResetError(null);
                  setFactoryResetMode('new_client');
                  setFactoryResetOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#0B3D91] bg-[#0B3D91] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap"
              >
                <Rocket className="h-4 w-4" />
                ส่งมอบลูกค้าใหม่ (New Client)
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <p className="font-bold text-slate-800">สิ่งที่ถูกล้างเป็น 0</p>
              <p className="mt-1 leading-relaxed text-slate-600">
                งานซ่อม, สินค้า/อะไหล่, ประวัติรับเข้า-เบิกออก, ใบเสนอราคา, Payments, Job_Expenses, PM_Schedules, Assets, ประวัติลงเวลา, ประวัติแจ้งเตือน, แคชออฟไลน์ และรายชื่อผู้ใช้งาน/พนักงานอื่นทั้งหมด
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
              <p className="font-bold text-emerald-900">สิ่งที่ถูกเก็บรักษาไว้ (และโหมดส่งมอบลูกค้าใหม่)</p>
              <p className="mt-1 leading-relaxed text-emerald-800">
                บัญชี Admin (EMP-ADMIN / USR-ADMIN พร้อม PIN ที่กำหนดเองได้), หัวคอลัมน์ชีตหลักทั้งหมด, URL เชื่อมต่อ Google Apps Script · หากเลือก <strong>ส่งมอบลูกค้าใหม่</strong> จะตั้งรหัสผ่านใน Settings ตาม PIN ที่ระบุ และตั้ง <strong>Owner_Billing = ACTIVE</strong> พร้อมส่งมอบทันที
              </p>
            </div>
          </div>

          <p className="mt-3 text-[11px] text-slate-500">
            ปุ่มนี้มีการยืนยันความปลอดภัย 2 ขั้นตอน (ตรวจสอบรายการ + พิมพ์คำว่า RESET) เพื่อป้องกันการกดโดยไม่ตั้งใจ
          </p>

          {factoryResetError && (
            <p
              role="alert"
              className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
            >
              {factoryResetError}
            </p>
          )}

          {factoryResetResult && (
            <div
              role="status"
              data-testid="factory-reset-result"
              className={`mt-4 rounded-xl border p-4 text-xs space-y-2 ${
                factoryResetResult.gasOk || !factoryResetResult.gasTriggered
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                  : 'border-amber-200 bg-amber-50 text-amber-950'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">
                  {factoryResetResult.mode === 'new_client'
                    ? `รีเซ็ตส่งมอบลูกค้าใหม่เรียบร้อยแล้ว (${factoryResetResult.version})`
                    : `เริ่มนับ 1 ใหม่เรียบร้อยแล้ว (${factoryResetResult.version})`}
                </p>
                <span className="font-mono text-[11px] text-slate-600">
                  {factoryResetResult.resetAt}
                </span>
              </div>
              <p>{factoryResetResult.gasMessage}</p>
              <p className="text-[11px] text-slate-700">
                ล้างข้อมูลแล้ว: งานซ่อม {factoryResetResult.clearedCounts.repairs} · อะไหล่{' '}
                {factoryResetResult.clearedCounts.products} · สต็อก{' '}
                {factoryResetResult.clearedCounts.transactions} · ใบเสนอราคา{' '}
                {factoryResetResult.clearedCounts.quotations} · ลงเวลา{' '}
                {factoryResetResult.clearedCounts.attendanceLogs} · ลบผู้ใช้อื่น{' '}
                {factoryResetResult.clearedCounts.removedUsers} บัญชี
              </p>
            </div>
          )}

          <FactoryResetDialog
            open={factoryResetOpen}
            mode={factoryResetMode}
            spreadsheetName={backupConfig.spreadsheetName || 'ระบบงานช่าง'}
            busy={busyFactoryReset}
            onConfirm={async (confirmPhrase, options) => {
              setBusyFactoryReset(true);
              setFactoryResetError(null);
              try {
                const res = await onFactoryReset(factoryResetMode, confirmPhrase, options);
                setFactoryResetResult(res);
                setFactoryResetOpen(false);
              } catch (err) {
                setFactoryResetError(
                  err instanceof Error ? err.message : 'รีเซ็ตเริ่มนับ 1 ใหม่ไม่สำเร็จ'
                );
                setFactoryResetOpen(false);
              } finally {
                setBusyFactoryReset(false);
              }
            }}
            onCancel={() => {
              if (!busyFactoryReset) setFactoryResetOpen(false);
            }}
          />
        </section>
      )}

      {/* 3. Mobile Rich Text & Image Notifications (Replaces LINE Messaging API) */}
      {activeSection === 'line' && (
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Bell className="mt-0.5 h-5 w-5 shrink-0 text-[#0B3D91]" />
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ระบบแจ้งเตือนบนมือถือ (แถบหน้าต่างข้อความและรูปภาพ)
              </h2>
              <p className="text-xs text-slate-500">
                ยกเลิกการส่งแจ้งเตือนผ่าน LINE แล้ว — ระบบจะแสดงแถบแจ้งเตือนแบบเรียลไทม์พร้อมรูปภาพหน้างาน/สลิปบนมือถือและแถบแจ้งเตือนของเครื่องทันที
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                setBusyLine(true);
                setLineMsg(null);
                try {
                  if (onSendTestMobileAlert) {
                    await onSendTestMobileAlert({
                      title: 'ทดสอบแถบแจ้งเตือนบนมือถือ (ข้อความ + รูปภาพ)',
                      message: `ส่งทดสอบโดย ${currentUser.name} · ระบบแจ้งเตือนแถบข้อความพร้อมรูปภาพทำงานปกติ`,
                      imageUrl: effectiveBranding.logoUrl || '/pwa-512x512.png',
                    });
                  } else {
                    await handleTestLine();
                  }
                  if (notifPerm === 'granted') {
                    await showNativePwaNotification(
                      'ทดสอบแถบแจ้งเตือนบนมือถือ',
                      `ส่งทดสอบโดย ${currentUser.name} · แสดงข้อความและรูปภาพเรียบร้อย`,
                      { imageUrl: effectiveBranding.logoUrl || '/pwa-512x512.png' }
                    );
                  }
                  setLineMsg({ text: 'ส่งแถบแจ้งเตือนข้อความพร้อมรูปภาพไปยังอุปกรณ์ที่เชื่อมต่อแล้ว' });
                } catch (err) {
                  setLineMsg({
                    text: err instanceof Error ? err.message : 'ส่งทดสอบไม่สำเร็จ',
                    isError: true,
                  });
                } finally {
                  setBusyLine(false);
                }
              }}
              disabled={busyLine}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5" />
              {busyLine ? 'กำลังส่ง...' : 'ทดสอบแถบแจ้งเตือน (ข้อความ+รูป)'}
            </button>
            {onSendOverdueAlert && (
              <button
                type="button"
                onClick={handleSendOverdueAlert}
                disabled={busyLine}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                เตือนงานค้าง &gt;48 ชม.
              </button>
            )}
            {onSendDailySummary && (
              <button
                type="button"
                onClick={handleSendDailySummary}
                disabled={busyLine}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#0B3D91]/25 bg-blue-50 px-3.5 py-2 text-xs font-bold text-[#0B3D91] hover:bg-blue-100 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                ส่งสรุปประจำวันทันที
              </button>
            )}
            {isAdmin && (onClearMobileNotifications || onClearLineLogs) && (
              <button
                type="button"
                data-testid="admin-clear-line-logs-btn"
                onClick={() => setConfirmClearLineLogsOpen(true)}
                disabled={busyLine || clearingLineLogs}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {clearingLineLogs ? 'กำลังล้าง...' : 'ล้างประวัติแจ้งเตือน'}
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 space-y-4">
          {/* Mobile OS Rich Push Status & Permission Card */}
          <div className="rounded-2xl border border-blue-200/80 bg-[#F4F7FB] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-700">
                สถานะแจ้งเตือนบนหน้าจอมือถือ (OS Notification + รูปภาพ):{' '}
                <strong
                  className={
                    notifPerm === 'granted' ? 'text-emerald-700' : 'text-[#0B3D91]'
                  }
                >
                  {notifPerm === 'granted'
                    ? 'เปิดใช้งานแล้ว (แสดงทั้งแถบในแอปและแถบแจ้งเตือนมือถือพร้อมรูป)'
                    : notifPerm === 'denied'
                      ? 'เบราว์เซอร์บล็อกอยู่ — ใช้แถบแจ้งเตือนในแอปแทนอัตโนมัติ'
                      : 'พร้อมใช้งาน (กดเปิดสิทธิ์แจ้งเตือนของเครื่องเพื่อรับแถบเตือนนอกหน้าจอ)'}
                </strong>
              </div>
              {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
                <button
                  type="button"
                  onClick={async () => {
                    const perm = await requestNativeNotificationPermission();
                    setNotifPerm(perm);
                    if (perm === 'granted') {
                      await showNativePwaNotification(
                        effectiveBranding.companyName,
                        'เปิดรับแถบแจ้งเตือนบนมือถือพร้อมรูปภาพเรียบร้อยแล้ว',
                        { imageUrl: effectiveBranding.logoUrl || '/pwa-512x512.png' }
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1565C0] cursor-pointer"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  เปิดแจ้งเตือนบนเครื่องนี้
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-600">
              เหตุการณ์ที่เด้งแถบข้อความ + รูปภาพอัตโนมัติ: <strong>1) ใบแจ้งซ่อมใหม่พร้อมรูปหน้างาน</strong> ·{' '}
              <strong>2) อัปเดตสถานะ/รูปก่อน-หลังซ่อม</strong> · <strong>3) สต็อกต่ำกว่าจุดสั่งซื้อ/ใบขอซื้อ PR</strong> ·{' '}
              <strong>4) ตรวจสลิป/ชำระเงิน PromptPay</strong>
            </p>
          </div>

          {lineMsg && (
            <p
              role="status"
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                lineMsg.isError ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'
              }`}
            >
              {lineMsg.text}
            </p>
          )}

          {/* Rich Notification History with Image Thumbnails */}
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {mobileNotifications.length === 0 && lineLogs.length === 0 ? (
              <p className="p-5 text-center text-xs text-slate-500">
                ยังไม่มีประวัติการแจ้งเตือน — กดปุ่ม &quot;ทดสอบแถบแจ้งเตือน (ข้อความ+รูป)&quot; ด้านบนเพื่อดูตัวอย่าง
              </p>
            ) : mobileNotifications.length > 0 ? (
              mobileNotifications.slice(0, 15).map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-3 p-3.5 hover:bg-slate-50/70 transition-colors"
                >
                  {item.imageUrl && (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="h-14 w-14 rounded-xl border border-slate-200 object-cover bg-slate-100 shrink-0"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = '/pwa-192x192.png';
                      }}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 truncate">{item.title}</p>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                        {new Date(item.timestamp).toLocaleString('th-TH', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.message}</p>
                  </div>
                </div>
              ))
            ) : (
              lineLogs.slice(0, 10).map((log) => (
                <div key={log.id} className="flex flex-col gap-1 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-900">{log.title}</p>
                    <p className="text-xs text-slate-600">{log.message}</p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                    {log.timestamp}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <ConfirmDialog
          open={confirmClearLineLogsOpen}
          title="ยืนยันการล้างประวัติแจ้งเตือนทั้งหมด"
          description="ระบบจะลบรายการประวัติแถบแจ้งเตือนบนมือถือทั้งหมดในระบบ (ไม่กระทบข้อมูลงานซ่อม สต็อก พนักงาน หรือเอกสาร)"
          details={['สามารถเริ่มต้นรับการแจ้งเตือนใหม่ได้ทันทีหลังจากล้าง']}
          confirmLabel="ยืนยันล้างประวัติ"
          cancelLabel="ยกเลิก"
          busy={clearingLineLogs}
          onConfirm={async () => {
            setClearingLineLogs(true);
            setLineMsg(null);
            try {
              if (onClearMobileNotifications) {
                await onClearMobileNotifications();
              } else if (onClearLineLogs) {
                await onClearLineLogs();
              }
              setLineMsg({ text: 'ล้างประวัติแถบแจ้งเตือนบนมือถือทั้งหมดเรียบร้อยแล้ว' });
              setConfirmClearLineLogsOpen(false);
            } catch (err) {
              setLineMsg({
                text: err instanceof Error ? err.message : 'ล้างประวัติแจ้งเตือนไม่สำเร็จ',
                isError: true,
              });
              setConfirmClearLineLogsOpen(false);
            } finally {
              setClearingLineLogs(false);
            }
          }}
          onCancel={() => {
            if (!clearingLineLogs) setConfirmClearLineLogsOpen(false);
          }}
        />
      </section>
      )}

      {/* 4. Mobile App Install (Play Store-style PWA) */}
      {activeSection === 'pwa' && (
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 sm:p-6">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
          <Smartphone className="h-5 w-5 text-[#1565C0]" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              ดาวน์โหลดเข้ามือถือเป็นแอป (แบบ Play Store / PWA)
            </h2>
            <p className="text-xs text-slate-500">
              ติดตั้งไอคอนแอปบนหน้าจอมือถือ Android / iPhone เพื่อเปิดใช้งานเต็มจอได้ทั้งแบบออฟไลน์และออนไลน์ผ่านคลาวด์
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <img
              src="/pwa-192x192.png"
              alt={`ไอคอนแอป ${effectiveBranding.companyName}`}
              referrerPolicy="no-referrer"
              className="h-11 w-11 rounded-2xl border border-slate-200 object-cover sm:h-14 sm:w-14"
            />
            <div>
              <h3 className="text-sm font-bold text-slate-900">{effectiveBranding.companyName}</h3>
              <p className="text-xs text-slate-500">
                รองรับออฟไลน์ด้วย Service Worker + IndexedDB · ซิงก์อัตโนมัติบนคลาวด์
              </p>
            </div>
          </div>

          {isInstalled ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              ติดตั้งแอปบนอุปกรณ์นี้แล้ว
            </span>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={onInstallApp}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#1565C0]"
            >
              <Download className="h-4 w-4" />
              ติดตั้งแอปทันที
            </button>
          ) : (
            <div className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 sm:max-w-sm">
              {isIOS ? (
                <span>
                  สำหรับ iPhone / iPad: เปิดด้วย Safari แตะปุ่ม <strong>แชร์ (Share)</strong>{' '}
                  ด้านล่าง แล้วเลือก <strong>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong>
                </span>
              ) : (
                <span>
                  สำหรับ Android Chrome: แตะเมนู <strong>⋮</strong> มุมขวาบนของเบราว์เซอร์ แล้วเลือก{' '}
                  <strong>ติดตั้งแอป (Install App)</strong> หรือ <strong>เพิ่มลงหน้าจอหลัก</strong>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Native Push Notifications & Background Sync Control Card */}
        <div className="mt-5 pt-5 border-t border-slate-100 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Bell className="h-4 w-4 text-[#0B3D91]" />
                การแจ้งเตือน Native Push & Background Sync (ออฟไลน์อัตโนมัติ)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Background Sync: {isBackgroundSyncSupported() ? 'รองรับและเปิดใช้งานอัตโนมัติ' : 'ใช้ระบบซิงก์อัตโนมัติเมื่อกลับออนไลน์'} ·
                สิทธิ์แจ้งเตือนเครื่องนี้:{' '}
                <strong className="text-[#0B3D91]">
                  {notifPerm === 'granted' ? 'อนุญาตแล้ว' : notifPerm === 'denied' ? 'ถูกปิดกั้นในเบราว์เซอร์' : notifPerm === 'unsupported' ? 'ไม่รองรับ' : 'ยังไม่เปิดใช้งาน'}
                </strong>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  const perm = await requestNativeNotificationPermission();
                  setNotifPerm(perm);
                  const next: PushNotificationPrefs = { ...localPushPref, enabled: perm === 'granted' };
                  setLocalPushPref(next);
                  if (onSavePushPref) await onSavePushPref(next);
                  setPushStatusMsg(
                    perm === 'granted'
                      ? 'เปิดรับการแจ้งเตือนบนมือถือ/เบราว์เซอร์เรียบร้อยแล้ว'
                      : 'กรุณาอนุญาตการแจ้งเตือนในการตั้งค่าเบราว์เซอร์'
                  );
                }}
                className="px-3.5 py-2 rounded-xl bg-[#0B3D91] hover:bg-[#1565C0] text-white text-xs font-bold cursor-pointer"
              >
                {notifPerm === 'granted' ? 'อัปเดตสิทธิ์ Push' : 'เปิดแจ้งเตือน Push ทันที'}
              </button>
              {notifPerm === 'granted' && (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await showNativePwaNotification(
                      `${effectiveBranding.companyName}`,
                      'ทดสอบการแจ้งเตือน Native Push สำเร็จ — พร้อมแจ้งเตือนงานด่วนและ SLA'
                    );
                    setPushStatusMsg(ok ? 'ส่งการแจ้งเตือนทดสอบเข้าอุปกรณ์นี้แล้ว' : 'ไม่สามารถแสดงการแจ้งเตือนบนอุปกรณ์นี้ได้');
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  ทดสอบแจ้งเตือน
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {([
              ['newJobs', 'งานซ่อม / GPS / กำลังเสริม'],
              ['slaAlerts', 'งานค้าง / เกิน SLA'],
              ['stockPr', 'คลังอะไหล่ / โอนย้าย / PR-PO'],
              ['attendance', 'ลงเวลาเข้า-ออก / มาสาย / OT'],
              ['finance', 'การเงิน / ใบวางบิล / สลิป / MA'],
              ['pmReminders', 'แผน PM / มิเตอร์น้ำ-ไฟ / Asset'],
              ['system', 'พนักงาน / แผนก / คลาวด์'],
              ['syncComplete', 'ซิงก์ข้อมูลออฟไลน์เสร็จสิ้น'],
            ] as const).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs text-slate-700 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={localPushPref.categories[key] !== false}
                  onChange={async (e) => {
                    const next: PushNotificationPrefs = {
                      ...localPushPref,
                      categories: { ...localPushPref.categories, [key]: e.target.checked },
                    };
                    setLocalPushPref(next);
                    if (onSavePushPref) await onSavePushPref(next);
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
                />
                <span>{label}</span>
              </label>
            ))}
            <label className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/60 px-3 py-2 text-xs font-semibold text-[#0B3D91] cursor-pointer">
              <input
                type="checkbox"
                checked={localPushPref.sound !== false}
                onChange={async (e) => {
                  const next: PushNotificationPrefs = { ...localPushPref, sound: e.target.checked };
                  setLocalPushPref(next);
                  if (onSavePushPref) await onSavePushPref(next);
                }}
                className="h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
              />
              <span>เสียงแจ้งเตือนบนมือถือ</span>
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/60 px-3 py-2 text-xs font-semibold text-[#0B3D91] cursor-pointer">
              <input
                type="checkbox"
                checked={localPushPref.vibrate !== false}
                onChange={async (e) => {
                  const next: PushNotificationPrefs = { ...localPushPref, vibrate: e.target.checked };
                  setLocalPushPref(next);
                  if (onSavePushPref) await onSavePushPref(next);
                }}
                className="h-4 w-4 rounded border-slate-300 text-[#0B3D91]"
              />
              <span>สั่นเตือนบนโทรศัพท์</span>
            </label>
          </div>

          {pushStatusMsg && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-[#0B3D91]">
              {pushStatusMsg}
            </div>
          )}
        </div>
      </section>
      )}

      {/* 5. Customer Repair Form QR Code Generator & Printable Poster */}
      {activeSection === 'qr' && (
        <CustomerQrPosterCard variant="full" companyName={effectiveBranding.companyName} />
      )}
      </div>
    </div>
  );
};

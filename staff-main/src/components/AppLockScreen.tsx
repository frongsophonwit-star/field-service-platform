import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Delete,
  Eye,
  EyeOff,
  Fingerprint,
  ImagePlus,
  KeyRound,
  Phone,
  QrCode,
  ScanFace,
  Search,
  Send,
  Star,
  Trash2,
  WifiOff,
  Wrench,
} from 'lucide-react';
import {
  DEFAULT_COMPANY_BRANDING,
  type AppUser,
  type AttendanceLog,
  type AuthStatus,
  type CompanyBranding,
  type PublicAssetInfo,
  type PublicRepairTrackingItem,
  type RepairPriority,
} from '../types';
import {
  isPlatformAuthenticatorAvailable,
  unlockWithDeviceBiometric,
} from '../services/webauthnClient';
import {
  extractDriveImagePreviewUrl,
  formatThaiDateTime,
  REPAIR_ISSUE_GROUPS,
  validateCustomerRepairInput,
} from '../utils/repairLogic';
import { safeStorageGet, safeStorageSet } from '../utils/safeStorage';
import { DEFAULT_HTTP_TIMEOUT_MS, safeFetchJson } from '../utils/safeHttp';
import { safeJsonParse } from '../utils/safeStorage';
import { enqueueOfflineSync } from '../services/offlineStore';
import { ImagePreviewModal } from './ImagePreviewModal';
import { UploadProgressBanner, type UploadProgressState } from './UploadProgressBanner';
import {
  AssetMaintenanceTimeline,
  mapPublicRepairsToTimeline,
} from './AssetMaintenanceTimeline';
import { compressImageFilesBatch, formatFileSizeLabel } from '../utils/imageCompressor';
import { requestEmergencyPinReset } from '../utils/remotePolicy';
import {
  getLocalPinRecord,
  isValidPinFormat,
  sanitizePinInput,
  verifyLocalFallbackLogin,
} from '../utils/pinSecurity';
import {
  reportActionError,
  reportOfflineLocalSaved,
  reportValidationError,
} from '../utils/actionFeedback';

export interface LoginAttendanceNotice {
  activeLog?: AttendanceLog | null;
  autoClosedLogs?: AttendanceLog[];
  reusedExisting?: boolean;
}

interface AppLockScreenProps {
  authStatus: AuthStatus;
  branding?: CompanyBranding;
  isOnline: boolean;
  logoutNotice?: string | null;
  initialMode?: 'customer' | 'staff';
  onUnlocked: (
    token: string,
    user?: AppUser,
    sheetUsersSynced?: boolean,
    attendance?: LoginAttendanceNotice
  ) => void;
  onSuspended?: (message: string) => void;
  onOpenCustomerPortal?: () => void;
}

const PRIORITIES: RepairPriority[] = ['ปกติ', 'ด่วน', 'ด่วนมาก'];

export const AppLockScreen: React.FC<AppLockScreenProps> = ({
  authStatus,
  branding,
  isOnline,
  logoutNotice,
  initialMode = 'customer',
  onUnlocked,
  onSuspended,
}) => {
  const [screenMode, setScreenMode] = useState<'customer' | 'staff'>(initialMode);

  // Staff PIN / Biometric state
  const [pin, setPin] = useState('');
  const [showText, setShowText] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [recoveryLoading, setRecoveryLoading] = useState(false);
  const [showAdminHint, setShowAdminHint] = useState(false);
  const [platformBioReady, setPlatformBioReady] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const adminHintTapTimestampsRef = useRef<number[]>([]);

  // Customer Repair & Status Tracking state
  const [customerTab, setCustomerTab] = useState<'form' | 'track'>('form');
  const [name, setName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [company, setCompany] = useState('');
  const [department, setDepartment] = useState(() => {
    if (typeof window === 'undefined') return '';
    return (new URLSearchParams(window.location.search).get('dept') || '').trim().slice(0, 140);
  });
  const [issueGroup, setIssueGroup] = useState('');
  const [customIssueGroup, setCustomIssueGroup] = useState('');
  const [priority, setPriority] = useState<RepairPriority>('ปกติ');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittedTicket, setSubmittedTicket] = useState<PublicRepairTrackingItem | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  const [trackQuery, setTrackQuery] = useState('');
  const [trackResults, setTrackResults] = useState<PublicRepairTrackingItem[]>([]);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  // Asset QR pre-fill & Customer Satisfaction Rating state
  const [scannedAsset, setScannedAsset] = useState<PublicAssetInfo | null>(null);
  const [assetLoading, setAssetLoading] = useState(false);
  const [assetNotFound, setAssetNotFound] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [ratingDrafts, setRatingDrafts] = useState<Record<string, number>>({});
  const [feedbackDrafts, setFeedbackDrafts] = useState<Record<string, string>>({});
  const [ratingSubmittingId, setRatingSubmittingId] = useState<string | null>(null);
  const [ratingErrors, setRatingErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    isPlatformAuthenticatorAvailable()
      .then(setPlatformBioReady)
      .catch(() => setPlatformBioReady(false));
  }, []);

  useEffect(() => {
    setScreenMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if (screenMode !== 'staff') return;
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        setShowAdminHint((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [screenMode]);

  const handleAdminHintSecretTap = () => {
    const now = Date.now();
    const recentTaps = adminHintTapTimestampsRef.current.filter((ts) => now - ts <= 3000);
    recentTaps.push(now);
    if (recentTaps.length >= 5) {
      adminHintTapTimestampsRef.current = [];
      setShowAdminHint((prev) => !prev);
    } else {
      adminHintTapTimestampsRef.current = recentTaps;
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const rawAssetId = (urlParams.get('asset') || urlParams.get('asset_id') || '').trim();
    if (!rawAssetId) return;
    let active = true;
    setAssetLoading(true);
    setAssetNotFound(false);
    fetch(`/api/public/asset/${encodeURIComponent(rawAssetId)}`)
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          setAssetNotFound(true);
          return;
        }
        const data = (await res.json().catch(() => ({}))) as { asset?: PublicAssetInfo };
        if (!data.asset) {
          setAssetNotFound(true);
          return;
        }
        setScannedAsset(data.asset);
        const loc = data.asset.locationDetail
          ? `${data.asset.department} (${data.asset.locationDetail})`
          : data.asset.department;
        if (loc) setDepartment((prev) => prev || loc);
        if (
          data.asset.category &&
          REPAIR_ISSUE_GROUPS.includes(data.asset.category as (typeof REPAIR_ISSUE_GROUPS)[number])
        ) {
          setIssueGroup((prev) => prev || data.asset!.category);
        }
      })
      .catch(() => {
        if (active) setAssetNotFound(true);
      })
      .finally(() => {
        if (active) setAssetLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const readCustomNamesMap = (): Record<string, string> => {
    const parsed = safeStorageGet<Record<string, string> | null>('techflow_custom_names', null);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed;
    }
    return {};
  };

  const persistLocalSessionAndUnlock = (
    token: string,
    user: AppUser
  ) => {
    safeStorageSet('techflow_staff_session', {
      token,
      user,
      role: user.orgRole || user.accessRole,
      name: user.name,
    });
    onUnlocked(token, user, false, undefined);
    setPin('');
  };

  const submitPin = async (pinValue: string) => {
    setError('');
    const trimmed = sanitizePinInput(pinValue);
    if (!isValidPinFormat(trimmed)) {
      setError('กรุณากรอกรหัส PIN ตัวเลข 4–6 หลัก');
      return;
    }

    const customNames = readCustomNamesMap();
    const localPreCheck = verifyLocalFallbackLogin(trimmed, { customNames });

    // If matched a locked account or expired 15-min Temporary Reset PIN locally, block immediately
    if (!localPreCheck.ok && localPreCheck.matchedRecord && localPreCheck.error) {
      setError(localPreCheck.error);
      setPin('');
      window.setTimeout(() => inputRef.current?.focus(), 0);
      return;
    }

    // If matched an active local Temporary Reset PIN or offline local fallback account, unlock directly
    if (localPreCheck.ok && (localPreCheck.isTemporaryPin || !isOnline)) {
      persistLocalSessionAndUnlock(localPreCheck.token, localPreCheck.user);
      return;
    }

    if (!isOnline) {
      setError('ไม่สามารถเข้าสู่ระบบได้ เนื่องจากอุปกรณ์ออฟไลน์ กรุณาเชื่อมต่ออินเทอร์เน็ต');
      return;
    }

    setLoading(true);
    try {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 18000);
      const res = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed }),
        signal: controller.signal,
      }).finally(() => window.clearTimeout(timeoutId));

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        suspended?: boolean;
        token?: string;
        user?: AppUser;
        sheetUsersSynced?: boolean;
        attendance?: LoginAttendanceNotice;
        error?: string;
      };

      if (res.status === 503 && data.suspended) {
        onSuspended?.(
          data.error || 'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์'
        );
        setError(data.error || 'ระบบถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบคลาวด์');
        setPin('');
        return;
      }

      if ((!res.ok || !data.token) && localPreCheck.ok) {
        persistLocalSessionAndUnlock(localPreCheck.token, localPreCheck.user);
        return;
      }
      if (!res.ok || !data.token) {
        setError(data.error || 'รหัส PIN ไม่ถูกต้อง');
        setPin('');
        window.setTimeout(() => inputRef.current?.focus(), 0);
        return;
      }

      const localRec = data.user ? getLocalPinRecord(data.user.id) : null;
      const expMs = localRec?.tempExpiresAt ? Date.parse(localRec.tempExpiresAt) : NaN;
      const activeLocalTemp =
        Boolean(localRec?.isTemporary) && Number.isFinite(expMs) && expMs > Date.now();
      const enrichedUser: AppUser | undefined = data.user
        ? {
            ...data.user,
            pinSyncMode: 'SYNCED_BACKEND',
            mustChangePin: Boolean(data.user.mustChangePin || activeLocalTemp),
            temporaryPinExpiresAt:
              data.user.temporaryPinExpiresAt || (activeLocalTemp ? localRec?.tempExpiresAt : undefined),
          }
        : undefined;

      onUnlocked(data.token, enrichedUser, data.sheetUsersSynced, data.attendance);
    } catch (err) {
      if (localPreCheck.ok) {
        persistLocalSessionAndUnlock(localPreCheck.token, localPreCheck.user);
        return;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('หมดเวลาการเชื่อมต่อเซิร์ฟเวอร์ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
      } else {
        setError('ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อตรวจสอบรหัส PIN ได้');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDigitClick = (digit: string) => {
    if (loading) return;
    setError('');
    if (pin.length < 6) {
      const next = pin + digit;
      setPin(next);
      if (next.length === 6) {
        void submitPin(next);
      }
    }
  };

  const handleBackspace = () => {
    if (loading) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  const handleStaffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitPin(pin);
  };

  const handleEmergencyPinRecovery = async () => {
    setError('');
    setRecoveryLoading(true);
    try {
      const result = await requestEmergencyPinReset();
      if (!result.ok || !result.temporaryPin) {
        setError(result.error || 'กู้คืน PIN ไม่สำเร็จ');
        return;
      }
      setPin(result.temporaryPin);
      setError('ได้รับ PIN ชั่วคราว 4–6 หลักแล้ว กรุณากดเข้าสู่ระบบ');
      window.setTimeout(() => inputRef.current?.focus(), 0);
    } finally {
      setRecoveryLoading(false);
    }
  };

  const handleBiometricUnlock = async () => {
    setError('');
    setBiometricLoading(true);
    try {
      const result = await unlockWithDeviceBiometric();
      onUnlocked(result.token, result.user, undefined, result.attendance);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'การสแกนลายนิ้วมือ/ใบหน้าไม่สำเร็จ');
    } finally {
      setBiometricLoading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const remainingSlots = Math.max(0, 4 - images.length);
    const files = Array.from(inputEl.files || []).slice(0, remainingSlots || 6);
    if (files.length === 0) return;

    setFormError('');
    setCompressing(true);
    setUploadProgress({
      stage: 'compressing',
      percent: 10,
      label: `กำลังบีบอัดรูปภาพ (${files.length} รูป)...`,
    });

    try {
      const results = await compressImageFilesBatch(files, {
        maxWidth: 1280,
        maxHeight: 1280,
        maxSizeKB: 700,
        onProgress: (p) => {
          setUploadProgress({
            stage: 'compressing',
            percent: p.percent,
            label: p.label,
          });
        },
      });
      const totalOrig = results.reduce((sum, r) => sum + r.originalSizeBytes, 0);
      const totalComp = results.reduce((sum, r) => sum + r.compressedSizeBytes, 0);
      setImages((prev) => [...prev, ...results.map((r) => r.dataUrl).filter(Boolean)].slice(0, 6));
      setUploadProgress({
        stage: 'done',
        percent: 100,
        label: `บีบอัดรูปพร้อมส่งแล้ว (${results.length} รูป)`,
        detail: `ลดขนาด ${formatFileSizeLabel(totalOrig)} → ${formatFileSizeLabel(totalComp)}`,
      });
    } catch {
      setUploadProgress(null);
      setFormError('ไม่สามารถอ่านหรือบีบอัดไฟล์รูปภาพที่เลือกได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setCompressing(false);
      inputEl.value = '';
    }
  };

  const handleCustomerRepairSubmit = async () => {
    setFormError('');

    const missingFields: string[] = [];
    if (!name.trim()) missingFields.push('ชื่อลูกค้า / ผู้ติดต่อ');
    if (!customerPhone.trim()) missingFields.push('เบอร์โทรศัพท์ติดต่อ');
    if (!department.trim()) missingFields.push('สถานที่ / อาคาร / สาขา');
    if (!issueGroup) {
      missingFields.push('ประเภทปัญหาที่พบ');
    } else if (issueGroup === 'อื่นๆ' && !customIssueGroup.trim()) {
      missingFields.push('ประเภทปัญหา (อื่นๆ)');
    }
    if (!description.trim()) missingFields.push('รายละเอียดอาการเสีย');

    if (missingFields.length > 0) {
      const msg =
        issueGroup === 'อื่นๆ' && !customIssueGroup.trim()
          ? 'กรุณาระบุประเภทปัญหา (อื่นๆ)'
          : `กรุณากรอกข้อมูลให้ครบถ้วน: ${missingFields.join(', ')}`;
      setFormError(msg);
      reportValidationError('ส่งแบบฟอร์มแจ้งซ่อมลูกค้า', missingFields, msg);
      return;
    }

    const resolvedIssueGroup =
      issueGroup === 'อื่นๆ' ? `อื่นๆ: ${customIssueGroup.trim()}` : issueGroup;

    const check = validateCustomerRepairInput({
      name,
      customerPhone,
      department,
      issueGroup: resolvedIssueGroup,
      description,
    });
    if (!check.valid) {
      const msg = check.error || 'กรุณากรอกข้อมูลให้ครบถ้วน';
      setFormError(msg);
      reportValidationError('ส่งแบบฟอร์มแจ้งซ่อมลูกค้า', [msg], msg);
      return;
    }

    const payload = {
      name: name.trim(),
      customerPhone: customerPhone.trim(),
      company: company.trim(),
      department: department.trim(),
      issueGroup: resolvedIssueGroup,
      priority,
      description: description.trim(),
      imageUrls: images,
      ...(scannedAsset
        ? {
            assetId: scannedAsset.id,
            assetName: scannedAsset.name,
          }
        : {}),
    };

    setSubmitting(true);
    try {
      if (!isOnline) {
        const offlineId = `OFF-${Date.now().toString().slice(-6)}`;
        await enqueueOfflineSync({
          id: offlineId,
          kind: 'customer_repair',
          payload,
          createdAt: new Date().toISOString(),
        });
        reportOfflineLocalSaved(
          'ส่งแบบฟอร์มแจ้งซ่อมลูกค้า',
          `รหัสติดตามชั่วคราว ${offlineId}`
        );
        setSubmittedTicket({
          id: offlineId,
          timestamp: formatThaiDateTime(),
          department: payload.department,
          issueGroup: payload.issueGroup,
          description: payload.description,
          priority: payload.priority,
          status: 'รอดำเนินการ',
          technician: 'รอจัดสรรช่าง (บันทึกออฟไลน์)',
          completedAt: '',
        });
      } else {
        const res = await safeFetchJson<{
          ticket?: PublicRepairTrackingItem;
          error?: string;
        }>('/api/customer/repairs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
        });
        if (res.ok && res.data?.ticket) {
          setSubmittedTicket(res.data.ticket);
        } else if (res.shouldFallbackLocal) {
          const offlineId = `OFF-${Date.now().toString().slice(-4)}`;
          await enqueueOfflineSync({
            id: offlineId,
            kind: 'customer_repair',
            label: `ลูกค้าแจ้งซ่อม: ${payload.department}`,
            payload,
            createdAt: new Date().toISOString(),
          });
          reportActionError(new Error(res.error || 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้'), {
            actionName: 'ส่งแบบฟอร์มแจ้งซ่อมลูกค้า',
            savedLocally: true,
            httpStatus: res.status,
            contentType: res.contentType,
          });
          setSubmittedTicket({
            id: offlineId,
            timestamp: formatThaiDateTime(),
            department: payload.department,
            issueGroup: payload.issueGroup,
            description: payload.description,
            priority: payload.priority,
            status: 'รอดำเนินการ',
            technician: 'รอจัดสรรช่าง (Local Device Only — รอซิงก์อัตโนมัติ)',
            completedAt: '',
          });
        } else {
          const msg = res.error || 'ส่งคำขอแจ้งซ่อมไม่สำเร็จ กรุณาลองใหม่';
          setFormError(msg);
          reportActionError(new Error(msg), {
            actionName: 'ส่งแบบฟอร์มแจ้งซ่อมลูกค้า',
            httpStatus: res.status,
            contentType: res.contentType,
          });
          return;
        }
      }

      setName('');
      setCustomerPhone('');
      setCompany('');
      setDepartment('');
      setIssueGroup('');
      setCustomIssueGroup('');
      setPriority('ปกติ');
      setDescription('');
      setImages([]);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'ไม่สามารถส่งคำขอแจ้งซ่อมได้ กรุณาตรวจสอบการเชื่อมต่อ';
      setFormError(msg);
      reportActionError(err, { actionName: 'ส่งแบบฟอร์มแจ้งซ่อมลูกค้า' });
    } finally {
      setSubmitting(false);
    }
  };

  const runTrackSearch = async (queryText: string) => {
    const q = queryText.trim();
    setTrackError('');
    if (q.length < 3) {
      setTrackError('กรุณากรอกรหัสงานซ่อม ชื่อ หรือเบอร์โทรอย่างน้อย 3 ตัวอักษร');
      return;
    }
    setTrackLoading(true);
    setHasSearched(true);
    try {
      const res = await safeFetchJson<{
        results?: PublicRepairTrackingItem[];
        error?: string;
      }>(`/api/customer/track?q=${encodeURIComponent(q)}`, {
        timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      });
      if (!res.ok) {
        setTrackError(res.error || 'ค้นหาข้อมูลไม่สำเร็จ');
        setTrackResults([]);
        return;
      }
      setTrackResults(res.data?.results || []);
    } catch {
      setTrackError('ไม่สามารถเชื่อมต่อระบบค้นหาสถานะได้ในขณะนี้');
      setTrackResults([]);
    } finally {
      setTrackLoading(false);
    }
  };

  const handleCustomerFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (customerTab === 'track') {
      void runTrackSearch(trackQuery);
      return;
    }
    if (!submittedTicket) {
      void handleCustomerRepairSubmit();
    }
  };

  const handleSubmitPublicRating = async (ticketId: string) => {
    const score = ratingDrafts[ticketId] || 0;
    if (score < 1 || score > 5) {
      setRatingErrors((prev) => ({ ...prev, [ticketId]: 'กรุณาเลือกคะแนนดาว 1 ถึง 5 ดาวก่อนส่ง' }));
      return;
    }
    setRatingErrors((prev) => ({ ...prev, [ticketId]: '' }));
    setRatingSubmittingId(ticketId);
    try {
      const res = await fetch(`/api/public/repairs/${encodeURIComponent(ticketId)}/rate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: score,
          feedback: (feedbackDrafts[ticketId] || '').trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ticket?: PublicRepairTrackingItem;
        error?: string;
      };
      if (!res.ok || !data.ticket) {
        setRatingErrors((prev) => ({
          ...prev,
          [ticketId]: data.error || 'บันทึกคะแนนไม่สำเร็จ กรุณาลองใหม่',
        }));
        return;
      }
      setTrackResults((prev) => prev.map((t) => (t.id === ticketId ? data.ticket! : t)));
    } catch {
      setRatingErrors((prev) => ({
        ...prev,
        [ticketId]: 'ไม่สามารถเชื่อมต่อระบบเพื่อบันทึกคะแนนได้',
      }));
    } finally {
      setRatingSubmittingId(null);
    }
  };

  const statusMeta = (status: PublicRepairTrackingItem['status']) => {
    if (status === 'ดำเนินการเสร็จสิ้น') {
      return { label: 'ดำเนินการเสร็จสิ้น', color: 'text-emerald-700', Icon: CheckCircle2 };
    }
    if (status === 'กำลังดำเนินการ') {
      return { label: 'กำลังดำเนินการ', color: 'text-amber-700', Icon: Clock };
    }
    return { label: 'รอดำเนินการ', color: 'text-red-700', Icon: AlertCircle };
  };

  const isCustomerMode = screenMode === 'customer';

  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-[#F4F7FB] px-3 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-4">
      <div
        className={`w-full rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 ${
          isCustomerMode ? 'max-w-xl' : 'max-w-md'
        }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {branding?.logoUrl || authStatus.branding?.logoUrl ? (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white p-1">
                <img
                  src={branding?.logoUrl || authStatus.branding?.logoUrl}
                  alt={
                    branding?.companyName ||
                    authStatus.branding?.companyName ||
                    DEFAULT_COMPANY_BRANDING.companyName
                  }
                  className="h-full w-full object-contain"
                />
              </div>
            ) : (
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
                style={{
                  backgroundColor:
                    branding?.primaryColor ||
                    authStatus.branding?.primaryColor ||
                    DEFAULT_COMPANY_BRANDING.primaryColor ||
                    '#0B3D91',
                }}
              >
                {isCustomerMode ? <Wrench className="h-6 w-6" /> : <KeyRound className="h-6 w-6" />}
              </div>
            )}
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {branding?.companyName ||
                  authStatus.branding?.companyName ||
                  DEFAULT_COMPANY_BRANDING.companyName}
              </h1>
              <p className="text-xs text-slate-500">
                {isCustomerMode
                  ? 'สำหรับลูกค้า: ฟอร์มแจ้งซ่อม / ติดตามสถานะงานซ่อม 24 ชม.'
                  : 'เข้าสู่ระบบด้วยรหัส PIN 4–6 หลักประจำตัวพนักงาน'}
              </p>
            </div>
          </div>

          {!isOnline && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
              <WifiOff className="h-3.5 w-3.5" />
              ออฟไลน์
            </span>
          )}
        </div>

        {logoutNotice && !error && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900"
          >
            {logoutNotice}
          </p>
        )}

        {isCustomerMode ? (
          <form onSubmit={handleCustomerFormSubmit} className="mt-5 space-y-4">
            {/* Customer Mode Tabs */}
            <div
              className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1"
              role="tablist"
              aria-label="โหมดบริการลูกค้า"
            >
              <button
                type="button"
                role="tab"
                aria-selected={customerTab === 'form'}
                onClick={() => setCustomerTab('form')}
                className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-bold transition sm:text-sm ${
                  customerTab === 'form'
                    ? 'bg-[#0B3D91] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                ฟอร์มแจ้งซ่อม
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={customerTab === 'track'}
                onClick={() => setCustomerTab('track')}
                className={`min-h-[40px] rounded-lg px-3 py-1.5 text-xs font-bold transition sm:text-sm ${
                  customerTab === 'track'
                    ? 'bg-[#0B3D91] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                ติดตามสถานะ
              </button>
            </div>

            {customerTab === 'form' ? (
              submittedTicket ? (
                <div className="space-y-4 py-2 text-center" role="status">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                      ส่งคำขอแจ้งซ่อมสำเร็จ
                    </h2>
                    <p className="mt-1 text-xs text-slate-600">
                      ระบบได้บันทึกข้อมูลและแจ้งเตือนทีมช่างเรียบร้อยแล้ว กรุณาเก็บรหัสงานเพื่อติดตามสถานะ
                    </p>
                  </div>

                  <div className="mx-auto max-w-sm rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-xs font-medium text-slate-500">รหัสติดตามงานซ่อมของคุณ</p>
                    <div className="mt-1 flex items-center justify-center gap-2">
                      <span
                        data-testid="customer-ticket-id"
                        className="font-mono text-2xl font-extrabold text-[#0B3D91] tabular-nums"
                      >
                        {submittedTicket.id}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(submittedTicket.id);
                            setCopiedId(true);
                            setTimeout(() => setCopiedId(false), 2000);
                          } catch {
                            // Ignore clipboard failure
                          }
                        }}
                        aria-label="คัดลอกรหัสงานซ่อม"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      >
                        {copiedId ? (
                          <Check className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <p className="mt-2 text-xs text-slate-600">
                      {submittedTicket.department} · {submittedTicket.issueGroup}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-center">
                    <button
                      type="button"
                      onClick={() => {
                        setTrackQuery(submittedTicket.id);
                        setCustomerTab('track');
                        void runTrackSearch(submittedTicket.id);
                      }}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white hover:bg-[#1565C0]"
                    >
                      <Search className="h-4 w-4" />
                      ติดตามสถานะใบงานนี้
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubmittedTicket(null)}
                      className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      แจ้งซ่อมรายการเพิ่มเติม
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {assetLoading && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs font-medium text-[#0B3D91]">
                      กำลังดึงข้อมูลอุปกรณ์จาก QR Code...
                    </div>
                  )}
                  {assetNotFound && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
                      ไม่พบข้อมูลอุปกรณ์จาก QR Code ที่สแกน คุณยังสามารถกรอกแบบฟอร์มแจ้งซ่อมได้ตามปกติ
                    </div>
                  )}
                  {scannedAsset && (
                    <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0B3D91] text-white">
                            <QrCode className="h-4 w-4" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-xs font-bold text-[#0B3D91]">
                                {scannedAsset.code || scannedAsset.id}
                              </span>
                              <span className="text-xs font-bold text-slate-900">
                                {scannedAsset.name}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-600">
                              {scannedAsset.category} · {scannedAsset.department}
                              {scannedAsset.locationDetail ? ` (${scannedAsset.locationDetail})` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-[#0B3D91] ring-1 ring-blue-200">
                          QR อุปกรณ์
                        </span>
                      </div>
                      <div className="mt-2.5 border-t border-blue-200/70 pt-2.5">
                        <AssetMaintenanceTimeline
                          entries={mapPublicRepairsToTimeline(scannedAsset.recentRepairs || [])}
                          assetName={scannedAsset.name}
                          compact
                          maxInitialItems={3}
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="landing-cust-name" className="block text-xs font-semibold text-slate-700 sm:text-sm">
                        ชื่อลูกค้า / ผู้ติดต่อ *
                      </label>
                      <input
                        id="landing-cust-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="เช่น คุณสมชาย ใจดี"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                      />
                    </div>

                    <div>
                      <label htmlFor="landing-cust-phone" className="block text-xs font-semibold text-slate-700 sm:text-sm">
                        เบอร์โทรศัพท์ติดต่อ *
                      </label>
                      <input
                        id="landing-cust-phone"
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="เช่น 081-234-5678"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm text-slate-900 placeholder:font-sans focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label htmlFor="landing-cust-company" className="block text-xs font-semibold text-slate-700 sm:text-sm">
                        ชื่อบริษัท / หน่วยงาน (ถ้ามี)
                      </label>
                      <input
                        id="landing-cust-company"
                        type="text"
                        value={company}
                        onChange={(e) => setCompany(e.target.value)}
                        placeholder="เช่น บจก. เอสที เซอร์วิส"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                      />
                    </div>

                    <div>
                      <label htmlFor="landing-cust-issue" className="block text-xs font-semibold text-slate-700 sm:text-sm">
                        ประเภทปัญหาที่พบ *
                      </label>
                      <select
                        id="landing-cust-issue"
                        value={issueGroup}
                        onChange={(e) => {
                          const next = e.target.value;
                          setIssueGroup(next);
                          if (next !== 'อื่นๆ') setCustomIssueGroup('');
                        }}
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                      >
                        <option value="">-- เลือกประเภทปัญหา --</option>
                        {REPAIR_ISSUE_GROUPS.map((grp) => (
                          <option key={grp} value={grp}>
                            {grp}
                          </option>
                        ))}
                      </select>
                      {issueGroup === 'อื่นๆ' && (
                        <input
                          id="landing-cust-issue-other"
                          type="text"
                          required
                          value={customIssueGroup}
                          onChange={(e) => setCustomIssueGroup(e.target.value)}
                          placeholder="กรุณาระบุประเภทปัญหา (อื่นๆ) *"
                          className="mt-2 min-h-[40px] w-full rounded-xl border border-amber-400 bg-amber-50/40 px-3 text-sm text-slate-900 focus:border-[#1565C0] focus:bg-white focus:outline-none"
                        />
                      )}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="landing-cust-dept" className="block text-xs font-semibold text-slate-700 sm:text-sm">
                      สถานที่ / อาคาร / สาขาที่ต้องการให้เข้าซ่อม *
                    </label>
                    <input
                      id="landing-cust-dept"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="พิมพ์อาคาร ชั้น ห้อง หรือที่อยู่หน้างาน"
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-slate-700 sm:text-sm">
                      ระดับความเร่งด่วน
                    </span>
                    <div className="mt-1 grid grid-cols-3 gap-2">
                      {PRIORITIES.map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPriority(p)}
                          className={`min-h-[40px] rounded-xl border text-xs font-bold transition ${
                            priority === p
                              ? p === 'ด่วนมาก'
                                ? 'border-red-600 bg-red-600 text-white'
                                : p === 'ด่วน'
                                  ? 'border-amber-600 bg-amber-600 text-white'
                                  : 'border-[#0B3D91] bg-[#0B3D91] text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="landing-cust-desc" className="block text-xs font-semibold text-slate-700 sm:text-sm">
                      รายละเอียดอาการเสีย *
                    </label>
                    <textarea
                      id="landing-cust-desc"
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="กรุณาอธิบายอาการที่พบ รุ่นอุปกรณ์ หรือช่วงเวลาที่สะดวกให้ช่างเข้าตรวจสอบ..."
                      className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="landing-cust-images"
                      className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:text-sm"
                    >
                      <ImagePlus className="h-4 w-4 text-[#1565C0]" />
                      แนบรูปภาพอาการเสีย (สูงสุด 4 รูป)
                      <input
                        id="landing-cust-images"
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={compressing || submitting}
                        onChange={handleFileChange}
                        className="sr-only"
                      />
                    </label>

                    <UploadProgressBanner progress={uploadProgress} className="mt-2" />

                    {images.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {images.map((src, idx) => (
                          <div
                            key={idx}
                            className="relative h-14 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                          >
                            <button
                              type="button"
                              onClick={() => setPreviewImg(src)}
                              aria-label={`ดูภาพอาการเสียจากลูกค้า ${idx + 1}`}
                              className="h-full w-full cursor-pointer"
                            >
                              <img
                                src={src}
                                alt={`ภาพอาการเสียจากลูกค้า ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                              aria-label={`ลบรูปที่ ${idx + 1}`}
                              className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded bg-slate-900/75 text-white hover:bg-red-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {formError && (
                    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 sm:text-sm">
                      {formError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#1565C0] disabled:opacity-60"
                  >
                    <Send className="h-4 w-4" />
                    {submitting ? 'กำลังส่งคำขอแจ้งซ่อม...' : 'ส่งคำขอแจ้งซ่อม'}
                  </button>
                </div>
              )
            ) : (
              <div className="space-y-4">
                <div>
                  <label htmlFor="landing-cust-track-input" className="block text-sm font-bold text-slate-900">
                    ค้นหาสถานะงานซ่อมของคุณ
                  </label>
                  <p className="mt-0.5 text-xs text-slate-500">
                    กรอกรหัสใบงาน (เช่น REP-2601) ชื่อผู้แจ้ง หรือเบอร์โทรศัพท์ที่ใช้แจ้งซ่อม
                  </p>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <input
                      id="landing-cust-track-input"
                      type="text"
                      value={trackQuery}
                      onChange={(e) => setTrackQuery(e.target.value)}
                      placeholder="ระบุรหัสงานซ่อม ชื่อ หรือเบอร์โทร..."
                      className="min-h-[44px] flex-1 rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
                    />
                    <button
                      type="submit"
                      disabled={trackLoading}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0B3D91] px-5 py-2 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap"
                    >
                      <Search className="h-4 w-4" />
                      {trackLoading ? 'กำลังค้นหา...' : 'ตรวจสอบสถานะ'}
                    </button>
                  </div>
                  {trackError && (
                    <p role="alert" className="mt-2.5 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                      {trackError}
                    </p>
                  )}
                </div>

                {hasSearched && !trackLoading && trackResults.length === 0 && !trackError && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                    ไม่พบรายการแจ้งซ่อมที่ตรงกับ &ldquo;{trackQuery}&rdquo;
                  </div>
                )}

                {trackResults.length > 0 && (
                  <div className="max-h-[340px] space-y-2.5 overflow-y-auto pr-0.5">
                    {trackResults.map((item) => {
                      const meta = statusMeta(item.status);
                      const StatusIcon = meta.Icon;
                      return (
                        <article
                          key={item.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                                <span className="font-mono font-bold text-slate-900 tabular-nums">
                                  {item.id}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{item.department}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">{item.timestamp}</span>
                              </div>
                              <h3 className="mt-1 text-sm font-bold text-slate-900">
                                {item.issueGroup}
                              </h3>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 text-xs font-bold ${meta.color} whitespace-nowrap`}
                            >
                              <StatusIcon className="h-4 w-4" />
                              {meta.label}
                            </span>
                          </div>

                          <p className="mt-1.5 text-xs text-slate-700 sm:text-sm">{item.description}</p>

                          {item.imageUrls && item.imageUrls.length > 0 && (
                            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
                              {item.imageUrls.map((url, idx) => {
                                const imgMeta = extractDriveImagePreviewUrl(url);
                                if (!imgMeta.isSafeUrl) return null;
                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setPreviewImg(imgMeta.previewUrl)}
                                    aria-label={`ดูรูปประกอบ ${item.id} ภาพที่ ${idx + 1}`}
                                    className="shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white hover:border-[#1565C0]"
                                  >
                                    <img
                                      src={imgMeta.previewUrl}
                                      alt={`รูปประกอบ ${item.id} #${idx + 1}`}
                                      referrerPolicy="no-referrer"
                                      className="h-14 w-16 object-cover"
                                    />
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200/80 pt-2 text-xs text-slate-600">
                            {item.assetName && (
                              <span className="inline-flex items-center gap-1 font-medium text-[#0B3D91]">
                                <Cpu className="h-3.5 w-3.5" />
                                {item.assetName}
                              </span>
                            )}
                            {item.scheduledDate && (
                              <span className="inline-flex items-center gap-1 font-mono text-indigo-700 tabular-nums">
                                <CalendarClock className="h-3.5 w-3.5" />
                                นัดซ่อม: {item.scheduledDate}
                                {item.scheduledTime ? ` ${item.scheduledTime} น.` : ''}
                              </span>
                            )}
                            <span>
                              ความเร่งด่วน:{' '}
                              <strong
                                className={
                                  item.priority === 'ด่วนมาก'
                                    ? 'text-red-700'
                                    : item.priority === 'ด่วน'
                                      ? 'text-amber-700'
                                      : 'text-slate-800'
                                }
                              >
                                {item.priority}
                              </strong>
                            </span>
                            <span>
                              ผู้รับผิดชอบ:{' '}
                              <strong className="text-slate-800">{item.technician}</strong>
                            </span>
                            {item.completedAt && (
                              <span className="font-mono text-emerald-700 tabular-nums">
                                ปิดงานเมื่อ: {item.completedAt}
                              </span>
                            )}
                          </div>

                          {item.status === 'ดำเนินการเสร็จสิ้น' && (
                            <div className="mt-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3">
                              {item.customerRating ? (
                                <div className="space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-bold text-slate-800">
                                      คะแนนความพึงพอใจของคุณ
                                    </span>
                                    <div className="flex items-center gap-0.5">
                                      {[1, 2, 3, 6, 5].map((n) => (
                                        <Star
                                          key={n}
                                          className={`h-3.5 w-3.5 ${
                                            n <= (item.customerRating || 0)
                                              ? 'fill-amber-400 text-amber-500'
                                              : 'text-slate-300'
                                          }`}
                                        />
                                      ))}
                                      <span className="ml-1 font-mono text-xs font-bold text-amber-800">
                                        {item.customerRating}/5
                                      </span>
                                    </div>
                                  </div>
                                  {item.customerFeedback && (
                                    <p className="text-xs text-slate-600">
                                      &ldquo;{item.customerFeedback}&rdquo;
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <div className="space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-bold text-slate-800">
                                      ประเมินความพึงพอใจงานซ่อม
                                    </span>
                                    <div className="flex items-center gap-0.5">
                                      {[1, 2, 3, 6, 5].map((n) => {
                                        const active = n <= (ratingDrafts[item.id] || 0);
                                        return (
                                          <button
                                            key={n}
                                            type="button"
                                            onClick={() => {
                                              setRatingDrafts((prev) => ({
                                                ...prev,
                                                [item.id]: n,
                                              }));
                                              setRatingErrors((prev) => ({
                                                ...prev,
                                                [item.id]: '',
                                              }));
                                            }}
                                            aria-label={`ให้คะแนน ${n} ดาว`}
                                            className="rounded p-1 transition hover:scale-110"
                                          >
                                            <Star
                                              className={`h-4.5 w-4.5 ${
                                                active
                                                  ? 'fill-amber-400 text-amber-500'
                                                  : 'text-slate-300 hover:text-amber-400'
                                              }`}
                                            />
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                  <div className="flex flex-col gap-2 sm:flex-row">
                                    <input
                                      type="text"
                                      value={feedbackDrafts[item.id] || ''}
                                      onChange={(e) =>
                                        setFeedbackDrafts((prev) => ({
                                          ...prev,
                                          [item.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="ข้อเสนอแนะเพิ่มเติม (ไม่บังคับ)..."
                                      maxLength={300}
                                      className="min-h-[36px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      disabled={ratingSubmittingId === item.id}
                                      onClick={() => void handleSubmitPublicRating(item.id)}
                                      className="inline-flex min-h-[36px] items-center justify-center rounded-lg bg-[#0B3D91] px-3 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap"
                                    >
                                      {ratingSubmittingId === item.id ? 'กำลังส่ง...' : 'ส่งคะแนน'}
                                    </button>
                                  </div>
                                  {ratingErrors[item.id] && (
                                    <p className="text-xs font-medium text-red-700">
                                      {ratingErrors[item.id]}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-center gap-2 pt-1 text-xs text-slate-500">
                  <Phone className="h-3.5 w-3.5 shrink-0" />
                  <span>หากเป็นเหตุเร่งด่วนด้านความปลอดภัย กรุณาติดต่อฝ่ายซ่อมบำรุงหน้างานโดยตรง</span>
                </div>
              </div>
            )}
          </form>
        ) : (
          <form onSubmit={handleStaffSubmit} className="mt-6 space-y-4">
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="app-passcode-input" className="block text-sm font-semibold text-slate-700">
                  รหัส PIN (4–6 หลัก)
                </label>
                <button
                  type="button"
                  onClick={() => setShowText((v) => !v)}
                  aria-label={showText ? 'ซ่อนรหัส PIN' : 'แสดงรหัส PIN'}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                >
                  {showText ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showText ? 'ซ่อนตัวเลข' : 'แสดงตัวเลข'}
                </button>
              </div>

              {/* 4-Digit Visual PIN Slots */}
              <div
                onClick={() => inputRef.current?.focus()}
                className="mt-2.5 grid cursor-text grid-cols-4 gap-3"
                aria-hidden="true"
              >
                {[0, 1, 2, 3, 6, 5].map((idx) => {
                  const digit = pin[idx] || '';
                  const isActive = idx === pin.length && !loading;
                  return (
                    <div
                      key={idx}
                      className={`flex h-14 items-center justify-center rounded-xl border-2 font-mono text-2xl font-bold transition ${
                        digit
                          ? 'border-[#0B3D91] bg-blue-50/40 text-slate-900'
                          : isActive
                            ? 'border-[#1565C0]/60 bg-white text-slate-400'
                            : 'border-slate-200 bg-slate-50/70 text-slate-300'
                      }`}
                    >
                      {digit ? (showText ? digit : '•') : ''}
                    </div>
                  );
                })}
              </div>

              {/* Accessible Keyboard Numeric Input */}
              <input
                ref={inputRef}
                id="app-passcode-input"
                type={showText ? 'text' : 'password'}
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                value={pin}
                disabled={loading}
                onChange={(e) => {
                  setError('');
                  const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setPin(digitsOnly);
                }}
                placeholder="พิมพ์รหัส PIN (4–6 หลัก)"
                autoComplete="one-time-code"
                className="mt-2.5 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-4 text-center font-mono text-base tracking-[0.5em] text-slate-900 placeholder:font-sans placeholder:tracking-normal focus:border-[#1565C0] focus:outline-none focus:ring-2 focus:ring-[#1565C0]/20"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1" aria-label="แป้นพิมพ์ตัวเลข">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={loading}
                  onClick={() => handleDigitClick(digit)}
                  className="min-h-[48px] touch-manipulation rounded-xl border border-slate-200 bg-slate-50 font-mono text-lg font-semibold text-slate-800 hover:bg-slate-100 active:scale-[0.98] disabled:opacity-50"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setError('');
                  setPin('');
                }}
                className="min-h-[48px] touch-manipulation rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                ล้างค่า
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleDigitClick('0')}
                className="min-h-[48px] touch-manipulation rounded-xl border border-slate-200 bg-slate-50 font-mono text-lg font-semibold text-slate-800 hover:bg-slate-100 active:scale-[0.98] disabled:opacity-50"
              >
                0
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleBackspace}
                aria-label="ลบตัวเลขล่าสุด"
                className="flex min-h-[48px] touch-manipulation items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Delete className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <p
                role="alert"
                data-testid="login-error-alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-700"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || pin.length < 4 || pin.length > 6}
              className="min-h-[48px] w-full rounded-xl bg-[#0B3D91] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#1565C0] disabled:opacity-60"
            >
              {loading ? 'กำลังตรวจสอบสิทธิ์ผู้ใช้งาน...' : 'เข้าสู่ระบบ'}
            </button>

            {showAdminHint && (
              <button
                type="button"
                onClick={() => void handleEmergencyPinRecovery()}
                disabled={loading || recoveryLoading}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {recoveryLoading ? 'กำลังขอ PIN ชั่วคราว...' : 'กู้คืน PIN สำหรับ Admin'}
              </button>
            )}

            {authStatus.hasBiometric && isOnline && (
              <button
                type="button"
                onClick={handleBiometricUnlock}
                disabled={biometricLoading || loading}
                className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
              >
                <Fingerprint className="h-5 w-5 text-[#1565C0]" />
                <ScanFace className="h-5 w-5 text-[#1565C0]" />
                <span>
                  {biometricLoading
                    ? 'กำลังสแกนยืนยันตัวตน...'
                    : 'เข้าสู่ระบบด้วยลายนิ้วมือ / สแกนใบหน้า'}
                </span>
              </button>
            )}
          </form>
        )}

        <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => {
              setError('');
              setScreenMode(isCustomerMode ? 'staff' : 'customer');
              if (isCustomerMode) {
                window.setTimeout(() => inputRef.current?.focus(), 0);
              }
            }}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#1565C0]/30 bg-blue-50/70 px-4 py-2 text-xs font-bold text-[#0B3D91] hover:bg-blue-100/70"
          >
            {isCustomerMode ? (
              <>
                <KeyRound className="h-4 w-4" />
                เข้าสู่ระบบ
              </>
            ) : (
              <>
                <Wrench className="h-4 w-4" />
                สำหรับลูกค้า: ฟอร์มแจ้งซ่อม / ติดตามสถานะงานซ่อม 24 ชม.
              </>
            )}
          </button>

          {isCustomerMode ? (
            <div className="space-y-1 text-xs leading-relaxed text-slate-500">
              <p>
                สำหรับเจ้าหน้าที่และช่างเทคนิค: กดปุ่ม{' '}
                <strong className="font-semibold text-slate-700">เข้าสู่ระบบ</strong>{' '}
                ด้านบนเพื่อล็อกอินด้วยรหัส PIN (4–6 หลัก)และบันทึกเวลาเข้างานอัตโนมัติ
              </p>
            </div>
          ) : (
            <div className="space-y-1 text-xs leading-relaxed text-slate-500">
              <p className="font-medium text-emerald-800">
                ● เข้าสู่ระบบสำเร็จจะบันทึกเวลาเข้างาน (Check-in) อัตโนมัติ และกด &ldquo;ออกจากระบบ&rdquo; เมื่อเลิกงานเพื่อบันทึกเวลาออกงาน
              </p>
              {showAdminHint && (
                <p>
                  บัญชีผู้ดูแลระบบเริ่มต้น: <strong className="font-semibold text-slate-700">Admin</strong>{' '}
                  (PIN เริ่มต้น <span className="font-mono font-bold text-slate-800">9999</span> — สามารถเปลี่ยนได้หลังเข้าสู่ระบบ)
                </p>
              )}
              <p onClick={handleAdminHintSecretTap} className="select-none">
                {authStatus.hasBiometric
                  ? 'รองรับทั้งรหัส PIN (4–6 หลัก)ประจำตัวและลายนิ้วมือ / Face ID ที่ลงทะเบียนไว้'
                  : platformBioReady
                    ? 'อุปกรณ์นี้รองรับลายนิ้วมือ / Face ID (เปิดใช้งานเพิ่มเติมได้ในเมนูตั้งค่า)'
                    : 'ตรวจสอบรหัส PIN และสิทธิ์การใช้งานผ่านเซิร์ฟเวอร์ทุกครั้ง'}
              </p>
            </div>
          )}
        </div>
      </div>

      <ImagePreviewModal
        imageUrl={previewImg}
        caption="ภาพอาการเสียที่แนบ"
        onClose={() => setPreviewImg(null)}
      />
    </div>
  );
};


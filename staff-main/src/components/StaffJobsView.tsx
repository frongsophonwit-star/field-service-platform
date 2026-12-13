import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bell,
  CalendarClock,
  CalendarDays,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Cpu,
  Edit3,
  ExternalLink,
  FileCheck2,
  Gauge,
  Lock,
  Loader2,
  MapPin,
  Navigation,
  Package,
  PenTool,
  QrCode,
  Route,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AddonDiagnosticPayload,
  AiTicketTriageResult,
  AssetRecord,
  AssetStatus,
  Employee,
  IndustryProfileConfig,
  MAContract,
  PackageTier,
  PMSchedule,
  PMStatus,
  RepairPriority,
  GranularPermissions,
  RepairStatus,
  RepairTicket,
  RouteOptimizationResult,
  StockProduct,
  StockTransaction,
  UserAccessRole,
  UtilityMeter,
  UtilityMeterReading,
  UtilityMeterType,
} from '../types';
import {
  buildAddonDeepLink,
  getAddonAppLabel,
  mergeDiagnosticIntoJobNote,
  parseAddonPayloadFromJson,
  resolveEffectiveAddonAccess,
} from '../utils/addonBridge';
import type { PmImportRow } from '../utils/spreadsheetImport';
import {
  cleanSiteLabel,
  computeDashboardSummary,
  extractDriveImagePreviewUrl,
  filterAndSearchRepairs,
  formatEmployeeRoles,
  REPAIR_ISSUE_GROUPS,
} from '../utils/repairLogic';
import { ConfirmDialog } from './ConfirmDialog';
import { ImagePreviewModal } from './ImagePreviewModal';
import { SignaturePadModal } from './SignaturePadModal';
import { UploadProgressBanner, type UploadProgressState } from './UploadProgressBanner';
import { compressImageFile, formatFileSizeLabel } from '../utils/imageCompressor';
import { PMSchedulePanel } from './PMSchedulePanel';
import { UtilityMetersPanel } from './UtilityMetersPanel';
import { AssetQrRegistryPanel } from './AssetQrRegistryPanel';
import { DispatchCalendarPanel } from './DispatchCalendarPanel';
import { MAContractsPanel } from './MAContractsPanel';
import { SmartRoutePanel } from './SmartRoutePanel';
import { computeRepairSlaStatus } from '../utils/enterpriseLogic';
import {
  createCoreDataAdapter,
  type AuditActor,
  type WorkOrderWorkflowOverlay,
} from '../services/coreDataAdapter';
import type {
  AssetRegistryProfile,
  MandatoryLotoPolicy,
  SmartLotoDeisolationCheck,
  SmartLotoRecord,
  SmartLotoStartCheck,
  WorkOrderStage,
  WorkOrderSubStatus,
} from '@field-service/contracts/technician-os-phase52';
import {
  buildDefaultMandatoryLotoPolicy,
  buildMinimalLotoRecord,
  canConfigureMandatoryLotoPolicy,
  generateWorkOrderCode,
  getJobMandatoryLotoMatch,
  getSubStatusLabel,
  mapLegacyStatusToStage,
  mapStageToLegacyStatus,
  STAGE_META_MAP,
  validateWorkOrderStageTransition,
  WORK_ORDER_STAGES,
  WORK_ORDER_SUB_STATUSES,
  type MinimalLotoLockStatus,
  type WorkOrderRiskLevel,
} from '../utils/workOrderWorkflow';
import { SmartLotoGateModal, type SmartLotoModalMode } from './SmartLotoGateModal';
import { canClaimRepairJob } from '../utils/orgRoleHelper';
import {
  reportActionError,
  reportRbacDenied,
  reportValidationError,
} from '../utils/actionFeedback';
import { exportClosedWorkOrderPdf } from '../utils/workOrderPdfReport';
import {
  pushGalaxyHistory,
  readGalaxyHistoryState,
  replaceGalaxyHistory,
  type GalaxyHistoryState,
} from '../utils/appHistory';

export interface RepairJobUpdatePayload {
  status: RepairStatus;
  technician: string;
  note: string;
  scheduledDate?: string;
  scheduledTime?: string;
  warrantyDays?: number;
  maContractId?: string;
  // Phase 1 Lean 5-Stage & Field Structured Fields (Additive)
  workflowStage?: WorkOrderStage;
  subStatus?: WorkOrderSubStatus | '';
  building?: string;
  floor?: string;
  locationDetail?: string;
  rootCause?: string;
  resolutionSummary?: string;
  startedAt?: string;
  closedAt?: string;
  workOrderCode?: string;
  riskLevel?: WorkOrderRiskLevel;
  lotoWpRef?: string;
  lotoPadlockCode?: string;
  lotoLockStatus?: MinimalLotoLockStatus;
  lotoRecord?: SmartLotoRecord;
  // Admin-only full edit fields
  name?: string;
  customerPhone?: string;
  department?: string;
  issueGroup?: string;
  priority?: RepairPriority;
  description?: string;
  editReason?: string;
}

interface StaffJobsViewProps {
  repairs: RepairTicket[];
  employees?: Employee[];
  products?: StockProduct[];
  transactions?: StockTransaction[];
  pmSchedules?: PMSchedule[];
  assets?: AssetRecord[];
  utilityMeters?: UtilityMeter[];
  utilityReadings?: UtilityMeterReading[];
  contracts?: MAContract[];
  isAdmin?: boolean;
  isOnline?: boolean;
  authToken?: string;
  currentUserId?: string;
  currentEmployeeId?: string;
  currentUserRole?: UserAccessRole;
  currentUserOrgRole?: string;
  currentUserDepartment?: string;
  canClaimJobs?: boolean;
  canOverrideJobLock?: boolean;
  currentUserName?: string;
  companyName?: string;
  departmentOptions?: string[];
  industryProfile?: IndustryProfileConfig;
  onBatchImportPm?: (
    items: PmImportRow[]
  ) => Promise<{
    ok: boolean;
    createdCount?: number;
    updatedCount?: number;
    deduplicatedCount?: number;
    syncLabel?: string;
    error?: string;
  }>;
  onClaimJob?: (id: string) => Promise<void>;
  onRequestBackup?: (
    id: string,
    payload: { reason: string; targetEmployeeId?: string }
  ) => Promise<void>;
  onJoinBackup?: (id: string) => Promise<void>;
  onCloseBackup?: (id: string, removeMemberKey?: string) => Promise<void>;
  onReleaseJob?: (id: string) => Promise<void>;
  onGpsStamp?: (
    id: string,
    payload: { type: 'checkin' | 'checkout'; lat: number; lng: number; accuracy?: number }
  ) => Promise<void>;
  onUpdateJob: (id: string, updates: RepairJobUpdatePayload) => Promise<void>;
  onDeleteJob?: (id: string) => Promise<void>;
  onUploadMedia?: (
    id: string,
    payload: { kind: 'before' | 'after'; dataUrl: string }
  ) => Promise<{ uploadedToDrive: boolean }>;
  onSaveSignature?: (
    id: string,
    payload: { signedByName: string; dataUrl: string; rating?: number; feedback?: string }
  ) => Promise<{ uploadedToDrive: boolean }>;
  onWithdrawPartForJob?: (payload: {
    jobId: string;
    sku: string;
    qty: number;
    note?: string;
    idempotencyKey?: string;
  }) => Promise<void>;
  onReturnPartForJob?: (payload: {
    jobId: string;
    sku: string;
    qty: number;
    note?: string;
    idempotencyKey?: string;
  }) => Promise<void>;
  onCreatePm?: (payload: {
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
  }) => Promise<boolean>;
  onUpdatePm?: (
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
    }>
  ) => Promise<boolean>;
  onDeletePm?: (id: string) => Promise<boolean>;
  onConvertPmToJob?: (id: string) => Promise<string | null>;
  onCompletePmChecklist?: (
    id: string,
    payload: {
      checkedItems: string[];
      totalItems: number;
      note?: string;
      completedDate: string;
      photoDataUrl?: string;
    }
  ) => Promise<boolean>;
  onSendPmDueAlert?: () => Promise<void>;
  onCreateMeter?: (payload: {
    code?: string;
    name: string;
    type: UtilityMeterType;
    location: string;
    unit?: string;
    unitRate: number;
    lastReading: number;
    warningThreshold?: number;
    note?: string;
  }) => Promise<boolean>;
  onSeedDefaultMeters?: () => Promise<boolean>;
  onUpdateMeter?: (
    id: string,
    payload: Partial<{
      name: string;
      location: string;
      unitRate: number;
      warningThreshold: number | null;
      status: 'ACTIVE' | 'INACTIVE';
      note: string;
    }>
  ) => Promise<boolean>;
  onDeleteMeter?: (id: string) => Promise<boolean>;
  onRecordReading?: (payload: {
    meterId: string;
    currentReading?: number;
    readingDate: string;
    allowRollover?: boolean;
    note?: string;
    photoDataUrl?: string;
    ocrRawReading?: string;
    status?: 'PENDING_OCR';
  }) => Promise<boolean>;
  onUpdateReading?: (payload: {
    id: string;
    currentReading: number;
    actor: string;
    timestamp: string;
  }) => Promise<boolean>;
  onDeleteReading?: (id: string) => Promise<boolean>;
  onOpenExecutiveReport?: () => void;
  onCreateAsset?: (payload: {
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
  }) => Promise<boolean>;
  onUpdateAsset?: (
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
  ) => Promise<boolean>;
  onDeleteAsset?: (id: string) => Promise<boolean>;
  onCreateContract?: (payload: {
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
  }) => Promise<void>;
  onUpdateContract?: (id: string, patch: Partial<MAContract>) => Promise<void>;
  onDeleteContract?: (id: string) => Promise<void>;
  onSendContractExpiringAlert?: () => Promise<{ ok: boolean; expiringCount: number }>;
  onAiTriageTicket?: (payload: {
    ticketId: string;
    description: string;
    category?: string;
    location?: string;
  }) => Promise<AiTicketTriageResult>;
  onOptimizeRoute?: (payload: {
    originLat?: number;
    originLng?: number;
    department?: string;
  }) => Promise<RouteOptimizationResult>;
  packageTier?: PackageTier;
  currentUserGranular?: GranularPermissions;
  incomingAddonPayload?: AddonDiagnosticPayload | null;
  onConsumeIncomingAddonPayload?: () => void;
  focusPendingJobsSignal?: number;
}

const FILTER_OPTIONS: Array<{ value: RepairStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'ทั้งหมด' },
  { value: 'รอดำเนินการ', label: 'รอดำเนินการ' },
  { value: 'กำลังดำเนินการ', label: 'กำลังทำ' },
  { value: 'ดำเนินการเสร็จสิ้น', label: 'เสร็จสิ้น' },
];

export const StaffJobsView: React.FC<StaffJobsViewProps> = ({
  repairs,
  employees = [],
  products = [],
  transactions = [],
  pmSchedules = [],
  assets = [],
  utilityMeters = [],
  utilityReadings = [],
  contracts = [],
  isAdmin = false,
  isOnline = true,
  authToken = '',
  currentUserId = '',
  currentEmployeeId = '',
  currentUserRole = 'Staff',
  currentUserOrgRole = '',
  currentUserDepartment = '',
  canClaimJobs,
  canOverrideJobLock = false,
  currentUserName = '',
  companyName,
  departmentOptions,
  industryProfile,
  onBatchImportPm,
  onClaimJob,
  onRequestBackup,
  onJoinBackup,
  onCloseBackup,
  onReleaseJob,
  onGpsStamp,
  onUpdateJob,
  onDeleteJob,
  onUploadMedia,
  onSaveSignature,
  onWithdrawPartForJob,
  onReturnPartForJob,
  onCreatePm,
  onUpdatePm,
  onDeletePm,
  onConvertPmToJob,
  onCompletePmChecklist,
  onSendPmDueAlert,
  onCreateMeter,
  onSeedDefaultMeters,
  onUpdateMeter,
  onDeleteMeter,
  onRecordReading,
  onUpdateReading,
  onDeleteReading,
  onOpenExecutiveReport,
  onCreateAsset,
  onUpdateAsset,
  onDeleteAsset,
  onCreateContract,
  onUpdateContract,
  onDeleteContract,
  onSendContractExpiringAlert,
  onAiTriageTicket,
  onOptimizeRoute,
  packageTier,
  currentUserGranular,
  incomingAddonPayload = null,
  onConsumeIncomingAddonPayload,
  focusPendingJobsSignal = 0,
}) => {
  const [workspaceTab, setWorkspaceTab] = useState<'jobs' | 'route' | 'calendar' | 'pm' | 'meters' | 'assets' | 'contracts'>('jobs');
  const pendingJobsSectionRef = useRef<HTMLDivElement | null>(null);
  const [slaTickNow, setSlaTickNow] = useState<number>(() => Date.now());
  const [triageByJobId, setTriageByJobId] = useState<Record<string, AiTicketTriageResult>>({});
  const [triageBusyId, setTriageBusyId] = useState<string | null>(null);
  const [triageErrorByJobId, setTriageErrorByJobId] = useState<Record<string, string>>({});

  // Add-on Bridge (EngHelper + OBD2) controlled by Zero-Trust intersection: Org Package Tier + User RBAC
  const addonFlags = useMemo(
    () =>
      resolveEffectiveAddonAccess({
        packageTier,
        role: currentUserRole,
        granular: currentUserGranular,
      }),
    [packageTier, currentUserRole, currentUserGranular]
  );
  const [addonPasteOpenId, setAddonPasteOpenId] = useState<string | null>(null);
  const [addonJsonInput, setAddonJsonInput] = useState('');
  const [addonJsonError, setAddonJsonError] = useState<string | null>(null);
  const [addonPreviewByJobId, setAddonPreviewByJobId] = useState<
    Record<string, AddonDiagnosticPayload>
  >({});
  const [addonAttachingId, setAddonAttachingId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setSlaTickNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleRunAiTriage = async (job: RepairTicket) => {
    if (!onAiTriageTicket) return;
    setTriageBusyId(job.id);
    setTriageErrorByJobId((prev) => ({ ...prev, [job.id]: '' }));
    try {
      const res = await onAiTriageTicket({
        ticketId: job.id,
        description: job.description || job.issueGroup || '',
        category: job.issueGroup || 'ทั่วไป',
        location: job.department,
      });
      setTriageByJobId((prev) => ({ ...prev, [job.id]: res }));
    } catch (err) {
      setTriageErrorByJobId((prev) => ({
        ...prev,
        [job.id]: err instanceof Error ? err.message : 'ไม่สามารถให้ AI วิเคราะห์อาการได้',
      }));
    } finally {
      setTriageBusyId(null);
    }
  };
  const [filter, setFilter] = useState<RepairStatus | 'ALL'>('ALL');
  const [myJobsOnly, setMyJobsOnly] = useState(false);
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!focusPendingJobsSignal || focusPendingJobsSignal <= 0) return;
    setWorkspaceTab('jobs');
    setFilter('ALL');
    setMyJobsOnly(false);
    setBranchFilter('ALL');
    setSearchTerm('');
    if (typeof window === 'undefined') return;
    let timeoutId: number | null = null;
    const rafId = window.requestAnimationFrame(() => {
      timeoutId = window.setTimeout(() => {
        pendingJobsSectionRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 60);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [focusPendingJobsSignal]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, RepairJobUpdatePayload>>({});
  const [adminEditOpenId, setAdminEditOpenId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [gpsBusyKey, setGpsBusyKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RepairTicket | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Phase 1: CoreDataAdapter routing for 5-Stage Workflow, Smart LOTO & Chief Eng Policy
  const coreAdapter = useMemo(
    () => createCoreDataAdapter({ authToken: authToken || '' }),
    [authToken]
  );
  const [mandatoryLotoPolicy, setMandatoryLotoPolicy] = useState<MandatoryLotoPolicy>(() =>
    buildDefaultMandatoryLotoPolicy()
  );
  const [workflowOverlays, setWorkflowOverlays] = useState<
    Record<string, WorkOrderWorkflowOverlay>
  >({});
  const [assetRegistryProfiles, setAssetRegistryProfiles] = useState<
    Record<string, AssetRegistryProfile>
  >({});
  const [lotoModalState, setLotoModalState] = useState<{
    mode: SmartLotoModalMode;
    job: RepairTicket;
    pendingTargetStage?: WorkOrderStage;
    autoSaveOnConfirm?: boolean;
  } | null>(null);
  const [exportingPdfJobId, setExportingPdfJobId] = useState<string | null>(null);

  const canManageLotoPolicy = useMemo(
    () => canConfigureMandatoryLotoPolicy(currentUserRole, Boolean(isAdmin)),
    [currentUserRole, isAdmin]
  );

  const lotoActor: AuditActor = useMemo(
    () => ({
      id: currentEmployeeId || currentUserId || 'TECH',
      name: currentUserName || 'เจ้าหน้าที่ช่าง',
      role: isAdmin
        ? 'MANAGER'
        : currentUserRole === 'Dept Head'
          ? 'CHIEF_ENG'
          : currentUserRole || 'TECH',
    }),
    [currentEmployeeId, currentUserId, currentUserName, currentUserRole, isAdmin]
  );

  useEffect(() => {
    let active = true;
    void Promise.all([
      coreAdapter.getMandatoryLotoPolicy(),
      coreAdapter.listWorkOrderWorkflows(),
      coreAdapter.listAssetRegistry(),
    ])
      .then(([policy, workflows, registryRes]) => {
        if (!active) return;
        setMandatoryLotoPolicy(policy);
        setWorkflowOverlays(workflows);
        setAssetRegistryProfiles(registryRes.profiles);
      })
      .catch(() => {
        // Keep safe defaults
      });
    return () => {
      active = false;
    };
  }, [coreAdapter]);

  const resolveMandatoryLotoMatchForJob = (
    job: RepairTicket,
    extra?: { building?: string; locationDetail?: string }
  ): string | null => {
    const assetKey = (job.assetId || '').trim();
    if (assetKey) {
      const regById = assetRegistryProfiles[assetKey];
      const regByCode = Object.values(assetRegistryProfiles).find(
        (p) => p.code.toLowerCase() === assetKey.toLowerCase()
      );
      const matchedProfile = regById || regByCode;
      if (matchedProfile?.mandatoryLoto) {
        return `ทะเบียนเครื่องจักร: ${matchedProfile.name || matchedProfile.code}`;
      }
    }
    return getJobMandatoryLotoMatch(
      { ...job, building: extra?.building, locationDetail: extra?.locationDetail },
      mandatoryLotoPolicy.equipmentTypes
    );
  };

  const getEffectiveOverlay = (job: RepairTicket): WorkOrderWorkflowOverlay | undefined =>
    workflowOverlays[job.id];

  const getEffectiveStage = (job: RepairTicket): WorkOrderStage => {
    const overlay = getEffectiveOverlay(job);
    return mapLegacyStatusToStage(job.status, overlay?.workflowStage || job.workflowStage);
  };

  const getEffectiveLoto = (job: RepairTicket): SmartLotoRecord | undefined => {
    const overlay = getEffectiveOverlay(job);
    return overlay?.lotoRecord || job.lotoRecord;
  };

  // Auto-open target job detail when returning from an authorized add-on app with URL query payload
  useEffect(() => {
    if (!incomingAddonPayload) return;
    const sourceAllowed =
      incomingAddonPayload.sourceApp === 'obd2' ? addonFlags.obd2 : addonFlags.enghelper;
    if (!sourceAllowed) {
      setAddonJsonError(
        `สิทธิ์หรือแพ็กเกจปัจจุบันยังไม่รองรับผลวิเคราะห์จาก ${getAddonAppLabel(incomingAddonPayload.sourceApp)}`
      );
      onConsumeIncomingAddonPayload?.();
      return;
    }
    const matched = repairs.find(
      (r) => r.id.trim().toLowerCase() === incomingAddonPayload.jobId.trim().toLowerCase()
    );
    if (!matched) {
      if (repairs.length > 0) {
        setAddonJsonError(
          `ได้รับผลตรวจจาก ${getAddonAppLabel(incomingAddonPayload.sourceApp)} แต่ไม่พบใบงานรหัส ${incomingAddonPayload.jobId} ในรายการปัจจุบัน`
        );
        onConsumeIncomingAddonPayload?.();
      }
      return;
    }
    setWorkspaceTab('jobs');
    setFilter('ALL');
    setSelectedJobId(matched.id);
    setDetailModalOpen(true);
    setAddonPreviewByJobId((prev) => ({ ...prev, [matched.id]: incomingAddonPayload }));
    setAddonJsonError(null);
    onConsumeIncomingAddonPayload?.();
  }, [incomingAddonPayload, addonFlags.enghelper, addonFlags.obd2, repairs, onConsumeIncomingAddonPayload]);

  const handleParseAddonJson = (job: RepairTicket) => {
    setAddonJsonError(null);
    const parsed = parseAddonPayloadFromJson(addonJsonInput, job.id);
    if (!parsed.ok) {
      setAddonJsonError(parsed.error);
      return;
    }
    const sourceAllowed =
      parsed.payload.sourceApp === 'obd2' ? addonFlags.obd2 : addonFlags.enghelper;
    if (!sourceAllowed) {
      const reason =
        parsed.payload.sourceApp === 'obd2'
          ? addonFlags.obd2BlockedReason
          : addonFlags.engHelperBlockedReason;
      setAddonJsonError(reason || 'บัญชีหรือแพ็กเกจปัจจุบันไม่ได้รับสิทธิ์ใช้งานโมดูลเสริมนี้');
      return;
    }
    setAddonPreviewByJobId((prev) => ({
      ...prev,
      [job.id]: { ...parsed.payload, jobId: job.id },
    }));
    setAddonJsonInput('');
    setAddonPasteOpenId(null);
  };

  const handleAttachAddonDiagnostic = async (
    job: RepairTicket,
    payload: AddonDiagnosticPayload
  ) => {
    const sourceAllowed = payload.sourceApp === 'obd2' ? addonFlags.obd2 : addonFlags.enghelper;
    if (!sourceAllowed) {
      setFeedback({
        id: job.id,
        text:
          (payload.sourceApp === 'obd2'
            ? addonFlags.obd2BlockedReason
            : addonFlags.engHelperBlockedReason) ||
          'ไม่ได้รับสิทธิ์แนบผลจากโมดูลเสริมนี้',
        isError: true,
      });
      return;
    }
    setAddonAttachingId(job.id);
    setFeedback(null);
    try {
      const currentDraft = drafts[job.id];
      const baseNote = currentDraft?.note !== undefined ? currentDraft.note : job.note;
      const mergedNote = mergeDiagnosticIntoJobNote(baseNote, payload);
      await onUpdateJob(job.id, {
        status: currentDraft?.status || job.status,
        technician: currentDraft?.technician ?? job.technician,
        note: mergedNote,
        scheduledDate: currentDraft?.scheduledDate ?? job.scheduledDate,
        scheduledTime: currentDraft?.scheduledTime ?? job.scheduledTime,
        warrantyDays: currentDraft?.warrantyDays ?? job.warrantyDays,
        maContractId: currentDraft?.maContractId ?? job.maContractId,
      });
      setDrafts((prev) => ({
        ...prev,
        [job.id]: {
          ...(prev[job.id] || {
            status: job.status,
            technician: job.technician,
            note: job.note,
            scheduledDate: job.scheduledDate || '',
            scheduledTime: job.scheduledTime || '',
            warrantyDays: job.warrantyDays ?? 0,
            maContractId: job.maContractId || '',
          }),
          note: mergedNote,
        },
      }));
      setAddonPreviewByJobId((prev) => {
        const next = { ...prev };
        delete next[job.id];
        return next;
      });
      setFeedback({
        id: job.id,
        text: `แนบผล${getAddonAppLabel(payload.sourceApp)}เข้าใบงาน ${job.id} เรียบร้อยแล้ว`,
      });
    } catch (err) {
      setFeedback({
        id: job.id,
        text: err instanceof Error ? err.message : 'แนบผลวิเคราะห์เข้าใบงานไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setAddonAttachingId(null);
    }
  };
  const [releaseTarget, setReleaseTarget] = useState<RepairTicket | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [backupReason, setBackupReason] = useState('');
  const [backupTargetEmpId, setBackupTargetEmpId] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ id: string; text: string; isError?: boolean } | null>(
    null
  );
  const [previewTarget, setPreviewTarget] = useState<{
    imageUrl: string;
    openUrl?: string;
    caption: string;
  } | null>(null);
  const [uploadingMediaKey, setUploadingMediaKey] = useState<string | null>(null);
  const [mediaProgress, setMediaProgress] = useState<{
    jobId: string;
    state: UploadProgressState;
  } | null>(null);
  const [signatureTarget, setSignatureTarget] = useState<RepairTicket | null>(null);
  const [savingSignature, setSavingSignature] = useState(false);

  // Item 2: One-Click Parts Usage Inside Job Detail
  const [partSku, setPartSku] = useState('');
  const [partQty, setPartQty] = useState<number>(1);
  const [partNote, setPartNote] = useState('');
  const [withdrawingPart, setWithdrawingPart] = useState(false);

  const handlePhotoSelect = async (
    job: RepairTicket,
    kind: 'before' | 'after',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadMedia) return;
    const kindLabel = kind === 'after' ? 'หลังซ่อม' : 'ก่อนซ่อม';
    setUploadingMediaKey(`${job.id}-${kind}`);
    setFeedback(null);
    setMediaProgress({
      jobId: job.id,
      state: {
        stage: 'compressing',
        percent: 10,
        label: `กำลังบีบอัดรูป${kindLabel}...`,
      },
    });
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 1280,
        maxHeight: 1280,
        maxSizeKB: 700,
        onProgress: (p) => {
          setMediaProgress({
            jobId: job.id,
            state: {
              stage: 'compressing',
              percent: Math.min(55, Math.round(p.percent * 0.55)),
              label: `รูป${kindLabel}: ${p.label}`,
            },
          });
        },
      });
      setMediaProgress({
        jobId: job.id,
        state: {
          stage: 'uploading',
          percent: 72,
          label: `กำลังอัปโหลดรูป${kindLabel} (${formatFileSizeLabel(compressed.compressedSizeBytes)}) ขึ้น Google Drive...`,
          detail: `บีบอัดจาก ${formatFileSizeLabel(compressed.originalSizeBytes)} → ${formatFileSizeLabel(compressed.compressedSizeBytes)} (${compressed.width}×${compressed.height}px)`,
        },
      });
      const res = await onUploadMedia(job.id, { kind, dataUrl: compressed.dataUrl });
      setMediaProgress({
        jobId: job.id,
        state: {
          stage: 'done',
          percent: 100,
          label: `อัปโหลดรูป${kindLabel}เรียบร้อยแล้ว`,
          detail: `ขนาดไฟล์ ${formatFileSizeLabel(compressed.originalSizeBytes)} → ${formatFileSizeLabel(compressed.compressedSizeBytes)}`,
        },
      });
      setFeedback({
        id: job.id,
        text: `แนบรูป${kind === 'after' ? 'หลังซ่อมเสร็จ' : 'ก่อนซ่อม'} (${formatFileSizeLabel(compressed.compressedSizeBytes)}) และส่งแจ้งเตือนในแอปแล้ว${
          res.uploadedToDrive ? ' (จัดเก็บขึ้น Google Drive แล้ว)' : ''
        }`,
      });
      window.setTimeout(() => {
        setMediaProgress((cur) => (cur?.jobId === job.id ? null : cur));
      }, 2800);
    } catch (err) {
      setMediaProgress(null);
      setFeedback({
        id: job.id,
        text: err instanceof Error ? err.message : 'อัปโหลดรูปไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setUploadingMediaKey(null);
    }
  };

  const effectiveCanClaimJobs = useMemo(() => {
    if (typeof canClaimJobs === 'boolean') return canClaimJobs;
    return canClaimRepairJob({
      id: currentUserId,
      name: currentUserName,
      orgRole: currentUserOrgRole || undefined,
      accessRole: currentUserRole,
      department: currentUserDepartment,
    });
  }, [canClaimJobs, currentUserId, currentUserName, currentUserOrgRole, currentUserRole, currentUserDepartment]);

  const handleSelfClaim = async (job: RepairTicket) => {
    if (!effectiveCanClaimJobs || !onClaimJob) {
      const roleNow =
        currentUserOrgRole || currentUserDepartment || currentUserRole || 'ไม่ระบุ';
      const msg = `สิทธิ์ไม่ถึง (Role ปัจจุบัน: ${roleNow} — เฉพาะสตาฟช่าง/หัวหน้าช่าง/รองหัวหน้าช่างเท่านั้น)`;
      setFeedback({
        id: job.id,
        text: msg,
        isError: true,
      });
      reportRbacDenied(
        'รับงานซ่อม',
        roleNow,
        'เฉพาะสตาฟช่าง/หัวหน้าช่าง/รองหัวหน้าช่างเท่านั้น'
      );
      return;
    }
    setClaimingId(job.id);
    setFeedback(null);
    try {
      await onClaimJob(job.id);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[job.id];
        return next;
      });
      setFeedback({
        id: job.id,
        text: `คุณรับงาน ${job.workOrderCode || job.id} เรียบร้อยแล้ว (ล็อกสิทธิ์เจ้าของงาน + แจ้งเตือนในแอปแล้ว)`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'รับงานไม่สำเร็จ';
      setFeedback({
        id: job.id,
        text: msg,
        isError: true,
      });
      reportActionError(err, { actionName: 'รับงานซ่อม' });
    } finally {
      setClaimingId(null);
    }
  };

  const handleQuickCloseJob = async (job: RepairTicket) => {
    const currentStage = getEffectiveStage(job);
    const lotoRecord = getEffectiveLoto(job);
    const mandatoryMatched = resolveMandatoryLotoMatchForJob(job);
    const transition = validateWorkOrderStageTransition({
      currentStage,
      targetStage: 'DONE',
      lotoRecord,
      mandatoryPolicyMatched: mandatoryMatched,
    });
    if (!transition.allowed) {
      if (transition.requiresDeisolationModal) {
        setLotoModalState({
          mode: 'deisolate',
          job,
          pendingTargetStage: 'DONE',
          autoSaveOnConfirm: true,
        });
      } else if (transition.requiresStartLotoModal) {
        setLotoModalState({
          mode: 'start',
          job,
          pendingTargetStage: 'IN_PROGRESS',
          autoSaveOnConfirm: true,
        });
      }
      setFeedback({
        id: job.id,
        text: transition.reason || 'ต้องผ่านด่าน Smart LOTO ก่อนปิดงาน',
        isError: true,
      });
      return;
    }

    setClosingId(job.id);
    setFeedback(null);
    try {
      const nowIso = new Date().toISOString();
      const overlay = getEffectiveOverlay(job);
      const savedOverlay = await coreAdapter.saveWorkOrderWorkflow(
        {
          jobId: job.id,
          workflowStage: 'DONE',
          subStatus: overlay?.subStatus || '',
          building: overlay?.building || job.building || '',
          floor: overlay?.floor || job.floor || '',
          locationDetail: overlay?.locationDetail || job.locationDetail || '',
          rootCause: overlay?.rootCause || job.rootCause || '',
          resolutionSummary: overlay?.resolutionSummary || job.resolutionSummary || job.note || 'ปิดงานเรียบร้อยแล้ว',
          startedAt: overlay?.startedAt || job.startedAt || job.timestamp,
          closedAt: nowIso,
          lotoRecord,
        },
        lotoActor
      );
      setWorkflowOverlays((prev) => ({ ...prev, [job.id]: savedOverlay }));

      await onUpdateJob(job.id, {
        status: 'ดำเนินการเสร็จสิ้น',
        workflowStage: 'DONE',
        technician: job.technician || currentUserName || 'เจ้าหน้าที่ช่าง',
        note: job.note || 'ปิดงานเรียบร้อยแล้ว',
        scheduledDate: job.scheduledDate || '',
        scheduledTime: job.scheduledTime || '',
        warrantyDays: job.warrantyDays ?? 0,
        maContractId: job.maContractId || '',
        closedAt: nowIso,
        lotoRecord,
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[job.id];
        return next;
      });
      setFeedback({
        id: job.id,
        text: `ปิดงาน ${job.id} เป็น "DONE (ซ่อมเสร็จ)" และบันทึกผ่าน CoreDataAdapter เรียบร้อยแล้ว`,
      });
    } catch (err) {
      setFeedback({
        id: job.id,
        text: err instanceof Error ? err.message : 'ไม่สามารถปิดงานนี้ได้',
        isError: true,
      });
    } finally {
      setClosingId(null);
    }
  };

  const handleSignatureSubmit = async (payload: {
    signedByName: string;
    dataUrl: string;
    rating?: number;
    feedback?: string;
  }) => {
    if (!signatureTarget || !onSaveSignature) return;
    setSavingSignature(true);
    try {
      const res = await onSaveSignature(signatureTarget.id, payload);
      setFeedback({
        id: signatureTarget.id,
        text: `บันทึกลายเซ็นรับมอบงานโดย "${payload.signedByName}"${
          payload.rating ? ` (${payload.rating}/5 ดาว)` : ''
        } เรียบร้อยแล้ว${res.uploadedToDrive ? ' (เก็บขึ้น Google Drive + แจ้งเตือนในแอปแล้ว)' : ''}`,
      });
      setSignatureTarget(null);
    } finally {
      setSavingSignature(false);
    }
  };

  const handleInventoryAction = async (job: RepairTicket, action: 'ISSUE' | 'RETURN') => {
    const handler = action === 'ISSUE' ? onWithdrawPartForJob : onReturnPartForJob;
    const actionLabel = action === 'ISSUE' ? 'เบิกอะไหล่สำหรับใบงาน' : 'คืนอะไหล่เข้าคลัง';
    if (!handler) {
      reportActionError(new Error('ระบบคลังอะไหล่ยังไม่พร้อมเชื่อมต่อในหน้านี้'), {
        actionName: actionLabel,
      });
      return;
    }
    const missing: string[] = [];
    if (!partSku) missing.push('รายการอะไหล่ (SKU)');
    if (partQty < 1) missing.push('จำนวนอะไหล่ (ต้องมากกว่า 0)');
    if (missing.length > 0) {
      const msg = `กรุณาระบุข้อมูลให้ครบ: ${missing.join(', ')}`;
      setFeedback({ id: job.id, text: msg, isError: true });
      reportValidationError(actionLabel, missing, msg);
      return;
    }
    const selectedProduct = products.find((p) => p.sku === partSku);
    if (!selectedProduct) {
      setFeedback({ id: job.id, text: `ไม่พบอะไหล่รหัส ${partSku} ในคลังหลัก`, isError: true });
      return;
    }

    setWithdrawingPart(true);
    setFeedback(null);
    try {
      // Deterministic idempotency key per 5-second window to prevent duplicate click/retry deduction
      const windowBucket = Math.floor(Date.now() / 5000);
      const idempotencyKey = `inv:${action}:${job.id}:${selectedProduct.sku}:${partQty}:${windowBucket}`;
      const dedupResult = await coreAdapter.recordInventoryMovement(
        {
          jobId: job.id,
          assetId: job.assetId,
          sku: selectedProduct.sku,
          partName: selectedProduct.name,
          action,
          qty: partQty,
          unit: selectedProduct.unit || 'ชิ้น',
          unitCostThb: Number(selectedProduct.cost ?? selectedProduct.price ?? 0) || 0,
          currentStockQty: Number(selectedProduct.qty) || 0,
          reorderPoint: Number(selectedProduct.min) || 0,
          idempotencyKey,
          note:
            partNote.trim() ||
            (action === 'ISSUE' ? `เบิกใช้กับใบงาน ${job.id}` : `คืนอะไหล่จากใบงาน ${job.id}`),
        },
        lotoActor
      );

      if (dedupResult.deduplicated) {
        setFeedback({
          id: job.id,
          text: `รายการนี้ถูกบันทึกแล้ว (ป้องกันตัดสต็อกซ้ำด้วย idempotency_key: ${idempotencyKey})`,
        });
        return;
      }

      await handler({
        jobId: job.id,
        sku: selectedProduct.sku,
        qty: partQty,
        note:
          partNote.trim() ||
          (action === 'ISSUE' ? `เบิกใช้กับใบงาน ${job.id}` : `คืนอะไหล่จากใบงาน ${job.id}`),
        idempotencyKey,
      });

      setPartQty(1);
      setPartNote('');
      const reorderSuffix = dedupResult.movement.reorder_alert
        ? ` ⚠ แจ้งเตือน Reorder (คงเหลือ ${(Number(dedupResult.movement.balance_after) || 0).toLocaleString('th-TH')} ≤ จุดเตือน ${(Number(dedupResult.movement.reorder_point) || 0).toLocaleString('th-TH')})`
        : '';
      setFeedback({
        id: job.id,
        text: `${action === 'ISSUE' ? 'เบิก' : 'คืน'}อะไหล่ ${selectedProduct.sku} จำนวน ${(Number(partQty) || 0).toLocaleString('th-TH')} ${selectedProduct.unit || 'ชิ้น'} เข้า 10_billing_inventory เรียบร้อยแล้ว${reorderSuffix}`,
      });
    } catch (err) {
      setFeedback({
        id: job.id,
        text: err instanceof Error ? err.message : 'ทำรายการอะไหล่ไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setWithdrawingPart(false);
    }
  };

  const handleWithdrawPart = (job: RepairTicket) => handleInventoryAction(job, 'ISSUE');
  const handleReturnPart = (job: RepairTicket) => handleInventoryAction(job, 'RETURN');

  const handleExportJobPdf = async (job: RepairTicket) => {
    setExportingPdfJobId(job.id);
    setFeedback(null);
    try {
      const [measSettled, invSettled] = await Promise.allSettled([
        coreAdapter.listEngineeringMeasurements({
          jobId: job.id,
          limit: 50,
        }),
        coreAdapter.listInventoryMovements({
          jobId: job.id,
          limit: 50,
        }),
      ]);
      const measEntries =
        measSettled.status === 'fulfilled' && Array.isArray(measSettled.value?.entries)
          ? measSettled.value.entries
          : [];
      const invMovements =
        invSettled.status === 'fulfilled' && Array.isArray(invSettled.value?.movements)
          ? invSettled.value.movements
          : [];

      const result = exportClosedWorkOrderPdf({
        companyName: companyName || 'Tech Flow',
        job,
        workflow: getEffectiveOverlay(job),
        lotoRecord: getEffectiveLoto(job),
        measurements: measEntries,
        stockTransactions: transactions,
        inventoryMovements: invMovements,
        exportedBy: currentUserName || 'เจ้าหน้าที่ช่าง',
      });
      setFeedback({
        id: job.id,
        text:
          result.mode === 'print'
            ? `เปิดหน้าต่างพิมพ์ PDF รายงานปิดงาน ${job.id} เรียบร้อยแล้ว`
            : result.mode === 'iframe_print'
              ? `เปิดคำสั่งพิมพ์รายงานปิดงาน ${job.id} ผ่านโหมดสำรองอัตโนมัติแล้ว (เบราว์เซอร์บล็อกป๊อปอัป)`
              : `ดาวน์โหลดไฟล์รายงานปิดงาน ${job.id} (.html พร้อมพิมพ์เป็น PDF) เรียบร้อยแล้ว`,
      });
    } catch (err) {
      setFeedback({
        id: job.id,
        text: err instanceof Error ? err.message : 'ส่งออก PDF รายงานปิดงานไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setExportingPdfJobId(null);
    }
  };

  const summary = useMemo(() => computeDashboardSummary(repairs), [repairs]);

  const branchOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of repairs) {
      if (r.branch?.trim()) set.add(r.branch.trim());
    }
    for (const emp of employees) {
      if (emp.branch?.trim()) set.add(emp.branch.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [repairs, employees]);

  const myJobsCount = useMemo(() => {
    const myUid = currentUserId.trim().toLowerCase();
    const myEmpId = currentEmployeeId.trim().toLowerCase();
    const myName = currentUserName.trim().toLowerCase();
    if (!myUid && !myEmpId && !myName) return 0;
    return repairs.filter((job) => {
      const ownerUid = (job.claimedByUserId || '').trim().toLowerCase();
      const ownerEmpId = (job.claimedByEmployeeId || '').trim().toLowerCase();
      const techName = (job.technician || '').trim().toLowerCase();
      const isOwner = Boolean(
        (ownerUid && myUid && ownerUid === myUid) ||
          (ownerEmpId && myEmpId && ownerEmpId === myEmpId) ||
          (techName &&
            myName &&
            (techName === myName ||
              techName
                .split(',')
                .map((s) => s.trim())
                .includes(myName)))
      );
      const isBackup = (job.backupMembers || []).some(
        (m) =>
          (m.userId && myUid && m.userId.trim().toLowerCase() === myUid) ||
          (m.employeeId && myEmpId && m.employeeId.trim().toLowerCase() === myEmpId) ||
          (m.name && myName && m.name.trim().toLowerCase() === myName)
      );
      return isOwner || isBackup;
    }).length;
  }, [repairs, currentUserId, currentEmployeeId, currentUserName]);

  const visibleJobs = useMemo(() => {
    const base = filterAndSearchRepairs(repairs, { status: filter, keyword: searchTerm });
    return base.filter((job) => {
      if (branchFilter !== 'ALL' && (job.branch || '').trim() !== branchFilter) {
        return false;
      }
      if (myJobsOnly) {
        const myUid = currentUserId.trim().toLowerCase();
        const myEmpId = currentEmployeeId.trim().toLowerCase();
        const myName = currentUserName.trim().toLowerCase();
        const ownerUid = (job.claimedByUserId || '').trim().toLowerCase();
        const ownerEmpId = (job.claimedByEmployeeId || '').trim().toLowerCase();
        const techName = (job.technician || '').trim().toLowerCase();
        const isOwner = Boolean(
          (ownerUid && myUid && ownerUid === myUid) ||
            (ownerEmpId && myEmpId && ownerEmpId === myEmpId) ||
            (techName &&
              myName &&
              (techName === myName ||
                techName
                  .split(',')
                  .map((s) => s.trim())
                  .includes(myName)))
        );
        const isBackup = (job.backupMembers || []).some(
          (m) =>
            (m.userId && myUid && m.userId.trim().toLowerCase() === myUid) ||
            (m.employeeId && myEmpId && m.employeeId.trim().toLowerCase() === myEmpId) ||
            (m.name && myName && m.name.trim().toLowerCase() === myName)
        );
        if (!isOwner && !isBackup) return false;
      }
      return true;
    });
  }, [
    repairs,
    filter,
    searchTerm,
    branchFilter,
    myJobsOnly,
    currentUserId,
    currentEmployeeId,
    currentUserName,
  ]);

  // Keep selectedJobId valid when repairs list changes
  useEffect(() => {
    if (selectedJobId && !repairs.some((j) => j.id === selectedJobId)) {
      setSelectedJobId(null);
      setDetailModalOpen(false);
    }
  }, [repairs, selectedJobId]);

  // Sync job detail modal with browser history & Escape key
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const initialState = readGalaxyHistoryState();
    if (initialState?.subPanel === 'staff-detail' && initialState.subId) {
      setSelectedJobId(initialState.subId);
      setDetailModalOpen(true);
    }

    const onPopState = (event: PopStateEvent) => {
      const state =
        event.state && typeof event.state === 'object'
          ? (event.state as GalaxyHistoryState)
          : null;
      if (state?.subPanel === 'staff-detail' && state.subId) {
        setSelectedJobId(state.subId);
        setDetailModalOpen(true);
      } else {
        setDetailModalOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (readGalaxyHistoryState()?.subPanel === 'staff-detail') {
          window.history.back();
        } else {
          setDetailModalOpen(false);
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const openJobDetail = (jobId: string) => {
    setSelectedJobId(jobId);
    if (typeof window !== 'undefined') {
      const curr = readGalaxyHistoryState();
      const nextState: GalaxyHistoryState = {
        galaxyApp: true,
        view: 'staff',
        subPanel: 'staff-detail',
        subId: jobId,
      };
      if (curr?.subPanel === 'staff-detail') {
        replaceGalaxyHistory(nextState);
      } else {
        pushGalaxyHistory(nextState);
      }
    }
    setDetailModalOpen(true);
  };

  const closeDetailModal = () => {
    if (typeof window !== 'undefined' && readGalaxyHistoryState()?.subPanel === 'staff-detail') {
      window.history.back();
      return;
    }
    setDetailModalOpen(false);
  };

  const activeJob = useMemo(
    () => (selectedJobId ? repairs.find((j) => j.id === selectedJobId) || null : null),
    [repairs, selectedJobId]
  );

  const countForFilter = (value: RepairStatus | 'ALL') => {
    if (value === 'ALL') return summary.total;
    if (value === 'รอดำเนินการ') return summary.wait;
    if (value === 'กำลังดำเนินการ') return summary.doing;
    return summary.done;
  };

  const getDraft = (job: RepairTicket): RepairJobUpdatePayload => {
    const overlay = getEffectiveOverlay(job);
    const effectiveStage = getEffectiveStage(job);
    return (
      drafts[job.id] || {
        status: job.status,
        workflowStage: effectiveStage,
        subStatus: overlay?.subStatus ?? job.subStatus ?? '',
        building: overlay?.building ?? job.building ?? '',
        floor: overlay?.floor ?? job.floor ?? '',
        locationDetail: overlay?.locationDetail ?? job.locationDetail ?? '',
        rootCause: overlay?.rootCause ?? job.rootCause ?? '',
        resolutionSummary: overlay?.resolutionSummary ?? job.resolutionSummary ?? '',
        startedAt: overlay?.startedAt ?? job.startedAt ?? '',
        closedAt: overlay?.closedAt ?? job.closedAt ?? '',
        workOrderCode: job.workOrderCode,
        riskLevel:
          job.riskLevel ||
          ((overlay?.lotoRecord ?? job.lotoRecord)?.startCheck.decision === 'REQUIRED'
            ? 'HIGH'
            : 'NORMAL'),
        lotoWpRef: job.lotoWpRef || (overlay?.lotoRecord ?? job.lotoRecord)?.startCheck.permitNumber || '',
        lotoPadlockCode: job.lotoPadlockCode || '',
        lotoLockStatus:
          job.lotoLockStatus ||
          ((overlay?.lotoRecord ?? job.lotoRecord)?.startCheck.decision === 'REQUIRED'
            ? (overlay?.lotoRecord ?? job.lotoRecord)?.status === 'DEISOLATED_CLOSED'
              ? 'UNLOCKED'
              : 'LOCKED'
            : 'NONE'),
        lotoRecord: overlay?.lotoRecord ?? job.lotoRecord,
        technician: job.technician,
        note: job.note,
        scheduledDate: job.scheduledDate || '',
        scheduledTime: job.scheduledTime || '',
        warrantyDays: job.warrantyDays ?? 0,
        maContractId: job.maContractId || '',
        name: job.name,
        customerPhone: job.customerPhone || '',
        department: job.department,
        issueGroup: job.issueGroup,
        priority: job.priority || 'ปกติ',
        description: job.description,
        editReason: '',
      }
    );
  };

  const handleGpsAction = async (job: RepairTicket, type: 'checkin' | 'checkout') => {
    if (!onGpsStamp) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFeedback({ id: job.id, text: 'อุปกรณ์หรือเบราว์เซอร์นี้ไม่รองรับการดึงพิกัด GPS', isError: true });
      return;
    }
    const key = `${job.id}:${type}`;
    setGpsBusyKey(key);
    setFeedback(null);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 12000,
          maximumAge: 15000,
        });
      });
      await onGpsStamp(job.id, {
        type,
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy || 0),
      });
      setFeedback({
        id: job.id,
        text:
          type === 'checkin'
            ? 'บันทึกพิกัด GPS เช็กอินหน้างานเรียบร้อยแล้ว'
            : 'บันทึกพิกัด GPS เช็กเอาต์ออกจากหน้างานเรียบร้อยแล้ว',
      });
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'code' in err
          ? 'กรุณาอนุญาตการเข้าถึงตำแหน่ง (Location / GPS) บนมือถือหรือเบราว์เซอร์แล้วลองใหม่อีกครั้ง'
          : err instanceof Error
            ? err.message
            : 'บันทึกพิกัด GPS ไม่สำเร็จ';
      setFeedback({ id: job.id, text: msg, isError: true });
    } finally {
      setGpsBusyKey(null);
    }
  };

  const updateDraft = (
    id: string,
    job: RepairTicket,
    patch: Partial<RepairJobUpdatePayload>
  ) => {
    const current = getDraft(job);
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...current, ...patch },
    }));
  };

  const toggleEmployeeForJob = (job: RepairTicket, empName: string) => {
    const shortName = empName.trim().split(/\s+/)[0] || empName.trim();
    const current = getDraft(job).technician;
    const tokens = current
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = tokens.some(
      (t) => t.toLowerCase() === shortName.toLowerCase() || t.toLowerCase() === empName.toLowerCase()
    );
    const nextTokens = exists
      ? tokens.filter(
          (t) =>
            t.toLowerCase() !== shortName.toLowerCase() && t.toLowerCase() !== empName.toLowerCase()
        )
      : [...tokens, shortName];
    updateDraft(job.id, job, { technician: nextTokens.join(', ') });
  };

  const handleSelectWorkflowStage = (job: RepairTicket, targetStage: WorkOrderStage) => {
    const draft = getDraft(job);
    const currentStage = draft.workflowStage || getEffectiveStage(job);
    const lotoRecord = draft.lotoRecord || getEffectiveLoto(job);
    const mandatoryMatched = resolveMandatoryLotoMatchForJob(job, {
      building: draft.building,
      locationDetail: draft.locationDetail,
    });
    const check = validateWorkOrderStageTransition({
      currentStage,
      targetStage,
      subStatus: draft.subStatus,
      lotoRecord,
      mandatoryPolicyMatched: mandatoryMatched,
    });
    if (!check.allowed) {
      if (check.requiresDeisolationModal) {
        setLotoModalState({
          mode: 'deisolate',
          job,
          pendingTargetStage: targetStage,
          autoSaveOnConfirm: false,
        });
      } else if (check.requiresStartLotoModal) {
        setLotoModalState({
          mode: 'start',
          job,
          pendingTargetStage: targetStage,
          autoSaveOnConfirm: false,
        });
      }
      setFeedback({
        id: job.id,
        text: check.reason || 'กรุณาผ่านด่าน Smart LOTO ก่อนเปลี่ยนสถานะ',
        isError: true,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    updateDraft(job.id, job, {
      workflowStage: targetStage,
      status: mapStageToLegacyStatus(targetStage),
      startedAt:
        targetStage === 'IN_PROGRESS' && !draft.startedAt ? nowIso : draft.startedAt,
      closedAt:
        targetStage === 'DONE' || targetStage === 'CLOSED' ? draft.closedAt || nowIso : '',
      subStatus: targetStage === 'OPEN' || targetStage === 'IN_PROGRESS' || targetStage === 'DONE' ? '' : draft.subStatus,
    });
    setFeedback(null);
  };

  const handleConfirmSmartLotoStart = async (startCheck: SmartLotoStartCheck) => {
    if (!lotoModalState) return;
    const { job, pendingTargetStage, autoSaveOnConfirm } = lotoModalState;
    const nowIso = new Date().toISOString();
    const record: SmartLotoRecord = {
      jobId: job.id,
      assetId: job.assetId,
      assetName: job.assetName,
      startCheck,
      status: startCheck.decision === 'REQUIRED' ? 'LOCKED_IN_PROGRESS' : 'EXEMPT_APPROVED',
      updatedAt: nowIso,
      updatedBy: startCheck.assessorName || lotoActor.name,
    };

    await coreAdapter.appendSafetyMeasurementLog(
      {
        jobId: job.id,
        assetId: job.assetId || '',
        recordType: startCheck.decision === 'REQUIRED' ? 'LOTO_START' : 'LOTO_EXEMPT',
        payload: { ...startCheck },
        status: record.status,
        idempotencyKey: `loto-start:${job.id}:${startCheck.assessedAt}`,
      },
      lotoActor
    );

    const draft = getDraft(job);
    const nextStage: WorkOrderStage =
      pendingTargetStage && pendingTargetStage !== 'OPEN' ? pendingTargetStage : 'IN_PROGRESS';
    const safeNextStage: WorkOrderStage =
      startCheck.decision === 'REQUIRED' &&
      (nextStage === 'DONE' || nextStage === 'CLOSED')
        ? 'IN_PROGRESS'
        : nextStage;

    const savedOverlay = await coreAdapter.saveWorkOrderWorkflow(
      {
        jobId: job.id,
        workflowStage: safeNextStage,
        subStatus: draft.subStatus || '',
        building: draft.building || '',
        floor: draft.floor || '',
        locationDetail: draft.locationDetail || '',
        rootCause: draft.rootCause || '',
        resolutionSummary: draft.resolutionSummary || '',
        startedAt: draft.startedAt || nowIso,
        closedAt: draft.closedAt || '',
        lotoRecord: record,
      },
      lotoActor
    );
    setWorkflowOverlays((prev) => ({ ...prev, [job.id]: savedOverlay }));

    updateDraft(job.id, job, {
      workflowStage: safeNextStage,
      status: mapStageToLegacyStatus(safeNextStage),
      startedAt: draft.startedAt || nowIso,
      lotoRecord: record,
    });

    if (autoSaveOnConfirm) {
      await onUpdateJob(job.id, {
        ...draft,
        workflowStage: safeNextStage,
        status: mapStageToLegacyStatus(safeNextStage),
        startedAt: draft.startedAt || nowIso,
        lotoRecord: record,
      });
    }

    setFeedback({
      id: job.id,
      text:
        startCheck.decision === 'REQUIRED'
          ? `ผ่านด่าน Smart LOTO (เลขที่ ${startCheck.permitNumber || 'แนบรูปแล้ว'}) และปลดล็อกเริ่มงานแล้ว`
          : `บันทึกผลประเมิน "ไม่ต้องทำ LOTO" ลง Audit Log และปลดล็อกเริ่มงานแล้ว`,
    });
  };

  const handleConfirmSmartLotoDeisolation = async (
    deisolationCheck: SmartLotoDeisolationCheck
  ) => {
    if (!lotoModalState) return;
    const { job, pendingTargetStage, autoSaveOnConfirm } = lotoModalState;
    const existing = getDraft(job).lotoRecord || getEffectiveLoto(job);
    if (!existing) return;

    const nowIso = new Date().toISOString();
    const updatedRecord: SmartLotoRecord = {
      ...existing,
      deisolationCheck,
      status: 'DEISOLATED_CLOSED',
      updatedAt: nowIso,
      updatedBy: deisolationCheck.confirmedBy || lotoActor.name,
    };

    await coreAdapter.appendSafetyMeasurementLog(
      {
        jobId: job.id,
        assetId: job.assetId || '',
        recordType: 'LOTO_DEISOLATION',
        payload: { ...deisolationCheck },
        status: 'DEISOLATED_CLOSED',
        idempotencyKey: `loto-deiso:${job.id}:${deisolationCheck.confirmedAt}`,
      },
      lotoActor
    );

    const draft = getDraft(job);
    const targetStage: WorkOrderStage = pendingTargetStage || 'DONE';
    const savedOverlay = await coreAdapter.saveWorkOrderWorkflow(
      {
        jobId: job.id,
        workflowStage: targetStage,
        subStatus: draft.subStatus || '',
        building: draft.building || '',
        floor: draft.floor || '',
        locationDetail: draft.locationDetail || '',
        rootCause: draft.rootCause || '',
        resolutionSummary: draft.resolutionSummary || '',
        startedAt: draft.startedAt || job.timestamp,
        closedAt: nowIso,
        lotoRecord: updatedRecord,
      },
      lotoActor
    );
    setWorkflowOverlays((prev) => ({ ...prev, [job.id]: savedOverlay }));

    updateDraft(job.id, job, {
      workflowStage: targetStage,
      status: mapStageToLegacyStatus(targetStage),
      closedAt: nowIso,
      lotoRecord: updatedRecord,
    });

    if (autoSaveOnConfirm) {
      await onUpdateJob(job.id, {
        ...draft,
        workflowStage: targetStage,
        status: mapStageToLegacyStatus(targetStage),
        closedAt: nowIso,
        lotoRecord: updatedRecord,
      });
    }

    setFeedback({
      id: job.id,
      text: `ยืนยันถอด LOTO และจ่ายไฟกลับแล้ว — ปลดล็อกสถานะ ${STAGE_META_MAP[targetStage].labelTh} เรียบร้อย`,
    });
  };

  const handleSaveMandatoryLotoPolicy = async (equipmentTypes: string[]) => {
    const saved = await coreAdapter.saveMandatoryLotoPolicy(equipmentTypes, lotoActor);
    setMandatoryLotoPolicy(saved);
    if (lotoModalState?.job) {
      setFeedback({
        id: lotoModalState.job.id,
        text: `บันทึกนโยบายบังคับ LOTO (${(Number(saved.equipmentTypes.length) || 0).toLocaleString('th-TH')} ประเภทเครื่องจักร) เรียบร้อยแล้ว`,
      });
    }
  };

  const handleSave = async (job: RepairTicket) => {
    const draft = getDraft(job);
    const targetStage = draft.workflowStage || mapLegacyStatusToStage(draft.status);
    const currentStage = getEffectiveStage(job);
    const lotoRecord = draft.lotoRecord || getEffectiveLoto(job);
    const mandatoryMatched = resolveMandatoryLotoMatchForJob(job, {
      building: draft.building,
      locationDetail: draft.locationDetail,
    });
    const transition = validateWorkOrderStageTransition({
      currentStage,
      targetStage,
      subStatus: draft.subStatus,
      lotoRecord,
      mandatoryPolicyMatched: mandatoryMatched,
    });
    if (!transition.allowed) {
      if (transition.requiresDeisolationModal) {
        setLotoModalState({
          mode: 'deisolate',
          job,
          pendingTargetStage: targetStage,
          autoSaveOnConfirm: true,
        });
      } else if (transition.requiresStartLotoModal) {
        setLotoModalState({
          mode: 'start',
          job,
          pendingTargetStage: targetStage,
          autoSaveOnConfirm: true,
        });
      }
      setFeedback({
        id: job.id,
        text: transition.reason || 'กรุณาผ่านด่าน Smart LOTO ก่อนบันทึกสถานะนี้',
        isError: true,
      });
      return;
    }

    setSavingId(job.id);
    setFeedback(null);
    try {
      const nowIso = new Date().toISOString();
      const syncedStatus = mapStageToLegacyStatus(targetStage);
      const savedOverlay = await coreAdapter.saveWorkOrderWorkflow(
        {
          jobId: job.id,
          workflowStage: targetStage,
          subStatus: draft.subStatus || '',
          building: draft.building || '',
          floor: draft.floor || '',
          locationDetail: draft.locationDetail || '',
          rootCause: draft.rootCause || '',
          resolutionSummary: draft.resolutionSummary || '',
          startedAt:
            draft.startedAt || (targetStage === 'IN_PROGRESS' ? nowIso : ''),
          closedAt:
            targetStage === 'DONE' || targetStage === 'CLOSED'
              ? draft.closedAt || nowIso
              : '',
          lotoRecord,
        },
        lotoActor
      );
      setWorkflowOverlays((prev) => ({ ...prev, [job.id]: savedOverlay }));

      const structuredSummaryParts = [
        draft.rootCause?.trim() ? `สาเหตุ: ${draft.rootCause.trim()}` : '',
        draft.resolutionSummary?.trim() ? `วิธีแก้: ${draft.resolutionSummary.trim()}` : '',
      ].filter(Boolean);
      const mergedNote =
        draft.note?.trim() || structuredSummaryParts.join(' | ');

      const payload: RepairJobUpdatePayload = isAdmin
        ? {
            ...draft,
            status: syncedStatus,
            workflowStage: targetStage,
            note: mergedNote,
            lotoRecord,
          }
        : {
            status: syncedStatus,
            workflowStage: targetStage,
            subStatus: draft.subStatus,
            building: draft.building,
            floor: draft.floor,
            locationDetail: draft.locationDetail,
            rootCause: draft.rootCause,
            resolutionSummary: draft.resolutionSummary,
            startedAt: savedOverlay.startedAt,
            closedAt: savedOverlay.closedAt,
            lotoRecord,
            technician: draft.technician,
            note: mergedNote,
            scheduledDate: draft.scheduledDate,
            scheduledTime: draft.scheduledTime,
            warrantyDays: draft.warrantyDays,
            maContractId: draft.maContractId,
          };
      await onUpdateJob(job.id, payload);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[job.id];
        return next;
      });
      if (adminEditOpenId === job.id) {
        setAdminEditOpenId(null);
      }
      setFeedback({
        id: job.id,
        text: `บันทึกสถานะ "${STAGE_META_MAP[targetStage].labelTh} (${targetStage})" ผ่าน CoreDataAdapter เรียบร้อยแล้ว`,
      });
    } catch (err) {
      setFeedback({
        id: job.id,
        text: err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ',
        isError: true,
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !onDeleteJob || !isAdmin) return;
    setDeleting(true);
    try {
      await onDeleteJob(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setFeedback({
        id: deleteTarget.id,
        text: err instanceof Error ? err.message : 'ลบใบแจ้งซ่อมไม่สำเร็จ',
        isError: true,
      });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const getJobAccess = (job: RepairTicket) => {
    const myUid = currentUserId.trim().toLowerCase();
    const myEmpId = currentEmployeeId.trim().toLowerCase();
    const myName = currentUserName.trim().toLowerCase();

    const ownerUid = (job.claimedByUserId || '').trim().toLowerCase();
    const ownerEmpId = (job.claimedByEmployeeId || '').trim().toLowerCase();
    const techName = (job.technician || '').trim().toLowerCase();

    const isClaimed = Boolean(ownerUid || ownerEmpId || techName);
    const isOwner = Boolean(
      isClaimed &&
        ((ownerUid && myUid && ownerUid === myUid) ||
          (ownerEmpId && myEmpId && ownerEmpId === myEmpId) ||
          (!ownerUid &&
            !ownerEmpId &&
            techName &&
            myName &&
            (techName === myName ||
              techName
                .split(',')
                .map((s) => s.trim())
                .includes(myName))))
    );
    const isBackup = (job.backupMembers || []).some(
      (m) =>
        (m.userId && myUid && m.userId.trim().toLowerCase() === myUid) ||
        (m.employeeId && myEmpId && m.employeeId.trim().toLowerCase() === myEmpId) ||
        (m.name && myName && m.name.trim().toLowerCase() === myName)
    );

    const isDeptHeadInScope =
      currentUserRole === 'Dept Head' &&
      (!currentUserDepartment.trim() ||
        !job.department.trim() ||
        job.department.trim().toLowerCase() === currentUserDepartment.trim().toLowerCase());
    const hasOverride = Boolean(isAdmin || isDeptHeadInScope || (canOverrideJobLock && currentUserRole !== 'Dept Head'));
    const canEditJob = hasOverride || !isClaimed || isOwner || isBackup;
    const canManageBackup = hasOverride || isOwner;
    const canReassignTech = hasOverride || !isClaimed;
    const hasOpenBackup =
      job.backupRequest?.status === 'OPEN' && job.status !== 'ดำเนินการเสร็จสิ้น';
    const canJoinOpenBackup = Boolean(onJoinBackup) && hasOpenBackup && !isOwner && !isBackup;
    const canSelfClaim =
      effectiveCanClaimJobs &&
      Boolean(onClaimJob) &&
      job.status !== 'ดำเนินการเสร็จสิ้น' &&
      (!isClaimed || (hasOverride && !isOwner));

    return {
      isClaimed,
      isOwner,
      isBackup,
      hasOverride,
      canEditJob,
      canManageBackup,
      canReassignTech,
      hasOpenBackup,
      canJoinOpenBackup,
      canSelfClaim,
    };
  };

  const handleRequestBackupSubmit = async (job: RepairTicket) => {
    if (!onRequestBackup) return;
    const cleanReason = backupReason.trim();
    if (cleanReason.length < 2) {
      setFeedback({
        id: job.id,
        text: 'กรุณาระบุเหตุผลหรือรายละเอียดที่ต้องการกำลังเสริมก่อนส่งคำขอ',
        isError: true,
      });
      return;
    }
    setBackupBusy(true);
    setFeedback(null);
    try {
      await onRequestBackup(job.id, {
        reason: cleanReason,
        targetEmployeeId: backupTargetEmpId || undefined,
      });
      setBackupReason('');
      setBackupTargetEmpId('');
      setFeedback({
        id: job.id,
        text: backupTargetEmpId
          ? 'เพิ่มกำลังเสริมและส่งแจ้งเตือนในแอปเรียบร้อยแล้ว'
          : 'ส่งประกาศเรียกกำลังเสริมด่วนบนหน้าจอมือถือแล้ว ช่างคนอื่นสามารถกดเข้าร่วมช่วยงานได้ทันที',
      });
    } catch (err) {
      setFeedback({
        id: job.id,
        text: err instanceof Error ? err.message : 'ไม่สามารถส่งคำขอเรียกกำลังเสริมได้',
        isError: true,
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleJoinBackupClick = async (job: RepairTicket) => {
    if (!onJoinBackup) return;
    setBackupBusy(true);
    setFeedback(null);
    try {
      await onJoinBackup(job.id);
      setFeedback({
        id: job.id,
        text: 'เข้าร่วมเป็นกำลังเสริมเรียบร้อยแล้ว คุณได้รับสิทธิ์ร่วมแก้ไขใบงานนี้ทันที',
      });
    } catch (err) {
      setFeedback({
        id: job.id,
        text: err instanceof Error ? err.message : 'ไม่สามารถเข้าร่วมเป็นกำลังเสริมได้',
        isError: true,
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleCloseBackupClick = async (job: RepairTicket, removeMemberKey?: string) => {
    if (!onCloseBackup) return;
    setBackupBusy(true);
    setFeedback(null);
    try {
      await onCloseBackup(job.id, removeMemberKey);
      setFeedback({
        id: job.id,
        text: removeMemberKey
          ? 'ถอนสิทธิ์กำลังเสริมออกจากใบงานนี้เรียบร้อยแล้ว'
          : 'ปิดประกาศเรียกกำลังเสริมเรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        id: job.id,
        text: err instanceof Error ? err.message : 'ไม่สามารถจัดการสถานะกำลังเสริมได้',
        isError: true,
      });
    } finally {
      setBackupBusy(false);
    }
  };

  const handleConfirmRelease = async () => {
    if (!releaseTarget || !onReleaseJob) return;
    setReleasing(true);
    setFeedback(null);
    try {
      await onReleaseJob(releaseTarget.id);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[releaseTarget.id];
        return next;
      });
      setFeedback({
        id: releaseTarget.id,
        text: 'ปลดล็อกสิทธิ์เจ้าของงานเรียบร้อยแล้ว ช่างสามารถกดรับงานนี้ใหม่ได้',
      });
      setReleaseTarget(null);
    } catch (err) {
      setFeedback({
        id: releaseTarget.id,
        text: err instanceof Error ? err.message : 'ไม่สามารถปลดล็อกคืนงานได้',
        isError: true,
      });
      setReleaseTarget(null);
    } finally {
      setReleasing(false);
    }
  };

  const statusMeta = (status: RepairStatus) => {
    if (status === 'ดำเนินการเสร็จสิ้น') {
      return {
        label: 'เสร็จสิ้น',
        colorClass: 'text-emerald-700',
        Icon: CheckCircle2,
      };
    }
    if (status === 'กำลังดำเนินการ') {
      return {
        label: 'กำลังดำเนินการ',
        colorClass: 'text-amber-700',
        Icon: Clock,
      };
    }
    return {
      label: 'รอดำเนินการ',
      colorClass: 'text-red-700',
      Icon: AlertCircle,
    };
  };

  const renderDetailPanel = (job: RepairTicket) => {
    const draft = getDraft(job);
    const isSaving = savingId === job.id;
    const jobFeedback = feedback?.id === job.id ? feedback : null;
    const isAdminPanelOpen = isAdmin && adminEditOpenId === job.id;
    const meta = statusMeta(job.status);
    const StatusIcon = meta.Icon;
    const mergedRawPhotos = Array.from(
      new Set([
        ...(job.imageUrls || []),
        ...(job.beforePhotoUrls || []),
        ...(job.afterPhotoUrls || []),
      ])
    );
    const safeImages = mergedRawPhotos
      .map((url) => extractDriveImagePreviewUrl(url))
      .filter((img) => img.isSafeUrl);
    const access = getJobAccess(job);
    const {
      isClaimed,
      isOwner,
      isBackup,
      hasOverride,
      canEditJob,
      canManageBackup,
      canReassignTech,
      hasOpenBackup,
      canJoinOpenBackup,
      canSelfClaim,
    } = access;
    const ownerIdTag = job.claimedByEmployeeId || job.claimedByUserId || '';
    const backupMembers = job.backupMembers || [];

    return (
      <article className="bg-white p-5 sm:p-6">
        {/* Title & Status */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-bold leading-snug text-slate-900">
              {job.description || job.issueGroup}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {job.issueGroup}
              {job.priority && job.priority !== 'ปกติ' ? (
                <span
                  className={
                    job.priority === 'ด่วนมาก'
                      ? ' font-bold text-red-700'
                      : ' font-bold text-amber-700'
                  }
                >
                  {` · ${job.priority}`}
                </span>
              ) : null}
            </p>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-bold ${meta.colorClass} whitespace-nowrap`}
          >
            <StatusIcon className="h-4 w-4" />
            {meta.label}
          </span>
        </div>

        {/* Live SLA Countdown & AI Triage Quick Strip */}
        {(() => {
          const modalSla = computeRepairSlaStatus(job, contracts, slaTickNow);
          const triage = triageByJobId[job.id];
          const triageErr = triageErrorByJobId[job.id];
          const slaCls =
            modalSla.state === 'BREACHED'
              ? 'border-rose-300 bg-rose-50 text-rose-700'
              : modalSla.state === 'WARNING'
                ? 'border-amber-300 bg-amber-50 text-amber-800'
                : modalSla.state === 'COMPLETED'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-blue-200 bg-[#F4F7FB] text-[#0B3D91]';
          return (
            <div className="mt-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold tabular-nums ${slaCls}`}>
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>SLA ({modalSla.slaHours} ชม.): {modalSla.label}</span>
                </div>
                {onAiTriageTicket && (
                  <button
                    type="button"
                    disabled={triageBusyId === job.id}
                    onClick={() => void handleRunAiTriage(job)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3D91] hover:bg-[#1565C0] px-3 py-1.5 text-xs font-semibold text-white transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {triageBusyId === job.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {triageBusyId === job.id ? 'AI กำลังสรุปอาการ...' : 'AI สรุปอาการ & แนวทางซ่อม'}
                  </button>
                )}
              </div>

              {triageErr && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  {triageErr}
                </div>
              )}

              {triage && (
                <div className="rounded-2xl border border-[#1565C0]/25 bg-[#F4F7FB]/80 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#0B3D91] inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" />
                      {triage.headline}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-600">
                      ความเร่งด่วนแนะนำ: {triage.suggestedPriority} · {triage.estimatedDuration}
                    </span>
                  </div>
                  {triage.probableCauses.length > 0 && (
                    <div className="text-slate-700">
                      <span className="font-semibold text-slate-900">สาเหตุที่เป็นไปได้:</span>{' '}
                      {triage.probableCauses.join(' · ')}
                    </div>
                  )}
                  <div>
                    <div className="font-semibold text-slate-900 mb-1">แนวทางตรวจสอบ/แก้ไขเบื้องต้น:</div>
                    <ol className="list-decimal pl-4 space-y-0.5 text-slate-700">
                      {triage.troubleshootingSteps.map((st, idx) => (
                        <li key={idx}>{st}</li>
                      ))}
                    </ol>
                  </div>
                  {triage.recommendedParts.length > 0 && (
                    <div className="text-slate-700">
                      <span className="font-semibold text-slate-900">อะไหล่ที่น่าจะต้องเตรียม:</span>{' '}
                      {triage.recommendedParts.join(', ')}
                    </div>
                  )}
                  {triage.safetyNote && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-amber-900 font-medium">
                      ข้อควรระวังความปลอดภัย: {triage.safetyNote}
                    </div>
                  )}
                </div>
              )}

              {/* Add-on Apps Bridge (Feature-flagged by packageTier: starter / pro / enterprise) */}
              {addonFlags.anyEnabled && (() => {
                const activeTenantId =
                  typeof window !== 'undefined'
                    ? (
                        window.localStorage.getItem('techflow_tenant_id') ||
                        window.localStorage.getItem('staff_tenant_id') ||
                        'default-tenant'
                      ).trim()
                    : 'default-tenant';
                const engHelperUrl = addonFlags.enghelper
                  ? buildAddonDeepLink('enghelper', {
                      jobId: job.id,
                      assetId: job.assetId || undefined,
                      assetName: job.assetName || job.department,
                      tenantId: activeTenantId,
                      category: job.issueGroup,
                      industryType: job.industryType,
                      templateId: job.templateId,
                    })
                  : null;
                const obd2Url = addonFlags.obd2
                  ? buildAddonDeepLink('obd2', {
                      jobId: job.id,
                      assetId: job.assetId || undefined,
                      assetName: job.assetName || job.department,
                      tenantId: activeTenantId,
                      category: job.issueGroup,
                      industryType: job.industryType,
                      templateId: job.templateId,
                    })
                  : null;
                const pendingAddon = addonPreviewByJobId[job.id];
                const isPasteOpen = addonPasteOpenId === job.id;

                return (
                  <div
                    data-testid="addon-bridge-bar"
                    className="space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {engHelperUrl && (
                        <a
                          href={engHelperUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="addon-btn-enghelper"
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#0B3D91] transition hover:bg-blue-50 whitespace-nowrap"
                        >
                          <Wrench className="h-3.5 w-3.5 shrink-0" />
                          <span>เปิดวิเคราะห์หน้างาน</span>
                          <ExternalLink className="h-3 w-3 opacity-70" />
                        </a>
                      )}
                      {obd2Url && (
                        <a
                          href={obd2Url}
                          target="_blank"
                          rel="noopener noreferrer"
                          data-testid="addon-btn-obd2"
                          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-bold text-[#1565C0] transition hover:bg-sky-50 whitespace-nowrap"
                        >
                          <Gauge className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {job.industryType === 'auto_fleet'
                              ? 'เปิด OBD2 สำหรับสายยานยนต์'
                              : 'เปิดเช็ก OBD2'}
                          </span>
                          <ExternalLink className="h-3 w-3 opacity-70" />
                        </a>
                      )}
                      {canEditJob && (
                        <button
                          type="button"
                          data-testid="addon-btn-paste-json"
                          onClick={() => {
                            setAddonJsonError(null);
                            setAddonPasteOpenId((prev) => (prev === job.id ? null : job.id));
                          }}
                          className="ml-auto inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap cursor-pointer"
                        >
                          {isPasteOpen ? 'ซ่อนช่องวางผล' : 'แนบผล (JSON)'}
                        </button>
                      )}
                    </div>

                    {isPasteOpen && canEditJob && (
                      <div className="space-y-2 border-t border-slate-200/80 pt-2">
                        <textarea
                          rows={3}
                          value={addonJsonInput}
                          onChange={(e) => setAddonJsonInput(e.target.value)}
                          placeholder='วาง JSON ผลลัพธ์จากแอปเสริม เช่น {"sourceApp":"obd2","summary":"พบโค้ดไฟเครื่อง","dtcCodes":["P0300"],"recommendedParts":["หัวเทียน"]}'
                          className="w-full rounded-xl border border-slate-300 bg-white p-2.5 font-mono text-[11px] text-slate-900 focus:border-[#1565C0] focus:outline-none"
                        />
                        {addonJsonError && (
                          <p role="alert" className="text-[11px] font-semibold text-red-700">
                            {addonJsonError}
                          </p>
                        )}
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setAddonPasteOpenId(null);
                              setAddonJsonError(null);
                            }}
                            className="min-h-[34px] rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            onClick={() => handleParseAddonJson(job)}
                            className="min-h-[34px] rounded-xl bg-[#0B3D91] px-3 text-[11px] font-bold text-white hover:bg-[#1565C0] cursor-pointer"
                          >
                            ตรวจสอบผลลัพธ์
                          </button>
                        </div>
                      </div>
                    )}

                    {pendingAddon && (
                      <div
                        data-testid="addon-result-preview"
                        className="space-y-1.5 rounded-xl border border-blue-200 bg-white p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#0B3D91]">
                            ผลลัพธ์จากแอป{getAddonAppLabel(pendingAddon.sourceApp)}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                            {pendingAddon.timestamp}
                          </span>
                        </div>
                        <p className="text-slate-800">{pendingAddon.summary}</p>
                        {pendingAddon.dtcCodes && pendingAddon.dtcCodes.length > 0 && (
                          <p className="text-[11px] text-slate-700">
                            <span className="font-semibold text-slate-900">รหัส DTC:</span>{' '}
                            <span className="font-mono font-bold text-rose-700">
                              {pendingAddon.dtcCodes.join(', ')}
                            </span>
                          </p>
                        )}
                        {pendingAddon.recommendedParts && pendingAddon.recommendedParts.length > 0 && (
                          <p className="text-[11px] text-slate-700">
                            <span className="font-semibold text-slate-900">อะไหล่แนะนำ:</span>{' '}
                            {pendingAddon.recommendedParts.join(', ')}
                          </p>
                        )}
                        {pendingAddon.reportUrl && (
                          <a
                            href={pendingAddon.reportUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1565C0] hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" />
                            เปิดรายงานผลฉบับเต็ม
                          </a>
                        )}
                        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setAddonPreviewByJobId((prev) => {
                                const next = { ...prev };
                                delete next[job.id];
                                return next;
                              })
                            }
                            className="min-h-[34px] rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            ปิด
                          </button>
                          {canEditJob && (
                            <button
                              type="button"
                              disabled={addonAttachingId === job.id}
                              onClick={() => void handleAttachAddonDiagnostic(job, pendingAddon)}
                              className="min-h-[34px] rounded-xl bg-[#0B3D91] px-3.5 text-[11px] font-bold text-white hover:bg-[#1565C0] disabled:opacity-60 cursor-pointer"
                            >
                              {addonAttachingId === job.id
                                ? 'กำลังแนบผล...'
                                : 'ยืนยันแนบผลเข้าใบงาน'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          );
        })()}

        {/* 1-Tap Staff Self-Claim Banner */}
        {canSelfClaim && (
          <div className="mt-4 flex flex-col gap-2.5 rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs">
              <div className="font-bold text-[#0B3D91]">
                {!isClaimed
                  ? 'งานนี้ยังไม่มีช่างรับผิดชอบ — กดรับงานเพื่อผูกกับไอดีของคุณได้ทันที'
                  : `ปัจจุบันผูกสิทธิ์กับ "${job.technician || ownerIdTag}" — กดเพื่อรับงานนี้แทน`}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-600">
                ระบบจะผูกใบงานกับรหัสของคุณ ({currentUserName || 'ผู้ใช้งาน'}
                {currentEmployeeId ? ` · ${currentEmployeeId}` : ''}) ล็อกไม่ให้ช่างคนอื่นแก้ไข และแจ้งเตือนในแอปอัตโนมัติ
              </div>
            </div>
            <button
              type="button"
              disabled={claimingId === job.id}
              onClick={() => void handleSelfClaim(job)}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0B3D91] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#1565C0] disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <UserCheck className="h-4 w-4" />
              {claimingId === job.id ? 'กำลังรับงาน...' : 'รับงานนี้เอง'}
            </button>
          </div>
        )}

        {/* Ownership Lock Status Banner */}
        {isClaimed && (
          <div className="mt-3 space-y-2">
            {isOwner ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-900">
                <div className="flex items-center gap-2 font-bold">
                  <Lock className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span>
                    ล็อกสิทธิ์เจ้าของงานผูกกับไอดีของคุณแล้ว ({job.technician}
                    {ownerIdTag ? ` · ${ownerIdTag}` : ''})
                  </span>
                </div>
                {job.claimedAt && (
                  <span className="font-mono text-[11px] text-emerald-700 tabular-nums">
                    รับงานเมื่อ {job.claimedAt}
                  </span>
                )}
              </div>
            ) : isBackup ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50/80 px-3.5 py-2.5 text-xs text-[#0B3D91]">
                <div className="flex items-center gap-2 font-bold">
                  <Users className="h-4 w-4 shrink-0" />
                  <span>
                    คุณได้รับสิทธิ์เป็นกำลังเสริมในใบงานนี้ (เจ้าของงาน: {job.technician || ownerIdTag})
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-blue-700">ร่วมแก้ไขงานได้</span>
              </div>
            ) : !canEditJob ? (
              <div className="rounded-2xl border border-amber-300 bg-amber-50/90 px-3.5 py-3 text-xs text-amber-950">
                <div className="flex items-center gap-2 font-bold text-amber-900">
                  <Lock className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    ใบงานนี้ผูกสิทธิ์กับช่าง &ldquo;{job.technician || ownerIdTag}&rdquo;
                    {ownerIdTag ? ` (${ownerIdTag})` : ''} แล้ว — โหมดดูอย่างเดียว
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-amber-800">
                  ช่างคนอื่นไม่สามารถแก้ไขสถานะ อัปโหลดรูป เบิกอะไหล่ หรือเช็กอิน GPS ได้
                  ยกเว้นช่างเจ้าของงาน ผู้ดูแลระบบ (Admin) หัวหน้าช่าง หรือช่างที่เข้าร่วมเป็นกำลังเสริม
                </p>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-800">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#0B3D91]" />
                  <span>
                    ผูกสิทธิ์กับ{' '}
                    <span className="font-bold text-slate-900">
                      {job.technician || ownerIdTag}
                    </span>
                    {ownerIdTag ? (
                      <span className="ml-1 font-mono text-[11px] text-slate-500">
                        ({ownerIdTag})
                      </span>
                    ) : null}{' '}
                    · คุณมีสิทธิ์เข้าถึงระดับผู้ดูแล / หัวหน้าช่าง
                  </span>
                </div>
                {onReleaseJob && job.status !== 'ดำเนินการเสร็จสิ้น' && (
                  <button
                    type="button"
                    disabled={releasing}
                    onClick={() => setReleaseTarget(job)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-[11px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    ปลดล็อกคืนงาน
                  </button>
                )}
              </div>
            )}

            {/* Admin/Supervisor release button when owner themselves or any override view */}
            {hasOverride && isOwner && onReleaseJob && job.status !== 'ดำเนินการเสร็จสิ้น' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={releasing}
                  onClick={() => setReleaseTarget(job)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  ปลดล็อกคืนงานให้ช่างคนอื่นรับต่อ
                </button>
              </div>
            )}
          </div>
        )}

        {/* Urgent Open Backup Call Banner (Any logged-in technician can tap to join as backup!) */}
        {canJoinOpenBackup && job.backupRequest && (
          <div className="mt-3 flex flex-col gap-2.5 rounded-2xl border border-rose-300 bg-rose-50/90 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-rose-950">
              <div className="flex items-center gap-1.5 font-bold text-rose-800">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                ช่างกำลังเรียกกำลังเสริมด่วน!
              </div>
              <p className="mt-1 font-semibold text-slate-900">
                &ldquo;{job.backupRequest.reason}&rdquo;
              </p>
              <p className="mt-0.5 text-[11px] text-rose-700">
                ผู้ร้องขอ: {job.backupRequest.requestedByName} · {job.backupRequest.requestedAt}
              </p>
            </div>
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => void handleJoinBackupClick(job)}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              {backupBusy ? 'กำลังเข้าร่วม...' : 'เข้าร่วมเป็นกำลังเสริม'}
            </button>
          </div>
        )}

        {/* Cover Photo Strip (Order Details style) */}
        {safeImages.length > 0 && (
          <div className="mt-4 space-y-2">
            <button
              type="button"
              onClick={() =>
                setPreviewTarget({
                  imageUrl: safeImages[0].previewUrl,
                  openUrl: safeImages[0].openUrl || undefined,
                  caption: `หลักฐานงาน ${job.id} (1/${safeImages.length})`,
                })
              }
              className="group relative block w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100"
            >
              <img
                src={safeImages[0].previewUrl}
                alt={`ภาพหน้างาน ${job.id}`}
                referrerPolicy="no-referrer"
                className="h-48 w-full object-cover transition-transform duration-200 group-hover:scale-[1.01] sm:h-56"
              />
              {safeImages[0].openUrl && (
                <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-xl bg-slate-900/75 px-2.5 py-1 text-[11px] font-semibold text-white">
                  <ExternalLink className="h-3 w-3" />
                  ดูภาพเต็ม
                </span>
              )}
            </button>

            {safeImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {safeImages.slice(1).map((imgMeta, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() =>
                      setPreviewTarget({
                        imageUrl: imgMeta.previewUrl,
                        openUrl: imgMeta.openUrl || undefined,
                        caption: `หลักฐานงาน ${job.id} (${idx + 2}/${safeImages.length})`,
                      })
                    }
                    className="shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                  >
                    <img
                      src={imgMeta.previewUrl}
                      alt={`หลักฐานงาน ${job.id} ภาพที่ ${idx + 2}`}
                      referrerPolicy="no-referrer"
                      className="h-14 w-20 object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Clean Key-Value Spec Rows (Order ID / Time / Status / Assign To) */}
        <dl className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-slate-50/50 px-4 text-xs">
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="font-medium text-slate-500">รหัสใบงาน (Order ID)</dt>
            <dd className="font-mono font-bold text-slate-900 tabular-nums">{job.id}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="font-medium text-slate-500">เวลาแจ้งซ่อม</dt>
            <dd className="font-mono font-semibold text-slate-800 tabular-nums">
              {job.timestamp}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="font-medium text-slate-500">สถานที่ / แผนก</dt>
            <dd className="truncate font-semibold text-slate-900">
              {cleanSiteLabel(job.department)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="font-medium text-slate-500">ผู้แจ้ง</dt>
            <dd className="font-semibold text-slate-900">
              {job.name}
              {job.customerPhone ? ` · ${job.customerPhone}` : ''}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="font-medium text-slate-500">ช่างผู้รับผิดชอบ (เจ้าของงาน)</dt>
            <dd className="text-right font-semibold text-[#0B3D91]">
              {job.technician || 'ยังไม่ได้มอบหมาย'}
              {ownerIdTag && (
                <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                  ({ownerIdTag})
                </span>
              )}
            </dd>
          </div>
          {backupMembers.length > 0 && (
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="font-medium text-slate-500">ทีมกำลังเสริม ({backupMembers.length})</dt>
              <dd className="text-right font-semibold text-blue-700">
                {backupMembers.map((m) => m.name).join(', ')}
              </dd>
            </div>
          )}
          {job.assetName && (
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="font-medium text-slate-500">เครื่องจักร / จุดติดตั้ง (QR)</dt>
              <dd className="inline-flex items-center gap-1 font-semibold text-[#1565C0]">
                <Cpu className="h-3.5 w-3.5" />
                {job.assetName}
                {job.assetId ? ` (${job.assetId})` : ''}
              </dd>
            </div>
          )}
          {job.scheduledDate && (
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="font-medium text-slate-500">นัดหมายเข้าดำเนินการ</dt>
              <dd className="font-mono font-semibold text-amber-800 tabular-nums">
                {job.scheduledDate}
                {job.scheduledTime ? ` เวลา ${job.scheduledTime} น.` : ''}
              </dd>
            </div>
          )}
          {typeof job.customerRating === 'number' && job.customerRating >= 1 && (
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="font-medium text-slate-500">คะแนนความพึงพอใจลูกค้า</dt>
              <dd className="text-right">
                <span className="inline-flex items-center gap-1 font-bold text-amber-600 tabular-nums">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  {job.customerRating}/5 ดาว
                </span>
                {job.customerFeedback && (
                  <div className="text-[11px] text-slate-600 mt-0.5">&ldquo;{job.customerFeedback}&rdquo;</div>
                )}
              </dd>
            </div>
          )}
        </dl>

        {/* Call for Backup / Reinforcement Team Management Panel */}
        {((canEditJob && onRequestBackup && job.status !== 'ดำเนินการเสร็จสิ้น') ||
          backupMembers.length > 0 ||
          Boolean(job.backupRequest)) && (
          <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <Users className="h-4 w-4 text-rose-600" />
                เรียกกำลังเสริม / ทีมช่วยหน้างาน
              </div>
              <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                กำลังเสริมปัจจุบัน {backupMembers.length} คน
              </span>
            </div>

            {hasOpenBackup && job.backupRequest && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                <div className="min-w-0">
                  <span className="font-bold text-rose-700">กำลังประกาศขอกำลังเสริม: </span>
                  <span className="font-semibold">{job.backupRequest.reason}</span>
                  <div className="text-[11px] text-rose-700/80">
                    โดย {job.backupRequest.requestedByName} · {job.backupRequest.requestedAt}
                  </div>
                </div>
                {canManageBackup && onCloseBackup && (
                  <button
                    type="button"
                    disabled={backupBusy}
                    onClick={() => void handleCloseBackupClick(job)}
                    className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    ปิดประกาศ
                  </button>
                )}
              </div>
            )}

            {backupMembers.length > 0 && (
              <div className="space-y-1.5">
                {backupMembers.map((member, idx) => {
                  const memberKey = member.employeeId || member.userId || member.name;
                  return (
                    <div
                      key={`${memberKey}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900">{member.name}</span>
                        {(member.employeeId || member.userId) && (
                          <span className="ml-1.5 font-mono text-[11px] text-slate-500">
                            ({member.employeeId || member.userId})
                          </span>
                        )}
                        <div className="text-[11px] text-slate-500">
                          เข้าร่วมเมื่อ {member.addedAt}
                          {member.reason ? ` · ${member.reason}` : ''}
                        </div>
                      </div>
                      {canManageBackup && onCloseBackup && job.status !== 'ดำเนินการเสร็จสิ้น' && (
                        <button
                          type="button"
                          disabled={backupBusy}
                          onClick={() => void handleCloseBackupClick(job, memberKey)}
                          className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 text-[11px] font-semibold text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                          ถอนสิทธิ์
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {canEditJob && onRequestBackup && job.status !== 'ดำเนินการเสร็จสิ้น' && (
              <div className="space-y-2 pt-1">
                <input
                  type="text"
                  value={backupReason}
                  onChange={(e) => setBackupReason(e.target.value)}
                  placeholder="ระบุเหตุผลเรียกกำลังเสริม เช่น งานบนที่สูงต้องใช้ 2 คน / ต้องการช่างไฟช่วยเช็กตู้เมน..."
                  className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <select
                    value={backupTargetEmpId}
                    onChange={(e) => setBackupTargetEmpId(e.target.value)}
                    aria-label="เลือกช่างกำลังเสริม"
                    className="sm:col-span-7 min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                  >
                    <option value="">ประกาศเรียกกำลังเสริมทุกคน (แจ้งเตือนด่วนบนมือถือ)</option>
                    {employees
                      .filter(
                        (emp) =>
                          emp.status !== 'ลางาน / พัก' &&
                          emp.id !== job.claimedByEmployeeId &&
                          (!emp.userId || emp.userId !== job.claimedByUserId)
                      )
                      .map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          ระบุตัว: {emp.name} ({emp.id} · {formatEmployeeRoles(emp)})
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    disabled={backupBusy || backupReason.trim().length < 2}
                    onClick={() => void handleRequestBackupSubmit(job)}
                    className="sm:col-span-5 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    {backupBusy ? 'กำลังส่งคำขอ...' : 'เรียกกำลังเสริม'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Item 2: One-Click Parts Usage Inside Job Detail */}
        {onWithdrawPartForJob && (
          <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Package className="h-4 w-4 text-[#0B3D91]" />
                เบิกอะไหล่ผูกตรงเข้าใบงาน ({job.id})
              </div>
              <span className="text-[11px] text-slate-500 tabular-nums">
                เบิกแล้ว{' '}
                {
                  transactions.filter(
                    (t) =>
                      t.type === 'OUT' &&
                      (t.status || 'ACTIVE') !== 'VOID' &&
                      t.ref.trim().toUpperCase() === job.id.toUpperCase()
                  ).length
                }{' '}
                รายการ
              </span>
            </div>

            {/* Parts already used on this job */}
            {(() => {
              const jobParts = transactions.filter(
                (t) =>
                  t.type === 'OUT' &&
                  (t.status || 'ACTIVE') !== 'VOID' &&
                  t.ref.trim().toUpperCase() === job.id.toUpperCase()
              );
              return jobParts.length > 0 ? (
                <div className="space-y-1.5">
                  {jobParts.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-[#0B3D91]">{tx.sku}</span>{' '}
                        <span className="font-semibold text-slate-800">{tx.productName}</span>
                        <span className="text-[11px] text-slate-400 ml-1.5">โดย {tx.user}</span>
                      </div>
                      <span className="shrink-0 font-mono font-bold text-rose-700 tabular-nums">
                        -{tx.qty} {tx.unit || 'ชิ้น'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null;
            })()}

            {/* Quick 1-click withdraw form (only when authorized to edit job) */}
            {!canEditJob ? (
              <p className="text-[11px] text-amber-700">
                เฉพาะช่างเจ้าของงาน กำลังเสริม หรือผู้ที่มีสิทธิ์เท่านั้นที่เบิกอะไหล่เข้าใบงานนี้ได้
              </p>
            ) : products.filter((p) => p.qty > 0).length === 0 ? (
              <p className="text-[11px] text-slate-500">ยังไม่มีอะไหล่คงเหลือในคลังสำหรับเบิกใช้</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <select
                  value={partSku}
                  onChange={(e) => setPartSku(e.target.value)}
                  className="sm:col-span-6 min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs text-slate-900"
                >
                  <option value="">-- เลือกอะไหล่ในคลัง --</option>
                  {products
                    .filter((p) => p.qty > 0)
                    .map((p) => (
                      <option key={p.sku} value={p.sku}>
                        {p.sku} · {p.name} (เหลือ {p.qty} {p.unit || 'ชิ้น'})
                      </option>
                    ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={partQty}
                  onChange={(e) => setPartQty(Math.max(1, Number(e.target.value) || 1))}
                  aria-label="จำนวนอะไหล่ที่เบิก"
                  className="sm:col-span-2 min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-mono tabular-nums text-slate-900"
                />
                <div className="sm:col-span-4 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={!partSku || withdrawingPart}
                    onClick={() => void handleWithdrawPart(job)}
                    className="flex-1 min-h-[38px] rounded-xl bg-[#0B3D91] px-3 text-xs font-bold text-white hover:bg-[#1565C0] disabled:opacity-50 cursor-pointer"
                  >
                    {withdrawingPart ? 'กำลังบันทึก...' : 'เบิกอะไหล่'}
                  </button>
                  {onReturnPartForJob && (
                    <button
                      type="button"
                      disabled={!partSku || withdrawingPart}
                      onClick={() => void handleReturnPart(job)}
                      className="min-h-[38px] rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                    >
                      คืนคลัง
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Phase 3: Export Closed Work Order PDF Report */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50/50 px-4 py-3">
          <div className="text-xs text-slate-700">
            <strong className="text-[#0B3D91]">รายงานปิดใบงาน (PDF Export)</strong>
            <span className="ml-1.5 text-[11px] text-slate-500">
              รวมข้อมูลใบงาน, Smart LOTO, ค่าตรวจวัดก่อน/หลังซ่อม, อะไหล่ที่ใช้ และลายเซ็น
            </span>
          </div>
          <button
            type="button"
            data-testid={`export-pdf-btn-${job.id}`}
            disabled={exportingPdfJobId === job.id}
            onClick={() => void handleExportJobPdf(job)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-4 text-xs font-extrabold text-white shadow-xs hover:bg-[#1565C0] disabled:opacity-60 cursor-pointer"
          >
            <FileCheck2 className="h-4 w-4" />
            <span>
              {exportingPdfJobId === job.id ? 'กำลังสร้างรายงาน PDF...' : 'Export PDF รายงานปิดงาน'}
            </span>
          </button>
        </div>

        {/* Phase 1: Before/After Photos & Customer Signature Block (Google Drive) */}
        {(onUploadMedia || onSaveSignature) && (
          <div className="mt-4 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900">
                รูปถ่ายก่อน/หลังซ่อม &amp; ลายเซ็นลูกค้าตรวจรับงาน
              </div>
              {canEditJob ? (
                <div className="flex flex-wrap items-center gap-2">
                  {onUploadMedia && (
                    <>
                      <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-[11px] font-bold text-slate-700 hover:bg-slate-100">
                        <Camera className="h-3.5 w-3.5 text-[#0B3D91]" />
                        {uploadingMediaKey === `${job.id}-before` ? 'กำลังอัปโหลด...' : '+ รูปก่อนซ่อม'}
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          disabled={Boolean(uploadingMediaKey)}
                          onChange={(e) => void handlePhotoSelect(job, 'before', e)}
                          className="hidden"
                        />
                      </label>
                      <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100">
                        <Camera className="h-3.5 w-3.5 text-emerald-700" />
                        {uploadingMediaKey === `${job.id}-after` ? 'กำลังอัปโหลด...' : '+ รูปหลังซ่อม'}
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          disabled={Boolean(uploadingMediaKey)}
                          onChange={(e) => void handlePhotoSelect(job, 'after', e)}
                          className="hidden"
                        />
                      </label>
                    </>
                  )}
                  {onSaveSignature && (
                    <button
                      type="button"
                      onClick={() => setSignatureTarget(job)}
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-xl bg-[#0B3D91] px-3 text-[11px] font-bold text-white hover:bg-[#1565C0]"
                    >
                      <PenTool className="h-3.5 w-3.5" />
                      {job.customerSignatureUrl ? 'เซ็นรับงานใหม่' : 'ลูกค้าเซ็นรับงาน'}
                    </button>
                  )}
                </div>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                  <Lock className="h-3 w-3" />
                  ดูหลักฐานอย่างเดียว
                </span>
              )}
            </div>

            {mediaProgress && mediaProgress.jobId === job.id && (
              <UploadProgressBanner progress={mediaProgress.state} />
            )}

            {((job.beforePhotoUrls && job.beforePhotoUrls.length > 0) ||
              (job.afterPhotoUrls && job.afterPhotoUrls.length > 0)) && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {job.beforePhotoUrls && job.beforePhotoUrls.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <div className="mb-1.5 text-[11px] font-bold text-slate-600">
                      รูปก่อนซ่อม ({job.beforePhotoUrls.length})
                    </div>
                    <div className="flex gap-1.5 overflow-x-auto">
                      {job.beforePhotoUrls.map((u, i) => {
                        const meta = extractDriveImagePreviewUrl(u);
                        if (!meta.isSafeUrl) return null;
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() =>
                              setPreviewTarget({
                                imageUrl: meta.previewUrl,
                                openUrl: meta.openUrl || undefined,
                                caption: `รูปก่อนซ่อม ${job.id} #${i + 1}`,
                              })
                            }
                            className="shrink-0 overflow-hidden rounded-lg border border-slate-200"
                          >
                            <img
                              src={meta.previewUrl}
                              alt={`ก่อนซ่อม ${i + 1}`}
                              referrerPolicy="no-referrer"
                              className="h-14 w-16 object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {job.afterPhotoUrls && job.afterPhotoUrls.length > 0 && (
                  <div className="rounded-xl border border-emerald-200 bg-white p-2.5">
                    <div className="mb-1.5 text-[11px] font-bold text-emerald-700">
                      รูปหลังซ่อมเสร็จ ({job.afterPhotoUrls.length})
                    </div>
                    <div className="flex gap-1.5 overflow-x-auto">
                      {job.afterPhotoUrls.map((u, i) => {
                        const meta = extractDriveImagePreviewUrl(u);
                        if (!meta.isSafeUrl) return null;
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() =>
                              setPreviewTarget({
                                imageUrl: meta.previewUrl,
                                openUrl: meta.openUrl || undefined,
                                caption: `รูปหลังซ่อมเสร็จ ${job.id} #${i + 1}`,
                              })
                            }
                            className="shrink-0 overflow-hidden rounded-lg border border-emerald-200"
                          >
                            <img
                              src={meta.previewUrl}
                              alt={`หลังซ่อม ${i + 1}`}
                              referrerPolicy="no-referrer"
                              className="h-14 w-16 object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {job.customerSignatureUrl && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                <img
                  src={extractDriveImagePreviewUrl(job.customerSignatureUrl).previewUrl}
                  alt={`ลายเซ็น ${job.signedByName || ''}`}
                  referrerPolicy="no-referrer"
                  className="h-14 w-32 rounded-lg border border-slate-200 bg-white object-contain p-1"
                />
                <div className="text-xs">
                  <div className="font-bold text-emerald-800">
                    ✓ ลูกค้าลงนามรับมอบงานแล้ว
                  </div>
                  <div className="mt-0.5 text-slate-700">
                    ผู้ลงนาม: <span className="font-bold">{job.signedByName}</span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">{job.signedAt}</div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Admin Full Edit & Delete Controls */}
        {isAdmin && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAdminEditOpenId((prev) => (prev === job.id ? null : job.id))}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                isAdminPanelOpen
                  ? 'border-[#0B3D91] bg-blue-50 text-[#0B3D91]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" />
              {isAdminPanelOpen ? 'ซ่อนฟอร์มแก้ไข Admin' : 'แก้ไขข้อมูลใบงาน (Admin)'}
            </button>
            {onDeleteJob && (
              <button
                type="button"
                onClick={() => setDeleteTarget(job)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                ลบใบงาน
              </button>
            )}
          </div>
        )}

        {isAdminPanelOpen && (
          <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-2xl border border-[#1565C0]/30 bg-blue-50/40 p-4 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">ชื่อผู้แจ้ง</label>
              <input
                type="text"
                value={draft.name || ''}
                onChange={(e) => updateDraft(job.id, job, { name: e.target.value })}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">
                เบอร์ติดต่อผู้แจ้ง
              </label>
              <input
                type="tel"
                value={draft.customerPhone || ''}
                onChange={(e) => updateDraft(job.id, job, { customerPhone: e.target.value })}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">
                สถานที่ / หน้างาน
              </label>
              <input
                type="text"
                value={draft.department || ''}
                onChange={(e) => updateDraft(job.id, job, { department: e.target.value })}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">ความเร่งด่วน</label>
              <select
                value={draft.priority || 'ปกติ'}
                onChange={(e) =>
                  updateDraft(job.id, job, { priority: e.target.value as RepairPriority })
                }
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
              >
                <option value="ปกติ">ปกติ</option>
                <option value="ด่วน">ด่วน</option>
                <option value="ด่วนมาก">ด่วนมาก</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700">หมวดหมู่ปัญหา</label>
              <select
                value={draft.issueGroup || job.issueGroup}
                onChange={(e) => updateDraft(job.id, job, { issueGroup: e.target.value })}
                className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900"
              >
                {!REPAIR_ISSUE_GROUPS.includes(draft.issueGroup || job.issueGroup) && (
                  <option value={draft.issueGroup || job.issueGroup}>
                    {draft.issueGroup || job.issueGroup}
                  </option>
                )}
                {REPAIR_ISSUE_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700">
                รายละเอียดอาการเสีย
              </label>
              <textarea
                rows={2}
                value={draft.description || ''}
                onChange={(e) => updateDraft(job.id, job, { description: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-2.5 text-xs text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-[#0B3D91]">
                เหตุผลการแก้ไขโดย Admin (บันทึกในไทม์ไลน์ประวัติ)
              </label>
              <input
                type="text"
                value={draft.editReason || ''}
                onChange={(e) => updateDraft(job.id, job, { editReason: e.target.value })}
                placeholder="เช่น แก้ไขสถานที่ให้ตรงกับหน้างานจริง"
                className="mt-1 min-h-[40px] w-full rounded-xl border border-blue-200 bg-white px-3 text-xs text-slate-900"
              />
            </div>
          </div>
        )}

        {/* Phase 1: Lean 5-Stage Mobile UI (< 60s Flow) & Smart LOTO Gate */}
        {(() => {
          const activeStage = draft.workflowStage || getEffectiveStage(job);
          const activeLoto = draft.lotoRecord || getEffectiveLoto(job);
          const mandatoryMatched = resolveMandatoryLotoMatchForJob(job, {
            building: draft.building,
            locationDetail: draft.locationDetail,
          });
          const lotoLockedOpen =
            activeLoto?.startCheck.decision === 'REQUIRED' &&
            activeLoto.status !== 'DEISOLATED_CLOSED';

          return (
            <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
              {/* Embedded Minimal LOTO Safety Panel (Auto-filled assessor & time, 2-button toggle) */}
              {(() => {
                const isHighRisk =
                  draft.riskLevel === 'HIGH' ||
                  activeLoto?.startCheck.decision === 'REQUIRED' ||
                  Boolean(mandatoryMatched);
                const currentLockStatus: 'LOCKED' | 'UNLOCKED' =
                  draft.lotoLockStatus === 'UNLOCKED' ||
                  activeLoto?.status === 'DEISOLATED_CLOSED'
                    ? 'UNLOCKED'
                    : 'LOCKED';
                const assessorDisplay =
                  activeLoto?.startCheck.assessorName || currentUserName || 'เจ้าหน้าที่ผู้รับงาน';
                const assessedTimeDisplay = activeLoto?.startCheck.assessedAt
                  ? new Date(activeLoto.startCheck.assessedAt).toLocaleString('th-TH', {
                      day: '2-digit',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'อัตโนมัติตามเวลาบันทึก';
                const displayWoCode =
                  draft.workOrderCode ||
                  job.workOrderCode ||
                  generateWorkOrderCode(isHighRisk ? 'HIGH' : 'NORMAL', [job.id]);

                const applyMinimalLoto = (next: {
                  riskLevel: WorkOrderRiskLevel;
                  wpRef?: string;
                  padlockCode?: string;
                  lockStatus?: MinimalLotoLockStatus;
                }) => {
                  const nextRecord = buildMinimalLotoRecord({
                    jobId: job.id,
                    riskLevel: next.riskLevel,
                    wpRef: next.wpRef,
                    padlockCode: next.padlockCode,
                    lockStatus: next.lockStatus,
                    assessorName: currentUserName || 'เจ้าหน้าที่ผู้รับงาน',
                    assessorId: currentUserId || currentEmployeeId,
                  });
                  const nextCode =
                    job.workOrderCode &&
                    ((next.riskLevel === 'HIGH' && job.workOrderCode.startsWith('WO-H-')) ||
                      (next.riskLevel === 'NORMAL' && job.workOrderCode.startsWith('WO-N-')))
                      ? job.workOrderCode
                      : generateWorkOrderCode(
                          next.riskLevel,
                          repairs.map((r) => r.workOrderCode || r.id)
                        );
                  updateDraft(job.id, job, {
                    riskLevel: next.riskLevel,
                    workOrderCode: nextCode,
                    lotoWpRef: next.riskLevel === 'HIGH' ? next.wpRef || '' : '',
                    lotoPadlockCode: next.riskLevel === 'HIGH' ? next.padlockCode || '' : '',
                    lotoLockStatus:
                      next.riskLevel === 'HIGH' ? next.lockStatus || 'LOCKED' : 'NONE',
                    lotoRecord: nextRecord,
                  });
                };

                return (
                  <div
                    className={`rounded-2xl border-2 p-3.5 space-y-3 ${
                      isHighRisk
                        ? currentLockStatus === 'LOCKED'
                          ? 'border-rose-300 bg-rose-50/70'
                          : 'border-emerald-300 bg-emerald-50/60'
                        : 'border-slate-200 bg-slate-50/80'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-slate-900">
                        <ShieldCheck
                          className={`h-4 w-4 shrink-0 ${
                            isHighRisk ? 'text-rose-600' : 'text-[#0B3D91]'
                          }`}
                        />
                        <span>ประเมิน LOTO แบบย่อ</span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold ${
                            isHighRisk
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-blue-100 text-[#0B3D91]'
                          }`}
                        >
                          {displayWoCode}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-slate-500">
                          ผู้ประเมิน: <strong className="text-slate-700">{assessorDisplay}</strong> ·{' '}
                          {assessedTimeDisplay}
                        </span>
                        {canManageLotoPolicy && (
                          <button
                            type="button"
                            onClick={() => setLotoModalState({ mode: 'policy', job })}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-[10px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                          >
                            <ShieldCheck className="h-3 w-3 text-[#0B3D91]" />
                            <span>นโยบาย LOTO</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        disabled={!canEditJob || Boolean(mandatoryMatched)}
                        onClick={() =>
                          applyMinimalLoto({
                            riskLevel: 'NORMAL',
                            lockStatus: 'NONE',
                          })
                        }
                        className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                          !isHighRisk
                            ? 'border-[#0B3D91] bg-[#0B3D91] text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <ShieldCheck className="h-4 w-4 shrink-0" />
                        <span>งานทั่วไป (ไม่ต้อง LOTO)</span>
                      </button>

                      <button
                        type="button"
                        disabled={!canEditJob}
                        onClick={() =>
                          applyMinimalLoto({
                            riskLevel: 'HIGH',
                            wpRef: draft.lotoWpRef || '',
                            padlockCode: draft.lotoPadlockCode || '',
                            lockStatus: currentLockStatus,
                          })
                        }
                        className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                          isHighRisk
                            ? 'border-rose-600 bg-rose-600 text-white shadow-xs'
                            : 'border-rose-200 bg-white text-rose-700 hover:bg-rose-50'
                        }`}
                      >
                        <Lock className="h-4 w-4 shrink-0" />
                        <span>งานเสี่ยงสูง (บังคับ LOTO)</span>
                      </button>
                    </div>

                    {isHighRisk && (
                      <div className="space-y-2.5 rounded-xl border border-rose-200 bg-white p-3">
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700">
                              เลขใบอนุญาต Work Permit (wp_ref)
                            </label>
                            <input
                              type="text"
                              disabled={!canEditJob}
                              value={draft.lotoWpRef || ''}
                              onChange={(e) =>
                                applyMinimalLoto({
                                  riskLevel: 'HIGH',
                                  wpRef: e.target.value,
                                  padlockCode: draft.lotoPadlockCode || '',
                                  lockStatus: currentLockStatus,
                                })
                              }
                              placeholder="เช่น WP-2026-014"
                              className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-rose-500 focus:outline-none disabled:bg-slate-100"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700">
                              รหัสแม่กุญแจ (padlock_code)
                            </label>
                            <input
                              type="text"
                              disabled={!canEditJob}
                              value={draft.lotoPadlockCode || ''}
                              onChange={(e) =>
                                applyMinimalLoto({
                                  riskLevel: 'HIGH',
                                  wpRef: draft.lotoWpRef || '',
                                  padlockCode: e.target.value,
                                  lockStatus: currentLockStatus,
                                })
                              }
                              placeholder="เช่น LOTO-PAD-07"
                              className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-rose-500 focus:outline-none disabled:bg-slate-100"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <span className="text-[11px] font-semibold text-slate-600">
                            สถานะล็อกพลังงาน LOTO:
                          </span>
                          <button
                            type="button"
                            disabled={!canEditJob}
                            onClick={() =>
                              applyMinimalLoto({
                                riskLevel: 'HIGH',
                                wpRef: draft.lotoWpRef || '',
                                padlockCode: draft.lotoPadlockCode || '',
                                lockStatus:
                                  currentLockStatus === 'LOCKED' ? 'UNLOCKED' : 'LOCKED',
                              })
                            }
                            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-extrabold text-white transition cursor-pointer disabled:opacity-50 ${
                              currentLockStatus === 'LOCKED'
                                ? 'bg-rose-600 hover:bg-rose-700'
                                : 'bg-emerald-600 hover:bg-emerald-700'
                            }`}
                          >
                            {currentLockStatus === 'LOCKED' ? (
                              <>
                                <Lock className="h-3.5 w-3.5" />
                                <span>LOCKED — แตะเพื่อปลดล็อก</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="h-3.5 w-3.5" />
                                <span>UNLOCKED — แตะเพื่อล็อกใหม่</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 5-Stage Large Mobile Touch Buttons */}
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800">
                    สถานะใบงาน 5 ขั้นตอน (แตะเพื่อสลับขั้น)
                  </span>
                  {draft.subStatus && (
                    <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-800">
                      {getSubStatusLabel(draft.subStatus)}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {WORK_ORDER_STAGES.map((stageMeta) => {
                    const isActive = activeStage === stageMeta.stage;
                    const needsLockIcon =
                      (stageMeta.stage === 'IN_PROGRESS' && !activeLoto) ||
                      ((stageMeta.stage === 'DONE' || stageMeta.stage === 'CLOSED') &&
                        lotoLockedOpen);
                    return (
                      <button
                        key={stageMeta.stage}
                        type="button"
                        disabled={!canEditJob}
                        data-testid={`wo-stage-btn-${stageMeta.stage}`}
                        onClick={() => handleSelectWorkflowStage(job, stageMeta.stage)}
                        className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl border-2 px-2 py-1.5 text-center transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          isActive
                            ? stageMeta.activeButtonClass
                            : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/40'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold">
                          {needsLockIcon && <Lock className="h-3 w-3 shrink-0" />}
                          {stageMeta.labelTh}
                        </span>
                        <span
                          className={`text-[10px] font-mono ${
                            isActive ? 'opacity-90' : 'text-slate-400'
                          }`}
                        >
                          {stageMeta.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sub-status Dropdown & Structured < 60s Field Capture */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={`substatus-${job.id}`}
                    className="block text-xs font-semibold text-slate-600"
                  >
                    สถานะย่อยเสริม (ไม่บังคับ)
                  </label>
                  <select
                    id={`substatus-${job.id}`}
                    disabled={!canEditJob}
                    value={draft.subStatus || ''}
                    onChange={(e) => {
                      const nextSub = e.target.value as WorkOrderSubStatus | '';
                      const matched = WORK_ORDER_SUB_STATUSES.find((s) => s.code === nextSub);
                      const nextStage = matched ? matched.recommendedStage : activeStage;
                      updateDraft(job.id, job, {
                        subStatus: nextSub,
                        workflowStage: nextStage,
                        status: mapStageToLegacyStatus(nextStage),
                      });
                    }}
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100"
                  >
                    <option value="">-- ปกติ (ไม่มีสถานะย่อย) --</option>
                    {WORK_ORDER_SUB_STATUSES.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.labelTh}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">อาคาร</label>
                    <input
                      type="text"
                      disabled={!canEditJob}
                      value={draft.building || ''}
                      onChange={(e) => updateDraft(job.id, job, { building: e.target.value })}
                      placeholder="เช่น อาคาร A"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">ชั้น / ตำแหน่ง</label>
                    <input
                      type="text"
                      disabled={!canEditJob}
                      value={draft.floor || ''}
                      onChange={(e) => updateDraft(job.id, job, { floor: e.target.value })}
                      placeholder="เช่น ชั้น B1 ห้องไฟ"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    สาเหตุปัญหา (Root Cause)
                  </label>
                  <input
                    type="text"
                    disabled={!canEditJob}
                    value={draft.rootCause || ''}
                    onChange={(e) => updateDraft(job.id, job, { rootCause: e.target.value })}
                    placeholder="เช่น แมกเนติกเสื่อม / สายไฟหลวม"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 disabled:bg-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600">
                    วิธีแก้ไข (Resolution)
                  </label>
                  <input
                    type="text"
                    disabled={!canEditJob}
                    value={draft.resolutionSummary || ''}
                    onChange={(e) =>
                      updateDraft(job.id, job, { resolutionSummary: e.target.value })
                    }
                    placeholder="เช่น เปลี่ยนแมกเนติกและขันแน่นขั้วต่อ"
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>
          );
        })()}

        {/* Quick Update Status & Technician Controls */}
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor={`status-${job.id}`}
              className="block text-xs font-semibold text-slate-600"
            >
              สถานะซิงก์ระบบเดิม (Legacy Sync Status)
            </label>
            <select
              id={`status-${job.id}`}
              disabled={!canEditJob}
              value={draft.status}
              onChange={(e) => {
                const nextLegacy = e.target.value as RepairStatus;
                handleSelectWorkflowStage(job, mapLegacyStatusToStage(nextLegacy));
              }}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="รอดำเนินการ">รอดำเนินการ (OPEN)</option>
              <option value="กำลังดำเนินการ">กำลังดำเนินการ (IN PROGRESS / WAITING)</option>
              <option value="ดำเนินการเสร็จสิ้น">ดำเนินการเสร็จสิ้น (DONE / CLOSED)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor={`tech-${job.id}`}
              className="block text-xs font-semibold text-slate-600"
            >
              ช่างผู้รับผิดชอบหลัก
            </label>
            <input
              id={`tech-${job.id}`}
              type="text"
              disabled={!canEditJob || !canReassignTech}
              value={draft.technician}
              onChange={(e) => updateDraft(job.id, job, { technician: e.target.value })}
              placeholder="พิมพ์ชื่อช่างหรือเลือกด้านล่าง"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600"
            />
            {canEditJob && !canReassignTech && (
              <p className="mt-1 text-[11px] text-slate-500">
                ล็อกชื่อช่างเจ้าของงานไว้แล้ว (หากต้องการเพิ่มคนช่วยใช้ปุ่มเรียกกำลังเสริมด้านบน)
              </p>
            )}
          </div>

          {employees.length > 0 && canEditJob && canReassignTech && (
            <div className="sm:col-span-2">
              <span className="block text-[11px] font-semibold text-slate-500">
                แตะเพื่อเลือกช่างจากรายชื่อในระบบ:
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {employees
                  .filter((emp) => emp.status !== 'ลางาน / พัก')
                  .map((emp) => {
                    const shortName = emp.name.trim().split(/\s+/)[0] || emp.name.trim();
                    const selected = draft.technician
                      .split(',')
                      .map((s) => s.trim().toLowerCase())
                      .some(
                        (t) =>
                          t === shortName.toLowerCase() || t === emp.name.trim().toLowerCase()
                      );
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => toggleEmployeeForJob(job, emp.name)}
                        className={`min-h-[34px] rounded-xl border px-3 py-1 text-xs font-semibold transition ${
                          selected
                            ? 'border-[#0B3D91] bg-[#0B3D91] text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {shortName} ({formatEmployeeRoles(emp)})
                      </button>
                    );
                  })}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor={`sched-date-${job.id}`}
              className="block text-xs font-semibold text-slate-600"
            >
              วันนัดหมายเข้าซ่อม (ปฏิทินช่าง)
            </label>
            <input
              id={`sched-date-${job.id}`}
              type="date"
              disabled={!canEditJob}
              value={draft.scheduledDate || ''}
              onChange={(e) => updateDraft(job.id, job, { scheduledDate: e.target.value })}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-mono tabular-nums text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          <div>
            <label
              htmlFor={`sched-time-${job.id}`}
              className="block text-xs font-semibold text-slate-600"
            >
              เวลานัดหมาย (น.)
            </label>
            <input
              id={`sched-time-${job.id}`}
              type="time"
              disabled={!canEditJob}
              value={draft.scheduledTime || ''}
              onChange={(e) => updateDraft(job.id, job, { scheduledTime: e.target.value })}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-mono tabular-nums text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor={`note-${job.id}`}
              className="block text-xs font-semibold text-slate-600"
            >
              บันทึกการแก้ไข / อาการที่พบ
            </label>
            <input
              id={`note-${job.id}`}
              type="text"
              disabled={!canEditJob}
              value={draft.note}
              onChange={(e) => updateDraft(job.id, job, { note: e.target.value })}
              placeholder="ระบุรายละเอียดการซ่อมหรือสาเหตุ..."
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-xs text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          {/* Repair Warranty Period Selector */}
          <div>
            <label
              htmlFor={`warranty-${job.id}`}
              className="block text-xs font-semibold text-slate-600"
            >
              รับประกันงานซ่อม (เริ่มนับเมื่อปิดงาน)
            </label>
            <select
              id={`warranty-${job.id}`}
              disabled={!canEditJob}
              value={String(draft.warrantyDays ?? 0)}
              onChange={(e) => updateDraft(job.id, job, { warrantyDays: Number(e.target.value) || 0 })}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-900 focus:border-[#1565C0] focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            >
              <option value="0">ไม่มีระยะรับประกัน</option>
              <option value="30">รับประกัน 30 วัน</option>
              <option value="90">รับประกัน 90 วัน (3 เดือน)</option>
              <option value="180">รับประกัน 180 วัน (6 เดือน)</option>
              <option value="365">รับประกัน 365 วัน (1 ปี)</option>
            </select>
            {job.warrantyUntil && (
              <p className="mt-1 text-[11px] font-mono text-emerald-700">
                หมดระยะประกันวันที่ {job.warrantyUntil}
              </p>
            )}
          </div>

          {/* On-Site GPS Check-in / Check-out */}
          {onGpsStamp && (
            <div>
              <span className="block text-xs font-semibold text-slate-600">
                พิกัด GPS หน้างาน (Check-in / Check-out)
              </span>
              <div className="mt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!canEditJob || gpsBusyKey !== null}
                  onClick={() => void handleGpsAction(job, 'checkin')}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  {gpsBusyKey === `${job.id}:checkin` ? 'กำลังจับ GPS...' : 'เช็กอินหน้างาน'}
                </button>
                <button
                  type="button"
                  disabled={!canEditJob || gpsBusyKey !== null}
                  onClick={() => void handleGpsAction(job, 'checkout')}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  {gpsBusyKey === `${job.id}:checkout` ? 'กำลังจับ GPS...' : 'เช็กเอาต์'}
                </button>
              </div>
              {(job.gpsCheckIn || job.gpsCheckOut) && (
                <div className="mt-1.5 space-y-0.5 text-[11px] font-mono tabular-nums text-slate-600">
                  {job.gpsCheckIn && (
                    <div>
                      เช็กอิน: {job.gpsCheckIn.at} ·{' '}
                      <a
                        href={`https://www.google.com/maps?q=${job.gpsCheckIn.lat},${job.gpsCheckIn.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-700 underline"
                      >
                        {job.gpsCheckIn.lat}, {job.gpsCheckIn.lng}
                      </a>
                    </div>
                  )}
                  {job.gpsCheckOut && (
                    <div>
                      เช็กเอาต์: {job.gpsCheckOut.at} ·{' '}
                      <a
                        href={`https://www.google.com/maps?q=${job.gpsCheckOut.lat},${job.gpsCheckOut.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-700 underline"
                      >
                        {job.gpsCheckOut.lat}, {job.gpsCheckOut.lng}
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {jobFeedback && (
          <p
            role="status"
            className={`mt-4 rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
              jobFeedback.isError
                ? 'bg-red-50 text-red-700'
                : 'bg-emerald-50 text-emerald-800'
            }`}
          >
            {jobFeedback.text}
          </p>
        )}

        {canEditJob ? (
          <button
            type="button"
            onClick={() => handleSave(job)}
            disabled={isSaving}
            aria-label={`บันทึกการอัปเดต ${job.id}`}
            className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0B3D91] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#1565C0] disabled:opacity-60 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            {isSaving ? 'กำลังบันทึก...' : 'บันทึกการอัปเดตงาน'}
            {draft.status !== job.status && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-200">
                · <Bell className="h-3.5 w-3.5" /> แจ้งเตือนมือถือ
              </span>
            )}
          </button>
        ) : (
          <div className="mt-4 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-500">
            <Lock className="h-4 w-4" />
            ล็อกสิทธิ์การแก้ไข — เฉพาะช่างเจ้าของงาน ({job.technician || ownerIdTag}) หรือผู้ที่มีสิทธิ์เท่านั้น
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-5">
      {/* Clean Scrollable Technician Operations Switcher */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/90 bg-white p-1.5">
        {(
          [
            { id: 'jobs', label: `งานซ่อม (${summary.total})`, Icon: Wrench },
            { id: 'route', label: 'เส้นทาง GPS', Icon: Route },
            { id: 'meters', label: `มิเตอร์ (${utilityMeters.length})`, Icon: Gauge },
            { id: 'pm', label: `แผน PM (${pmSchedules.length})`, Icon: CalendarClock },
            { id: 'calendar', label: 'ปฏิทินช่าง', Icon: CalendarDays },
            { id: 'assets', label: `เครื่องจักร (${assets.length})`, Icon: QrCode },
            { id: 'contracts', label: `สัญญา MA (${contracts.length})`, Icon: FileCheck2 },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = workspaceTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setWorkspaceTab(id)}
              className={`inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#0B3D91] text-white'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </div>

      {workspaceTab === 'route' && (
        <SmartRoutePanel
          repairs={repairs}
          onOptimizeServer={onOptimizeRoute}
          onSelectTicket={(ticket) => {
            setWorkspaceTab('jobs');
            openJobDetail(ticket.id);
          }}
        />
      )}

      {workspaceTab === 'meters' &&
        onCreateMeter &&
        onSeedDefaultMeters &&
        onUpdateMeter &&
        onRecordReading && (
          <UtilityMetersPanel
            meters={utilityMeters}
            readings={utilityReadings}
            departmentOptions={departmentOptions}
            isAdmin={isAdmin}
            isOnline={isOnline}
            onCreateMeter={onCreateMeter}
            onSeedDefaultMeters={onSeedDefaultMeters}
            onUpdateMeter={onUpdateMeter}
            onDeleteMeter={onDeleteMeter}
            onRecordReading={onRecordReading}
            onUpdateReading={onUpdateReading}
            onDeleteReading={onDeleteReading}
            onOpenExecutiveReport={onOpenExecutiveReport}
            currentUserName={currentUserName}
          />
        )}

      {workspaceTab === 'calendar' && (
        <DispatchCalendarPanel
          repairs={repairs}
          employees={employees}
          onSelectJob={(jobId) => {
            setWorkspaceTab('jobs');
            setFilter('ALL');
            openJobDetail(jobId);
          }}
          onUpdateJobSchedule={async (job, patch) => {
            await onUpdateJob(job.id, {
              status: job.status,
              technician: patch.technician !== undefined ? patch.technician : job.technician,
              note: job.note,
              scheduledDate: patch.scheduledDate,
              scheduledTime: patch.scheduledTime,
            });
          }}
        />
      )}

      {workspaceTab === 'pm' && onCreatePm && onUpdatePm && onConvertPmToJob && onSendPmDueAlert && (
        <PMSchedulePanel
          pmSchedules={pmSchedules}
          assets={assets}
          employees={employees}
          departmentOptions={departmentOptions}
          industryProfile={industryProfile}
          isAdmin={isAdmin}
          isOnline={isOnline}
          authToken={authToken}
          onCreatePm={onCreatePm}
          onUpdatePm={onUpdatePm}
          onDeletePm={onDeletePm}
          onCompletePmChecklist={onCompletePmChecklist}
          onBatchImportPm={onBatchImportPm}
          onConvertPmToJob={async (pmId) => {
            const createdJobId = await onConvertPmToJob(pmId);
            if (createdJobId) {
              setWorkspaceTab('jobs');
              setFilter('ALL');
              openJobDetail(createdJobId);
            }
            return createdJobId;
          }}
          onSendPmDueAlert={onSendPmDueAlert}
        />
      )}

      {workspaceTab === 'assets' && onCreateAsset && onUpdateAsset && (
        <AssetQrRegistryPanel
          assets={assets}
          repairs={repairs}
          pmSchedules={pmSchedules}
          isAdmin={isAdmin}
          authToken={authToken}
          currentUserName={currentUserName}
          currentUserRole={currentUserRole}
          companyName={companyName}
          onCreateAsset={onCreateAsset}
          onUpdateAsset={onUpdateAsset}
          onDeleteAsset={onDeleteAsset}
        />
      )}

      {workspaceTab === 'contracts' &&
        onCreateContract &&
        onUpdateContract && (
          <MAContractsPanel
            contracts={contracts}
            repairs={repairs}
            assets={assets}
            isAdmin={isAdmin}
            onCreateContract={onCreateContract}
            onUpdateContract={onUpdateContract}
            onDeleteContract={onDeleteContract}
            onSendExpiringAlert={onSendContractExpiringAlert}
          />
        )}

      {workspaceTab === 'jobs' && (
        <div ref={pendingJobsSectionRef} data-testid="staff-jobs-list-section" className="space-y-3 scroll-mt-16">
          {/* Clean, Non-Intrusive Filter & Search Toolbar (Zero duplicate summary noise) */}
          <section className="rounded-2xl border border-slate-200/90 bg-white px-3 py-3 sm:px-4">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div
                className="no-scrollbar flex items-center gap-1.5 overflow-x-auto"
                role="tablist"
                aria-label="กรองตามสถานะงาน"
              >
                {FILTER_OPTIONS.map((opt) => {
                  const active = filter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilter(opt.value)}
                      className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#0B3D91] text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active ? 'text-blue-100' : 'text-slate-400'
                        }`}
                      >
                        {countForFilter(opt.value)}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setMyJobsOnly((v) => !v)}
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    myJobsOnly
                      ? 'bg-[#1565C0] text-white'
                      : 'border border-blue-200 bg-[#F4F7FB] text-[#0B3D91] hover:bg-blue-100/70'
                  }`}
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>งานของฉัน</span>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      myJobsOnly ? 'text-blue-100' : 'text-[#1565C0]'
                    }`}
                  >
                    {myJobsCount}
                  </span>
                </button>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                {branchOptions.length > 0 && (
                  <select
                    aria-label="กรองตามสาขา"
                    value={branchFilter}
                    onChange={(e) => setBranchFilter(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-slate-200 bg-slate-50/80 px-3 text-xs font-semibold text-slate-700 focus:border-[#1565C0] focus:bg-white focus:outline-none"
                  >
                    <option value="ALL">ทุกสาขา ({branchOptions.length})</option>
                    {branchOptions.map((br) => (
                      <option key={br} value={br}>
                        สาขา: {br}
                      </option>
                    ))}
                  </select>
                )}

                <div className="relative w-full sm:w-60">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="ค้นหารหัส, อาการ, สถานที่..."
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-slate-50/80 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#1565C0] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Inline feedback banner for quick actions done directly on cards */}
          {feedback && !detailModalOpen && (
            <div
              role="status"
              className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                feedback.isError
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                aria-label="ปิดข้อความแจ้งเตือน"
                className="shrink-0 opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Minimalist 2-Line Scannable Job Cards */}
          {visibleJobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                <Wrench className="h-5 w-5" />
              </span>
              <h3 className="mt-3 text-sm font-bold text-slate-900">ไม่มีรายการงานซ่อมในหมวดนี้</h3>
              <p className="mt-1 text-xs text-slate-500">
                เมื่อมีการส่งใบแจ้งซ่อมใหม่ รายการจะแสดงที่นี่เพื่อให้ช่างรับงานหรือปิดงานได้ทันที
              </p>
            </div>
          ) : (
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
              {visibleJobs.map((job) => {
                const cardAccess = getJobAccess(job);
                const isDone = job.status === 'ดำเนินการเสร็จสิ้น';
                const isUnassignedOpen =
                  effectiveCanClaimJobs && Boolean(onClaimJob) && !cardAccess.isClaimed && !isDone;
                const canQuickClose = !isDone && cardAccess.isClaimed && cardAccess.canEditJob;
                const ownerCode = job.claimedByEmployeeId || job.claimedByUserId;
                const shortTime = job.timestamp
                  ? job.timestamp.replace(/^(\d{1,2}\/\d{1,2})\/\d{2,4}/, '$1').trim()
                  : '';
                const cardPhotos = Array.from(
                  new Set([
                    ...(job.imageUrls || []),
                    ...(job.beforePhotoUrls || []),
                    ...(job.afterPhotoUrls || []),
                  ])
                )
                  .map((url) => extractDriveImagePreviewUrl(url))
                  .filter((img) => img.isSafeUrl);
                const visibleThumbnails = cardPhotos.slice(0, 3);
                const extraPhotosCount = Math.max(0, cardPhotos.length - visibleThumbnails.length);

                return (
                  <div
                    key={job.id}
                    className="flex flex-col gap-2 px-4 py-3 transition hover:bg-slate-50/90 sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                  >
                    {/* Clickable 2-Line Summary Area + Compact 2-3 Photo Thumbnails */}
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => openJobDetail(job.id)}
                        className="w-full min-w-0 text-left cursor-pointer"
                      >
                        {/* Line 1: [รหัสใบงาน · สาขา · ชั้น/สถานที่ · หมวดระบบ · เวลาแจ้ง] */}
                        <div className="flex items-center gap-1.5 overflow-hidden text-[11px] text-slate-500">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              isDone
                                ? 'bg-emerald-500'
                                : job.status === 'กำลังดำเนินการ'
                                  ? 'bg-amber-500'
                                  : 'bg-red-500'
                            }`}
                          />
                          <span className="shrink-0 font-mono font-bold text-[#0B3D91] tabular-nums">
                            {job.id}
                          </span>
                          {job.branch && (
                            <>
                              <span aria-hidden="true" className="shrink-0 text-slate-300">·</span>
                              <span className="shrink-0 rounded bg-[#F4F7FB] px-1.5 py-0.5 text-[10px] font-bold text-[#0B3D91]">
                                {job.branch}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true" className="shrink-0 text-slate-300">·</span>
                          <span className="truncate font-semibold text-slate-700">
                            {cleanSiteLabel(job.department)}
                          </span>
                          <span aria-hidden="true" className="shrink-0 text-slate-300">·</span>
                          <span className="truncate text-slate-500">{job.issueGroup}</span>
                          {shortTime && (
                            <>
                              <span aria-hidden="true" className="hidden shrink-0 text-slate-300 sm:inline">·</span>
                              <span className="hidden shrink-0 font-mono text-[10px] text-slate-400 tabular-nums sm:inline">
                                {shortTime}
                              </span>
                            </>
                          )}
                          {!isDone && (() => {
                            const cardSla = computeRepairSlaStatus(job, contracts, slaTickNow);
                            const badgeStyle =
                              cardSla.state === 'BREACHED'
                                ? 'bg-rose-100 text-rose-700'
                                : cardSla.state === 'WARNING'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-blue-50 text-[#0B3D91]';
                            return (
                              <span
                                className={`ml-1 inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${badgeStyle}`}
                                title={`SLA ${cardSla.slaHours} ชม.`}
                              >
                                <Clock className="h-2.5 w-2.5" />
                                {cardSla.label}
                              </span>
                            );
                          })()}
                          {cardAccess.hasOpenBackup && (
                            <span className="ml-1 inline-flex shrink-0 items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-600">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              ขอกำลังเสริม
                            </span>
                          )}
                          {!cardAccess.hasOpenBackup && cardAccess.isClaimed && !isDone && (
                            <span
                              className={`ml-1 inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold ${
                                cardAccess.isOwner
                                  ? 'text-emerald-700'
                                  : cardAccess.isBackup
                                    ? 'text-[#1565C0]'
                                    : 'text-slate-500'
                              }`}
                            >
                              <Lock className="h-2.5 w-2.5" />
                              {cardAccess.isOwner
                                ? 'งานของคุณ'
                                : cardAccess.isBackup
                                  ? 'กำลังเสริม'
                                  : `ดูแลโดย: ${job.technician || ownerCode}`}
                            </span>
                          )}
                        </div>

                        {/* Line 2: [รายละเอียดอาการสั้นๆ] */}
                        <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                          {job.description || job.issueGroup}
                        </p>
                      </button>

                      {/* Compact 2-3 Photo Thumbnails + Direct External Link */}
                      {visibleThumbnails.length > 0 && (
                        <div className="mt-1.5 flex items-center gap-1.5">
                          {visibleThumbnails.map((img, idx) => (
                            <button
                              key={`${job.id}-thumb-${idx}`}
                              type="button"
                              onClick={() =>
                                setPreviewTarget({
                                  imageUrl: img.previewUrl,
                                  openUrl: img.openUrl,
                                  caption: `${job.id} · รูปที่ ${idx + 1}`,
                                })
                              }
                              className="group relative h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 cursor-pointer"
                              title="คลิกเพื่อดูรูปขนาดใหญ่"
                            >
                              <img
                                src={img.previewUrl}
                                alt={`รูปหน้างาน ${job.id} #${idx + 1}`}
                                loading="lazy"
                                className="h-full w-full object-cover transition group-hover:scale-105"
                              />
                            </button>
                          ))}
                          {extraPhotosCount > 0 && (
                            <button
                              type="button"
                              onClick={() => openJobDetail(job.id)}
                              className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-slate-50 px-2 text-[10px] font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              +{extraPhotosCount} รูป
                            </button>
                          )}
                          {/^https?:\/\//i.test(visibleThumbnails[0].openUrl) && (
                            <a
                              href={visibleThumbnails[0].openUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ml-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#1565C0] hover:underline"
                            >
                              <ExternalLink className="h-3 w-3" />
                              ลิงก์รูป
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Right Side: 1-Click Quick Status Action (รับงาน / กำลังเสริม / ช่วยงาน / ปิดงาน) */}
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {isUnassignedOpen && (
                        <button
                          type="button"
                          disabled={claimingId === job.id}
                          onClick={() => void handleSelfClaim(job)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-[#0B3D91] px-3.5 text-xs font-bold text-white transition hover:bg-[#1565C0] active:scale-[0.98] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          {claimingId === job.id ? '...' : 'รับงาน'}
                        </button>
                      )}

                      {cardAccess.canJoinOpenBackup && (
                        <button
                          type="button"
                          disabled={backupBusy}
                          onClick={() => void handleJoinBackupClick(job)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-rose-600 px-3.5 text-xs font-bold text-white transition hover:bg-rose-700 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          ช่วยงาน
                        </button>
                      )}

                      {!isDone && cardAccess.isClaimed && cardAccess.canManageBackup && Boolean(onRequestBackup) && (
                        <button
                          type="button"
                          onClick={() => openJobDetail(job.id)}
                          title="เรียกกำลังเสริมเข้าช่วยใบงานนี้"
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 transition hover:bg-rose-100 whitespace-nowrap cursor-pointer"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          กำลังเสริม
                        </button>
                      )}

                      {canQuickClose && (
                        <button
                          type="button"
                          disabled={closingId === job.id}
                          onClick={() => void handleQuickCloseJob(job)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {closingId === job.id ? '...' : 'ปิดงาน'}
                        </button>
                      )}

                      {isDone && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 whitespace-nowrap">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          เสร็จสิ้น
                        </span>
                      )}

                      {!isDone && !isUnassignedOpen && !canQuickClose && !cardAccess.canJoinOpenBackup && (
                        <button
                          type="button"
                          onClick={() => openJobDetail(job.id)}
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                        >
                          <Lock className="h-3 w-3" />
                          {job.technician || ownerCode || 'ช่างอื่น'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          )}
        </div>
      )}

      {/* Job Detail Modal (Contains Photos, Signature, Notes, Asset ID, Parts, Backup, GPS & Full Edit) */}
      {detailModalOpen && activeJob && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`รายละเอียดใบงาน ${activeJob.id}`}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={closeDetailModal}
        >
          <div
            className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 bg-white px-5 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="font-mono text-xs font-bold text-[#0B3D91] tabular-nums">
                  {activeJob.id}
                </span>
                <span className="text-slate-300">·</span>
                <span className="truncate text-xs font-semibold text-slate-600">
                  {cleanSiteLabel(activeJob.department)}
                </span>
              </div>
              <button
                type="button"
                onClick={closeDetailModal}
                aria-label="ปิดหน้ารายละเอียดใบงาน"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition hover:bg-slate-200 hover:text-slate-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pb-safe">
              {renderDetailPanel(activeJob)}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบใบแจ้งซ่อม (Admin)"
        description={
          deleteTarget
            ? `คุณต้องการลบใบแจ้งซ่อม ${deleteTarget.id} (${deleteTarget.department} — ${deleteTarget.issueGroup}) ใช่หรือไม่`
            : ''
        }
        details={[
          'การลบจะส่งแจ้งเตือนในแอปและซิงก์อัปเดตตาราง Google Sheets ทันที',
          'เหมาะสำหรับลบรายการที่แจ้งซ้ำหรือทดสอบระบบเท่านั้น',
        ]}
        confirmLabel="ยืนยันลบใบงาน"
        cancelLabel="ยกเลิก"
        busy={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(releaseTarget)}
        title="ยืนยันการปลดล็อกคืนสิทธิ์ใบงาน"
        description={
          releaseTarget
            ? `ต้องการปลดล็อกสิทธิ์เจ้าของงาน ${releaseTarget.id} (เดิมผูกกับ ${releaseTarget.technician || releaseTarget.claimedByEmployeeId || 'ช่างเดิม'}) เพื่อให้ช่างคนอื่นกดรับงานใหม่ใช่หรือไม่`
            : ''
        }
        details={[
          'รายชื่อช่างเจ้าของงานและทีมกำลังเสริมของใบงานนี้จะถูกล้างออก',
          'สถานะงานจะกลับเป็นรอดำเนินการเพื่อให้ช่างที่พร้อมกดรับงานใหม่ได้',
        ]}
        confirmLabel="ยืนยันปลดล็อกคืนงาน"
        cancelLabel="ยกเลิก"
        busy={releasing}
        onConfirm={handleConfirmRelease}
        onCancel={() => setReleaseTarget(null)}
      />

      <ImagePreviewModal
        imageUrl={previewTarget?.imageUrl || null}
        openUrl={previewTarget?.openUrl}
        caption={previewTarget?.caption}
        onClose={() => setPreviewTarget(null)}
      />

      <SignaturePadModal
        open={Boolean(signatureTarget)}
        ticketId={signatureTarget?.id || ''}
        defaultSignerName={signatureTarget?.name || ''}
        busy={savingSignature}
        onCancel={() => setSignatureTarget(null)}
        onSubmit={handleSignatureSubmit}
      />

      {lotoModalState && (
        <SmartLotoGateModal
          mode={lotoModalState.mode}
          jobId={lotoModalState.job.id}
          assetId={lotoModalState.job.assetId}
          assetName={lotoModalState.job.assetName}
          existingRecord={
            getDraft(lotoModalState.job).lotoRecord || getEffectiveLoto(lotoModalState.job)
          }
          mandatoryPolicy={mandatoryLotoPolicy}
          mandatoryPolicyMatched={resolveMandatoryLotoMatchForJob(lotoModalState.job, {
            building: getDraft(lotoModalState.job).building,
            locationDetail: getDraft(lotoModalState.job).locationDetail,
          })}
          currentUserName={currentUserName || 'เจ้าหน้าที่ช่าง'}
          currentUserId={currentEmployeeId || currentUserId}
          canManagePolicy={canManageLotoPolicy}
          onClose={() => setLotoModalState(null)}
          onConfirmStart={handleConfirmSmartLotoStart}
          onConfirmDeisolation={handleConfirmSmartLotoDeisolation}
          onSavePolicy={handleSaveMandatoryLotoPolicy}
        />
      )}
    </div>
  );
};

import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileCheck,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Globe,
  Handshake,
  KeyRound,
  Lock,
  Megaphone,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  UserCog,
  Wrench,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import {
  DEFAULT_SITE_CONFIG,
  ProfileOverrides,
  resolveStaffAppUrl,
  SiteConfig,
  validateSiteConfig,
} from '../utils/portfolioLogic';
import {
  DEFAULT_SITE_CONTENT,
  parseSiteContent,
  SiteContent,
} from '../utils/siteContent';
import {
  computeChecklistProgress,
  computeSaasSummary,
  computeWarrantyStatus,
  DealType,
  filterProjectsByDealType,
  getCurrentYearMonth,
  getTodayIsoDate,
  HANDOVER_CHECKLIST_STEPS,
  HandoverStepKey,
  parseSaasImportJson,
  SaasAppDraft,
  SaasAppItem,
  SaasSystemStatus,
} from '../utils/saasControlLogic';
import {
  BillingRecord,
  BillingRecordStatus,
  computeBillingCollectedTotal,
  ExpenseCategory,
  exportFullOwnerBackupJson,
  FuturePlanCategory,
  getWarrantyAlerts,
  MaFollowUpState,
  OwnerWorkspaceExtras,
  parseStoredOwnerExtras,
  PaymentProfile,
  QuotationDraft,
  QuotationItem,
  QuotationStatus,
} from '../utils/ownerWorkspaceLogic';
import {
  AffiliateManagerTab,
  AppsRegistryManagerTab,
  BillingHistoryTab,
  FinanceAndPromptPayTab,
  MaAndRoadmapTab,
  OwnerSubscriptionsTab,
  QuotationsTab,
  SystemSettingsTab,
} from './OwnerWorkspaceTabs';
import { AppRegistryDraft, AppRegistryItem } from '../utils/appsRegistryLogic';
import { AgreementDraftInput } from './OwnerDocumentModals';
import {
  AppLauncherAndTemplatesPanel,
  MilestonePaymentsPanel,
  PipelineBoardPanel,
  SupportTicketPanel,
} from './OwnerHubModules';
import {
  AppLauncherItem,
  BackupReminderInfo,
  MilestonePaymentItem,
  OwnerHubData,
  parseStoredOwnerHub,
  PipelineJobItem,
  PipelineStage,
  ServiceOfferItem,
  SupportTicketItem,
} from '../utils/hubLogic';
import { computeMaRenewalAlerts } from '../utils/clientToolsLogic';
import {
  InstallmentContractDraft,
  InstallmentContractItem,
  InstallmentPaymentRecord,
  MotorcycleBookingItem,
  MotorcycleDraft,
  MotorcycleItem,
  parseStoredMotorcycleWorkspace,
  RecordPaymentSlipInput,
  StoredMotorcycleWorkspace,
} from '../utils/motorcycleLogic';
import type { GearProductItem } from '../types/commerceHub';
import {
  fetchGoogleSheetsCsv,
  parseSpreadsheetCsv,
} from '../utils/spreadsheetImporter';
import { safeJsonParse, safeStorageGetString, safeStorageRemove, safeStorageSet } from '../utils/safeStorage';
import {
  ChannelOrderDraft,
  countPendingRepairNotifications,
  generateStrongOwnerSecretKey,
  parseStoredCommerceHubState,
  RepairJob,
  RepairJobDraft,
  StoredCommerceHubState,
  SurplusOrder,
  SurplusProduct,
  SurplusProductDraft,
} from '../utils/commerceHubLogic';
import { ClientSetupGeneratorModal } from './ClientSetupGeneratorModal';
import { BackendCodeGsModal, resolveSafeGoogleSheetHref } from './BackendCodeGsModal';
import { UnifiedSheetsHubPage } from './UnifiedSheetsHubPage';
import { OwnerMotorcyclesTab } from './OwnerMotorcyclesTab';
import { OwnerRepairsTab, OwnerSurplusTab } from './OwnerSurplusAndRepairsTab';
import { OwnerConsignmentTab } from './OwnerConsignmentTab';
import {
  ConsignmentDraft,
  ConsignmentRatesConfig,
  ConsignmentSubmission,
} from '../utils/consignmentLogic';
import {
  CodeSubscriptionItem,
  countPendingSubscriptions,
  ManualCodeSubscriptionDraft,
  SubscriptionBillingCycle,
} from '../utils/subscriptionLogic';
import { OwnerCampaignLinkBuilderTab } from './OwnerCampaignLinkBuilderTab';
import { StaffRemoteControlPanel } from './StaffRemoteControlPanel';
import { OwnerBusinessDashboard } from './OwnerBusinessDashboard';
import { ConfirmActionModal } from './ui/SystemStates';

export type OwnerWorkspaceTabId =
  | 'dashboard'
  | 'sales'
  | 'repairs'
  | 'affiliate'
  | 'vehicles'
  | 'cms';

interface OwnerSaasControlSectionProps {
  profile: ProfileData;
  customResumeFileName?: string;
  apps: SaasAppItem[];
  extras: OwnerWorkspaceExtras;
  hub: OwnerHubData;
  serviceCatalog: ServiceOfferItem[];
  backupReminder: BackupReminderInfo;
  onViewPortfolioEdit: () => void;
  onAddApp: (draft: SaasAppDraft) => { ok: boolean; error?: string };
  onUpdateApp: (id: string, draft: SaasAppDraft) => { ok: boolean; error?: string };
  onDeleteApp: (id: string) => void;
  onReplaceWorkspace: (
    nextApps: SaasAppItem[],
    nextExtras?: OwnerWorkspaceExtras,
    nextHub?: OwnerHubData,
    nextServiceCatalog?: ServiceOfferItem[],
    nextMotoWorkspace?: StoredMotorcycleWorkspace,
    nextCommerceHub?: StoredCommerceHubState,
    nextSiteConfig?: SiteConfig,
    nextSiteContent?: SiteContent
  ) => void;
  onMarkBackupCompleted: () => void;
  onToggleChecklistStep: (id: string, stepKey: HandoverStepKey) => void;
  onOpenHandoverDoc: (app: SaasAppItem) => void;
  onConfirmPaymentLocal: (id: string, paidMonth?: string) => void;
  onToggleStatusLocal: (id: string, nextStatus: SaasSystemStatus) => void;
  onAddQuotation: (draft: QuotationDraft) => { ok: boolean; error?: string };
  onUpdateQuotationStatus: (id: string, status: QuotationStatus) => void;
  onDeleteQuotation: (id: string) => void;
  onOpenQuotationDoc: (id: string) => void;
  onCreateOrUpdateInvoice: (
    app: SaasAppItem,
    billingMonth: string,
    status: BillingRecordStatus,
    openPdfAfter?: boolean
  ) => void;
  onToggleBillingStatus: (record: BillingRecord) => void;
  onDeleteBillingRecord: (id: string) => void;
  onOpenInvoiceDoc: (id: string) => void;
  onSetMaStatus: (appId: string, state: MaFollowUpState) => void;
  onAddFuturePlan: (draft: {
    title: string;
    category: FuturePlanCategory;
    targetNote: string;
  }) => { ok: boolean; error?: string };
  onCycleFuturePlanStage: (id: string) => void;
  onDeleteFuturePlan: (id: string) => void;
  onOpenAgreement: (draft: AgreementDraftInput) => void;
  onSavePaymentProfile: (draft: PaymentProfile) => { ok: boolean; error?: string };
  onAddExpense: (draft: {
    date: string;
    category: ExpenseCategory;
    description: string;
    amountThb: number;
  }) => { ok: boolean; error?: string };
  onDeleteExpense: (id: string) => void;
  onAddPipelineJob: (draft: Omit<PipelineJobItem, 'id'>) => { ok: boolean; error?: string };
  onMovePipelineStage: (id: string, stage: PipelineStage) => void;
  onDeletePipelineJob: (id: string) => void;
  onAddMilestone: (
    draft: Omit<MilestonePaymentItem, 'id' | 'status' | 'paidAt'>
  ) => { ok: boolean; error?: string };
  onToggleMilestonePaid: (id: string) => void;
  onDeleteMilestone: (id: string) => void;
  onAddSupportTicket: (
    draft: Omit<SupportTicketItem, 'id' | 'status' | 'reportedDate'>
  ) => { ok: boolean; error?: string };
  onCycleSupportTicketStatus: (id: string) => void;
  onDeleteSupportTicket: (id: string) => void;
  onAddAppLink: (draft: Omit<AppLauncherItem, 'id'>) => { ok: boolean; error?: string };
  onDeleteAppLink: (id: string) => void;
  onToggleTemplateStep: (templateId: string, stepId: string) => void;
  onResetTemplateSteps: (templateId: string) => void;
  onAddSetupTemplate: (draft: {
    title: string;
    category: string;
    stepsText: string;
  }) => { ok: boolean; error?: string };
  onDeleteSetupTemplate: (id: string) => void;
  liveStatsEndpoint?: string;
  onSaveLiveStatsEndpoint: (url: string) => { ok: boolean; error?: string };
  onRenewMaAndOpenInvoice: (app: SaasAppItem, renewalFeeThb: number) => void;
  motorcycles: MotorcycleItem[];
  motoContracts: InstallmentContractItem[];
  motoBookings: MotorcycleBookingItem[];
  motoApiUrl?: string;
  motoSheetName?: string;
  motoSheetUrl?: string;
  motoSecretKey: string;
  isSyncingMotoGas: boolean;
  onAddMotorcycle: (draft: MotorcycleDraft) => { ok: boolean; error?: string };
  onUpdateMotorcycle: (
    id: string,
    draft: MotorcycleDraft
  ) => { ok: boolean; error?: string };
  onImportMotorcycles: (
    items: MotorcycleItem[]
  ) => { ok: boolean; error?: string };
  onDeleteMotorcycle: (id: string) => void;
  onApproveMotoBooking: (bookingId: string) => void;
  onCancelMotoBooking: (bookingId: string) => void;
  onAddMotoContract: (
    draft: InstallmentContractDraft,
    sourceBookingId?: string
  ) => { ok: boolean; error?: string };
  onRecordMotoPaymentWithSlip: (
    contractId: string,
    input: RecordPaymentSlipInput
  ) => Promise<{ ok: boolean; error?: string; slipDriveUrl?: string }>;
  onApproveMotoPendingSlip: (contractId: string, submissionId: string) => void;
  onDeleteMotoContract: (contractId: string) => void;
  onOpenMotoInstallmentInvoice: (contract: InstallmentContractItem) => void;
  onOpenMotoHirePurchaseContract: (contract: InstallmentContractItem) => void;
  onOpenMotoReceipt: (
    contract: InstallmentContractItem,
    record: InstallmentPaymentRecord
  ) => void;
  onPreviewMotoCustomerPortal: (contract: InstallmentContractItem) => void;
  onSaveMotoApiConfig: (
    url: string,
    secretKey: string,
    sheetName?: string,
    sheetUrl?: string
  ) => Promise<{ ok: boolean; message: string }>;
  onUpdateMotoSheetMeta: (sheetName: string, sheetUrl: string) => void;
  onRotateMotoSecretKey: (
    currentKey: string,
    newKey: string,
    confirmKey: string
  ) => Promise<{ ok: boolean; message: string; appliedSecretKey?: string }>;
  onPushSyncMotoGas: () => Promise<{ ok: boolean; message: string }>;
  onPullSyncMotoGas: () => Promise<{ ok: boolean; message: string }>;
  // Surplus Store & Mail-in Repair Hub props
  surplusProducts: SurplusProduct[];
  surplusOrders: SurplusOrder[];
  repairJobs: RepairJob[];
  commerceApiUrl?: string;
  commerceSheetName?: string;
  commerceSheetUrl?: string;
  commerceSecretKey: string;
  isSyncingCommerceGas: boolean;
  onAddSurplusProduct: (draft: SurplusProductDraft) => { ok: boolean; error?: string };
  onUpdateSurplusProduct: (
    id: string,
    draft: SurplusProductDraft
  ) => { ok: boolean; error?: string };
  onImportGearProducts: (
    items: GearProductItem[]
  ) => { ok: boolean; error?: string };
  onDeleteSurplusProduct: (id: string) => void;
  onConfirmSurplusOrder: (orderId: string) => void;
  onCancelSurplusOrderRestoreStock: (orderId: string) => void;
  onSaveSurplusOrderTracking: (
    orderId: string,
    trackingNo: string,
    carrierName?: string
  ) => void;
  onCreateChannelOrder?: (
    draft: ChannelOrderDraft
  ) => { ok: boolean; error?: string; createdOrder?: SurplusOrder };
  onAddRepairJob: (draft: RepairJobDraft) => { ok: boolean; error?: string };
  onUpdateRepairJob: (
    jobId: string,
    patch: Partial<
      Pick<
        RepairJob,
        | 'status'
        | 'quoteNote'
        | 'repairDetail'
        | 'repairFeeThb'
        | 'returnShippingFeeThb'
        | 'testMediaUrl'
        | 'isPaid'
        | 'trackingNo'
        | 'carrierName'
      >
    >
  ) => void;
  onDeleteRepairJob: (jobId: string) => void;
  onSaveCommerceApiConfig: (
    url: string,
    secretKey: string,
    sheetName?: string,
    sheetUrl?: string
  ) => Promise<{ ok: boolean; message: string }>;
  onUpdateCommerceSheetMeta: (sheetName: string, sheetUrl: string) => void;
  onRotateCommerceSecretKey: (
    currentKey: string,
    newKey: string,
    confirmKey: string
  ) => Promise<{ ok: boolean; message: string; appliedSecretKey?: string }>;
  onPushSyncCommerceGas: () => Promise<{ ok: boolean; message: string }>;
  onPullSyncCommerceGas: () => Promise<{ ok: boolean; message: string }>;
  // Consignment (ฝากขาย) props
  consignments: ConsignmentSubmission[];
  consignmentRates: ConsignmentRatesConfig;
  onUpdateConsignmentRates: (next: ConsignmentRatesConfig) => void;
  onAddOwnerConsignment?: (
    draft: ConsignmentDraft,
    autoPublish?: boolean
  ) => { ok: boolean; error?: string; created?: ConsignmentSubmission; publishedLabel?: string };
  onApprovePublishConsignment: (
    id: string,
    overrides: { askingPriceThb: number; commissionRatePct: number; ownerNote?: string }
  ) => { ok: boolean; error?: string; publishedLabel?: string };
  onMarkConsignmentSold: (id: string) => void;
  onMarkConsignmentPaidOut: (id: string) => void;
  onRejectConsignment: (id: string, ownerNote?: string) => void;
  onDeleteConsignment: (id: string) => void;
  // Code Rental Subscriptions props
  subscriptions?: CodeSubscriptionItem[];
  onApproveSubscription?: (id: string) => void;
  onExtendSubscription?: (id: string, extraDays: number) => void;
  onSwitchSubscriptionCycle?: (id: string, nextCycle: SubscriptionBillingCycle) => void;
  onToggleSubscriptionSuspend?: (id: string) => void;
  onAddManualSubscription?: (
    draft: ManualCodeSubscriptionDraft
  ) => { ok: boolean; error?: string };
  onDeleteSubscription?: (id: string) => void;
  // Dynamic Apps Registry props
  appsRegistry?: AppRegistryItem[];
  onUpsertRegistryApp?: (
    draft: AppRegistryDraft,
    editingAppId?: string | null
  ) => { ok: boolean; error?: string };
  onDeleteRegistryApp?: (appId: string) => void;
  onToggleRegistryAppVisibility?: (appId: string) => void;
  siteConfig?: SiteConfig;
  siteContent?: SiteContent;
  onUpdateSiteConfig?: (next: SiteConfig) => void;
  onUpdateSiteContent?: (next: SiteContent) => void;
  onChangePassword: (
    currentPw: string,
    newPw: string,
    confirmPw: string
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  onUpdateProfile: (draft: ProfileOverrides) => { ok: boolean; error?: string };
  onUploadResumePdf: (dataUrl: string, fileName: string) => void;
  onClearResumePdf: () => void;
  onExportStandaloneHtml: () => Promise<void> | void;
  onLockOwnerMode: () => void;
  onResetSystemData: () => void;
  embeddedInAppShell?: boolean;
  onNavigateOwnerTab?: (
    navId: 'owner_sales' | 'owner_repairs' | 'owner_client_portal' | 'owner_backup'
  ) => void;
  externalNavTarget?: {
    tab: OwnerWorkspaceTabId;
    cmsSection?: 'billing' | 'clients' | 'settings';
    settingsSection?:
      | 'sheets_codegs'
      | 'storefront'
      | 'staff_control'
      | 'backup_security'
      | 'profile_tools';
    nonce?: number;
  } | null;
}

function makeEmptyDraft(dealType: DealType = 'ONE_TIME'): SaasAppDraft {
  return {
    dealType,
    appName: '',
    companyName: '',
    clientContact: '',
    projectNotes: '',
    salePriceThb: 15000,
    handoverDate: getTodayIsoDate(),
    warrantyDays: 30,
    monthlyFeeThb: 3000,
    dueDay: 5,
    maEndDate: '',
    maRenewalFeeThb: undefined,
  };
}

function formatThb(amount: number): string {
  return `฿${(Number(amount) || 0).toLocaleString('th-TH')}`;
}

export function OwnerSaasControlSection({
  profile,
  customResumeFileName,
  apps,
  extras,
  hub,
  serviceCatalog,
  backupReminder,
  onViewPortfolioEdit,
  onAddApp,
  onUpdateApp,
  onDeleteApp,
  onReplaceWorkspace,
  onMarkBackupCompleted,
  onToggleChecklistStep,
  onOpenHandoverDoc,
  onConfirmPaymentLocal,
  onToggleStatusLocal,
  onAddQuotation,
  onUpdateQuotationStatus,
  onDeleteQuotation,
  onOpenQuotationDoc,
  onCreateOrUpdateInvoice,
  onToggleBillingStatus,
  onDeleteBillingRecord,
  onOpenInvoiceDoc,
  onSetMaStatus,
  onAddFuturePlan,
  onCycleFuturePlanStage,
  onDeleteFuturePlan,
  onOpenAgreement,
  onSavePaymentProfile,
  onAddExpense,
  onDeleteExpense,
  onAddPipelineJob,
  onMovePipelineStage,
  onDeletePipelineJob,
  onAddMilestone,
  onToggleMilestonePaid,
  onDeleteMilestone,
  onAddSupportTicket,
  onCycleSupportTicketStatus,
  onDeleteSupportTicket,
  onAddAppLink,
  onDeleteAppLink,
  onToggleTemplateStep,
  onResetTemplateSteps,
  onAddSetupTemplate,
  onDeleteSetupTemplate,
  liveStatsEndpoint,
  onSaveLiveStatsEndpoint,
  onRenewMaAndOpenInvoice,
  motorcycles,
  motoContracts,
  motoBookings,
  motoApiUrl,
  motoSheetName,
  motoSheetUrl,
  motoSecretKey,
  isSyncingMotoGas,
  onAddMotorcycle,
  onUpdateMotorcycle,
  onImportMotorcycles,
  onDeleteMotorcycle,
  onApproveMotoBooking,
  onCancelMotoBooking,
  onAddMotoContract,
  onRecordMotoPaymentWithSlip,
  onApproveMotoPendingSlip,
  onDeleteMotoContract,
  onOpenMotoInstallmentInvoice,
  onOpenMotoHirePurchaseContract,
  onOpenMotoReceipt,
  onPreviewMotoCustomerPortal,
  onSaveMotoApiConfig,
  onUpdateMotoSheetMeta,
  onRotateMotoSecretKey,
  onPushSyncMotoGas,
  onPullSyncMotoGas,
  surplusProducts,
  surplusOrders,
  repairJobs,
  commerceApiUrl,
  commerceSheetName,
  commerceSheetUrl,
  commerceSecretKey,
  isSyncingCommerceGas,
  onAddSurplusProduct,
  onUpdateSurplusProduct,
  onImportGearProducts,
  onDeleteSurplusProduct,
  onConfirmSurplusOrder,
  onCancelSurplusOrderRestoreStock,
  onSaveSurplusOrderTracking,
  onCreateChannelOrder,
  onAddRepairJob,
  onUpdateRepairJob,
  onDeleteRepairJob,
  onSaveCommerceApiConfig,
  onUpdateCommerceSheetMeta,
  onRotateCommerceSecretKey,
  onPushSyncCommerceGas,
  onPullSyncCommerceGas,
  consignments,
  consignmentRates,
  onUpdateConsignmentRates,
  onAddOwnerConsignment,
  onApprovePublishConsignment,
  onMarkConsignmentSold,
  onMarkConsignmentPaidOut,
  onRejectConsignment,
  onDeleteConsignment,
  subscriptions = [],
  onApproveSubscription,
  onExtendSubscription,
  onSwitchSubscriptionCycle,
  onToggleSubscriptionSuspend,
  onAddManualSubscription,
  onDeleteSubscription,
  appsRegistry = [],
  onUpsertRegistryApp,
  onDeleteRegistryApp,
  onToggleRegistryAppVisibility,
  siteConfig = DEFAULT_SITE_CONFIG,
  siteContent = DEFAULT_SITE_CONTENT,
  onUpdateSiteConfig,
  onUpdateSiteContent,
  onChangePassword,
  onUpdateProfile,
  onUploadResumePdf,
  onClearResumePdf,
  onExportStandaloneHtml,
  onLockOwnerMode,
  onResetSystemData,
  embeddedInAppShell = false,
  onNavigateOwnerTab,
  externalNavTarget = null,
}: OwnerSaasControlSectionProps) {
  const [activeTab, setActiveTab] = useState<OwnerWorkspaceTabId>(() => {
    try {
      const saved = window.sessionStorage.getItem('owner_workspace_active_tab_v1');
      if (
        saved === 'dashboard' ||
        saved === 'sales' ||
        saved === 'repairs' ||
        saved === 'affiliate' ||
        saved === 'vehicles' ||
        saved === 'cms'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'dashboard';
  });
  const [pendingJsonRestore, setPendingJsonRestore] = useState<{
    fileName: string;
    apps: SaasAppItem[];
    extras?: OwnerWorkspaceExtras;
    hub?: OwnerHubData;
    serviceCatalog?: ServiceOfferItem[];
    motoWorkspace?: StoredMotorcycleWorkspace;
    commerceHub?: StoredCommerceHubState;
    siteConfig?: SiteConfig;
    siteContent?: SiteContent;
  } | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [salesSection, setSalesSection] = useState<'orders' | 'products' | 'consignment'>('orders');
  const [vehicleSection, setVehicleSection] = useState<
    'motorcycles' | 'subscriptions' | 'clients' | 'billing'
  >('motorcycles');
  const [cmsSection, setCmsSection] = useState<'billing' | 'clients' | 'settings'>('settings');
  const [maAlertExpanded, setMaAlertExpanded] = useState(false);
  const [billingSection, setBillingSection] = useState<'quotations' | 'invoices' | 'finance'>(
    'quotations'
  );
  const [clientsSection, setClientsSection] = useState<
    'projects' | 'apps_registry' | 'campaigns' | 'pipeline' | 'support' | 'ma'
  >('projects');
  const [settingsSection, setSettingsSection] = useState<
    'sheets_codegs' | 'storefront' | 'staff_control' | 'backup_security' | 'profile_tools'
  >(() => {
    try {
      const saved = window.sessionStorage.getItem('owner_workspace_settings_sec_v1');
      if (
        saved === 'sheets_codegs' ||
        saved === 'storefront' ||
        saved === 'staff_control' ||
        saved === 'backup_security' ||
        saved === 'profile_tools'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'sheets_codegs';
  });
  useEffect(() => {
    if (!externalNavTarget) return;
    setActiveTab(externalNavTarget.tab);
    if (externalNavTarget.cmsSection) {
      setCmsSection(externalNavTarget.cmsSection);
    }
    if (externalNavTarget.settingsSection) {
      setSettingsSection(externalNavTarget.settingsSection);
    }
  }, [externalNavTarget]);

  const [dealFilter, setDealFilter] = useState<'ALL' | DealType>('ALL');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SaasAppDraft>(() => makeEmptyDraft('ONE_TIME'));
  const [formError, setFormError] = useState<string | null>(null);
  const [setupGenApp, setSetupGenApp] = useState<SaasAppItem | null>(null);
  const [codeGsModalOpen, setCodeGsModalOpen] = useState(false);
  const [codeGsDefaultTab, setCodeGsDefaultTab] = useState<'commerce' | 'motorcycle' | 'unified'>(
    'unified'
  );
  const [commerceUrlInput, setCommerceUrlInput] = useState(commerceApiUrl || '');
  const [commerceSecretInput, setCommerceSecretInput] = useState(commerceSecretKey || '');
  const [showCommerceSecret, setShowCommerceSecret] = useState(false);
  const [commerceSheetNameInput, setCommerceSheetNameInput] = useState(commerceSheetName || '');
  const [sheetUrlInput, setSheetUrlInput] = useState<string>(() => {
    if (commerceSheetUrl) return commerceSheetUrl;
    return safeStorageGetString('owner_google_sheet_url_v1', '');
  });
  const [commerceRotateOpen, setCommerceRotateOpen] = useState(false);
  const [commerceRotateCurrent, setCommerceRotateCurrent] = useState('');
  const [commerceRotateNew, setCommerceRotateNew] = useState('');
  const [commerceRotateConfirm, setCommerceRotateConfirm] = useState('');
  const [commerceRotateBusy, setCommerceRotateBusy] = useState(false);
  const [commerceRotateCopied, setCommerceRotateCopied] = useState(false);
  const [commerceRotateMsg, setCommerceRotateMsg] = useState<string | null>(null);
  const [commerceRotateErr, setCommerceRotateErr] = useState<string | null>(null);
  const [commerceSyncMsg, setCommerceSyncMsg] = useState<string | null>(null);
  const [confirmPushGuardOpen, setConfirmPushGuardOpen] = useState(false);
  const [bookingDepositInput, setBookingDepositInput] = useState<number>(
    extras.paymentProfile.motoBookingDepositThb
  );
  const [bookingDepositMsg, setBookingDepositMsg] = useState<string | null>(null);
  const [bookingDepositErr, setBookingDepositErr] = useState<string | null>(null);
  const [announcementDraft, setAnnouncementDraft] = useState(siteConfig.announcementText);
  const [siteControlNotice, setSiteControlNotice] = useState<string | null>(null);
  const [copiedDirectTab, setCopiedDirectTab] = useState<string | null>(null);

  const [repairAddressDraft, setRepairAddressDraft] = useState(siteConfig.repairShopAddress);
  const [repairAddressNotice, setRepairAddressNotice] = useState<string | null>(null);
  const [staffAppUrlDraft, setStaffAppUrlDraft] = useState(siteConfig.staffAppUrl);

  useEffect(() => {
    setBookingDepositInput(extras.paymentProfile.motoBookingDepositThb);
  }, [extras.paymentProfile.motoBookingDepositThb]);

  useEffect(() => {
    setAnnouncementDraft(siteConfig.announcementText);
  }, [siteConfig.announcementText]);

  useEffect(() => {
    setRepairAddressDraft(siteConfig.repairShopAddress);
  }, [siteConfig.repairShopAddress]);

  useEffect(() => {
    setStaffAppUrlDraft(siteConfig.staffAppUrl);
  }, [siteConfig.staffAppUrl]);

  useEffect(() => {
    setCommerceUrlInput(commerceApiUrl || '');
  }, [commerceApiUrl]);

  useEffect(() => {
    setCommerceSecretInput(commerceSecretKey || '');
  }, [commerceSecretKey]);

  useEffect(() => {
    setCommerceSheetNameInput(commerceSheetName || '');
  }, [commerceSheetName]);

  useEffect(() => {
    if (commerceSheetUrl) {
      setSheetUrlInput(commerceSheetUrl);
    }
  }, [commerceSheetUrl]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem('owner_workspace_active_tab_v1', activeTab);
    } catch {
      // Ignore storage errors
    }
  }, [activeTab]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem('owner_workspace_settings_sec_v1', settingsSection);
    } catch {
      // Ignore storage errors
    }
  }, [settingsSection]);

  const [bannerNotice, setBannerNotice] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const summary = computeSaasSummary(apps);
  const visibleProjects = filterProjectsByDealType(apps, dealFilter);
  const warrantyAlerts = getWarrantyAlerts(apps, extras.maStatusByAppId);
  const maRenewalAlerts = computeMaRenewalAlerts(apps, extras.maStatusByAppId);
  const urgentMaCount = maRenewalAlerts.length;
  const collectedTotal = computeBillingCollectedTotal(extras.billingHistory);

  const openAddForm = () => {
    setActiveTab('cms');
    setCmsSection('clients');
    setClientsSection('projects');
    setEditingId(null);
    setDraft(makeEmptyDraft(dealFilter === 'MONTHLY_SAAS' ? 'MONTHLY_SAAS' : 'ONE_TIME'));
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (app: SaasAppItem) => {
    setActiveTab('cms');
    setCmsSection('clients');
    setClientsSection('projects');
    setEditingId(app.id);
    setDraft({
      dealType: app.dealType,
      appName: app.appName,
      companyName: app.companyName,
      clientContact: app.clientContact || '',
      projectNotes: app.projectNotes || '',
      salePriceThb: app.salePriceThb,
      handoverDate: app.handoverDate || getTodayIsoDate(),
      warrantyDays: app.warrantyDays || 30,
      monthlyFeeThb: app.monthlyFeeThb,
      dueDay: app.dueDay,
      maEndDate: app.maEndDate || '',
      maRenewalFeeThb: app.maRenewalFeeThb,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const res = editingId ? onUpdateApp(editingId, draft) : onAddApp(draft);
    if (!res.ok) {
      setFormError(res.error || 'กรุณาตรวจสอบข้อมูลให้ครบถ้วน');
      return;
    }
    setFormError(null);
    setFormOpen(false);
    setEditingId(null);
    setDraft(makeEmptyDraft('ONE_TIME'));
    setBannerError(null);
    setBannerNotice(
      editingId ? 'บันทึกการแก้ไขโปรเจคแล้ว' : 'เพิ่มลูกค้า/ระบบใหม่เรียบร้อยแล้ว'
    );
  };

  const handleConfirmPayment = (app: SaasAppItem) => {
    const currentMonth = getCurrentYearMonth();
    setBannerError(null);
    onConfirmPaymentLocal(app.id, currentMonth);
    setBannerNotice(`บันทึกการรับชำระเดือนนี้ให้ "${app.companyName}" เรียบร้อยแล้ว`);
  };

  const handleToggleStatus = (app: SaasAppItem) => {
    const nextStatus: SaasSystemStatus =
      app.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setBannerError(null);
    onToggleStatusLocal(app.id, nextStatus);
    setBannerNotice(
      nextStatus === 'SUSPENDED'
        ? `เปลี่ยนสถานะ "${app.appName}" เป็น SUSPENDED แล้ว`
        : `เปิดสถานะ "${app.appName}" เป็น ACTIVE แล้ว`
    );
  };

  const handleExportJson = () => {
    const baseObj = safeJsonParse<Record<string, unknown>>(
      exportFullOwnerBackupJson(apps, extras, hub, serviceCatalog),
      {}
    );
    const fullBackup = {
      ...baseObj,
      siteConfig,
      siteContent,
      motoWorkspace: {
        motorcycles,
        contracts: motoContracts,
        bookings: motoBookings,
        motoApiUrl,
        motoSheetName,
        motoSheetUrl,
      },
      commerceHub: {
        products: surplusProducts,
        orders: surplusOrders,
        repairJobs,
        commerceApiUrl,
        commerceSheetName,
        commerceSheetUrl,
      },
    };
    const json = JSON.stringify(fullBackup, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `owner-workspace-backup-${getCurrentYearMonth()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onMarkBackupCompleted();
    setBannerError(null);
    setBannerNotice(
      'สำรองข้อมูลทั้งหมด (คลังอะไหล่ + งานซ่อม + โชว์รูมรถมือ 2 + สัญญา + ตั้งค่าหน้าเว็บ) เป็นไฟล์ .json เรียบร้อยแล้ว'
    );
  };

  const handleImportJson = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setBannerError('ไฟล์สำรองข้อมูลมีขนาดใหญ่เกินไป (จำกัด 5 MB)');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const parsedApps = parseSaasImportJson(reader.result);
      if (!parsedApps.ok || !parsedApps.value) {
        setBannerError(parsedApps.error || 'นำเข้าไฟล์ JSON ไม่สำเร็จ');
        return;
      }

      let importedExtras: OwnerWorkspaceExtras | undefined;
      let importedHub: OwnerHubData | undefined;
      let importedCatalog: ServiceOfferItem[] | undefined;
      let importedMoto: StoredMotorcycleWorkspace | undefined;
      let importedCommerce: StoredCommerceHubState | undefined;
      let importedSiteConfig: SiteConfig | undefined;
      let importedSiteContent: SiteContent | undefined;
      try {
        const rawObj = safeJsonParse<{
          extras?: unknown;
          hub?: unknown;
          serviceCatalog?: unknown;
          motoWorkspace?: unknown;
          commerceHub?: unknown;
          siteConfig?: unknown;
          siteContent?: unknown;
        } | null>(reader.result, null);
        if (rawObj && typeof rawObj === 'object') {
          if (rawObj.extras) {
            importedExtras = parseStoredOwnerExtras(JSON.stringify(rawObj.extras));
          }
          if (rawObj.hub) {
            importedHub = parseStoredOwnerHub(JSON.stringify(rawObj.hub));
          }
          if (Array.isArray(rawObj.serviceCatalog) && rawObj.serviceCatalog.length > 0) {
            importedCatalog = rawObj.serviceCatalog as ServiceOfferItem[];
          }
          if (rawObj.motoWorkspace) {
            importedMoto = parseStoredMotorcycleWorkspace(JSON.stringify(rawObj.motoWorkspace));
          }
          if (rawObj.commerceHub) {
            importedCommerce = parseStoredCommerceHubState(JSON.stringify(rawObj.commerceHub));
          }
          if (rawObj.siteConfig && typeof rawObj.siteConfig === 'object') {
            importedSiteConfig = validateSiteConfig(rawObj.siteConfig as Partial<SiteConfig>);
          }
          if (rawObj.siteContent && typeof rawObj.siteContent === 'object') {
            importedSiteContent = parseSiteContent(JSON.stringify(rawObj.siteContent));
          }
        }
      } catch {
        importedExtras = undefined;
      }

      setPendingJsonRestore({
        fileName: file.name,
        apps: parsedApps.value,
        extras: importedExtras,
        hub: importedHub,
        serviceCatalog: importedCatalog,
        motoWorkspace: importedMoto,
        commerceHub: importedCommerce,
        siteConfig: importedSiteConfig,
        siteContent: importedSiteContent,
      });
    };
    reader.readAsText(file);
  };

  const handleConfirmJsonRestore = () => {
    if (!pendingJsonRestore) return;
    onReplaceWorkspace(
      pendingJsonRestore.apps,
      pendingJsonRestore.extras,
      pendingJsonRestore.hub,
      pendingJsonRestore.serviceCatalog,
      pendingJsonRestore.motoWorkspace,
      pendingJsonRestore.commerceHub,
      pendingJsonRestore.siteConfig,
      pendingJsonRestore.siteContent
    );
    setBannerError(null);
    setBannerNotice(
      `กู้คืนข้อมูลจากไฟล์ ${pendingJsonRestore.fileName} สำเร็จ (${pendingJsonRestore.apps.length} โปรเจกต์)`
    );
    setPendingJsonRestore(null);
  };

  const handleRequestResetSystemData = () => {
    setConfirmResetOpen(true);
  };

  const openAgreementFromQuotation = (q: QuotationItem) => {
    const isMonthly = q.optionFocus === 'MONTHLY_SAAS';
    onOpenAgreement({
      docRef: `AGR-${q.docNumber.replace(/^QT-/, '')}`,
      date: getTodayIsoDate(),
      clientName: q.clientName,
      clientContact: q.clientContact,
      projectTitle: q.projectTitle,
      dealMode: isMonthly ? 'MONTHLY_SAAS' : 'ONE_TIME',
      priceThb: isMonthly ? q.monthlyFeeThb : q.oneTimePriceThb,
      warrantyDays: 30,
      scopeSummary: q.scopeSummary,
    });
  };

  const openAgreementFromProject = (app: SaasAppItem) => {
    const isMonthly = app.dealType === 'MONTHLY_SAAS';
    onOpenAgreement({
      docRef: `AGR-${getCurrentYearMonth().replace('-', '')}-${app.id.slice(-3).toUpperCase()}`,
      date: app.handoverDate || getTodayIsoDate(),
      clientName: app.companyName,
      clientContact: app.clientContact,
      projectTitle: app.appName,
      dealMode: isMonthly ? 'MONTHLY_SAAS' : 'ONE_TIME',
      priceThb: isMonthly ? app.monthlyFeeThb : app.salePriceThb,
      warrantyDays: app.warrantyDays || 30,
      scopeSummary:
        app.projectNotes ||
        'ระบบ Web App แจ้งซ่อมอาคาร, แผน PM, คลังอะไหล่ และแจ้งเตือน LINE OA พร้อมติดตั้งบนบัญชีลูกค้า',
    });
  };

  const pendingSurplusCount = surplusOrders.filter((o) => o.status === 'PENDING_SLIP').length;
  const pendingRepairsCount = countPendingRepairNotifications(repairJobs);
  const pendingMotoCount =
    motoBookings.filter((b) => b.status === 'PENDING_VERIFY').length +
    motoContracts.reduce(
      (sum, c) =>
        sum + (c.pendingSlips || []).filter((s) => s.status === 'PENDING_REVIEW').length,
      0
    );
  const pendingConsignmentsCount = consignments.filter(
    (c) => c.status === 'PENDING_REVIEW'
  ).length;
  const pendingSubscriptionsCount = countPendingSubscriptions(subscriptions);
  const pendingLeadQuotationsCount = extras.quotations.filter((q) => q.stage === 'LEAD').length;

  const workspaceTabs: Array<{
    id: OwnerWorkspaceTabId;
    label: string;
    icon: typeof FolderKanban;
    badgeCount?: number;
  }> = [
    {
      id: 'sales',
      label: '1. ขาย & ออเดอร์',
      icon: ShoppingBag,
      badgeCount: pendingSurplusCount + pendingConsignmentsCount,
    },
    { id: 'repairs', label: '2. งานซ่อมพัสดุ', icon: Wrench, badgeCount: pendingRepairsCount },
    { id: 'affiliate', label: '3. ร้านแนะนำ Affiliate', icon: Tag },
    {
      id: 'vehicles',
      label: '4. โชว์รูม/ซอฟต์แวร์',
      icon: Bike,
      badgeCount: pendingMotoCount + pendingSubscriptionsCount + pendingLeadQuotationsCount,
    },
    {
      id: 'cms',
      label: '5. สำรองข้อมูล & Code.gs',
      icon: Settings,
    },
  ];

  return (
    <section
      id="owner-saas-control"
      data-testid="owner-saas-control"
      aria-label="ศูนย์จัดการหลังบ้าน"
      className={embeddedInAppShell ? 'bg-[#F4F7FB] no-print' : 'min-h-screen bg-[#F4F7FB] no-print'}
    >
      {/* Minimalist Top Bar for Dedicated Owner Workspace */}
      {!embeddedInAppShell ? (
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 min-h-16 py-2 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <span className="font-display text-base font-bold text-navy-900 truncate">
                ระบบจัดการหลังบ้าน
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="hidden sm:inline text-xs text-slate-500 truncate">
                {profile.fullName}
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                data-testid="owner-open-codegs-modal-btn"
                onClick={() => {
                  setCodeGsDefaultTab('unified');
                  setCodeGsModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap"
              >
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">คัดลอกโค้ด Code.gs</span>
                <span className="sm:hidden">Code.gs</span>
              </button>

              <button
                type="button"
                data-testid="owner-switch-portfolio-btn"
                onClick={onViewPortfolioEdit}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">แก้ไขหน้า Portfolio</span>
                <span className="sm:hidden">หน้าเว็บ</span>
              </button>

              <button
                type="button"
                data-testid="owner-header-lock-btn"
                onClick={onLockOwnerMode}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">ออกจากระบบ</span>
                <span className="sm:hidden">ออก</span>
              </button>
            </div>
            {activeTab === 'sales' && (
              <div className="flex gap-2 text-xs">
                <button type="button" onClick={() => setSalesSection('orders')}
                  className={salesSection === 'orders' ? 'font-semibold text-[#0F244A]' : 'text-slate-500'}>
                  รอตรวจสลิป
                </button>
                <button type="button" onClick={() => setSalesSection('products')}
                  className={salesSection === 'products' ? 'font-semibold text-[#0F244A]' : 'text-slate-500'}>
                  คลังสินค้า
                </button>
                <button type="button" onClick={() => setSalesSection('consignment')}
                  className={salesSection === 'consignment' ? 'font-semibold text-[#0F244A]' : 'text-slate-500'}>
                  รับฝากขาย
                </button>
              </div>
            )}
            {activeTab === 'vehicles' && (
              <div className="flex flex-wrap gap-2 text-xs">
                <button type="button" onClick={() => setVehicleSection('motorcycles')}
                  className={vehicleSection === 'motorcycles' ? 'font-semibold text-[#0F244A]' : 'text-slate-500'}>
                  รถ &amp; ผ่อน
                </button>
                <button type="button" onClick={() => setVehicleSection('subscriptions')}
                  className={vehicleSection === 'subscriptions' ? 'font-semibold text-[#0F244A]' : 'text-slate-500'}>
                  เช่าโค้ด &amp; สมาชิก
                </button>
                <button type="button" onClick={() => setVehicleSection('clients')}
                  className={vehicleSection === 'clients' ? 'font-semibold text-[#0F244A]' : 'text-slate-500'}>
                  ลูกค้า &amp; ระบบ
                </button>
                <button type="button" onClick={() => setVehicleSection('billing')}
                  className={vehicleSection === 'billing' ? 'font-semibold text-[#0F244A]' : 'text-slate-500'}>
                  ออกบิล &amp; เอกสาร
                </button>
              </div>
            )}
          </div>
        </header>
      ) : null}

      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-28 lg:pb-10 space-y-5">
        {activeTab === 'dashboard' && (
          <OwnerBusinessDashboard
            orders={surplusOrders}
            products={surplusProducts}
            repairJobs={repairJobs}
            billingHistory={extras.billingHistory}
            isSyncing={isSyncingCommerceGas}
            lastBackupAt={hub.lastBackupAt}
            unsavedChanges={hub.unsavedChangesSinceBackup}
            onRetrySync={commerceApiUrl ? () => void onPullSyncCommerceGas() : undefined}
            onGoSales={() => {
              if (onNavigateOwnerTab) onNavigateOwnerTab('owner_sales');
              else setActiveTab('sales');
            }}
            onGoRepairs={() => {
              if (onNavigateOwnerTab) onNavigateOwnerTab('owner_repairs');
              else setActiveTab('repairs');
            }}
            onGoClientPortal={() => {
              if (onNavigateOwnerTab) onNavigateOwnerTab('owner_client_portal');
            }}
            onGoBackup={() => {
              if (onNavigateOwnerTab) onNavigateOwnerTab('owner_backup');
              else {
                setActiveTab('cms');
                setCmsSection('settings');
                setSettingsSection('backup_security');
              }
            }}
          />
        )}

        {/* TechFlow Navy Gradient Banner + 2x2 / 4-Col KPI Grid */}
        {activeTab !== 'dashboard' && (
        <div
          data-testid="owner-kpi-banner"
          className="rounded-2xl bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] p-4 sm:p-5 text-white shadow-sm space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-wider uppercase text-blue-200">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>TechFlow Owner Console</span>
              </div>
              <h2 className="font-display text-base sm:text-lg font-extrabold tracking-tight text-white mt-0.5">
                ภาพรวมระบบหลังบ้าน
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid={backupReminder.shouldRemind ? 'backup-reminder-banner' : 'owner-kpi-backup-btn'}
                onClick={handleExportJson}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                  backupReminder.shouldRemind
                    ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-xs'
                    : 'bg-blue-600 hover:bg-blue-500 text-white shadow-xs'
                }`}
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>สำรอง .json</span>
              </button>
              <button
                type="button"
                data-testid="owner-open-codegs-modal-btn"
                onClick={() => {
                  setCodeGsDefaultTab('unified');
                  setCodeGsModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-100 bg-white/10 hover:bg-white/20 border border-white/15 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Code.gs</span>
              </button>
              <button
                type="button"
                data-testid="owner-switch-portfolio-btn"
                onClick={onViewPortfolioEdit}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/15 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>ดูหน้าร้าน</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-xs px-3.5 py-3">
              <p className="text-[11px] font-medium text-blue-200">ขายขาดรวม</p>
              <p className="mt-1 font-mono text-base sm:text-lg font-extrabold text-white tabular-nums truncate">
                {formatThb(summary.totalOneTimeSales)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-xs px-3.5 py-3">
              <p className="text-[11px] font-medium text-blue-200">รายเดือน (MRR)</p>
              <p className="mt-1 font-mono text-base sm:text-lg font-extrabold text-white tabular-nums truncate">
                {formatThb(summary.activeMrr)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-xs px-3.5 py-3">
              <p className="text-[11px] font-medium text-blue-200">บิลเก็บแล้ว</p>
              <p className="mt-1 font-mono text-base sm:text-lg font-extrabold text-emerald-300 tabular-nums truncate">
                {formatThb(collectedTotal)}
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/15 backdrop-blur-xs px-3.5 py-3">
              <p className="text-[11px] font-medium text-blue-200">เตือนสัญญา MA</p>
              <p
                className={`mt-1 font-mono text-base sm:text-lg font-extrabold tabular-nums truncate ${
                  urgentMaCount > 0 ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {urgentMaCount > 0 ? `${urgentMaCount} รายการ` : 'ปกติ'}
              </p>
            </div>
          </div>
        </div>
        )}

        {/* Single-Row Segmented Pill Bar (Only Sub-Tabs Needed for Current Owner Page) */}
        {!embeddedInAppShell && (
          <div
            role="tablist"
            aria-label="เมนูหลักระบบจัดการหลังบ้าน"
            className="flex items-center gap-1 border-b border-slate-200 overflow-x-auto"
          >
            {workspaceTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`owner-tab-btn-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-3 text-xs sm:text-[13px] font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-blue-600 text-[#0F244A]'
                      : 'border-transparent text-slate-500 hover:text-[#0F244A]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                  {tab.badgeCount && tab.badgeCount > 0 ? (
                    <span
                      data-testid={`owner-tab-badge-${tab.id}`}
                      className="ml-0.5 min-w-[18px] text-center px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-full bg-red-600 text-white"
                    >
                      {tab.badgeCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        {activeTab === 'sales' && (
          <div
            role="tablist"
            aria-label="เมนูย่อยขายและออเดอร์"
            className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm"
          >
            <button
              type="button"
              role="tab"
              aria-selected={salesSection === 'orders'}
              data-testid="surplus-subtab-orders"
              onClick={() => setSalesSection('orders')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                salesSection === 'orders'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F244A]'
              }`}
            >
              <span>รอตรวจสลิป ({surplusOrders.length})</span>
              {pendingSurplusCount > 0 && (
                <span
                  className={`inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                    salesSection === 'orders'
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {pendingSurplusCount}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={salesSection === 'products'}
              data-testid="surplus-subtab-products"
              onClick={() => setSalesSection('products')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                salesSection === 'products'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F244A]'
              }`}
            >
              <span>คลังสินค้า ({surplusProducts.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={salesSection === 'consignment'}
              data-testid="owner-subtab-consignment"
              onClick={() => setSalesSection('consignment')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                salesSection === 'consignment'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F244A]'
              }`}
            >
              <span>รับฝากขาย ({consignments.length})</span>
              {pendingConsignmentsCount > 0 && (
                <span
                  className={`inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                    salesSection === 'consignment'
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-50 text-amber-700'
                  }`}
                >
                  {pendingConsignmentsCount}
                </span>
              )}
            </button>
          </div>
        )}

        {activeTab === 'vehicles' && (
          <div
            role="tablist"
            aria-label="เมนูย่อยโชว์รูมและซอฟต์แวร์"
            className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm"
          >
            {(
              [
                { id: 'motorcycles', label: 'โชว์รูมรถ & ผ่อน', badge: pendingMotoCount },
                { id: 'subscriptions', label: 'เช่าโค้ด & สมาชิก', badge: pendingSubscriptionsCount },
                { id: 'clients', label: 'ลูกค้า & ระบบ', badge: 0 },
                { id: 'billing', label: 'ออกบิล & เอกสาร', badge: pendingLeadQuotationsCount },
              ] as const
            ).map((item) => {
              const active = vehicleSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`owner-showroom-sub-${item.id}`}
                  onClick={() => setVehicleSection(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F244A]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.badge > 0 && (
                    <span
                      className={`inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                        active ? 'bg-white/20 text-white' : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {activeTab === 'cms' && (
          <div
            role="tablist"
            aria-label="เมนูย่อยสำรองข้อมูลและตั้งค่า"
            className="flex items-center gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm"
          >
            {(
              [
                { id: 'backup_security', label: 'สำรองข้อมูล & PIN' },
                { id: 'sheets_codegs', label: 'Sheets & Code.gs' },
                { id: 'storefront', label: 'ตั้งค่าหน้าร้าน' },
                { id: 'staff_control', label: 'คุมแอปช่าง' },
                { id: 'profile_tools', label: 'โปรไฟล์ & เครื่องมือ' },
              ] as const
            ).map((item) => {
              const active = settingsSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`settings-sub-${item.id}`}
                  onClick={() => {
                    setCmsSection('settings');
                    setSettingsSection(item.id);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F244A]'
                  }`}
                >
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Status / Error Notices */}
        {bannerNotice && (
          <div
            role="status"
            className="bg-blue-50 border border-blue-200 rounded-2xl px-4 py-3 text-xs font-medium text-blue-800 flex items-center justify-between gap-3"
          >
            <span>{bannerNotice}</span>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              className="text-blue-700 hover:text-[#0F244A] font-semibold shrink-0 cursor-pointer"
            >
              ปิด
            </button>
          </div>
        )}
        {bannerError && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-2xl px-4 py-3 text-xs font-medium text-red-700 flex items-center gap-2"
          >
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{bannerError}</span>
          </div>
        )}

        {/* Collapsible MA Contract Renewal Alert Accordion (Collapsed by Default) */}
        {maRenewalAlerts.length > 0 && (
          <div
            data-testid="ma-renewal-alert-strip"
            role="region"
            aria-label="แจ้งเตือนสัญญาดูแลระบบ (MA) ใกล้หมดอายุ"
            className="bg-amber-50/80 border border-amber-200/80 rounded-2xl overflow-hidden shadow-xs"
          >
            <button
              type="button"
              data-testid="ma-renewal-alert-toggle"
              aria-expanded={maAlertExpanded}
              onClick={() => setMaAlertExpanded((prev) => !prev)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-amber-50 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0 text-xs font-semibold text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  เตือนสัญญา MA ใกล้ครบกำหนด ({maRenewalAlerts.length} รายการ)
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 shrink-0">
                <span>{maAlertExpanded ? 'ซ่อน' : 'ดูรายละเอียด'}</span>
                {maAlertExpanded ? (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                )}
              </span>
            </button>

            {maAlertExpanded && (
              <div className="border-t border-amber-200/70 px-4 py-2 divide-y divide-amber-200/60 bg-white/70">
                {maRenewalAlerts.map((alert) => (
                  <div
                    key={alert.app.id}
                    data-testid={`ma-alert-row-${alert.app.id}`}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[#0F244A]">{alert.app.companyName}</span>
                        <span className="text-slate-400" aria-hidden="true">·</span>
                        <span className="text-slate-700">{alert.app.appName}</span>
                      </div>
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          alert.isExpired
                            ? 'bg-red-50 text-red-700'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {alert.label}
                      </span>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="font-mono font-bold text-[#0F244A] tabular-nums">
                        {formatThb(alert.renewalFeeThb)}
                      </span>
                      <button
                        type="button"
                        data-testid={`ma-renew-bill-btn-${alert.app.id}`}
                        onClick={() => onRenewMaAndOpenInvoice(alert.app, alert.renewalFeeThb)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ต่ออายุ &amp; ออกบิล</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ================================================================
            TAB 7: ลูกค้า & ระบบ (แยกเมนูย่อยชัดเจนภายใต้ 4. โชว์รูม/ซอฟต์แวร์)
            ================================================================ */}
        {((activeTab === 'vehicles' && vehicleSection === 'clients') ||
          (activeTab === 'cms' && cmsSection === 'clients')) && (
          <div data-testid="owner-tab-clients" className="space-y-6">
            {/* Clean 4-item Sub-menu Bar */}
            <div
              role="tablist"
              aria-label="เมนูย่อยลูกค้าและระบบ"
              className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: 'projects', label: `โปรเจกต์ลูกค้า (${apps.length})` },
                  { id: 'apps_registry', label: `ศูนย์รวมแอป (${appsRegistry.length})` },
                  { id: 'campaigns', label: 'สร้างลิงก์แคมเปญ & UTM' },
                  { id: 'pipeline', label: `กระดานคิวงาน (${hub.pipelineJobs.length})` },
                  { id: 'support', label: `เคสแจ้งซ่อม & บั๊ก (${hub.supportTickets.length})` },
                  { id: 'ma', label: `ประกัน MA & แผนพัฒนา (${extras.futurePlans.length})` },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  role="tab"
                  aria-selected={clientsSection === sub.id}
                  data-testid={`clients-sub-${sub.id}`}
                  onClick={() => setClientsSection(sub.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    clientsSection === sub.id
                      ? 'bg-navy-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-navy-900 hover:bg-slate-100'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {clientsSection === 'projects' && (
            <div className="space-y-6">
            {/* Simple Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="กรองตามประเภทดีล"
                className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
              >
                {(
                  [
                    { id: 'ALL', label: `ทั้งหมด (${summary.totalApps})` },
                    { id: 'ONE_TIME', label: `ขายขาด (${summary.oneTimeCount})` },
                    { id: 'MONTHLY_SAAS', label: `รายเดือน (${summary.monthlyCount})` },
                  ] as const
                ).map((item) => {
                  const active = dealFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDealFilter(item.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-navy-900 font-semibold shadow-xs'
                          : 'text-slate-600 hover:text-navy-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="add-project-btn"
                onClick={openAddForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>เพิ่มลูกค้า / ระบบใหม่</span>
              </button>
            </div>

            {/* Clean Flat Add / Edit Form */}
            {formOpen && (
              <form
                onSubmit={handleSubmit}
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
                noValidate
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="font-display text-base font-semibold text-navy-900">
                    {editingId ? 'แก้ไขข้อมูลลูกค้าและระบบ' : 'เพิ่มลูกค้าและระบบใหม่'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setFormOpen(false);
                      setFormError(null);
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-navy-900"
                  >
                    ยกเลิก
                  </button>
                </div>

                {/* Deal Type Switch */}
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    aria-pressed={draft.dealType === 'ONE_TIME'}
                    onClick={() => setDraft((p) => ({ ...p, dealType: 'ONE_TIME' }))}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      draft.dealType === 'ONE_TIME'
                        ? 'bg-white text-navy-900 shadow-xs'
                        : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    ขายขาดซอร์สโค้ด (One-Time)
                  </button>
                  <button
                    type="button"
                    aria-pressed={draft.dealType === 'MONTHLY_SAAS'}
                    onClick={() => setDraft((p) => ({ ...p, dealType: 'MONTHLY_SAAS' }))}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      draft.dealType === 'MONTHLY_SAAS'
                        ? 'bg-white text-navy-900 shadow-xs'
                        : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    ดูแลรายเดือน (Monthly SaaS)
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="saas-app-name"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      ชื่อระบบ / โปรเจค *
                    </label>
                    <input
                      id="saas-app-name"
                      type="text"
                      required
                      value={draft.appName}
                      onChange={(e) => setDraft((p) => ({ ...p, appName: e.target.value }))}
                      placeholder="เช่น ระบบงานช่าง - Galaxy STAFF Service"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="saas-company-name"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      ชื่อลูกค้า / อาคาร *
                    </label>
                    <input
                      id="saas-company-name"
                      type="text"
                      required
                      value={draft.companyName}
                      onChange={(e) => setDraft((p) => ({ ...p, companyName: e.target.value }))}
                      placeholder="เช่น Galaxy Place"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>

                  {draft.dealType === 'ONE_TIME' ? (
                    <>
                      <div>
                        <label
                          htmlFor="saas-sale-price"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          ราคาขายขาด (บาท) *
                        </label>
                        <input
                          id="saas-sale-price"
                          type="number"
                          min={0}
                          step={500}
                          value={draft.salePriceThb}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, salePriceThb: Number(e.target.value) }))
                          }
                          className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="saas-handover-date"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          วันที่ส่งมอบงาน *
                        </label>
                        <input
                          id="saas-handover-date"
                          type="date"
                          value={draft.handoverDate}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, handoverDate: e.target.value }))
                          }
                          className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <label
                          htmlFor="saas-monthly-fee"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          ค่าบริการรายเดือน (บาท) *
                        </label>
                        <input
                          id="saas-monthly-fee"
                          type="number"
                          min={0}
                          step={100}
                          value={draft.monthlyFeeThb}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, monthlyFeeThb: Number(e.target.value) }))
                          }
                          className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="saas-due-day"
                          className="block text-xs font-semibold text-slate-700 mb-1.5"
                        >
                          ครบกำหนดชำระทุกวันที่ (1–31) *
                        </label>
                        <input
                          id="saas-due-day"
                          type="number"
                          min={1}
                          max={31}
                          value={draft.dueDay}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, dueDay: Number(e.target.value) }))
                          }
                          className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label
                      htmlFor="saas-client-contact"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      ผู้ติดต่อ / ตัวแทนลูกค้า
                    </label>
                    <input
                      id="saas-client-contact"
                      type="text"
                      value={draft.clientContact || ''}
                      onChange={(e) => setDraft((p) => ({ ...p, clientContact: e.target.value }))}
                      placeholder="เช่น ผู้จัดการอาคาร / ฝ่ายบริหาร"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="saas-project-notes"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      ขอบเขตงาน / หมายเหตุ
                    </label>
                    <input
                      id="saas-project-notes"
                      type="text"
                      value={draft.projectNotes || ''}
                      onChange={(e) => setDraft((p) => ({ ...p, projectNotes: e.target.value }))}
                      placeholder="เช่น ระบบแจ้งซ่อม + แผน PM + LINE OA"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>

                {/* Technical & MA Contract Renewal options tucked cleanly in Accordion */}
                <details className="text-xs text-slate-600 pt-2 border-t border-slate-100">
                  <summary className="cursor-pointer font-semibold text-slate-700 hover:text-navy-900 select-none">
                    ตั้งค่าเพิ่มเติม (วันหมดอายุสัญญา MA, ค่าต่ออายุ และวันรับประกัน)
                  </summary>
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="saas-ma-end-date"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        วันหมดอายุสัญญา MA
                      </label>
                      <input
                        id="saas-ma-end-date"
                        type="date"
                        value={draft.maEndDate || ''}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, maEndDate: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="saas-ma-renewal-fee"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        ค่าต่ออายุสัญญา MA (บาท)
                      </label>
                      <input
                        id="saas-ma-renewal-fee"
                        type="number"
                        min={0}
                        step={500}
                        value={draft.maRenewalFeeThb ?? ''}
                        placeholder={draft.dealType === 'MONTHLY_SAAS' ? String(draft.monthlyFeeThb) : '4500'}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            maRenewalFeeThb: e.target.value ? Number(e.target.value) : undefined,
                          }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                      />
                    </div>
                    {draft.dealType === 'ONE_TIME' && (
                      <div>
                        <label
                          htmlFor="saas-warranty-days"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          จำนวนวันรับประกัน (วัน)
                        </label>
                        <input
                          id="saas-warranty-days"
                          type="number"
                          min={1}
                          max={365}
                          value={draft.warrantyDays}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, warrantyDays: Number(e.target.value) }))
                          }
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                        />
                      </div>
                    )}
                  </div>
                </details>

                {formError && (
                  <p role="alert" className="text-xs font-medium text-red-700">
                    {formError}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-navy-900"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                  >
                    {editingId ? 'บันทึกการแก้ไข' : 'บันทึกข้อมูล'}
                  </button>
                </div>
              </form>
            )}

            {/* Clean Flat Client Cards List (Zero Card-in-Card Nesting) */}
            {visibleProjects.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-navy-900">
                  ยังไม่มีโปรเจคในหมวดที่เลือก
                </p>
                <button
                  type="button"
                  onClick={openAddForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>เพิ่มลูกค้า / ระบบใหม่</span>
                </button>
              </div>
            ) : (
              <div
                data-testid="saas-apps-grid"
                className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200"
              >
                {visibleProjects.map((app) => {
                  const isOneTime = app.dealType === 'ONE_TIME';
                  const warranty = isOneTime
                    ? computeWarrantyStatus(app.handoverDate, app.warrantyDays)
                    : null;
                  const progress = isOneTime
                    ? computeChecklistProgress(app.handoverChecklist)
                    : null;
                  const currentMonth = getCurrentYearMonth();
                  const isPaid = !isOneTime && app.paidMonth === currentMonth;
                  const isActive = app.status === 'ACTIVE';

                  return (
                    <article
                      key={app.id}
                      data-testid={`saas-card-${app.id}`}
                      className="p-5 sm:p-6 space-y-4"
                    >
                      {/* Row 1: Title, Metadata & Price */}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span
                              className={`font-semibold ${
                                isOneTime ? 'text-blue-800' : 'text-emerald-700'
                              }`}
                            >
                              {isOneTime ? 'ขายขาดโค้ด' : 'ดูแลรายเดือน'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-navy-900">{app.companyName}</span>
                            {isOneTime && warranty && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    warranty.state === 'EXPIRING_SOON'
                                      ? 'font-semibold text-amber-700'
                                      : warranty.state === 'EXPIRED'
                                        ? 'text-slate-500'
                                        : 'text-emerald-700'
                                  }
                                >
                                  {warranty.label}
                                </span>
                              </>
                            )}
                            {!isOneTime && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">ครบกำหนดวันที่ {app.dueDay}</span>
                              </>
                            )}
                          </div>

                          <h3 className="font-display text-base font-semibold text-navy-900">
                            {app.appName}
                          </h3>

                          {(app.clientContact || app.projectNotes) && (
                            <p className="text-xs text-slate-600 leading-relaxed">
                              {app.clientContact ? `ผู้ติดต่อ: ${app.clientContact}` : ''}
                              {app.clientContact && app.projectNotes ? ' · ' : ''}
                              {app.projectNotes || ''}
                            </p>
                          )}
                        </div>

                        <div className="flex sm:flex-col items-baseline sm:items-end justify-between gap-2 shrink-0">
                          <p className="font-mono text-lg font-bold text-navy-900 tabular-nums">
                            {isOneTime
                              ? formatThb(app.salePriceThb)
                              : `${formatThb(app.monthlyFeeThb)}/ด.`}
                          </p>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditForm(app)}
                              aria-label={`แก้ไข ${app.appName}`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-100 transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteApp(app.id)}
                              aria-label={`ลบ ${app.appName}`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Row 2: Direct Document & Status Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {isOneTime ? (
                            <>
                              <button
                                type="button"
                                data-testid={`open-handover-doc-${app.id}`}
                                onClick={() => onOpenHandoverDoc(app)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
                              >
                                <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>หนังสือส่งมอบ (PDF)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openAgreementFromProject(app)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                              >
                                <FileCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>สัญญาว่าจ้าง (PDF)</span>
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  onCreateOrUpdateInvoice(
                                    app,
                                    currentMonth,
                                    isPaid ? 'PAID' : 'INVOICED',
                                    true
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                              >
                                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>ใบแจ้งหนี้ (PDF)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openAgreementFromProject(app)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                              >
                                <FileCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>สัญญา (PDF)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleConfirmPayment(app)}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                                  isPaid
                                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                    : 'bg-navy-900 text-white hover:bg-navy-800'
                                }`}
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{isPaid ? 'รับเงินเดือนนี้แล้ว' : 'ยืนยันรับเงิน'}</span>
                              </button>
                            </>
                          )}

                          {/* 1-Click Client Setup Generator (Code.gs) */}
                          <button
                            type="button"
                            data-testid={`open-setup-gen-${app.id}`}
                            onClick={() => setSetupGenApp(app)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap"
                          >
                            <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>สร้างชุดติดตั้ง (Code.gs)</span>
                          </button>
                        </div>

                        {!isOneTime && (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isActive}
                            aria-label={`เปิด-ปิดสิทธิ์ ${app.appName}`}
                            onClick={() => handleToggleStatus(app)}
                            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-navy-900"
                          >
                            <span className="font-mono">
                              {isActive ? 'ACTIVE' : 'SUSPENDED'}
                            </span>
                            <span
                              className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
                                isActive ? 'bg-emerald-600' : 'bg-red-600'
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                  isActive ? 'translate-x-4.5' : 'translate-x-1'
                                }`}
                              />
                            </span>
                          </button>
                        )}
                      </div>

                      {/* Technical Handover Checklist hidden inside clean Accordion */}
                      {isOneTime && progress && (
                        <details
                          data-testid={`tech-checklist-accordion-${app.id}`}
                          className="group pt-2 border-t border-slate-100"
                        >
                          <summary className="cursor-pointer list-none flex items-center justify-between text-xs font-medium text-slate-500 hover:text-navy-900 select-none">
                            <span>
                              รายละเอียดเชิงเทคนิค &amp; ขั้นตอนโอนสิทธิ์ ({progress.completed}/
                              {progress.total} ข้อ · resetForNewClient / Script Properties)
                            </span>
                            <ChevronDown
                              className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180"
                              aria-hidden="true"
                            />
                          </summary>
                          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {HANDOVER_CHECKLIST_STEPS.map((step) => {
                              const checked = Boolean(app.handoverChecklist[step.key]);
                              return (
                                <label
                                  key={step.key}
                                  className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer py-1"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => onToggleChecklistStep(app.id, step.key)}
                                    className="mt-0.5 w-3.5 h-3.5 rounded border-slate-300 text-navy-900"
                                  />
                                  <span className={checked ? 'line-through text-slate-400' : ''}>
                                    {step.label}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </details>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
            </div>
            )}

            {clientsSection === 'apps_registry' &&
              onUpsertRegistryApp &&
              onDeleteRegistryApp &&
              onToggleRegistryAppVisibility && (
                <AppsRegistryManagerTab
                  apps={appsRegistry}
                  onUpsertApp={onUpsertRegistryApp}
                  onDeleteApp={onDeleteRegistryApp}
                  onToggleVisibility={onToggleRegistryAppVisibility}
                />
              )}

            {clientsSection === 'campaigns' && <OwnerCampaignLinkBuilderTab />}

            {clientsSection === 'pipeline' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <PipelineBoardPanel
                  jobs={hub.pipelineJobs}
                  onAddJob={onAddPipelineJob}
                  onMoveStage={onMovePipelineStage}
                  onDeleteJob={onDeletePipelineJob}
                />
              </div>
            )}

            {clientsSection === 'support' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <SupportTicketPanel
                  tickets={hub.supportTickets}
                  onAddTicket={onAddSupportTicket}
                  onCycleStatus={onCycleSupportTicketStatus}
                  onDeleteTicket={onDeleteSupportTicket}
                />
              </div>
            )}

            {clientsSection === 'ma' && (
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <MaAndRoadmapTab
                  apps={apps}
                  maStatusByAppId={extras.maStatusByAppId}
                  futurePlans={extras.futurePlans}
                  onSetMaStatus={onSetMaStatus}
                  onAddFuturePlan={onAddFuturePlan}
                  onCycleFuturePlanStage={onCycleFuturePlanStage}
                  onDeleteFuturePlan={onDeleteFuturePlan}
                />
              </div>
            )}
          </div>
        )}

        {/* ================================================================
            TAB 1: คลังอะไหล่ & ออเดอร์ (จัดการสต็อก + รหัสลับ S/N + ตรวจสลิป + เลขพัสดุ)
            ================================================================ */}
        {activeTab === 'sales' && (salesSection === 'orders' || salesSection === 'products') && (
          <div className="space-y-6">
            <OwnerSurplusTab
              products={surplusProducts}
              orders={surplusOrders}
              controlledSubTab={salesSection}
              onControlledSubTabChange={(next) => setSalesSection(next)}
              onAddProduct={onAddSurplusProduct}
              onUpdateProduct={onUpdateSurplusProduct}
              onDeleteProduct={onDeleteSurplusProduct}
              onConfirmOrder={onConfirmSurplusOrder}
              onCancelOrderRestoreStock={onCancelSurplusOrderRestoreStock}
              onSaveOrderTracking={onSaveSurplusOrderTracking}
              onCreateChannelOrder={onCreateChannelOrder}
              onImportGearProducts={onImportGearProducts}
              onPushSyncRemote={onPushSyncCommerceGas}
              onPullSyncRemote={onPullSyncCommerceGas}
              onMoveToMotorcycles={() => {
                setActiveTab('vehicles');
                setVehicleSection('motorcycles');
              }}
              onOpenCodeGsModal={() => setCodeGsModalOpen(true)}
            />
          </div>
        )}

        {/* ================================================================
            TAB 3: ร้านแนะนำ Affiliate (แยกเป็นหน้าเดี่ยวสะอาดตา)
            ================================================================ */}
        {activeTab === 'affiliate' && onUpdateSiteContent && (
          <AffiliateManagerTab
            items={siteContent.affiliateItems}
            onSyncGoogleSheets={onPushSyncCommerceGas}
            onUpdateItems={(affiliateItems) =>
              onUpdateSiteContent({ ...siteContent, affiliateItems })
            }
          />
        )}

        {/* ================================================================
            TAB 2: งานซ่อมพัสดุ (รับงานซ่อมอิเล็กทรอนิกส์ + อัปเดต 4 สถานะ + บิล QR)
            ================================================================ */}
        {activeTab === 'repairs' && (
          <OwnerRepairsTab
            repairJobs={repairJobs}
            paymentProfile={extras.paymentProfile}
            ownerName={profile.fullName}
            onAddRepairJob={onAddRepairJob}
            onUpdateRepairJob={onUpdateRepairJob}
            onDeleteRepairJob={onDeleteRepairJob}
          />
        )}

        {/* ================================================================
            TAB 3: โชว์รูมรถมือ 2 & สัญญาผ่อน (เพิ่ม/แก้ไขรถ + ถ่ายรูป + เช็กสลิป + ซิงก์ Google Sheets)
            ================================================================ */}
        {activeTab === 'vehicles' && vehicleSection === 'motorcycles' && (
          <div data-testid="owner-tab-motorcycles-hub">
            <OwnerMotorcyclesTab
              motorcycles={motorcycles}
              contracts={motoContracts}
              bookings={motoBookings}
              motoApiUrl={motoApiUrl}
              hasSecretKey={motoSecretKey.trim().length > 0}
              isSyncingGas={isSyncingMotoGas}
              onAddMotorcycle={onAddMotorcycle}
              onUpdateMotorcycle={onUpdateMotorcycle}
              onImportMotorcycles={onImportMotorcycles}
              onDeleteMotorcycle={onDeleteMotorcycle}
              onApproveBooking={onApproveMotoBooking}
              onCancelBooking={onCancelMotoBooking}
              onAddContract={onAddMotoContract}
              onRecordPaymentWithSlip={onRecordMotoPaymentWithSlip}
              onApprovePendingSlip={onApproveMotoPendingSlip}
              onDeleteContract={onDeleteMotoContract}
              onOpenInstallmentInvoice={onOpenMotoInstallmentInvoice}
              onOpenHirePurchaseContract={onOpenMotoHirePurchaseContract}
              onOpenReceipt={onOpenMotoReceipt}
              onPreviewCustomerPortal={onPreviewMotoCustomerPortal}
              onPushSyncGas={onPushSyncMotoGas}
              onPullSyncGas={onPullSyncMotoGas}
              onMoveToGear={() => {
                setActiveTab('sales');
                setSalesSection('products');
              }}
              onOpenCodeGsModal={() => {
                setCodeGsDefaultTab('motorcycle');
                setCodeGsModalOpen(true);
              }}
              vehicleAffiliatePartners={siteContent.vehicleAffiliatePartners}
              vehicleStorefrontUrl={siteContent.vehicleStorefrontUrl}
              onUpdateVehicleAffiliates={(vehicleAffiliatePartners) =>
                onUpdateSiteContent?.({
                  ...siteContent,
                  vehicleAffiliatePartners,
                })
              }
              onUpdateVehicleStorefrontUrl={(vehicleStorefrontUrl) =>
                onUpdateSiteContent?.({
                  ...siteContent,
                  vehicleStorefrontUrl,
                })
              }
            />
          </div>
        )}

        {/* ================================================================
            TAB 4: รับฝากขาย (ตรวจรับคำขอ + ตั้งค่า % มาตรฐาน + ขึ้นขายหน้าร้านทันที)
            ================================================================ */}
        {activeTab === 'sales' && salesSection === 'consignment' && (
          <OwnerConsignmentTab
            consignments={consignments}
            rates={consignmentRates}
            onUpdateRates={onUpdateConsignmentRates}
            onAddOwnerConsignment={onAddOwnerConsignment}
            onApproveAndPublish={onApprovePublishConsignment}
            onMarkSold={onMarkConsignmentSold}
            onMarkPaidOut={onMarkConsignmentPaidOut}
            onReject={onRejectConsignment}
            onDelete={onDeleteConsignment}
            hasRemoteBackend={Boolean(commerceApiUrl)}
            isSyncingRemote={isSyncingCommerceGas}
            onPushSyncRemote={onPushSyncCommerceGas}
            onPullSyncRemote={onPullSyncCommerceGas}
          />
        )}

        {/* ================================================================
            TAB 5: เช่าโค้ด & สมาชิก (ตรวจสลิป + อนุมัติ +30/+365 วัน + สลับรายเดือน/รายปี)
            ================================================================ */}
        {activeTab === 'vehicles' && vehicleSection === 'subscriptions' &&
          onApproveSubscription &&
          onExtendSubscription &&
          onSwitchSubscriptionCycle &&
          onToggleSubscriptionSuspend &&
          onAddManualSubscription &&
          onDeleteSubscription && (
            <OwnerSubscriptionsTab
              subscriptions={subscriptions}
              onApproveSubscription={onApproveSubscription}
              onExtendSubscription={onExtendSubscription}
              onSwitchCycle={onSwitchSubscriptionCycle}
              onToggleSuspend={onToggleSubscriptionSuspend}
              onAddManualSubscription={onAddManualSubscription}
              onDeleteSubscription={onDeleteSubscription}
            />
          )}

        {/* ================================================================
            TAB 6: ออกบิล & เอกสาร (ใบเสนอราคา · งวดชำระ/ใบแจ้งหนี้ · พร้อมเพย์/บัญชี)
            ================================================================ */}
        {((activeTab === 'vehicles' && vehicleSection === 'billing') ||
          (activeTab === 'cms' && cmsSection === 'billing')) && (
          <div data-testid="owner-tab-billing-hub" className="space-y-6">
            <div
              role="tablist"
              aria-label="เมนูย่อยออกบิลและเอกสาร"
              className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  {
                    id: 'quotations',
                    label: `1. ใบเสนอราคา & สัญญา (${extras.quotations.length})`,
                    badge: pendingLeadQuotationsCount,
                  },
                  {
                    id: 'invoices',
                    label: `2. ใบแจ้งหนี้ & งวดชำระ (${extras.billingHistory.length + hub.milestones.length})`,
                    badge: 0,
                  },
                  { id: 'finance', label: '3. ตั้งค่าพร้อมเพย์ & บัญชีรายรับ-รายจ่าย', badge: 0 },
                ] as const
              ).map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  role="tab"
                  aria-selected={billingSection === sec.id}
                  data-testid={`billing-sub-${sec.id}`}
                  onClick={() => setBillingSection(sec.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    billingSection === sec.id
                      ? 'bg-navy-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-navy-900 hover:bg-slate-100'
                  }`}
                >
                  <span>{sec.label}</span>
                  {sec.badge > 0 && (
                    <span
                      data-testid="billing-sub-quotations-lead-badge"
                      className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-full bg-red-600 text-white"
                    >
                      LEAD {sec.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {billingSection === 'quotations' && (
              <QuotationsTab
                quotations={extras.quotations}
                onAddQuotation={onAddQuotation}
                onUpdateStatus={onUpdateQuotationStatus}
                onDeleteQuotation={onDeleteQuotation}
                onOpenQuotationDoc={onOpenQuotationDoc}
                onOpenAgreementFromQuotation={openAgreementFromQuotation}
              />
            )}

            {billingSection === 'invoices' && (
              <div className="space-y-8">
                <BillingHistoryTab
                  apps={apps}
                  billingHistory={extras.billingHistory}
                  onCreateOrUpdateInvoice={onCreateOrUpdateInvoice}
                  onToggleBillingStatus={onToggleBillingStatus}
                  onDeleteBillingRecord={onDeleteBillingRecord}
                  onOpenInvoiceDoc={onOpenInvoiceDoc}
                />
                <div className="pt-6 border-t border-slate-200">
                  <MilestonePaymentsPanel
                    milestones={hub.milestones}
                    paymentProfile={extras.paymentProfile}
                    onAddMilestone={onAddMilestone}
                    onTogglePaid={onToggleMilestonePaid}
                    onDeleteMilestone={onDeleteMilestone}
                  />
                </div>
              </div>
            )}

            {billingSection === 'finance' && (
              <FinanceAndPromptPayTab
                apps={apps}
                billingHistory={extras.billingHistory}
                paymentProfile={extras.paymentProfile}
                expenses={extras.expenses}
                onSavePaymentProfile={onSavePaymentProfile}
                onAddExpense={onAddExpense}
                onDeleteExpense={onDeleteExpense}
              />
            )}
          </div>
        )}

        {/* ================================================================
            TAB 8: ตั้งค่า & Code.gs (จัดระเบียบเป็น 4 เมนูย่อยชัดเจน ใช้งานง่าย)
            ================================================================ */}
        {activeTab === 'cms' && (
          <div data-testid="owner-tab-settings-hub" className="space-y-5">
            {!embeddedInAppShell && (
            <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm sm:text-base font-bold text-[#0F244A]">
                    ตั้งค่าระบบ &amp; เชื่อมต่อ Google Sheets (Code.gs)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    เลือกหมวดย่อยด้านล่างเพื่อตั้งค่าแต่ละส่วนอย่างเป็นระบบ ไม่ต้องเลื่อนหานาน
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid="settings-quick-open-unified-codegs"
                    onClick={() => {
                      setCodeGsDefaultTab('unified');
                      setCodeGsModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 whitespace-nowrap cursor-pointer"
                  >
                    <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>คัดลอก Code.gs (8 ชีต + LockService)</span>
                  </button>
                </div>
              </div>

              <div
                role="tablist"
                aria-label="เมนูย่อยตั้งค่าและ Code.gs"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1"
              >
                {(
                  [
                    {
                      id: 'sheets_codegs',
                      title: '1. Google Sheets & Code.gs',
                      desc: 'URL เดียวคุมทั้งระบบ · 8 ชีตหลัก + ชีตใหม่',
                      icon: Database,
                    },
                    {
                      id: 'storefront',
                      title: '2. ควบคุมหน้าร้าน & ข้อมูลร้าน',
                      desc: 'เปิด/ปิดหมวด, ประกาศ, ที่อยู่ซ่อม, มัดจำ',
                      icon: Globe,
                    },
                    {
                      id: 'backup_security',
                      title: '3. สำรองข้อมูล & ความปลอดภัย',
                      desc: 'สำรอง .json, .html, รหัสผ่าน, รีเซ็ต',
                      icon: ShieldCheck,
                    },
                    {
                      id: 'staff_control',
                      title: '3.1 สั่งการ staff-main',
                      desc: 'กำหนด role, allowedTabs และ PIN ชั่วคราว',
                      icon: KeyRound,
                    },
                    {
                      id: 'profile_tools',
                      title: '4. โปรไฟล์ & เครื่องมือเสริม',
                      desc: 'ข้อมูลหน้าเว็บ, App Launcher, เช็กลิสต์',
                      icon: UserCog,
                    },
                  ] as const
                ).map((sub) => {
                  const Icon = sub.icon;
                  const active = settingsSection === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`settings-sub-${sub.id}`}
                      onClick={() => setSettingsSection(sub.id)}
                      className={`text-left p-3 rounded-xl border transition-all ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                          : 'bg-slate-50/70 text-[#0F244A] border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${active ? 'text-blue-100' : 'text-blue-600'}`}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-bold truncate">{sub.title}</span>
                      </div>
                      <p
                        className={`text-[11px] mt-1 line-clamp-1 ${
                          active ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {sub.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
            )}

            {/* ============================================================
                SUB 8.2: ควบคุมหน้าร้าน & ข้อมูลร้าน (Storefront Controls)
                ============================================================ */}
            {settingsSection === 'storefront' && (
              <div data-testid="settings-panel-storefront" className="space-y-6">
            {/* No-Code Storefront Visibility, Announcement Bar & Direct Share Links */}
            {onUpdateSiteConfig && (
              <div
                data-testid="settings-nocode-storefront-card"
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
              >
                <div className="flex items-start gap-2.5 border-b border-slate-100 pb-4">
                  <Globe className="w-4 h-4 text-blue-800 mt-1 shrink-0" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-base font-bold text-navy-900">
                      ควบคุมหน้าเว็บแบบไม่ต้องแก้โค้ด (No-Code Storefront Controls)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      เปิด/ปิดหมวดหมู่ที่แสดงบนหน้าเว็บ แก้ไขแถบประกาศโปรโมชั่น และคัดลอกลิงก์ตรงแต่ละหน้าเพื่อโพสต์ขายได้ทันทีโดยไม่ต้องยุ่งกับโค้ด
                    </p>
                  </div>
                </div>

                {/* Section Visibility Toggles */}
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700">
                    เปิด/ปิดเมนูและการ์ดแต่ละหมวดหมู่บนหน้าเว็บ
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {(
                      [
                        {
                          key: 'showShowroom' as const,
                          label: 'โชว์รูมรถมือ 2 (สด & ผ่อน)',
                          desc: `${motorcycles.length} คันในระบบ`,
                        },
                        {
                          key: 'showStore' as const,
                          label: 'คลังอะไหล่ & เครื่องมือช่างแบ่งปัน',
                          desc: `${surplusProducts.length} รายการสินค้า`,
                        },
                        {
                          key: 'showMep' as const,
                          label: 'งานช่างอาคาร (MEP) & รับซ่อมอิเล็กทรอนิกส์',
                          desc: '5 ระบบหลัก + ส่งซ่อมพัสดุ',
                        },
                        {
                          key: 'showSoftware' as const,
                          label: 'ซอฟต์แวร์ & แพ็กเกจวางระบบ',
                          desc: 'Demo แอป + ราคาติดตั้ง',
                        },
                      ] as const
                    ).map((item) => {
                      const checked = siteConfig[item.key];
                      return (
                        <label
                          key={item.key}
                          className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/60 hover:bg-slate-50 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-navy-900 truncate">{item.label}</p>
                            <p className="text-[11px] text-slate-500">{item.desc}</p>
                          </div>
                          <input
                            type="checkbox"
                            data-testid={`toggle-site-${item.key}`}
                            checked={checked}
                            onChange={(e) => {
                              onUpdateSiteConfig({
                                ...siteConfig,
                                [item.key]: e.target.checked,
                              });
                              setSiteControlNotice(
                                `${e.target.checked ? 'เปิดแสดงผล' : 'ซ่อนหมวด'} "${item.label}" บนหน้าเว็บเรียบร้อยแล้ว`
                              );
                            }}
                            className="w-4 h-4 rounded border-slate-300 text-navy-900 shrink-0"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Slim Announcement Banner Editor */}
                <div className="pt-4 border-t border-slate-100 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Megaphone className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
                      <span>แถบประกาศ / โปรโมชั่นด้านบนหน้าเว็บ (1 บรรทัด)</span>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-navy-900 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="toggle-site-announcement"
                        checked={siteConfig.announcementEnabled}
                        onChange={(e) => {
                          onUpdateSiteConfig({
                            ...siteConfig,
                            announcementEnabled: e.target.checked,
                            announcementText: announcementDraft,
                          });
                          setSiteControlNotice(
                            e.target.checked
                              ? 'เปิดแสดงแถบประกาศหน้าเว็บแล้ว'
                              : 'ปิดแถบประกาศหน้าเว็บแล้ว'
                          );
                        }}
                        className="w-4 h-4 rounded border-slate-300 text-navy-900"
                      />
                      <span>เปิดแสดงแถบประกาศ</span>
                    </label>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      data-testid="site-announcement-input"
                      value={announcementDraft}
                      onChange={(e) => setAnnouncementDraft(e.target.value)}
                      maxLength={180}
                      placeholder="เช่น โปรเดือนนี้: ออกรถมือ 2 ฟรีค่าโอน หรือรับตรวจเช็กตู้ไฟด่วน กทม.-ปริมณฑล"
                      className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                    <button
                      type="button"
                      data-testid="save-site-announcement-btn"
                      onClick={() => {
                        const cleanText = announcementDraft.trim();
                        onUpdateSiteConfig({
                          ...siteConfig,
                          announcementEnabled: cleanText.length > 0,
                          announcementText: cleanText,
                        });
                        setSiteControlNotice(
                          cleanText
                            ? 'บันทึกและเปิดแสดงแถบประกาศหน้าเว็บเรียบร้อยแล้ว'
                            : 'ล้างข้อความประกาศแล้ว'
                        );
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 whitespace-nowrap"
                    >
                      บันทึกประกาศ
                    </button>
                  </div>
                </div>

                {/* Galaxy STAFF external demo URL */}
                <div className="pt-4 border-t border-slate-100 space-y-2.5">
                  <div>
                    <p className="text-xs font-semibold text-slate-700">
                      URL สำหรับปุ่มเดโมภายนอก Galaxy STAFF
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      หากว่าง ระบบจะใช้ VITE_STAFF_APP_URL และเปิด Modal ตัวอย่างในเว็บเมื่อไม่มีค่า
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      data-testid="site-staff-app-url-input"
                      value={staffAppUrlDraft}
                      onChange={(e) => setStaffAppUrlDraft(e.target.value)}
                      placeholder="https://staff.example.com"
                      className="flex-1 px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                    <button
                      type="button"
                      data-testid="save-site-staff-app-url-btn"
                      onClick={() => {
                        const cleanUrl = staffAppUrlDraft.trim();
                        if (cleanUrl && !resolveStaffAppUrl(cleanUrl)) {
                          setSiteControlNotice(
                            'กรุณากรอก URL Galaxy STAFF ที่ขึ้นต้นด้วย https://'
                          );
                          return;
                        }

                        onUpdateSiteConfig({
                          ...siteConfig,
                          staffAppUrl: cleanUrl,
                        });
                        setSiteControlNotice(
                          cleanUrl
                            ? 'บันทึก URL Galaxy STAFF เรียบร้อยแล้ว'
                            : 'ล้าง URL Galaxy STAFF แล้ว (จะใช้ค่า Environment หรือ Modal ตัวอย่าง)'
                        );
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 whitespace-nowrap"
                    >
                      บันทึก URL Galaxy STAFF
                    </button>
                  </div>
                </div>

                {/* Direct Category Share Links */}
                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    คัดลอกลิงก์ตรงแต่ละหน้า (เอาไปวางโพสต์ Facebook / TikTok / LINE ได้เลย)
                  </p>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {(
                      [
                        { tab: 'store', label: '01. ลิงก์หน้าคลังอะไหล่' },
                        { tab: 'mep', label: '02. ลิงก์หน้างานช่าง & รับซ่อม' },
                        { tab: 'showroom', label: '03. ลิงก์หน้าโชว์รูมรถมือ 2' },
                        { tab: 'software', label: '04. ลิงก์หน้าร้านโค้ด & เช่าระบบ' },
                        { tab: 'profile', label: '05. ลิงก์หน้าโปรไฟล์ & โชว์โดเมน' },
                      ] as const
                    ).map((linkItem) => {
                      const isCopied = copiedDirectTab === linkItem.tab;
                      return (
                        <button
                          key={linkItem.tab}
                          type="button"
                          data-testid={`copy-direct-link-${linkItem.tab}`}
                          onClick={async () => {
                            const url = `${window.location.origin}${window.location.pathname}?tab=${linkItem.tab}`;
                            try {
                              if (navigator.clipboard && window.isSecureContext) {
                                await navigator.clipboard.writeText(url);
                              }
                            } catch {
                              // Ignore clipboard errors in headless tests
                            }
                            setCopiedDirectTab(linkItem.tab);
                            setSiteControlNotice(`คัดลอกลิงก์แล้ว: ${url}`);
                            window.setTimeout(() => {
                              setCopiedDirectTab((cur) => (cur === linkItem.tab ? null : cur));
                            }, 2400);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                          )}
                          <span>{isCopied ? 'คัดลอกลิงก์แล้ว' : linkItem.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {siteControlNotice && (
                  <p
                    role="status"
                    data-testid="site-control-status"
                    className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2"
                  >
                    {siteControlNotice}
                  </p>
                )}
              </div>
            )}

            {/* Configurable Repair Shop Mail-in Address (Auto-displayed to customer after quote) */}
            {onUpdateSiteConfig && (
              <div
                data-testid="settings-repair-shop-address-card"
                className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div className="border-b border-slate-100 pb-3">
                  <h3 className="font-display text-base font-bold text-navy-900">
                    ตั้งค่าที่อยู่สำหรับรับพัสดุซ่อม (Mail-in Repair Address)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ระบบจะแสดงที่อยู่นี้พร้อมปุ่มคัดลอกให้ลูกค้าเห็นอัตโนมัติในหน้าเช็กสถานะ ทันทีหลังจากช่างกดแจ้งราคาประเมินแล้ว
                  </p>
                </div>
                <div className="space-y-3 text-xs">
                  <div>
                    <label
                      htmlFor="settings-repair-shop-address-input"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      ชื่อผู้รับ เบอร์โทร และที่อยู่ปลายทางสำหรับส่งพัสดุซ่อม
                    </label>
                    <textarea
                      id="settings-repair-shop-address-input"
                      data-testid="settings-repair-shop-address-input"
                      rows={3}
                      maxLength={320}
                      value={repairAddressDraft}
                      onChange={(e) => setRepairAddressDraft(e.target.value)}
                      placeholder="เช่น โต๊ะช่างโสภณวิชญ์ สุขสวัสดิ์ (โทร 02-000-TECH (ฝ่ายปฏิบัติการกลาง)) บ้านเลขที่..."
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      data-testid="settings-repair-shop-address-save-btn"
                      onClick={() => {
                        onUpdateSiteConfig({
                          ...siteConfig,
                          repairShopAddress: repairAddressDraft,
                        });
                        setRepairAddressNotice(
                          'บันทึกที่อยู่สำหรับรับพัสดุซ่อมเรียบร้อยแล้ว (จะแสดงให้ลูกค้าอัตโนมัติหลังแจ้งราคา)'
                        );
                        window.setTimeout(() => setRepairAddressNotice(null), 3200);
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
                    >
                      บันทึกที่อยู่รับพัสดุซ่อม
                    </button>
                    {repairAddressNotice && (
                      <span
                        role="status"
                        data-testid="settings-repair-shop-address-status"
                        className="text-xs font-semibold text-emerald-700"
                      >
                        {repairAddressNotice}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Configurable Booking Deposit (PromptPay QR) for Motorcycle Showroom */}
            <div
              data-testid="settings-moto-booking-deposit-card"
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-display text-base font-bold text-navy-900">
                    ตั้งค่ายอดมัดจำจองรถมือ 2 (PromptPay QR)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ระบบจะสร้าง QR Code พร้อมเพย์ตามยอดนี้โดยอัตโนมัติเมื่อลูกค้ากดจองรถจากหน้าโชว์รูม (บัญชีรับโอน: {extras.paymentProfile.accountName} · พร้อมเพย์ {extras.paymentProfile.promptPayId})
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-3 text-xs">
                <div className="w-full sm:w-64">
                  <label
                    htmlFor="settings-moto-deposit-input"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    ยอดมัดจำจองรถ (บาท)
                  </label>
                  <input
                    id="settings-moto-deposit-input"
                    data-testid="settings-moto-booking-deposit-input"
                    type="number"
                    min={0}
                    max={100000}
                    step={100}
                    value={bookingDepositInput}
                    onChange={(e) => setBookingDepositInput(Number(e.target.value))}
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                  />
                </div>
                <button
                  type="button"
                  data-testid="settings-moto-booking-deposit-save-btn"
                  onClick={() => {
                    const res = onSavePaymentProfile({
                      ...extras.paymentProfile,
                      motoBookingDepositThb: bookingDepositInput,
                    });
                    if (!res.ok) {
                      setBookingDepositErr(res.error || 'ไม่สามารถบันทึกยอดมัดจำได้');
                      setBookingDepositMsg(null);
                    } else {
                      setBookingDepositErr(null);
                      setBookingDepositMsg(
                        `บันทึกยอดมัดจำจองรถ ฿${(Number(bookingDepositInput) || 0).toLocaleString('th-TH')} เรียบร้อยแล้ว`
                      );
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                >
                  บันทึกยอดมัดจำจองรถ
                </button>
                {bookingDepositMsg && (
                  <span role="status" className="text-xs font-medium text-emerald-700">
                    {bookingDepositMsg}
                  </span>
                )}
                {bookingDepositErr && (
                  <span role="alert" className="text-xs font-medium text-red-700">
                    {bookingDepositErr}
                  </span>
                )}
              </div>
            </div>
              </div>
            )}

            {/* ============================================================
                SUB 8.1: เชื่อมต่อ Google Sheets & Code.gs (3 ส่วนชัดเจน)
                ============================================================ */}
            {settingsSection === 'sheets_codegs' && (
              <div data-testid="settings-panel-sheets-codegs" className="space-y-6">
                {/* Section Label 1 */}
                <div className="flex items-center gap-2 text-xs font-bold text-slate-600 uppercase tracking-wide px-1">
                  <span className="px-2 py-0.5 rounded bg-navy-900 text-white font-mono text-[10px]">
                    ส่วนที่ 1
                  </span>
                  <span>
                    เชื่อมต่อ Google Apps Script URL เดียวคุมทั้งระบบ (My_Hub_Commerce_and_Moto · 8 ชีต)
                  </span>
                </div>

            {/* Unified Single Google Apps Script Connection & Production Code.gs Card */}
            <div
              data-testid="settings-commerce-gas-card"
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-navy-900">
                    เชื่อมต่อ Google Sheets ไฟล์หลัก (URL เดียวคุมทั้ง 8 ชีตหลัก + ชีตใหม่)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Products · Orders · Repair_Jobs · Motorcycles · Installment_Contracts · Subscriptions · Consignments · Apps_Registry (พร้อม LockService กันเขียนชนกัน)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid="settings-open-codegs-btn"
                    onClick={() => {
                      setCodeGsDefaultTab('unified');
                      setCodeGsModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 whitespace-nowrap"
                  >
                    <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>คัดลอกโค้ด Code.gs (8 ชีต Unified)</span>
                  </button>

                  <a
                    href="https://sheets.new"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="settings-create-sheet-btn"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>สร้าง Google Sheet ใหม่</span>
                    <ExternalLink className="w-3 h-3 opacity-85" aria-hidden="true" />
                  </a>

                  {(commerceApiUrl || sheetUrlInput.trim() || commerceSheetNameInput.trim()) && (
                    <a
                      href={resolveSafeGoogleSheetHref(sheetUrlInput)}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={
                        commerceSheetNameInput.trim()
                          ? `${commerceSheetNameInput.trim()} (${resolveSafeGoogleSheetHref(sheetUrlInput)})`
                          : resolveSafeGoogleSheetHref(sheetUrlInput)
                      }
                      data-testid="settings-open-existing-sheet-btn"
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-[200px]">
                        เปิดชีต: {commerceSheetNameInput.trim() || 'คลังอะไหล่ & งานซ่อม'}
                      </span>
                      <ExternalLink className="w-3 h-3 text-emerald-700 shrink-0" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Web App URL (Google Apps Script)
                  </label>
                  <input
                    type="url"
                    data-testid="commerce-gas-url-input"
                    value={commerceUrlInput}
                    onChange={(e) => setCommerceUrlInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700">
                      OWNER_SECRET_KEY (เก็บเฉพาะเซสชันนี้)
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowCommerceSecret((prev) => !prev)}
                      className="text-[11px] font-medium text-slate-500 hover:text-navy-900"
                    >
                      {showCommerceSecret ? 'ซ่อน' : 'แสดง'}
                    </button>
                  </div>
                  <input
                    type={showCommerceSecret ? 'text' : 'password'}
                    autoComplete="off"
                    data-testid="commerce-gas-secret-input"
                    value={commerceSecretInput}
                    onChange={(e) => setCommerceSecretInput(e.target.value)}
                    placeholder="กรอกรหัสลับที่ตั้งไว้ใน Script Properties"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    ชื่อเรียก Google Sheet ที่ผูกไว้ (แสดงบนปุ่มเปิดชีต — อัปเดตชื่อจริงอัตโนมัติเมื่อเชื่อมต่อ)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    data-testid="commerce-sheet-name-input"
                    value={commerceSheetNameInput}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setCommerceSheetNameInput(nextName);
                      onUpdateCommerceSheetMeta(nextName, sheetUrlInput);
                    }}
                    placeholder="เช่น ชีตคลังอะไหล่ & งานซ่อมพัสดุ"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    ลิงก์ Google Sheet เดิม (คลังอะไหล่ &amp; งานซ่อม)
                  </label>
                  <input
                    type="url"
                    data-testid="commerce-sheet-url-input"
                    value={sheetUrlInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSheetUrlInput(val);
                      onUpdateCommerceSheetMeta(commerceSheetNameInput, val);
                      if (!val.trim()) {
                        safeStorageRemove('owner_google_sheet_url_v1');
                      } else if (
                        resolveSafeGoogleSheetHref(val) !==
                        'https://docs.google.com/spreadsheets'
                      ) {
                        safeStorageSet('owner_google_sheet_url_v1', val.trim());
                      }
                    }}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  data-testid="commerce-gas-save-btn"
                  onClick={async () => {
                    const res = await onSaveCommerceApiConfig(
                      commerceUrlInput,
                      commerceSecretInput,
                      commerceSheetNameInput,
                      sheetUrlInput
                    );
                    setCommerceSyncMsg(res.message);
                  }}
                  className="px-4 py-2 font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
                >
                  บันทึกการเชื่อมต่อ
                </button>
                <button
                  type="button"
                  data-testid="commerce-gas-push-btn"
                  disabled={isSyncingCommerceGas}
                  onClick={() => setConfirmPushGuardOpen((prev) => !prev)}
                  className="px-3.5 py-2 font-semibold text-slate-700 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50"
                >
                  {isSyncingCommerceGas ? 'กำลังซิงก์...' : 'ส่งข้อมูลขึ้น Sheets'}
                </button>
                <button
                  type="button"
                  data-testid="commerce-gas-pull-btn"
                  disabled={isSyncingCommerceGas}
                  onClick={async () => {
                    setConfirmPushGuardOpen(false);
                    setCommerceSyncMsg('กำลังดึงข้อมูลล่าสุด...');
                    try {
                      if (
                        sheetUrlInput.includes('docs.google.com/spreadsheets') &&
                        !commerceUrlInput.trim()
                      ) {
                        const csv = await fetchGoogleSheetsCsv(sheetUrlInput);
                        const analysis = parseSpreadsheetCsv(csv, 'gear');
                        if (analysis.target !== 'gear') {
                          setCommerceSyncMsg(
                            'ลิงก์นี้ไม่ใช่ชีตคลังอะไหล่ กรุณาใช้ชีตที่ถูกต้อง'
                          );
                          return;
                        }
                        const res = onImportGearProducts(analysis.gearItems);
                        setCommerceSyncMsg(
                          res.ok
                            ? `ดึงข้อมูลล่าสุด ${analysis.gearItems.length} รายการจาก Google Sheets เรียบร้อยแล้ว`
                            : res.error || 'นำข้อมูลจาก Google Sheets ไม่สำเร็จ'
                        );
                        return;
                      }
                      const res = await onPullSyncCommerceGas();
                      setCommerceSyncMsg(res.message);
                    } catch (err) {
                      setCommerceSyncMsg(
                        err instanceof Error
                          ? err.message
                          : 'ดึงข้อมูลล่าสุดจาก Google Sheets ไม่สำเร็จ'
                      );
                    }
                  }}
                  className="px-3.5 py-2 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  🔄 ดึงข้อมูลล่าสุดจาก Google Sheets
                </button>
                <button
                  type="button"
                  data-testid="commerce-rotate-secret-toggle"
                  onClick={() => {
                    setCommerceRotateOpen((prev) => !prev);
                    setCommerceRotateErr(null);
                    setCommerceRotateMsg(null);
                    if (!commerceRotateCurrent && commerceSecretInput.trim()) {
                      setCommerceRotateCurrent(commerceSecretInput.trim());
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>ตั้งค่า / เปลี่ยน OWNER_SECRET_KEY</span>
                </button>
              </div>

              {confirmPushGuardOpen && (
                <div
                  data-testid="anti-overwrite-push-guard"
                  role="alert"
                  className="p-4 rounded-xl bg-amber-50 border border-amber-300 space-y-2.5 text-xs text-amber-950"
                >
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                    <span>ป้องกันการเขียนทับข้อมูลจริงบน Google Sheets (Anti-Overwrite Guard)</span>
                  </p>
                  <p className="text-amber-900 leading-relaxed">
                    ระบบจะไม่ส่งข้อมูลจำลองในเครื่องขึ้นไปทับ Google Sheets อัตโนมัติ หากเพิ่งเปิดเครื่องใหม่หรือล้างแคช กรุณากด{' '}
                    <strong>“ดึงข้อมูลจาก Sheets”</strong> ก่อนเสมอ เพื่อไม่ให้ข้อมูลจริงบนชีตถูกเขียนทับ
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      data-testid="confirm-push-sync-btn"
                      disabled={isSyncingCommerceGas}
                      onClick={async () => {
                        setConfirmPushGuardOpen(false);
                        const res = await onPushSyncCommerceGas();
                        setCommerceSyncMsg(res.message);
                      }}
                      className="px-3.5 py-1.5 font-semibold text-white bg-amber-800 hover:bg-amber-900 rounded-lg disabled:opacity-50"
                    >
                      ยืนยันส่งข้อมูลในเครื่องขึ้น Google Sheets
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPushGuardOpen(false)}
                      className="px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      ยกเลิก
                    </button>
                  </div>
                </div>
              )}

              {commerceRotateOpen && (
                <div
                  data-testid="commerce-rotate-secret-panel"
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-navy-900">
                        ตั้งค่าหรือเปลี่ยน OWNER_SECRET_KEY (คลังอะไหล่ &amp; งานซ่อม)
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        หากเชื่อม Web App URL แล้ว ระบบจะอัปเดตคีย์ใหม่ขึ้น Script Properties ให้อัตโนมัติทันที · หากตั้งครั้งแรกสามารถกดสุ่มแล้วคัดลอกไปวางใน Apps Script ได้เลย
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="commerce-generate-secret-btn"
                        onClick={() => {
                          const generated = generateStrongOwnerSecretKey(18);
                          setCommerceRotateNew(generated);
                          setCommerceRotateConfirm(generated);
                          setCommerceRotateErr(null);
                          setCommerceRotateMsg('สุ่มรหัสปลอดภัย 18 ตัวแล้ว กดคัดลอกหรือบันทึกได้ทันที');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                      >
                        <RefreshCw className="w-3 h-3" aria-hidden="true" />
                        <span>สุ่มรหัสปลอดภัย</span>
                      </button>
                      <button
                        type="button"
                        data-testid="commerce-copy-new-secret-btn"
                        disabled={!commerceRotateNew.trim()}
                        onClick={async () => {
                          try {
                            if (navigator.clipboard && window.isSecureContext) {
                              await navigator.clipboard.writeText(commerceRotateNew.trim());
                            }
                          } catch {
                            // Ignore clipboard restriction
                          }
                          setCommerceRotateCopied(true);
                          window.setTimeout(() => setCommerceRotateCopied(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-40"
                      >
                        {commerceRotateCopied ? (
                          <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>{commerceRotateCopied ? 'คัดลอกแล้ว' : 'คัดลอกรหัสใหม่'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        รหัสลับเดิม (เว้นว่างได้หากตั้งครั้งแรก)
                      </label>
                      <input
                        type={showCommerceSecret ? 'text' : 'password'}
                        autoComplete="off"
                        data-testid="commerce-rotate-current-input"
                        value={commerceRotateCurrent}
                        onChange={(e) => setCommerceRotateCurrent(e.target.value)}
                        placeholder="OWNER_SECRET_KEY เดิม"
                        className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        OWNER_SECRET_KEY ใหม่ (12+ ตัวอักษร)
                      </label>
                      <input
                        type="text"
                        autoComplete="off"
                        data-testid="commerce-rotate-new-input"
                        value={commerceRotateNew}
                        onChange={(e) => setCommerceRotateNew(e.target.value)}
                        placeholder="รหัสลับใหม่ (ห้ามเว้นวรรค)"
                        className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        ยืนยัน OWNER_SECRET_KEY ใหม่
                      </label>
                      <input
                        type="text"
                        autoComplete="off"
                        data-testid="commerce-rotate-confirm-input"
                        value={commerceRotateConfirm}
                        onChange={(e) => setCommerceRotateConfirm(e.target.value)}
                        placeholder="พิมพ์รหัสลับใหม่อีกครั้ง"
                        className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={commerceRotateBusy}
                      data-testid="commerce-rotate-save-btn"
                      onClick={async () => {
                        setCommerceRotateBusy(true);
                        setCommerceRotateErr(null);
                        setCommerceRotateMsg(null);
                        try {
                          const res = await onRotateCommerceSecretKey(
                            commerceRotateCurrent,
                            commerceRotateNew,
                            commerceRotateConfirm
                          );
                          if (!res.ok) {
                            setCommerceRotateErr(res.message);
                          } else {
                            if (res.appliedSecretKey) {
                              setCommerceSecretInput(res.appliedSecretKey);
                            }
                            setCommerceRotateCurrent('');
                            setCommerceRotateNew('');
                            setCommerceRotateConfirm('');
                            setCommerceRotateMsg(res.message);
                          }
                        } finally {
                          setCommerceRotateBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {commerceRotateBusy ? 'กำลังอัปเดตรหัสลับ...' : 'บันทึกรหัสลับใหม่'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommerceRotateOpen(false)}
                      className="px-3 py-2 font-medium text-slate-600 hover:text-navy-900"
                    >
                      ปิด
                    </button>
                  </div>

                  {commerceRotateMsg && (
                    <p
                      role="status"
                      data-testid="commerce-rotate-status"
                      className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2"
                    >
                      {commerceRotateMsg}
                    </p>
                  )}
                  {commerceRotateErr && (
                    <p
                      role="alert"
                      data-testid="commerce-rotate-error"
                      className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
                    >
                      {commerceRotateErr}
                    </p>
                  )}
                </div>
              )}

              {commerceSyncMsg && (
                <p className="text-xs font-medium text-blue-900 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                  {commerceSyncMsg}
                </p>
              )}
            </div>

                {/* Section Label 2 */}
                <div className="flex items-center gap-2 text-xs font-bold text-slate-600 uppercase tracking-wide px-1 pt-2">
                  <span className="px-2 py-0.5 rounded bg-blue-800 text-white font-mono text-[10px]">
                    ส่วนที่ 2
                  </span>
                  <span>ศูนย์รวม Google Sheets อัตโนมัติ (8 ชีตหลักเรียงลำดับ + ชีตใหม่ต่อท้าย)</span>
                </div>

            {/* Owner-Only All-in-One web--main & Auto-Sheet Dynamic Hub (hidden from public/customers) */}
            <UnifiedSheetsHubPage
              lang="th"
              isOwnerMode={true}
              embedded={true}
              motorcycles={motorcycles}
              motoContracts={motoContracts}
              motoBookings={motoBookings}
              surplusProducts={surplusProducts}
              surplusOrders={surplusOrders}
              repairJobs={repairJobs}
              subscriptions={subscriptions}
              consignments={consignments}
              appsRegistry={appsRegistry}
              onSwitchOwnerTab={(tab) => {
                if (tab === 'clients') {
                  setActiveTab('vehicles');
                  setVehicleSection('clients');
                } else if (tab === 'motorcycles') {
                  setActiveTab('vehicles');
                  setVehicleSection('motorcycles');
                } else if (tab === 'surplus') {
                  setActiveTab('sales');
                  setSalesSection('products');
                } else {
                  setActiveTab('repairs');
                }
              }}
            />

                {/* Section Label 3 */}
                <div className="flex items-center gap-2 text-xs font-bold text-slate-600 uppercase tracking-wide px-1 pt-2">
                  <span className="px-2 py-0.5 rounded bg-emerald-700 text-white font-mono text-[10px]">
                    ส่วนที่ 3
                  </span>
                  <span>สถิติผลงานหน้า Portfolio (Read-Only Live Stats Endpoint)</span>
                </div>

            <SystemSettingsTab
              sectionFilter="stats_only"
              profile={profile}
              customResumeFileName={customResumeFileName}
              backupReminder={backupReminder}
              liveStatsEndpoint={liveStatsEndpoint}
              onSaveLiveStatsEndpoint={onSaveLiveStatsEndpoint}
              motoApiUrl={motoApiUrl}
              motoSheetName={motoSheetName}
              motoSheetUrl={motoSheetUrl}
              motoSecretKey={motoSecretKey}
              onSaveMotoApiConfig={onSaveMotoApiConfig}
              onUpdateMotoSheetMeta={onUpdateMotoSheetMeta}
              onRotateMotoSecretKey={onRotateMotoSecretKey}
              onPullMotoSync={onPullSyncMotoGas}
              onImportMotorcycles={onImportMotorcycles}
              onChangePassword={onChangePassword}
              onUpdateProfile={onUpdateProfile}
              onUploadResumePdf={onUploadResumePdf}
              onClearResumePdf={onClearResumePdf}
              onExportStandaloneHtml={onExportStandaloneHtml}
              onExportBackupJson={handleExportJson}
              onImportBackupJson={handleImportJson}
              onLockOwnerMode={onLockOwnerMode}
              onResetSystemData={handleRequestResetSystemData}
            />
              </div>
            )}

            {/* ============================================================
                SUB 8.3: สำรองข้อมูล & ความปลอดภัย (Backup & Security)
                ============================================================ */}
            {settingsSection === 'backup_security' && (
              <div data-testid="settings-panel-backup-security" className="space-y-6">
                <SystemSettingsTab
                  sectionFilter="backup_security"
                  activeOwnerSecretKey={commerceSecretKey}
                  profile={profile}
                  customResumeFileName={customResumeFileName}
                  backupReminder={backupReminder}
                  liveStatsEndpoint={liveStatsEndpoint}
                  onSaveLiveStatsEndpoint={onSaveLiveStatsEndpoint}
                  motoApiUrl={motoApiUrl}
                  motoSheetName={motoSheetName}
                  motoSheetUrl={motoSheetUrl}
                  motoSecretKey={motoSecretKey}
                  onSaveMotoApiConfig={onSaveMotoApiConfig}
                  onUpdateMotoSheetMeta={onUpdateMotoSheetMeta}
                  onRotateMotoSecretKey={onRotateMotoSecretKey}
                  onPullMotoSync={onPullSyncMotoGas}
                  onImportMotorcycles={onImportMotorcycles}
                  onChangePassword={onChangePassword}
                  onUpdateProfile={onUpdateProfile}
                  onUploadResumePdf={onUploadResumePdf}
                  onClearResumePdf={onClearResumePdf}
                  onExportStandaloneHtml={onExportStandaloneHtml}
                  onExportBackupJson={handleExportJson}
                  onImportBackupJson={handleImportJson}
                  onLockOwnerMode={onLockOwnerMode}
                  onResetSystemData={handleRequestResetSystemData}
                />
              </div>
            )}

            {/* ============================================================
                SUB 8.4: โปรไฟล์ & เครื่องมือเสริม (Profile & Utilities)
                ============================================================ */}
            {settingsSection === 'staff_control' && (
              <StaffRemoteControlPanel staffAppUrl={siteConfig.staffAppUrl} />
            )}

            {settingsSection === 'profile_tools' && (
              <div data-testid="settings-panel-profile-tools" className="space-y-6">
                <SystemSettingsTab
                  sectionFilter="profile"
                  profile={profile}
                  customResumeFileName={customResumeFileName}
                  backupReminder={backupReminder}
                  liveStatsEndpoint={liveStatsEndpoint}
                  onSaveLiveStatsEndpoint={onSaveLiveStatsEndpoint}
                  motoApiUrl={motoApiUrl}
                  motoSheetName={motoSheetName}
                  motoSheetUrl={motoSheetUrl}
                  motoSecretKey={motoSecretKey}
                  onSaveMotoApiConfig={onSaveMotoApiConfig}
                  onUpdateMotoSheetMeta={onUpdateMotoSheetMeta}
                  onRotateMotoSecretKey={onRotateMotoSecretKey}
                  onPullMotoSync={onPullSyncMotoGas}
                  onImportMotorcycles={onImportMotorcycles}
                  onChangePassword={onChangePassword}
                  onUpdateProfile={onUpdateProfile}
                  onUploadResumePdf={onUploadResumePdf}
                  onClearResumePdf={onClearResumePdf}
                  onExportStandaloneHtml={onExportStandaloneHtml}
                  onExportBackupJson={handleExportJson}
                  onImportBackupJson={handleImportJson}
                  onLockOwnerMode={onLockOwnerMode}
                  onResetSystemData={handleRequestResetSystemData}
                />

                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="border-b border-slate-100 pb-3">
                    <h3 className="font-display text-base font-semibold text-navy-900">
                      ทางลัดแอปส่วนตัว &amp; เช็กลิสต์เซ็ทอัพมาตรฐาน (App Launcher &amp; Setup Templates)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      ทางลัด {hub.appLinks.length} รายการ · ชุดเช็กลิสต์ {hub.setupTemplates.length} ชุด
                    </p>
                  </div>
                  <AppLauncherAndTemplatesPanel
                    appLinks={hub.appLinks}
                    setupTemplates={hub.setupTemplates}
                    onAddAppLink={onAddAppLink}
                    onDeleteAppLink={onDeleteAppLink}
                    onToggleTemplateStep={onToggleTemplateStep}
                    onResetTemplateSteps={onResetTemplateSteps}
                    onAddSetupTemplate={onAddSetupTemplate}
                    onDeleteSetupTemplate={onDeleteSetupTemplate}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {setupGenApp && (
        <ClientSetupGeneratorModal
          project={setupGenApp}
          onClose={() => setSetupGenApp(null)}
        />
      )}

      {codeGsModalOpen && (
        <BackendCodeGsModal
          onClose={() => setCodeGsModalOpen(false)}
          defaultTemplate={codeGsDefaultTab}
          commerceWebAppUrl={commerceApiUrl}
          commerceSheetName={commerceSheetNameInput || commerceSheetName}
          commerceSheetUrl={sheetUrlInput || commerceSheetUrl}
          motoWebAppUrl={motoApiUrl}
          motoSheetName={motoSheetName}
          motoSheetUrl={motoSheetUrl}
        />
      )}

      <ConfirmActionModal
        open={Boolean(pendingJsonRestore)}
        title="ยืนยันการกู้คืนข้อมูลจากไฟล์ .json"
        description="ข้อมูลปัจจุบันในเบราว์เซอร์ (คลังอะไหล่, ออเดอร์, งานซ่อม, โชว์รูม และตั้งค่าหน้าร้าน) จะถูกแทนที่ด้วยข้อมูลจากไฟล์สำรอง"
        details={
          pendingJsonRestore
            ? [
                `ไฟล์สำรอง: ${pendingJsonRestore.fileName}`,
                `โปรเจกต์/ระบบ: ${(Number(pendingJsonRestore.apps.length) || 0).toLocaleString('th-TH')} รายการ`,
                ...(pendingJsonRestore.commerceHub
                  ? [
                      `อะไหล่ ${(Number(pendingJsonRestore.commerceHub.products.length) || 0).toLocaleString('th-TH')} · ออเดอร์ ${(Number(pendingJsonRestore.commerceHub.orders.length) || 0).toLocaleString('th-TH')} · งานซ่อม ${(Number(pendingJsonRestore.commerceHub.repairJobs.length) || 0).toLocaleString('th-TH')}`,
                    ]
                  : []),
              ]
            : []
        }
        confirmLabel="ยืนยันกู้คืนข้อมูล .json"
        tone="warning"
        onConfirm={handleConfirmJsonRestore}
        onCancel={() => setPendingJsonRestore(null)}
      />

      <ConfirmActionModal
        open={confirmResetOpen}
        title="ยืนยันการล้างข้อมูลระบบทั้งหมด"
        description="การล้างข้อมูลจะลบออเดอร์ งานซ่อม สินค้า และรายการในเครื่องนี้กลับเป็นสถานะเริ่มต้น (ไม่มีข้อมูลตัวอย่างปลอม) กรุณาสำรองไฟล์ .json ก่อนดำเนินการ"
        details={[
          'ข้อมูลใน localStorage ทั้งหมดของร้านจะถูกรีเซ็ต',
          'รหัส PIN 6 หลักและการตั้งค่าความปลอดภัยจะกลับสู่ค่าเริ่มต้น',
        ]}
        confirmLabel="ยืนยันล้างข้อมูลทั้งหมด"
        tone="danger"
        requireKeyword="RESET"
        onConfirm={() => {
          setConfirmResetOpen(false);
          onResetSystemData();
        }}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </section>
  );
}


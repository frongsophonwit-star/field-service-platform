import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  CalendarClock,
  Check,
  ChevronDown,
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

export type OwnerWorkspaceTabId =
  | 'sales'
  | 'repairs'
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
  // Consignment (เธเธฒเธเธเธฒเธข) props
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
  ) => { ok: boolean; error?: string };
  onUpdateProfile: (draft: ProfileOverrides) => { ok: boolean; error?: string };
  onUploadResumePdf: (dataUrl: string, fileName: string) => void;
  onClearResumePdf: () => void;
  onExportStandaloneHtml: () => Promise<void> | void;
  onLockOwnerMode: () => void;
  onResetSystemData: () => void;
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
  return `เธฟ${amount.toLocaleString('th-TH')}`;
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
}: OwnerSaasControlSectionProps) {
  const [activeTab, setActiveTab] = useState<OwnerWorkspaceTabId>(() => {
    try {
      const saved = window.sessionStorage.getItem('owner_workspace_active_tab_v1');
      if (
        saved === 'sales' ||
        saved === 'repairs' ||
        saved === 'vehicles' ||
        saved === 'cms'
      ) {
        return saved;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'sales';
  });
  const [salesSection, setSalesSection] = useState<'surplus' | 'consignment'>('surplus');
  const [vehicleSection, setVehicleSection] = useState<'motorcycles' | 'subscriptions'>(
    'motorcycles'
  );
  const [cmsSection, setCmsSection] = useState<'billing' | 'clients' | 'settings'>('billing');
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
    try {
      return window.localStorage.getItem('owner_google_sheet_url_v1') || '';
    } catch {
      return '';
    }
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
      setFormError(res.error || 'เธเธฃเธธเธ“เธฒเธ•เธฃเธงเธเธชเธญเธเธเนเธญเธกเธนเธฅเนเธซเนเธเธฃเธเธ–เนเธงเธ');
      return;
    }
    setFormError(null);
    setFormOpen(false);
    setEditingId(null);
    setDraft(makeEmptyDraft('ONE_TIME'));
    setBannerError(null);
    setBannerNotice(
      editingId ? 'เธเธฑเธเธ—เธถเธเธเธฒเธฃเนเธเนเนเธเนเธเธฃเน€เธเธเนเธฅเนเธง' : 'เน€เธเธดเนเธกเธฅเธนเธเธเนเธฒ/เธฃเธฐเธเธเนเธซเธกเนเน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง'
    );
  };

  const handleConfirmPayment = (app: SaasAppItem) => {
    const currentMonth = getCurrentYearMonth();
    setBannerError(null);
    onConfirmPaymentLocal(app.id, currentMonth);
    setBannerNotice(`เธเธฑเธเธ—เธถเธเธเธฒเธฃเธฃเธฑเธเธเธณเธฃเธฐเน€เธ”เธทเธญเธเธเธตเนเนเธซเน "${app.companyName}" เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง`);
  };

  const handleToggleStatus = (app: SaasAppItem) => {
    const nextStatus: SaasSystemStatus =
      app.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setBannerError(null);
    onToggleStatusLocal(app.id, nextStatus);
    setBannerNotice(
      nextStatus === 'SUSPENDED'
        ? `เน€เธเธฅเธตเนเธขเธเธชเธ–เธฒเธเธฐ "${app.appName}" เน€เธเนเธ SUSPENDED เนเธฅเนเธง`
        : `เน€เธเธดเธ”เธชเธ–เธฒเธเธฐ "${app.appName}" เน€เธเนเธ ACTIVE เนเธฅเนเธง`
    );
  };

  const handleExportJson = () => {
    const baseObj = JSON.parse(
      exportFullOwnerBackupJson(apps, extras, hub, serviceCatalog)
    ) as Record<string, unknown>;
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
      'เธชเธณเธฃเธญเธเธเนเธญเธกเธนเธฅเธ—เธฑเนเธเธซเธกเธ” (เธเธฅเธฑเธเธญเธฐเนเธซเธฅเน + เธเธฒเธเธเนเธญเธก + เนเธเธงเนเธฃเธนเธกเธฃเธ–เธกเธทเธญ 2 + เธชเธฑเธเธเธฒ + เธ•เธฑเนเธเธเนเธฒเธซเธเนเธฒเน€เธงเนเธ) เน€เธเนเธเนเธเธฅเน .json เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง'
    );
  };

  const handleImportJson = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setBannerError('เนเธเธฅเนเธชเธณเธฃเธญเธเธเนเธญเธกเธนเธฅเธกเธตเธเธเธฒเธ”เนเธซเธเนเน€เธเธดเธเนเธ (เธเธณเธเธฑเธ” 5 MB)');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const parsedApps = parseSaasImportJson(reader.result);
      if (!parsedApps.ok || !parsedApps.value) {
        setBannerError(parsedApps.error || 'เธเธณเน€เธเนเธฒเนเธเธฅเน JSON เนเธกเนเธชเธณเน€เธฃเนเธ');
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
        const rawObj = JSON.parse(reader.result) as {
          extras?: unknown;
          hub?: unknown;
          serviceCatalog?: unknown;
          motoWorkspace?: unknown;
          commerceHub?: unknown;
          siteConfig?: unknown;
          siteContent?: unknown;
        };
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

      onReplaceWorkspace(
        parsedApps.value,
        importedExtras,
        importedHub,
        importedCatalog,
        importedMoto,
        importedCommerce,
        importedSiteConfig,
        importedSiteContent
      );
      setBannerError(null);
      setBannerNotice(
        `เธเธณเน€เธเนเธฒเธเนเธญเธกเธนเธฅเธชเธณเน€เธฃเนเธ (${parsedApps.value.length} เนเธเธฃเน€เธเธ${importedMoto ? ` ยท เธฃเธ–เธกเธทเธญ 2 ${importedMoto.motorcycles.length} เธเธฑเธ` : ''})`
      );
    };
    reader.readAsText(file);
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
        'เธฃเธฐเธเธ Web App เนเธเนเธเธเนเธญเธกเธญเธฒเธเธฒเธฃ, เนเธเธ PM, เธเธฅเธฑเธเธญเธฐเนเธซเธฅเน เนเธฅเธฐเนเธเนเธเน€เธ•เธทเธญเธ LINE OA เธเธฃเนเธญเธกเธ•เธดเธ”เธ•เธฑเนเธเธเธเธเธฑเธเธเธตเธฅเธนเธเธเนเธฒ',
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
      label: '1. เธเธฒเธข & เธญเธญเน€เธ”เธญเธฃเน',
      icon: ShoppingBag,
      badgeCount: pendingSurplusCount + pendingConsignmentsCount,
    },
    { id: 'repairs', label: '2. เธเธฒเธเธเนเธญเธกเธเธฑเธชเธ”เธธ', icon: Wrench, badgeCount: pendingRepairsCount },
    {
      id: 'vehicles',
      label: '3. เธฃเธ– & เธชเธกเธฒเธเธดเธ',
      icon: Bike,
      badgeCount: pendingMotoCount + pendingSubscriptionsCount,
    },
    {
      id: 'cms',
      label: '4. เนเธเนเนเธเน€เธงเนเธ & เธ•เธฑเนเธเธเนเธฒ',
      icon: Settings,
      badgeCount: pendingLeadQuotationsCount,
    },
  ];

  return (
    <section
      id="owner-saas-control"
      data-testid="owner-saas-control"
      aria-label="เธจเธนเธเธขเนเธเธฑเธ”เธเธฒเธฃเธซเธฅเธฑเธเธเนเธฒเธ"
      className="min-h-screen bg-slate-50 no-print"
    >
      {/* Minimalist Top Bar for Dedicated Owner Workspace */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-display text-base font-bold text-navy-900 truncate">
              เธฃเธฐเธเธเธเธฑเธ”เธเธฒเธฃเธซเธฅเธฑเธเธเนเธฒเธ
            </span>
            <span className="hidden sm:inline text-slate-300" aria-hidden="true">
              ยท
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
              <span className="hidden sm:inline">เธเธฑเธ”เธฅเธญเธเนเธเนเธ” Code.gs</span>
              <span className="sm:hidden">Code.gs</span>
            </button>

            <a
              href="https://main.staff-os-prod.pages.dev/#view=staff"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="owner-workspace-staff-os-link"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 border border-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>หลังบ้าน (Staff OS)</span>
            </a>

            <button
              type="button"
              data-testid="owner-switch-portfolio-btn"
              onClick={onViewPortfolioEdit}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">เนเธเนเนเธเธซเธเนเธฒ Portfolio</span>
              <span className="sm:hidden">เธซเธเนเธฒเน€เธงเนเธ</span>
            </button>

            <button
              type="button"
              data-testid="owner-header-lock-btn"
              onClick={onLockOwnerMode}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">เธญเธญเธเธเธฒเธเธฃเธฐเธเธ</span>
              <span className="sm:hidden">เธญเธญเธ</span>
            </button>
          </div>
          {activeTab === 'sales' && (
            <div className="flex gap-2 text-xs">
              <button type="button" onClick={() => setSalesSection('surplus')}
                className={salesSection === 'surplus' ? 'font-semibold text-navy-900' : 'text-slate-500'}>
                เธฃเธญเธ•เธฃเธงเธเธชเธฅเธดเธ / เธเธฅเธฑเธเธชเธดเธเธเนเธฒ
              </button>
              <button type="button" onClick={() => setSalesSection('consignment')}
                className={salesSection === 'consignment' ? 'font-semibold text-navy-900' : 'text-slate-500'}>
                เธฃเธฑเธเธเธฒเธเธเธฒเธข
              </button>
            </div>
          )}
          {activeTab === 'vehicles' && (
            <div className="flex gap-2 text-xs">
              <button type="button" onClick={() => setVehicleSection('motorcycles')}
                className={vehicleSection === 'motorcycles' ? 'font-semibold text-navy-900' : 'text-slate-500'}>
                เธฃเธ– & เธเนเธญเธ
              </button>
              <button type="button" onClick={() => setVehicleSection('subscriptions')}
                className={vehicleSection === 'subscriptions' ? 'font-semibold text-navy-900' : 'text-slate-500'}>
                เน€เธเนเธฒเนเธเนเธ” & เธชเธกเธฒเธเธดเธ
              </button>
            </div>
          )}
          {activeTab === 'cms' && (
            <div className="flex flex-wrap gap-2 text-xs">
              {([
                ['billing', 'เธญเธญเธเธเธดเธฅ & เน€เธญเธเธชเธฒเธฃ'],
                ['clients', 'เธฅเธนเธเธเนเธฒ & เธฃเธฐเธเธ'],
                ['settings', 'เธ•เธฑเนเธเธเนเธฒ & Code.gs'],
              ] as const).map(([id, label]) => (
                <button key={id} type="button" onClick={() => setCmsSection(id)}
                  className={cmsSection === id ? 'font-semibold text-navy-900' : 'text-slate-500'}>
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Compact Single-Line Summary & Primary 3-Tab Navigation */}
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                เธเธฒเธขเธเธฒเธ”เธฃเธงเธก{' '}
                <strong className="font-mono text-navy-900 tabular-nums">
                  {formatThb(summary.totalOneTimeSales)}
                </strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ยท
              </span>
              <span>
                เธฃเธฒเธขเน€เธ”เธทเธญเธ (MRR){' '}
                <strong className="font-mono text-navy-900 tabular-nums">
                  {formatThb(summary.activeMrr)}
                </strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">
                ยท
              </span>
              <span>
                เธเธดเธฅเน€เธเนเธเนเธฅเนเธง{' '}
                <strong className="font-mono text-emerald-700 tabular-nums">
                  {formatThb(collectedTotal)}
                </strong>
              </span>
              {urgentMaCount > 0 && (
                <>
                  <span className="text-slate-300" aria-hidden="true">
                    ยท
                  </span>
                  <span className="font-semibold text-amber-700">
                    เน€เธ•เธทเธญเธเธเธฃเธฐเธเธฑเธ MA {urgentMaCount} เธฃเธฒเธขเธเธฒเธฃ
                  </span>
                </>
              )}
            </div>

            {backupReminder.shouldRemind && (
              <button
                type="button"
                data-testid="backup-reminder-banner"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 hover:text-amber-950 underline underline-offset-4 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>เนเธเธฐเธเธณเธชเธณเธฃเธญเธเนเธเธฅเน .json เธ—เธฑเธเธ—เธต</span>
              </button>
            )}
          </div>

          {/* 3 Minimalist Primary Tabs */}
          <div
            role="tablist"
            aria-label="เน€เธกเธเธนเธซเธฅเธฑเธเธฃเธฐเธเธเธเธฑเธ”เธเธฒเธฃเธซเธฅเธฑเธเธเนเธฒเธ"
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
                      ? 'border-navy-900 text-navy-900'
                      : 'border-transparent text-slate-500 hover:text-navy-900'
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
        </div>

        {/* Status / Error Notices */}
        {bannerNotice && (
          <div
            role="status"
            className="bg-blue-50/70 border border-blue-200 rounded-lg px-4 py-2.5 text-xs font-medium text-blue-900 flex items-center justify-between gap-3"
          >
            <span>{bannerNotice}</span>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              className="text-blue-700 hover:text-navy-900 font-semibold"
            >
              เธเธดเธ”
            </button>
          </div>
        )}
        {bannerError && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-lg px-4 py-2.5 text-xs font-medium text-red-700 flex items-center gap-2"
          >
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{bannerError}</span>
          </div>
        )}

        {/* Automatic MA Contract Renewal Alert Strip (< 30 days remaining or expired) */}
        {maRenewalAlerts.length > 0 && (
          <div
            data-testid="ma-renewal-alert-strip"
            role="region"
            aria-label="เนเธเนเธเน€เธ•เธทเธญเธเธชเธฑเธเธเธฒเธ”เธนเนเธฅเธฃเธฐเธเธ (MA) เนเธเธฅเนเธซเธกเธ”เธญเธฒเธขเธธ"
            className="bg-amber-50/75 border border-amber-200 rounded-xl px-5 py-4 space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>
                เนเธเนเธเน€เธ•เธทเธญเธเธชเธฑเธเธเธฒเธ”เธนเนเธฅเธฃเธฐเธเธ (MA) เนเธเธฅเนเธซเธกเธ”เธญเธฒเธขเธธเธซเธฃเธทเธญเธเธฃเธเธเธณเธซเธเธ” ({maRenewalAlerts.length} เธฃเธฒเธขเธเธฒเธฃ)
              </span>
            </div>

            <div className="divide-y divide-amber-200/70">
              {maRenewalAlerts.map((alert) => (
                <div
                  key={alert.app.id}
                  data-testid={`ma-alert-row-${alert.app.id}`}
                  className="py-2.5 first:pt-1 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-navy-900">{alert.app.companyName}</span>
                    <span className="mx-1.5 text-amber-700/60" aria-hidden="true">
                      ยท
                    </span>
                    <span className="text-slate-700">{alert.app.appName}</span>
                    <span className="mx-1.5 text-amber-700/60" aria-hidden="true">
                      ยท
                    </span>
                    <span
                      className={`font-semibold ${
                        alert.isExpired ? 'text-red-700' : 'text-amber-800'
                      }`}
                    >
                      {alert.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono font-semibold text-navy-900 tabular-nums">
                      {formatThb(alert.renewalFeeThb)}
                    </span>
                    <button
                      type="button"
                      data-testid={`ma-renew-bill-btn-${alert.app.id}`}
                      onClick={() => onRenewMaAndOpenInvoice(alert.app, alert.renewalFeeThb)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>เธ•เนเธญเธญเธฒเธขเธธ &amp; เธญเธญเธเธเธดเธฅ</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 7: เธฅเธนเธเธเนเธฒ & เธฃเธฐเธเธ (เนเธขเธเน€เธกเธเธนเธขเนเธญเธข 4 เธชเนเธงเธเธเธฑเธ”เน€เธเธ)
            ================================================================ */}
        {activeTab === 'cms' && cmsSection === 'clients' && (
          <div data-testid="owner-tab-clients" className="space-y-6">
            {/* Clean 4-item Sub-menu Bar */}
            <div
              role="tablist"
              aria-label="เน€เธกเธเธนเธขเนเธญเธขเธฅเธนเธเธเนเธฒเนเธฅเธฐเธฃเธฐเธเธ"
              className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  { id: 'projects', label: `เนเธเธฃเน€เธเธเธ•เนเธฅเธนเธเธเนเธฒ (${apps.length})` },
                  { id: 'apps_registry', label: `เธจเธนเธเธขเนเธฃเธงเธกเนเธญเธ (${appsRegistry.length})` },
                  { id: 'campaigns', label: 'เธชเธฃเนเธฒเธเธฅเธดเธเธเนเนเธเธกเน€เธเธ & UTM' },
                  { id: 'pipeline', label: `เธเธฃเธฐเธ”เธฒเธเธเธดเธงเธเธฒเธ (${hub.pipelineJobs.length})` },
                  { id: 'support', label: `เน€เธเธชเนเธเนเธเธเนเธญเธก & เธเธฑเนเธ (${hub.supportTickets.length})` },
                  { id: 'ma', label: `เธเธฃเธฐเธเธฑเธ MA & เนเธเธเธเธฑเธ’เธเธฒ (${extras.futurePlans.length})` },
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
                aria-label="เธเธฃเธญเธเธ•เธฒเธกเธเธฃเธฐเน€เธ เธ—เธ”เธตเธฅ"
                className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
              >
                {(
                  [
                    { id: 'ALL', label: `เธ—เธฑเนเธเธซเธกเธ” (${summary.totalApps})` },
                    { id: 'ONE_TIME', label: `เธเธฒเธขเธเธฒเธ” (${summary.oneTimeCount})` },
                    { id: 'MONTHLY_SAAS', label: `เธฃเธฒเธขเน€เธ”เธทเธญเธ (${summary.monthlyCount})` },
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
                <span>เน€เธเธดเนเธกเธฅเธนเธเธเนเธฒ / เธฃเธฐเธเธเนเธซเธกเน</span>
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
                    {editingId ? 'เนเธเนเนเธเธเนเธญเธกเธนเธฅเธฅเธนเธเธเนเธฒเนเธฅเธฐเธฃเธฐเธเธ' : 'เน€เธเธดเนเธกเธฅเธนเธเธเนเธฒเนเธฅเธฐเธฃเธฐเธเธเนเธซเธกเน'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setFormOpen(false);
                      setFormError(null);
                    }}
                    className="text-xs font-medium text-slate-500 hover:text-navy-900"
                  >
                    เธขเธเน€เธฅเธดเธ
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
                    เธเธฒเธขเธเธฒเธ”เธเธญเธฃเนเธชเนเธเนเธ” (One-Time)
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
                    เธ”เธนเนเธฅเธฃเธฒเธขเน€เธ”เธทเธญเธ (Monthly SaaS)
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="saas-app-name"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      เธเธทเนเธญเธฃเธฐเธเธ / เนเธเธฃเน€เธเธ *
                    </label>
                    <input
                      id="saas-app-name"
                      type="text"
                      required
                      value={draft.appName}
                      onChange={(e) => setDraft((p) => ({ ...p, appName: e.target.value }))}
                      placeholder="เน€เธเนเธ เธฃเธฐเธเธเธเธฒเธเธเนเธฒเธ - Galaxy STAFF Service"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="saas-company-name"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      เธเธทเนเธญเธฅเธนเธเธเนเธฒ / เธญเธฒเธเธฒเธฃ *
                    </label>
                    <input
                      id="saas-company-name"
                      type="text"
                      required
                      value={draft.companyName}
                      onChange={(e) => setDraft((p) => ({ ...p, companyName: e.target.value }))}
                      placeholder="เน€เธเนเธ Galaxy Place"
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
                          เธฃเธฒเธเธฒเธเธฒเธขเธเธฒเธ” (เธเธฒเธ—) *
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
                          เธงเธฑเธเธ—เธตเนเธชเนเธเธกเธญเธเธเธฒเธ *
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
                          เธเนเธฒเธเธฃเธดเธเธฒเธฃเธฃเธฒเธขเน€เธ”เธทเธญเธ (เธเธฒเธ—) *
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
                          เธเธฃเธเธเธณเธซเธเธ”เธเธณเธฃเธฐเธ—เธธเธเธงเธฑเธเธ—เธตเน (1โ€“31) *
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
                      เธเธนเนเธ•เธดเธ”เธ•เนเธญ / เธ•เธฑเธงเนเธ—เธเธฅเธนเธเธเนเธฒ
                    </label>
                    <input
                      id="saas-client-contact"
                      type="text"
                      value={draft.clientContact || ''}
                      onChange={(e) => setDraft((p) => ({ ...p, clientContact: e.target.value }))}
                      placeholder="เน€เธเนเธ เธเธนเนเธเธฑเธ”เธเธฒเธฃเธญเธฒเธเธฒเธฃ / เธเนเธฒเธขเธเธฃเธดเธซเธฒเธฃ"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="saas-project-notes"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      เธเธญเธเน€เธเธ•เธเธฒเธ / เธซเธกเธฒเธขเน€เธซเธ•เธธ
                    </label>
                    <input
                      id="saas-project-notes"
                      type="text"
                      value={draft.projectNotes || ''}
                      onChange={(e) => setDraft((p) => ({ ...p, projectNotes: e.target.value }))}
                      placeholder="เน€เธเนเธ เธฃเธฐเธเธเนเธเนเธเธเนเธญเธก + เนเธเธ PM + LINE OA"
                      className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-700"
                    />
                  </div>
                </div>

                {/* Technical & MA Contract Renewal options tucked cleanly in Accordion */}
                <details className="text-xs text-slate-600 pt-2 border-t border-slate-100">
                  <summary className="cursor-pointer font-semibold text-slate-700 hover:text-navy-900 select-none">
                    เธ•เธฑเนเธเธเนเธฒเน€เธเธดเนเธกเน€เธ•เธดเธก (เธงเธฑเธเธซเธกเธ”เธญเธฒเธขเธธเธชเธฑเธเธเธฒ MA, เธเนเธฒเธ•เนเธญเธญเธฒเธขเธธ เนเธฅเธฐเธงเธฑเธเธฃเธฑเธเธเธฃเธฐเธเธฑเธ)
                  </summary>
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="saas-ma-end-date"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        เธงเธฑเธเธซเธกเธ”เธญเธฒเธขเธธเธชเธฑเธเธเธฒ MA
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
                        เธเนเธฒเธ•เนเธญเธญเธฒเธขเธธเธชเธฑเธเธเธฒ MA (เธเธฒเธ—)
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
                          เธเธณเธเธงเธเธงเธฑเธเธฃเธฑเธเธเธฃเธฐเธเธฑเธ (เธงเธฑเธ)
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
                    เธขเธเน€เธฅเธดเธ
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                  >
                    {editingId ? 'เธเธฑเธเธ—เธถเธเธเธฒเธฃเนเธเนเนเธ' : 'เธเธฑเธเธ—เธถเธเธเนเธญเธกเธนเธฅ'}
                  </button>
                </div>
              </form>
            )}

            {/* Clean Flat Client Cards List (Zero Card-in-Card Nesting) */}
            {visibleProjects.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-navy-900">
                  เธขเธฑเธเนเธกเนเธกเธตเนเธเธฃเน€เธเธเนเธเธซเธกเธงเธ”เธ—เธตเนเน€เธฅเธทเธญเธ
                </p>
                <button
                  type="button"
                  onClick={openAddForm}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>เน€เธเธดเนเธกเธฅเธนเธเธเนเธฒ / เธฃเธฐเธเธเนเธซเธกเน</span>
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
                              {isOneTime ? 'เธเธฒเธขเธเธฒเธ”เนเธเนเธ”' : 'เธ”เธนเนเธฅเธฃเธฒเธขเน€เธ”เธทเธญเธ'}
                            </span>
                            <span aria-hidden="true">ยท</span>
                            <span className="font-semibold text-navy-900">{app.companyName}</span>
                            {isOneTime && warranty && (
                              <>
                                <span aria-hidden="true">ยท</span>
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
                                <span aria-hidden="true">ยท</span>
                                <span className="font-mono">เธเธฃเธเธเธณเธซเธเธ”เธงเธฑเธเธ—เธตเน {app.dueDay}</span>
                              </>
                            )}
                          </div>

                          <h3 className="font-display text-base font-semibold text-navy-900">
                            {app.appName}
                          </h3>

                          {(app.clientContact || app.projectNotes) && (
                            <p className="text-xs text-slate-600 leading-relaxed">
                              {app.clientContact ? `เธเธนเนเธ•เธดเธ”เธ•เนเธญ: ${app.clientContact}` : ''}
                              {app.clientContact && app.projectNotes ? ' ยท ' : ''}
                              {app.projectNotes || ''}
                            </p>
                          )}
                        </div>

                        <div className="flex sm:flex-col items-baseline sm:items-end justify-between gap-2 shrink-0">
                          <p className="font-mono text-lg font-bold text-navy-900 tabular-nums">
                            {isOneTime
                              ? formatThb(app.salePriceThb)
                              : `${formatThb(app.monthlyFeeThb)}/เธ”.`}
                          </p>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditForm(app)}
                              aria-label={`เนเธเนเนเธ ${app.appName}`}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-navy-900 hover:bg-slate-100 transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteApp(app.id)}
                              aria-label={`เธฅเธ ${app.appName}`}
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
                                <span>เธซเธเธฑเธเธชเธทเธญเธชเนเธเธกเธญเธ (PDF)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openAgreementFromProject(app)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                              >
                                <FileCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>เธชเธฑเธเธเธฒเธงเนเธฒเธเนเธฒเธ (PDF)</span>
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
                                <span>เนเธเนเธเนเธเธซเธเธตเน (PDF)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openAgreementFromProject(app)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                              >
                                <FileCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>เธชเธฑเธเธเธฒ (PDF)</span>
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
                                <span>{isPaid ? 'เธฃเธฑเธเน€เธเธดเธเน€เธ”เธทเธญเธเธเธตเนเนเธฅเนเธง' : 'เธขเธทเธเธขเธฑเธเธฃเธฑเธเน€เธเธดเธ'}</span>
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
                            <span>เธชเธฃเนเธฒเธเธเธธเธ”เธ•เธดเธ”เธ•เธฑเนเธ (Code.gs)</span>
                          </button>
                        </div>

                        {!isOneTime && (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isActive}
                            aria-label={`เน€เธเธดเธ”-เธเธดเธ”เธชเธดเธ—เธเธดเน ${app.appName}`}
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
                              เธฃเธฒเธขเธฅเธฐเน€เธญเธตเธขเธ”เน€เธเธดเธเน€เธ—เธเธเธดเธ &amp; เธเธฑเนเธเธ•เธญเธเนเธญเธเธชเธดเธ—เธเธดเน ({progress.completed}/
                              {progress.total} เธเนเธญ ยท resetForNewClient / Script Properties)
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
            TAB 1: เธเธฅเธฑเธเธญเธฐเนเธซเธฅเน & เธญเธญเน€เธ”เธญเธฃเน (เธเธฑเธ”เธเธฒเธฃเธชเธ•เนเธญเธ + เธฃเธซเธฑเธชเธฅเธฑเธ S/N + เธ•เธฃเธงเธเธชเธฅเธดเธ + เน€เธฅเธเธเธฑเธชเธ”เธธ)
            ================================================================ */}
        {activeTab === 'sales' && salesSection === 'surplus' && (
          <div className="space-y-8">
            <OwnerSurplusTab
              products={surplusProducts}
              orders={surplusOrders}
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
            {onUpdateSiteContent && (
              <AffiliateManagerTab
                items={siteContent.affiliateItems}
                onSyncGoogleSheets={onPushSyncCommerceGas}
                onUpdateItems={(affiliateItems) =>
                  onUpdateSiteContent({ ...siteContent, affiliateItems })
                }
              />
            )}
          </div>
        )}

        {/* ================================================================
            TAB 2: เธเธฒเธเธเนเธญเธกเธเธฑเธชเธ”เธธ (เธฃเธฑเธเธเธฒเธเธเนเธญเธกเธญเธดเน€เธฅเนเธเธ—เธฃเธญเธเธดเธเธชเน + เธญเธฑเธเน€เธ”เธ• 4 เธชเธ–เธฒเธเธฐ + เธเธดเธฅ QR)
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
            TAB 3: เนเธเธงเนเธฃเธนเธกเธฃเธ–เธกเธทเธญ 2 & เธชเธฑเธเธเธฒเธเนเธญเธ (เน€เธเธดเนเธก/เนเธเนเนเธเธฃเธ– + เธ–เนเธฒเธขเธฃเธนเธ + เน€เธเนเธเธชเธฅเธดเธ + เธเธดเธเธเน Google Sheets)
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
                setSalesSection('surplus');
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
            TAB 4: เธฃเธฑเธเธเธฒเธเธเธฒเธข (เธ•เธฃเธงเธเธฃเธฑเธเธเธณเธเธญ + เธ•เธฑเนเธเธเนเธฒ % เธกเธฒเธ•เธฃเธเธฒเธ + เธเธถเนเธเธเธฒเธขเธซเธเนเธฒเธฃเนเธฒเธเธ—เธฑเธเธ—เธต)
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
            TAB 5: เน€เธเนเธฒเนเธเนเธ” & เธชเธกเธฒเธเธดเธ (เธ•เธฃเธงเธเธชเธฅเธดเธ + เธญเธเธธเธกเธฑเธ•เธด +30/+365 เธงเธฑเธ + เธชเธฅเธฑเธเธฃเธฒเธขเน€เธ”เธทเธญเธ/เธฃเธฒเธขเธเธต)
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
            TAB 6: เธญเธญเธเธเธดเธฅ & เน€เธญเธเธชเธฒเธฃ (เนเธเน€เธชเธเธญเธฃเธฒเธเธฒ ยท เธเธงเธ”เธเธณเธฃเธฐ/เนเธเนเธเนเธเธซเธเธตเน ยท เธเธฃเนเธญเธกเน€เธเธขเน/เธเธฑเธเธเธต)
            ================================================================ */}
        {activeTab === 'cms' && cmsSection === 'billing' && (
          <div data-testid="owner-tab-billing-hub" className="space-y-6">
            <div
              role="tablist"
              aria-label="เน€เธกเธเธนเธขเนเธญเธขเธญเธญเธเธเธดเธฅเนเธฅเธฐเน€เธญเธเธชเธฒเธฃ"
              className="bg-white border border-slate-200 rounded-xl p-1.5 flex flex-wrap items-center gap-1.5"
            >
              {(
                [
                  {
                    id: 'quotations',
                    label: `1. เนเธเน€เธชเธเธญเธฃเธฒเธเธฒ & เธชเธฑเธเธเธฒ (${extras.quotations.length})`,
                    badge: pendingLeadQuotationsCount,
                  },
                  {
                    id: 'invoices',
                    label: `2. เนเธเนเธเนเธเธซเธเธตเน & เธเธงเธ”เธเธณเธฃเธฐ (${extras.billingHistory.length + hub.milestones.length})`,
                    badge: 0,
                  },
                  { id: 'finance', label: '3. เธ•เธฑเนเธเธเนเธฒเธเธฃเนเธญเธกเน€เธเธขเน & เธเธฑเธเธเธตเธฃเธฒเธขเธฃเธฑเธ-เธฃเธฒเธขเธเนเธฒเธข', badge: 0 },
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
            TAB 8: เธ•เธฑเนเธเธเนเธฒ & Code.gs (เธเธฑเธ”เธฃเธฐเน€เธเธตเธขเธเน€เธเนเธ 4 เน€เธกเธเธนเธขเนเธญเธขเธเธฑเธ”เน€เธเธ เนเธเนเธเธฒเธเธเนเธฒเธข)
            ================================================================ */}
        {activeTab === 'cms' && cmsSection === 'settings' && (
          <div data-testid="owner-tab-settings-hub" className="space-y-6">
            {/* Sub-Menu Navigation for Settings & Code.gs */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm sm:text-base font-bold text-navy-900">
                    เธ•เธฑเนเธเธเนเธฒเธฃเธฐเธเธ &amp; เน€เธเธทเนเธญเธกเธ•เนเธญ Google Sheets (Code.gs)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    เน€เธฅเธทเธญเธเธซเธกเธงเธ”เธขเนเธญเธขเธ”เนเธฒเธเธฅเนเธฒเธเน€เธเธทเนเธญเธ•เธฑเนเธเธเนเธฒเนเธ•เนเธฅเธฐเธชเนเธงเธเธญเธขเนเธฒเธเน€เธเนเธเธฃเธฐเธเธ เนเธกเนเธ•เนเธญเธเน€เธฅเธทเนเธญเธเธซเธฒเธเธฒเธ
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-800 rounded-lg hover:bg-blue-900 whitespace-nowrap"
                  >
                    <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>เธเธฑเธ”เธฅเธญเธ Code.gs (8 เธเธตเธ• + LockService)</span>
                  </button>
                </div>
              </div>

              <div
                role="tablist"
                aria-label="เน€เธกเธเธนเธขเนเธญเธขเธ•เธฑเนเธเธเนเธฒเนเธฅเธฐ Code.gs"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1"
              >
                {(
                  [
                    {
                      id: 'sheets_codegs',
                      title: '1. Google Sheets & Code.gs',
                      desc: 'URL เน€เธ”เธตเธขเธงเธเธธเธกเธ—เธฑเนเธเธฃเธฐเธเธ ยท 8 เธเธตเธ•เธซเธฅเธฑเธ + เธเธตเธ•เนเธซเธกเน',
                      icon: Database,
                    },
                    {
                      id: 'storefront',
                      title: '2. เธเธงเธเธเธธเธกเธซเธเนเธฒเธฃเนเธฒเธ & เธเนเธญเธกเธนเธฅเธฃเนเธฒเธ',
                      desc: 'เน€เธเธดเธ”/เธเธดเธ”เธซเธกเธงเธ”, เธเธฃเธฐเธเธฒเธจ, เธ—เธตเนเธญเธขเธนเนเธเนเธญเธก, เธกเธฑเธ”เธเธณ',
                      icon: Globe,
                    },
                    {
                      id: 'backup_security',
                      title: '3. เธชเธณเธฃเธญเธเธเนเธญเธกเธนเธฅ & เธเธงเธฒเธกเธเธฅเธญเธ”เธ เธฑเธข',
                      desc: 'เธชเธณเธฃเธญเธ .json, .html, เธฃเธซเธฑเธชเธเนเธฒเธ, เธฃเธตเน€เธเนเธ•',
                      icon: ShieldCheck,
                    },
                    {
                      id: 'staff_control',
                      title: '3.1 เธชเธฑเนเธเธเธฒเธฃ staff-main',
                      desc: 'เธเธณเธซเธเธ” role, allowedTabs เนเธฅเธฐ PIN เธเธฑเนเธงเธเธฃเธฒเธง',
                      icon: KeyRound,
                    },
                    {
                      id: 'profile_tools',
                      title: '4. เนเธเธฃเนเธเธฅเน & เน€เธเธฃเธทเนเธญเธเธกเธทเธญเน€เธชเธฃเธดเธก',
                      desc: 'เธเนเธญเธกเธนเธฅเธซเธเนเธฒเน€เธงเนเธ, App Launcher, เน€เธเนเธเธฅเธดเธชเธ•เน',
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
                          ? 'bg-navy-900 text-white border-navy-900 shadow-xs'
                          : 'bg-slate-50/70 text-navy-900 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${active ? 'text-blue-300' : 'text-blue-800'}`}
                          aria-hidden="true"
                        />
                        <span className="text-xs font-bold truncate">{sub.title}</span>
                      </div>
                      <p
                        className={`text-[11px] mt-1 line-clamp-1 ${
                          active ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {sub.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ============================================================
                SUB 8.2: เธเธงเธเธเธธเธกเธซเธเนเธฒเธฃเนเธฒเธ & เธเนเธญเธกเธนเธฅเธฃเนเธฒเธ (Storefront Controls)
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
                      เธเธงเธเธเธธเธกเธซเธเนเธฒเน€เธงเนเธเนเธเธเนเธกเนเธ•เนเธญเธเนเธเนเนเธเนเธ” (No-Code Storefront Controls)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      เน€เธเธดเธ”/เธเธดเธ”เธซเธกเธงเธ”เธซเธกเธนเนเธ—เธตเนเนเธชเธ”เธเธเธเธซเธเนเธฒเน€เธงเนเธ เนเธเนเนเธเนเธ–เธเธเธฃเธฐเธเธฒเธจเนเธเธฃเนเธกเธเธฑเนเธ เนเธฅเธฐเธเธฑเธ”เธฅเธญเธเธฅเธดเธเธเนเธ•เธฃเธเนเธ•เนเธฅเธฐเธซเธเนเธฒเน€เธเธทเนเธญเนเธเธชเธ•เนเธเธฒเธขเนเธ”เนเธ—เธฑเธเธ—เธตเนเธ”เธขเนเธกเนเธ•เนเธญเธเธขเธธเนเธเธเธฑเธเนเธเนเธ”
                    </p>
                  </div>
                </div>

                {/* Section Visibility Toggles */}
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700">
                    เน€เธเธดเธ”/เธเธดเธ”เน€เธกเธเธนเนเธฅเธฐเธเธฒเธฃเนเธ”เนเธ•เนเธฅเธฐเธซเธกเธงเธ”เธซเธกเธนเนเธเธเธซเธเนเธฒเน€เธงเนเธ
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {(
                      [
                        {
                          key: 'showShowroom' as const,
                          label: 'เนเธเธงเนเธฃเธนเธกเธฃเธ–เธกเธทเธญ 2 (เธชเธ” & เธเนเธญเธ)',
                          desc: `${motorcycles.length} เธเธฑเธเนเธเธฃเธฐเธเธ`,
                        },
                        {
                          key: 'showStore' as const,
                          label: 'เธเธฅเธฑเธเธญเธฐเนเธซเธฅเน & เน€เธเธฃเธทเนเธญเธเธกเธทเธญเธเนเธฒเธเนเธเนเธเธเธฑเธ',
                          desc: `${surplusProducts.length} เธฃเธฒเธขเธเธฒเธฃเธชเธดเธเธเนเธฒ`,
                        },
                        {
                          key: 'showMep' as const,
                          label: 'เธเธฒเธเธเนเธฒเธเธญเธฒเธเธฒเธฃ (MEP) & เธฃเธฑเธเธเนเธญเธกเธญเธดเน€เธฅเนเธเธ—เธฃเธญเธเธดเธเธชเน',
                          desc: '5 เธฃเธฐเธเธเธซเธฅเธฑเธ + เธชเนเธเธเนเธญเธกเธเธฑเธชเธ”เธธ',
                        },
                        {
                          key: 'showSoftware' as const,
                          label: 'เธเธญเธเธ•เนเนเธงเธฃเน & เนเธเนเธเน€เธเธเธงเธฒเธเธฃเธฐเธเธ',
                          desc: 'Demo เนเธญเธ + เธฃเธฒเธเธฒเธ•เธดเธ”เธ•เธฑเนเธ',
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
                                `${e.target.checked ? 'เน€เธเธดเธ”เนเธชเธ”เธเธเธฅ' : 'เธเนเธญเธเธซเธกเธงเธ”'} "${item.label}" เธเธเธซเธเนเธฒเน€เธงเนเธเน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง`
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
                      <span>เนเธ–เธเธเธฃเธฐเธเธฒเธจ / เนเธเธฃเนเธกเธเธฑเนเธเธ”เนเธฒเธเธเธเธซเธเนเธฒเน€เธงเนเธ (1 เธเธฃเธฃเธ—เธฑเธ”)</span>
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
                              ? 'เน€เธเธดเธ”เนเธชเธ”เธเนเธ–เธเธเธฃเธฐเธเธฒเธจเธซเธเนเธฒเน€เธงเนเธเนเธฅเนเธง'
                              : 'เธเธดเธ”เนเธ–เธเธเธฃเธฐเธเธฒเธจเธซเธเนเธฒเน€เธงเนเธเนเธฅเนเธง'
                          );
                        }}
                        className="w-4 h-4 rounded border-slate-300 text-navy-900"
                      />
                      <span>เน€เธเธดเธ”เนเธชเธ”เธเนเธ–เธเธเธฃเธฐเธเธฒเธจ</span>
                    </label>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      data-testid="site-announcement-input"
                      value={announcementDraft}
                      onChange={(e) => setAnnouncementDraft(e.target.value)}
                      maxLength={180}
                      placeholder="เน€เธเนเธ เนเธเธฃเน€เธ”เธทเธญเธเธเธตเน: เธญเธญเธเธฃเธ–เธกเธทเธญ 2 เธเธฃเธตเธเนเธฒเนเธญเธ เธซเธฃเธทเธญเธฃเธฑเธเธ•เธฃเธงเธเน€เธเนเธเธ•เธนเนเนเธเธ”เนเธงเธ เธเธ—เธก.-เธเธฃเธดเธกเธ“เธ‘เธฅ"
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
                            ? 'เธเธฑเธเธ—เธถเธเนเธฅเธฐเน€เธเธดเธ”เนเธชเธ”เธเนเธ–เธเธเธฃเธฐเธเธฒเธจเธซเธเนเธฒเน€เธงเนเธเน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง'
                            : 'เธฅเนเธฒเธเธเนเธญเธเธงเธฒเธกเธเธฃเธฐเธเธฒเธจเนเธฅเนเธง'
                        );
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 whitespace-nowrap"
                    >
                      เธเธฑเธเธ—เธถเธเธเธฃเธฐเธเธฒเธจ
                    </button>
                  </div>
                </div>

                {/* Galaxy STAFF external demo URL */}
                <div className="pt-4 border-t border-slate-100 space-y-2.5">
                  <div>
                    <p className="text-xs font-semibold text-slate-700">
                      URL เธชเธณเธซเธฃเธฑเธเธเธธเนเธกเน€เธ”เนเธกเธ เธฒเธขเธเธญเธ Galaxy STAFF
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      เธซเธฒเธเธงเนเธฒเธ เธฃเธฐเธเธเธเธฐเนเธเน VITE_STAFF_APP_URL เนเธฅเธฐเน€เธเธดเธ” Modal เธ•เธฑเธงเธญเธขเนเธฒเธเนเธเน€เธงเนเธเน€เธกเธทเนเธญเนเธกเนเธกเธตเธเนเธฒ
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
                            'เธเธฃเธธเธ“เธฒเธเธฃเธญเธ URL Galaxy STAFF เธ—เธตเนเธเธถเนเธเธ•เนเธเธ”เนเธงเธข https://'
                          );
                          return;
                        }

                        onUpdateSiteConfig({
                          ...siteConfig,
                          staffAppUrl: cleanUrl,
                        });
                        setSiteControlNotice(
                          cleanUrl
                            ? 'เธเธฑเธเธ—เธถเธ URL Galaxy STAFF เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง'
                            : 'เธฅเนเธฒเธ URL Galaxy STAFF เนเธฅเนเธง (เธเธฐเนเธเนเธเนเธฒ Environment เธซเธฃเธทเธญ Modal เธ•เธฑเธงเธญเธขเนเธฒเธ)'
                        );
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 whitespace-nowrap"
                    >
                      เธเธฑเธเธ—เธถเธ URL Galaxy STAFF
                    </button>
                  </div>
                </div>

                {/* Direct Category Share Links */}
                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    เธเธฑเธ”เธฅเธญเธเธฅเธดเธเธเนเธ•เธฃเธเนเธ•เนเธฅเธฐเธซเธเนเธฒ (เน€เธญเธฒเนเธเธงเธฒเธเนเธเธชเธ•เน Facebook / TikTok / LINE เนเธ”เนเน€เธฅเธข)
                  </p>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {(
                      [
                        { tab: 'store', label: '01. เธฅเธดเธเธเนเธซเธเนเธฒเธเธฅเธฑเธเธญเธฐเนเธซเธฅเน' },
                        { tab: 'mep', label: '02. เธฅเธดเธเธเนเธซเธเนเธฒเธเธฒเธเธเนเธฒเธ & เธฃเธฑเธเธเนเธญเธก' },
                        { tab: 'showroom', label: '03. เธฅเธดเธเธเนเธซเธเนเธฒเนเธเธงเนเธฃเธนเธกเธฃเธ–เธกเธทเธญ 2' },
                        { tab: 'software', label: '04. เธฅเธดเธเธเนเธซเธเนเธฒเธฃเนเธฒเธเนเธเนเธ” & เน€เธเนเธฒเธฃเธฐเธเธ' },
                        { tab: 'profile', label: '05. เธฅเธดเธเธเนเธซเธเนเธฒเนเธเธฃเนเธเธฅเน & เนเธเธงเนเนเธ”เน€เธกเธ' },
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
                            setSiteControlNotice(`เธเธฑเธ”เธฅเธญเธเธฅเธดเธเธเนเนเธฅเนเธง: ${url}`);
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
                          <span>{isCopied ? 'เธเธฑเธ”เธฅเธญเธเธฅเธดเธเธเนเนเธฅเนเธง' : linkItem.label}</span>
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
                    เธ•เธฑเนเธเธเนเธฒเธ—เธตเนเธญเธขเธนเนเธชเธณเธซเธฃเธฑเธเธฃเธฑเธเธเธฑเธชเธ”เธธเธเนเธญเธก (Mail-in Repair Address)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    เธฃเธฐเธเธเธเธฐเนเธชเธ”เธเธ—เธตเนเธญเธขเธนเนเธเธตเนเธเธฃเนเธญเธกเธเธธเนเธกเธเธฑเธ”เธฅเธญเธเนเธซเนเธฅเธนเธเธเนเธฒเน€เธซเนเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเนเธเธซเธเนเธฒเน€เธเนเธเธชเธ–เธฒเธเธฐ เธ—เธฑเธเธ—เธตเธซเธฅเธฑเธเธเธฒเธเธเนเธฒเธเธเธ”เนเธเนเธเธฃเธฒเธเธฒเธเธฃเธฐเน€เธกเธดเธเนเธฅเนเธง
                  </p>
                </div>
                <div className="space-y-3 text-xs">
                  <div>
                    <label
                      htmlFor="settings-repair-shop-address-input"
                      className="block font-semibold text-slate-700 mb-1"
                    >
                      เธเธทเนเธญเธเธนเนเธฃเธฑเธ เน€เธเธญเธฃเนเนเธ—เธฃ เนเธฅเธฐเธ—เธตเนเธญเธขเธนเนเธเธฅเธฒเธขเธ—เธฒเธเธชเธณเธซเธฃเธฑเธเธชเนเธเธเธฑเธชเธ”เธธเธเนเธญเธก
                    </label>
                    <textarea
                      id="settings-repair-shop-address-input"
                      data-testid="settings-repair-shop-address-input"
                      rows={3}
                      maxLength={320}
                      value={repairAddressDraft}
                      onChange={(e) => setRepairAddressDraft(e.target.value)}
                      placeholder="เน€เธเนเธ เนเธ•เนเธฐเธเนเธฒเธเนเธชเธ เธ“เธงเธดเธเธเน เธชเธธเธเธชเธงเธฑเธชเธ”เธดเน (เนเธ—เธฃ 02-000-TECH (ฝ่ายปฏิบัติการกลาง)) เธเนเธฒเธเน€เธฅเธเธ—เธตเน..."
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
                          'เธเธฑเธเธ—เธถเธเธ—เธตเนเธญเธขเธนเนเธชเธณเธซเธฃเธฑเธเธฃเธฑเธเธเธฑเธชเธ”เธธเธเนเธญเธกเน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง (เธเธฐเนเธชเธ”เธเนเธซเนเธฅเธนเธเธเนเธฒเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเธซเธฅเธฑเธเนเธเนเธเธฃเธฒเธเธฒ)'
                        );
                        window.setTimeout(() => setRepairAddressNotice(null), 3200);
                      }}
                      className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800"
                    >
                      เธเธฑเธเธ—เธถเธเธ—เธตเนเธญเธขเธนเนเธฃเธฑเธเธเธฑเธชเธ”เธธเธเนเธญเธก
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
                    เธ•เธฑเนเธเธเนเธฒเธขเธญเธ”เธกเธฑเธ”เธเธณเธเธญเธเธฃเธ–เธกเธทเธญ 2 (PromptPay QR)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    เธฃเธฐเธเธเธเธฐเธชเธฃเนเธฒเธ QR Code เธเธฃเนเธญเธกเน€เธเธขเนเธ•เธฒเธกเธขเธญเธ”เธเธตเนเนเธ”เธขเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเน€เธกเธทเนเธญเธฅเธนเธเธเนเธฒเธเธ”เธเธญเธเธฃเธ–เธเธฒเธเธซเธเนเธฒเนเธเธงเนเธฃเธนเธก (เธเธฑเธเธเธตเธฃเธฑเธเนเธญเธ: {extras.paymentProfile.accountName} ยท เธเธฃเนเธญเธกเน€เธเธขเน {extras.paymentProfile.promptPayId})
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-end gap-3 text-xs">
                <div className="w-full sm:w-64">
                  <label
                    htmlFor="settings-moto-deposit-input"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    เธขเธญเธ”เธกเธฑเธ”เธเธณเธเธญเธเธฃเธ– (เธเธฒเธ—)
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
                      setBookingDepositErr(res.error || 'เนเธกเนเธชเธฒเธกเธฒเธฃเธ–เธเธฑเธเธ—เธถเธเธขเธญเธ”เธกเธฑเธ”เธเธณเนเธ”เน');
                      setBookingDepositMsg(null);
                    } else {
                      setBookingDepositErr(null);
                      setBookingDepositMsg(
                        `เธเธฑเธเธ—เธถเธเธขเธญเธ”เธกเธฑเธ”เธเธณเธเธญเธเธฃเธ– เธฟ${Number(bookingDepositInput || 0).toLocaleString('th-TH')} เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง`
                      );
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                >
                  เธเธฑเธเธ—เธถเธเธขเธญเธ”เธกเธฑเธ”เธเธณเธเธญเธเธฃเธ–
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
                SUB 8.1: เน€เธเธทเนเธญเธกเธ•เนเธญ Google Sheets & Code.gs (3 เธชเนเธงเธเธเธฑเธ”เน€เธเธ)
                ============================================================ */}
            {settingsSection === 'sheets_codegs' && (
              <div data-testid="settings-panel-sheets-codegs" className="space-y-6">
                {/* Section Label 1 */}
                <div className="flex items-center gap-2 text-xs font-bold text-slate-600 uppercase tracking-wide px-1">
                  <span className="px-2 py-0.5 rounded bg-navy-900 text-white font-mono text-[10px]">
                    เธชเนเธงเธเธ—เธตเน 1
                  </span>
                  <span>
                    เน€เธเธทเนเธญเธกเธ•เนเธญ Google Apps Script URL เน€เธ”เธตเธขเธงเธเธธเธกเธ—เธฑเนเธเธฃเธฐเธเธ (My_Hub_Commerce_and_Moto ยท 8 เธเธตเธ•)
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
                    เน€เธเธทเนเธญเธกเธ•เนเธญ Google Sheets เนเธเธฅเนเธซเธฅเธฑเธ (URL เน€เธ”เธตเธขเธงเธเธธเธกเธ—เธฑเนเธ 8 เธเธตเธ•เธซเธฅเธฑเธ + เธเธตเธ•เนเธซเธกเน)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Products ยท Orders ยท Repair_Jobs ยท Motorcycles ยท Installment_Contracts ยท Subscriptions ยท Consignments ยท Apps_Registry (เธเธฃเนเธญเธก LockService เธเธฑเธเน€เธเธตเธขเธเธเธเธเธฑเธ)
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
                    <span>เธเธฑเธ”เธฅเธญเธเนเธเนเธ” Code.gs (8 เธเธตเธ• Unified)</span>
                  </button>

                  <a
                    href="https://sheets.new"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="settings-create-sheet-btn"
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>เธชเธฃเนเธฒเธ Google Sheet เนเธซเธกเน</span>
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
                        เน€เธเธดเธ”เธเธตเธ•: {commerceSheetNameInput.trim() || 'เธเธฅเธฑเธเธญเธฐเนเธซเธฅเน & เธเธฒเธเธเนเธญเธก'}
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
                      OWNER_SECRET_KEY (เน€เธเนเธเน€เธเธเธฒเธฐเน€เธเธชเธเธฑเธเธเธตเน)
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowCommerceSecret((prev) => !prev)}
                      className="text-[11px] font-medium text-slate-500 hover:text-navy-900"
                    >
                      {showCommerceSecret ? 'เธเนเธญเธ' : 'เนเธชเธ”เธ'}
                    </button>
                  </div>
                  <input
                    type={showCommerceSecret ? 'text' : 'password'}
                    autoComplete="off"
                    data-testid="commerce-gas-secret-input"
                    value={commerceSecretInput}
                    onChange={(e) => setCommerceSecretInput(e.target.value)}
                    placeholder="เธเธฃเธญเธเธฃเธซเธฑเธชเธฅเธฑเธเธ—เธตเนเธ•เธฑเนเธเนเธงเนเนเธ Script Properties"
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    เธเธทเนเธญเน€เธฃเธตเธขเธ Google Sheet เธ—เธตเนเธเธนเธเนเธงเน (เนเธชเธ”เธเธเธเธเธธเนเธกเน€เธเธดเธ”เธเธตเธ• โ€” เธญเธฑเธเน€เธ”เธ•เธเธทเนเธญเธเธฃเธดเธเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเน€เธกเธทเนเธญเน€เธเธทเนเธญเธกเธ•เนเธญ)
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
                    placeholder="เน€เธเนเธ เธเธตเธ•เธเธฅเธฑเธเธญเธฐเนเธซเธฅเน & เธเธฒเธเธเนเธญเธกเธเธฑเธชเธ”เธธ"
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    เธฅเธดเธเธเน Google Sheet เน€เธ”เธดเธก (เธเธฅเธฑเธเธญเธฐเนเธซเธฅเน &amp; เธเธฒเธเธเนเธญเธก)
                  </label>
                  <input
                    type="url"
                    data-testid="commerce-sheet-url-input"
                    value={sheetUrlInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSheetUrlInput(val);
                      onUpdateCommerceSheetMeta(commerceSheetNameInput, val);
                      try {
                        if (!val.trim()) {
                          window.localStorage.removeItem('owner_google_sheet_url_v1');
                        } else if (
                          resolveSafeGoogleSheetHref(val) !==
                          'https://docs.google.com/spreadsheets'
                        ) {
                          window.localStorage.setItem('owner_google_sheet_url_v1', val.trim());
                        }
                      } catch {
                        // Ignore storage errors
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
                  เธเธฑเธเธ—เธถเธเธเธฒเธฃเน€เธเธทเนเธญเธกเธ•เนเธญ
                </button>
                <button
                  type="button"
                  data-testid="commerce-gas-push-btn"
                  disabled={isSyncingCommerceGas}
                  onClick={() => setConfirmPushGuardOpen((prev) => !prev)}
                  className="px-3.5 py-2 font-semibold text-slate-700 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50"
                >
                  {isSyncingCommerceGas ? 'เธเธณเธฅเธฑเธเธเธดเธเธเน...' : 'เธชเนเธเธเนเธญเธกเธนเธฅเธเธถเนเธ Sheets'}
                </button>
                <button
                  type="button"
                  data-testid="commerce-gas-pull-btn"
                  disabled={isSyncingCommerceGas}
                  onClick={async () => {
                    setConfirmPushGuardOpen(false);
                    setCommerceSyncMsg('เธเธณเธฅเธฑเธเธ”เธถเธเธเนเธญเธกเธนเธฅเธฅเนเธฒเธชเธธเธ”...');
                    try {
                      if (
                        sheetUrlInput.includes('docs.google.com/spreadsheets') &&
                        !commerceUrlInput.trim()
                      ) {
                        const csv = await fetchGoogleSheetsCsv(sheetUrlInput);
                        const analysis = parseSpreadsheetCsv(csv, 'gear');
                        if (analysis.target !== 'gear') {
                          setCommerceSyncMsg(
                            'เธฅเธดเธเธเนเธเธตเนเนเธกเนเนเธเนเธเธตเธ•เธเธฅเธฑเธเธญเธฐเนเธซเธฅเน เธเธฃเธธเธ“เธฒเนเธเนเธเธตเธ•เธ—เธตเนเธ–เธนเธเธ•เนเธญเธ'
                          );
                          return;
                        }
                        const res = onImportGearProducts(analysis.gearItems);
                        setCommerceSyncMsg(
                          res.ok
                            ? `เธ”เธถเธเธเนเธญเธกเธนเธฅเธฅเนเธฒเธชเธธเธ” ${analysis.gearItems.length} เธฃเธฒเธขเธเธฒเธฃเธเธฒเธ Google Sheets เน€เธฃเธตเธขเธเธฃเนเธญเธขเนเธฅเนเธง`
                            : res.error || 'เธเธณเธเนเธญเธกเธนเธฅเธเธฒเธ Google Sheets เนเธกเนเธชเธณเน€เธฃเนเธ'
                        );
                        return;
                      }
                      const res = await onPullSyncCommerceGas();
                      setCommerceSyncMsg(res.message);
                    } catch (err) {
                      setCommerceSyncMsg(
                        err instanceof Error
                          ? err.message
                          : 'เธ”เธถเธเธเนเธญเธกเธนเธฅเธฅเนเธฒเธชเธธเธ”เธเธฒเธ Google Sheets เนเธกเนเธชเธณเน€เธฃเนเธ'
                      );
                    }
                  }}
                  className="px-3.5 py-2 font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  ๐” เธ”เธถเธเธเนเธญเธกเธนเธฅเธฅเนเธฒเธชเธธเธ”เธเธฒเธ Google Sheets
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
                  <span>เธ•เธฑเนเธเธเนเธฒ / เน€เธเธฅเธตเนเธขเธ OWNER_SECRET_KEY</span>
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
                    <span>เธเนเธญเธเธเธฑเธเธเธฒเธฃเน€เธเธตเธขเธเธ—เธฑเธเธเนเธญเธกเธนเธฅเธเธฃเธดเธเธเธ Google Sheets (Anti-Overwrite Guard)</span>
                  </p>
                  <p className="text-amber-900 leading-relaxed">
                    เธฃเธฐเธเธเธเธฐเนเธกเนเธชเนเธเธเนเธญเธกเธนเธฅเธเธณเธฅเธญเธเนเธเน€เธเธฃเธทเนเธญเธเธเธถเนเธเนเธเธ—เธฑเธ Google Sheets เธญเธฑเธ•เนเธเธกเธฑเธ•เธด เธซเธฒเธเน€เธเธดเนเธเน€เธเธดเธ”เน€เธเธฃเธทเนเธญเธเนเธซเธกเนเธซเธฃเธทเธญเธฅเนเธฒเธเนเธเธ เธเธฃเธธเธ“เธฒเธเธ”{' '}
                    <strong>โ€เธ”เธถเธเธเนเธญเธกเธนเธฅเธเธฒเธ Sheetsโ€</strong> เธเนเธญเธเน€เธชเธกเธญ เน€เธเธทเนเธญเนเธกเนเนเธซเนเธเนเธญเธกเธนเธฅเธเธฃเธดเธเธเธเธเธตเธ•เธ–เธนเธเน€เธเธตเธขเธเธ—เธฑเธ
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
                      เธขเธทเธเธขเธฑเธเธชเนเธเธเนเธญเธกเธนเธฅเนเธเน€เธเธฃเธทเนเธญเธเธเธถเนเธ Google Sheets
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPushGuardOpen(false)}
                      className="px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      เธขเธเน€เธฅเธดเธ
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
                        เธ•เธฑเนเธเธเนเธฒเธซเธฃเธทเธญเน€เธเธฅเธตเนเธขเธ OWNER_SECRET_KEY (เธเธฅเธฑเธเธญเธฐเนเธซเธฅเน &amp; เธเธฒเธเธเนเธญเธก)
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        เธซเธฒเธเน€เธเธทเนเธญเธก Web App URL เนเธฅเนเธง เธฃเธฐเธเธเธเธฐเธญเธฑเธเน€เธ”เธ•เธเธตเธขเนเนเธซเธกเนเธเธถเนเธ Script Properties เนเธซเนเธญเธฑเธ•เนเธเธกเธฑเธ•เธดเธ—เธฑเธเธ—เธต ยท เธซเธฒเธเธ•เธฑเนเธเธเธฃเธฑเนเธเนเธฃเธเธชเธฒเธกเธฒเธฃเธ–เธเธ”เธชเธธเนเธกเนเธฅเนเธงเธเธฑเธ”เธฅเธญเธเนเธเธงเธฒเธเนเธ Apps Script เนเธ”เนเน€เธฅเธข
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
                          setCommerceRotateMsg('เธชเธธเนเธกเธฃเธซเธฑเธชเธเธฅเธญเธ”เธ เธฑเธข 18 เธ•เธฑเธงเนเธฅเนเธง เธเธ”เธเธฑเธ”เธฅเธญเธเธซเธฃเธทเธญเธเธฑเธเธ—เธถเธเนเธ”เนเธ—เธฑเธเธ—เธต');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-navy-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                      >
                        <RefreshCw className="w-3 h-3" aria-hidden="true" />
                        <span>เธชเธธเนเธกเธฃเธซเธฑเธชเธเธฅเธญเธ”เธ เธฑเธข</span>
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
                        <span>{commerceRotateCopied ? 'เธเธฑเธ”เธฅเธญเธเนเธฅเนเธง' : 'เธเธฑเธ”เธฅเธญเธเธฃเธซเธฑเธชเนเธซเธกเน'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        เธฃเธซเธฑเธชเธฅเธฑเธเน€เธ”เธดเธก (เน€เธงเนเธเธงเนเธฒเธเนเธ”เนเธซเธฒเธเธ•เธฑเนเธเธเธฃเธฑเนเธเนเธฃเธ)
                      </label>
                      <input
                        type={showCommerceSecret ? 'text' : 'password'}
                        autoComplete="off"
                        data-testid="commerce-rotate-current-input"
                        value={commerceRotateCurrent}
                        onChange={(e) => setCommerceRotateCurrent(e.target.value)}
                        placeholder="OWNER_SECRET_KEY เน€เธ”เธดเธก"
                        className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        OWNER_SECRET_KEY เนเธซเธกเน (12+ เธ•เธฑเธงเธญเธฑเธเธฉเธฃ)
                      </label>
                      <input
                        type="text"
                        autoComplete="off"
                        data-testid="commerce-rotate-new-input"
                        value={commerceRotateNew}
                        onChange={(e) => setCommerceRotateNew(e.target.value)}
                        placeholder="เธฃเธซเธฑเธชเธฅเธฑเธเนเธซเธกเน (เธซเนเธฒเธกเน€เธงเนเธเธงเธฃเธฃเธ)"
                        className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        เธขเธทเธเธขเธฑเธ OWNER_SECRET_KEY เนเธซเธกเน
                      </label>
                      <input
                        type="text"
                        autoComplete="off"
                        data-testid="commerce-rotate-confirm-input"
                        value={commerceRotateConfirm}
                        onChange={(e) => setCommerceRotateConfirm(e.target.value)}
                        placeholder="เธเธดเธกเธเนเธฃเธซเธฑเธชเธฅเธฑเธเนเธซเธกเนเธญเธตเธเธเธฃเธฑเนเธ"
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
                        {commerceRotateBusy ? 'เธเธณเธฅเธฑเธเธญเธฑเธเน€เธ”เธ•เธฃเธซเธฑเธชเธฅเธฑเธ...' : 'เธเธฑเธเธ—เธถเธเธฃเธซเธฑเธชเธฅเธฑเธเนเธซเธกเน'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommerceRotateOpen(false)}
                      className="px-3 py-2 font-medium text-slate-600 hover:text-navy-900"
                    >
                      เธเธดเธ”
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
                    เธชเนเธงเธเธ—เธตเน 2
                  </span>
                  <span>เธจเธนเธเธขเนเธฃเธงเธก Google Sheets เธญเธฑเธ•เนเธเธกเธฑเธ•เธด (8 เธเธตเธ•เธซเธฅเธฑเธเน€เธฃเธตเธขเธเธฅเธณเธ”เธฑเธ + เธเธตเธ•เนเธซเธกเนเธ•เนเธญเธ—เนเธฒเธข)</span>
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
                  setActiveTab('cms');
                  setCmsSection('clients');
                } else if (tab === 'motorcycles') {
                  setActiveTab('vehicles');
                  setVehicleSection('motorcycles');
                } else if (tab === 'surplus') {
                  setActiveTab('sales');
                  setSalesSection('surplus');
                } else {
                  setActiveTab('repairs');
                }
              }}
            />

                {/* Section Label 3 */}
                <div className="flex items-center gap-2 text-xs font-bold text-slate-600 uppercase tracking-wide px-1 pt-2">
                  <span className="px-2 py-0.5 rounded bg-emerald-700 text-white font-mono text-[10px]">
                    เธชเนเธงเธเธ—เธตเน 3
                  </span>
                  <span>เธชเธ–เธดเธ•เธดเธเธฅเธเธฒเธเธซเธเนเธฒ Portfolio (Read-Only Live Stats Endpoint)</span>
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
              onResetSystemData={onResetSystemData}
            />
              </div>
            )}

            {/* ============================================================
                SUB 8.3: เธชเธณเธฃเธญเธเธเนเธญเธกเธนเธฅ & เธเธงเธฒเธกเธเธฅเธญเธ”เธ เธฑเธข (Backup & Security)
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
                  onResetSystemData={onResetSystemData}
                />
              </div>
            )}

            {/* ============================================================
                SUB 8.4: เนเธเธฃเนเธเธฅเน & เน€เธเธฃเธทเนเธญเธเธกเธทเธญเน€เธชเธฃเธดเธก (Profile & Utilities)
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
                  onResetSystemData={onResetSystemData}
                />

                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="border-b border-slate-100 pb-3">
                    <h3 className="font-display text-base font-semibold text-navy-900">
                      เธ—เธฒเธเธฅเธฑเธ”เนเธญเธเธชเนเธงเธเธ•เธฑเธง &amp; เน€เธเนเธเธฅเธดเธชเธ•เนเน€เธเนเธ—เธญเธฑเธเธกเธฒเธ•เธฃเธเธฒเธ (App Launcher &amp; Setup Templates)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      เธ—เธฒเธเธฅเธฑเธ” {hub.appLinks.length} เธฃเธฒเธขเธเธฒเธฃ ยท เธเธธเธ”เน€เธเนเธเธฅเธดเธชเธ•เน {hub.setupTemplates.length} เธเธธเธ”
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
    </section>
  );
}


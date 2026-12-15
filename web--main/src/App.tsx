import { useEffect, useRef, useState } from 'react';
import { Building2, ClipboardList, Megaphone, MessageCircle, PenLine, X } from 'lucide-react';
import { DEFAULT_HTTP_TIMEOUT_MS, safeFetchJson } from './utils/safeHttp';
import { safeJsonParse, safeStorageGetString, safeStorageSet } from './utils/safeStorage';
import { INITIAL_PROFILE, INITIAL_WORK_STATS } from './data/portfolioData';
import { HEADER_I18N, PortfolioLang } from './data/portfolioI18n';
import {
  computeMaRenewalAlerts,
  computeNextMaEndDateAfterRenewal,
  getAppMaExpiryDate,
  getAppRenewalFeeThb,
  parseLiveStatsPayload,
  PortfolioWorkStats,
  validateLiveStatsEndpoint,
} from './utils/clientToolsLogic';
import {
  addCertification,
  buildProfileWithResume,
  CertificationDraft,
  changeOwnerPassword,
  DEFAULT_SITE_CONFIG,
  resolveStaffAppUrl,
  getDefaultStoredState,
  parseStoredState,
  ProfileOverrides,
  removeCertification,
  SiteConfig,
  STORAGE_KEY,
  StoredPortfolioState,
  updateCaseStudyImage,
  updateCertification,
  validateProfileOverrides,
  validateSiteConfig,
  verifyOwnerPin,
} from './utils/portfolioLogic';
import {
  addSaasApp,
  applyAppPaymentConfirmed,
  applyAppStatusToggle,
  computeWarrantyStatus,
  getCurrentYearMonth,
  HANDOVER_CHECKLIST_STEPS,
  HandoverStepKey,
  INITIAL_SAAS_APPS,
  parseStoredSaasApps,
  removeSaasApp,
  SAAS_STORAGE_KEY,
  SaasAppDraft,
  SaasAppItem,
  SaasSystemStatus,
  toggleHandoverChecklistStep,
  updateSaasApp,
} from './utils/saasControlLogic';
import {
  addExpense,
  addFuturePlan,
  addQuotation,
  BillingRecord,
  BillingRecordStatus,
  cycleFuturePlanStage,
  ExpenseCategory,
  exportFullOwnerBackupJson,
  FuturePlanCategory,
  MaFollowUpState,
  OWNER_EXTRAS_STORAGE_KEY,
  OwnerWorkspaceExtras,
  parseStoredOwnerExtras,
  PaymentProfile,
  PreliminaryLeadInput,
  QuotationDraft,
  QuotationStatus,
  removeBillingRecord,
  removeExpense,
  removeFuturePlan,
  removeQuotation,
  updatePaymentProfile,
  updateQuotationStatus,
  upsertBillingRecord,
  upsertLeadQuotation,
} from './utils/ownerWorkspaceLogic';
import type { GearProductItem } from './types/commerceHub';
import {
  APPS_REGISTRY_STORAGE_KEY,
  AppRegistryDraft,
  AppRegistryItem,
  INITIAL_APPS_REGISTRY,
  deleteAppRegistryItem,
  parseStoredAppsRegistry,
  upsertAppRegistryItem,
} from './utils/appsRegistryLogic';
import {
  addAppLauncherLink,
  addMilestonePayment,
  addPipelineJob,
  addServiceOffer,
  addSetupTemplate,
  addSupportTicket,
  AppLauncherItem,
  computeBackupReminderStatus,
  cycleSupportTicketStatus,
  getInitialOwnerHubData,
  MilestonePaymentItem,
  movePipelineJobStage,
  OWNER_HUB_STORAGE_KEY,
  OwnerHubData,
  parseStoredOwnerHub,
  PipelineJobItem,
  PipelineStage,
  removeAppLauncherLink,
  removeMilestonePayment,
  removePipelineJob,
  removeServiceOffer,
  removeSetupTemplate,
  removeSupportTicket,
  resetTemplateSteps,
  ServiceOfferDraft,
  ServiceOfferItem,
  SupportTicketItem,
  toggleMilestonePaid,
  toggleTemplateStep,
  updateServiceOffer,
} from './utils/hubLogic';
import { prepareStandaloneHtmlWithEmbeddedImages } from './utils/standaloneExport';
import {
  getWebNavItemById,
  isOwnerNavId,
  parseInitialWebNavFromLocation,
  resolveVisibleWebNavItems,
  type WebNavId,
} from './config/webNavigation';
import { WebAppShell } from './components/WebAppShell';
import { HeroSection } from './components/HeroSection';
import { LandingOverviewSection } from './components/LandingOverviewSection';
import { CertificationsSection } from './components/CertificationsSection';
import { ExperienceAndContactSection } from './components/ExperienceAndContactSection';
import {
  OwnerSaasControlSection,
  type OwnerWorkspaceTabId,
} from './components/OwnerSaasControlSection';
import { FacilityAppDemoModal } from './components/FacilityAppDemoModal';
import { MobileInstallBanner, OfflineIndicator } from './components/PWAControls';
import { loadRepairShowcaseWithSwr } from './utils/repairShowcaseBridge';
import {
  HandoverDocumentModal,
  ImageLightbox,
  OwnerPinModal,
  PmChecklistSampleModal,
  ResumePreviewModal,
} from './components/Modals';
import {
  AgreementDraftInput,
  InvoiceDocumentModal,
  QuotationDocumentModal,
  ServiceAgreementModal,
} from './components/OwnerDocumentModals';
import {
  addInstallmentContract,
  addMotorcycleItem,
  approveMotorcycleBooking,
  approvePendingSlipLocal,
  callMotorcycleOwnerApi,
  cancelMotorcycleBookingAndRestore,
  createMotorcycleBookingWithLock,
  getDefaultMotorcycleWorkspace,
  InstallmentContractDraft,
  InstallmentContractItem,
  InstallmentPaymentRecord,
  markMotorcycleBookingConverted,
  MOTORCYCLE_STORAGE_KEY,
  MotorcycleBookingDraft,
  MotorcycleBookingItem,
  MotorcycleDraft,
  MotorcycleItem,
  parseStoredMotorcycleWorkspace,
  recordInstallmentPaymentWithReceipt,
  RecordPaymentSlipInput,
  removeInstallmentContract,
  removeMotorcycleItem,
  sanitizeGoogleSheetUrl,
  sanitizeSheetDisplayName,
  StoredMotorcycleWorkspace,
  submitCustomerSlipLocal,
  submitCustomerSlipRemote,
  submitMotorcycleBookingRemote,
  updateMotorcycleItem,
  validateMotoApiUrl,
} from './utils/motorcycleLogic';
import { type PublicCategoryId } from './components/CategoryShortcutCards';
import { InlineEditProvider } from './contexts/InlineEditContext';
import { ToastProvider, emitAppToast } from './contexts/ToastContext';
import { FloatingOwnerBar } from './components/FloatingOwnerBar';
import { EditableText } from './components/EditableText';
import { ElectronicsRepairSection } from './components/ElectronicsRepairSection';
import { RepairShowcaseSection, SimilarRepairPrefill } from './components/RepairShowcaseSection';
import { MailInRepairModal } from './components/MailInRepairModal';
import { SurplusStoreSection } from './components/SurplusStoreSection';
import { MotorcycleShowroomSection } from './components/MotorcycleShowroomSection';
import { CustomerTrackingPortal } from './components/CustomerTrackingPortal';
import { UnifiedPricingAppsHub } from './components/UnifiedPricingAppsHub';
import { SystemDemoPlaygroundModal } from './components/SystemDemoPlaygroundModal';
import { DemoSystemSlug, parseDemoSlugFromSearch } from './utils/demoDomainsLogic';
import {
  addManualCodeSubscription,
  approveSubscriptionAndExtend,
  CodeSubscriptionDraft,
  CodeSubscriptionItem,
  createCodeSubscriptionRequest,
  deleteCodeSubscription,
  extendSubscriptionDays,
  INITIAL_CODE_SUBSCRIPTIONS,
  ManualCodeSubscriptionDraft,
  parseSubscriptionUpgradeIntent,
  parseStoredSubscriptions,
  submitSubscriptionRemote,
  SubscriptionBillingCycle,
  SUBSCRIPTIONS_STORAGE_KEY,
  switchSubscriptionBillingCycle,
  toggleSubscriptionSuspend,
} from './utils/subscriptionLogic';
import {
  addRepairJob,
  addSurplusProduct,
  callCommerceOwnerApi,
  cancelRepairByCustomerLocal,
  cancelSurplusOrderAndRestoreStock,
  ChannelOrderDraft,
  COMMERCE_HUB_STORAGE_KEY,
  confirmSurplusOrderPayment,
  countPendingRepairNotifications,
  createChannelOrder,
  createCustomerRepairRequest,
  createSurplusOrderWithStockLock,
  CustomerRepairRequestDraft,
  deleteRepairJob,
  deleteSurplusProduct,
  getDefaultCommerceHubState,
  parseStoredCommerceHubState,
  RepairJob,
  RepairJobDraft,
  StoredCommerceHubState,
  submitRepairInboundRemote,
  submitRepairInboundTrackingLocal,
  submitRepairPaymentSlipLocal,
  submitRepairRequestRemote,
  submitRepairToStaffMainBridge,
  submitRepairSlipRemote,
  submitSurplusOrderRemote,
  SurplusOrder,
  SurplusOrderDraft,
  SurplusProduct,
  SurplusProductDraft,
  updateRepairJob,
  updateSurplusOrderTracking,
  updateSurplusProduct,
  validateOwnerSecretKeyInput,
} from './utils/commerceHubLogic';
import {
  AffiliateShowcaseItem,
  DEFAULT_SITE_CONTENT,
  loadSiteContent,
  saveSiteContent,
  SiteContent,
} from './utils/siteContent';
import {
  buildStaffTicketDeepLink,
  sendLineAlertBestEffort,
} from './utils/lineAlertClient';
import {
  loadNoCodeConfig,
  type NoCodeSiteConfig,
} from './utils/noCodeCmsStore';
import {
  CustomerInstallmentPortal,
  CustomerSlipSubmitPayload,
} from './components/CustomerInstallmentPortal';
import {
  HirePurchaseContractModal,
  InstallmentInvoiceModal,
  InstallmentReceiptModal,
} from './components/MotorcycleDocumentModals';
import {
  buildMotorcycleFromConsignment,
  buildSurplusProductFromConsignment,
  calculateConsignmentBreakdown,
  ConsignmentDraft,
  ConsignmentRatesConfig,
  ConsignmentSubmission,
  ConsignmentType,
  createConsignmentSubmission,
  sanitizeConsignmentList,
  sanitizeConsignmentRates,
  submitConsignmentRemote,
  syncConsignmentSoldByPublishedId,
} from './utils/consignmentLogic';
import { ConsignmentSubmitModal } from './components/ConsignmentSubmitModal';
import {
  buildSolutionTierQuotationContext,
  SOLUTION_TIER_PACKAGES,
  SolutionTierId,
} from './data/solutionPackagesData';
import {
  CampaignAttribution,
  loadCampaignAttributionFromSession,
  parseCampaignFromSearch,
  saveCampaignAttributionToSession,
} from './utils/campaignFunnelLogic';
import {
  PreliminaryPackageContext,
  PreliminaryQuotationModal,
} from './components/PreliminaryQuotationModal';
import {
  createSiteTicket,
  getSiteTickets,
  signOffTicket,
  type ClientTicket,
} from './utils/clientPortalStore';
import { pushToUnifiedSheet } from './utils/unifiedBridge';
import { OwnerClientPortalPanel } from './components/OwnerClientPortalPanel';

const TECH_FLOW_BRAND_NAME = 'Tech Flow';

HEADER_I18N.th.brandName = TECH_FLOW_BRAND_NAME;
HEADER_I18N.en.brandName = TECH_FLOW_BRAND_NAME;

function createEmptyLiveOwnerExtras(): OwnerWorkspaceExtras {
  const base = parseStoredOwnerExtras(null);
  return {
    ...base,
    quotations: [],
    billingHistory: [],
    expenses: [],
    futurePlans: [],
    maStatusByAppId: {},
  };
}

function createEmptyLiveCommerceHubState(): StoredCommerceHubState {
  const base = getDefaultCommerceHubState();
  return {
    ...base,
    products: [],
    orders: [],
    repairJobs: [],
    consignments: [],
  };
}

function createEmptyLiveMotoWorkspace(): StoredMotorcycleWorkspace {
  const base = getDefaultMotorcycleWorkspace();
  return {
    ...base,
    motorcycles: [],
    contracts: [],
    bookings: [],
  };
}

export default function App() {
  const [state, setState] = useState<StoredPortfolioState>(() =>
    parseStoredState(safeStorageGetString(STORAGE_KEY, '') || null)
  );

  // Strictly separated Owner-only Code Sales & Multi-App SaaS Control state (real data only; no mock seed)
  const [saasApps, setSaasApps] = useState<SaasAppItem[]>(() => {
    const raw = safeStorageGetString(SAAS_STORAGE_KEY, '');
    return raw ? parseStoredSaasApps(raw) : [];
  });

  // Strictly separated Owner Workspace Extras (real data only; no mock seed)
  const [ownerExtras, setOwnerExtras] = useState<OwnerWorkspaceExtras>(() => {
    const raw = safeStorageGetString(OWNER_EXTRAS_STORAGE_KEY, '');
    return raw ? parseStoredOwnerExtras(raw) : createEmptyLiveOwnerExtras();
  });

  // Strictly separated Owner Operations Hub (Pipeline, Milestones, Support, App Launcher, Templates)
  const [ownerHub, setOwnerHub] = useState<OwnerHubData>(() =>
    parseStoredOwnerHub(safeStorageGetString(OWNER_HUB_STORAGE_KEY, '') || null)
  );

  const [activeNavId, setActiveNavId] = useState<WebNavId>(() =>
    parseInitialWebNavFromLocation(
      window.location.search,
      window.location.hash,
      Boolean(parseSubscriptionUpgradeIntent(window.location.search))
    )
  );
  const [showcaseCount, setShowcaseCount] = useState<number>(0);
  const [ownerNavTarget, setOwnerNavTarget] = useState<{
    tab: OwnerWorkspaceTabId;
    cmsSection?: 'billing' | 'clients' | 'settings';
    settingsSection?:
      | 'sheets_codegs'
      | 'storefront'
      | 'staff_control'
      | 'backup_security'
      | 'profile_tools';
    nonce: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void loadRepairShowcaseWithSwr({
      onRevalidated: (freshItems) => {
        if (active) setShowcaseCount(freshItems.length);
      },
    })
      .then((res) => {
        if (active) setShowcaseCount(res.items.length);
      })
      .catch(() => {
        if (active) setShowcaseCount(0);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const hash = (window.location.hash || '').replace(/^#/, '').toLowerCase();
      if (
        hash === 'profile' ||
        hash === 'domains' ||
        hash === 'contact' ||
        hash === 'code' ||
        hash === 'software' ||
        hash === 'pricing'
      ) {
        setActiveNavId('software');
        if (hash === 'contact') {
          window.setTimeout(() => {
            document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' });
          }, 80);
        } else {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);
  const [subscriptions, setSubscriptions] = useState<CodeSubscriptionItem[]>(() => {
    const raw = safeStorageGetString(SUBSCRIPTIONS_STORAGE_KEY, '');
    return raw ? parseStoredSubscriptions(raw) : [];
  });
  const [appsRegistry, setAppsRegistry] = useState<AppRegistryItem[]>(() =>
    parseStoredAppsRegistry(safeStorageGetString(APPS_REGISTRY_STORAGE_KEY, '') || null)
  );
  const [consignmentModalType, setConsignmentModalType] = useState<ConsignmentType | null>(null);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [commerceHub, setCommerceHub] = useState<StoredCommerceHubState>(() => {
    const raw = safeStorageGetString(COMMERCE_HUB_STORAGE_KEY, '');
    return raw ? parseStoredCommerceHubState(raw) : createEmptyLiveCommerceHubState();
  });
  // Session-only Commerce GAS Secret Key (never persisted to localStorage)
  const [commerceSecretKey, setCommerceSecretKey] = useState('');
  const [isSyncingCommerceGas, setIsSyncingCommerceGas] = useState(false);
  const [trackingPortalPhone, setTrackingPortalPhone] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const track = params.get('track');
    return track !== null ? track.trim() : null;
  });
  const [motoWorkspace, setMotoWorkspace] = useState<StoredMotorcycleWorkspace>(() => {
    const raw = safeStorageGetString(MOTORCYCLE_STORAGE_KEY, '');
    return raw ? parseStoredMotorcycleWorkspace(raw) : createEmptyLiveMotoWorkspace();
  });
  // OWNER_SECRET_KEY stays strictly in session memory (never saved to localStorage)
  const [motoSecretKey, setMotoSecretKey] = useState('');
  const [isSyncingMotoGas, setIsSyncingMotoGas] = useState(false);
  const [motoInvoiceContractId, setMotoInvoiceContractId] = useState<string | null>(null);
  const [motoHireContractId, setMotoHireContractId] = useState<string | null>(null);
  const [activeMotoReceipt, setActiveMotoReceipt] = useState<{
    contract: InstallmentContractItem;
    record: InstallmentPaymentRecord;
  } | null>(null);
  const [portalRequest, setPortalRequest] = useState<{
    contractNo: string;
    token: string;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const portal = params.get('portal')?.trim();
    const contract = params.get('contract')?.trim();
    const token = params.get('token')?.trim();
    if (portal) return { contractNo: portal, token: token || '' };
    if (contract) return { contractNo: contract, token: '' };
    return null;
  });
  const [lang, setLang] = useState<PortfolioLang>('th');
  const [siteContent, setSiteContent] = useState<SiteContent>(loadSiteContent);
  const siteContentRef = useRef<SiteContent>(siteContent);
  siteContentRef.current = siteContent;
  const commerceHubRef = useRef<StoredCommerceHubState>(commerceHub);
  commerceHubRef.current = commerceHub;
  const [noCodeConfig, setNoCodeConfig] = useState<NoCodeSiteConfig>(
    loadNoCodeConfig
  );
  const [isOwnerMode, setIsOwnerMode] = useState(false);
  const [ownerSurface, setOwnerSurface] = useState<'workspace' | 'portfolio'>('workspace');
  const [pinModalMode, setPinModalMode] = useState<'unlock' | 'change' | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('owner') === '1' ? 'unlock' : null;
  });
  const [resumeOpen, setResumeOpen] = useState(false);
  const [initialCampaignRoute] = useState(() =>
    parseCampaignFromSearch(typeof window !== 'undefined' ? window.location.search : '')
  );
  const [campaignAttribution, setCampaignAttribution] = useState<CampaignAttribution | null>(() =>
    initialCampaignRoute.hasCampaignParams
      ? initialCampaignRoute.attribution
      : loadCampaignAttributionFromSession()
  );
  const [campaignBannerDismissed, setCampaignBannerDismissed] = useState(false);
  const [clientPortalOpen, setClientPortalOpen] = useState(false);
  const [clientPortalTenantId, setClientPortalTenantId] = useState(() =>
    new URLSearchParams(window.location.search).get('tenantId')?.trim() ?? ''
  );
  const [clientPortalSiteCode, setClientPortalSiteCode] = useState(() =>
    new URLSearchParams(window.location.search).get('siteCode')?.trim() ?? ''
  );
  const [clientPortalTickets, setClientPortalTickets] = useState<ClientTicket[]>([]);
  const [clientPortalTicketTitle, setClientPortalTicketTitle] = useState('');
  const [clientPortalPriority, setClientPortalPriority] =
    useState<ClientTicket['priority']>('NORMAL');
  const [clientPortalSignedBy, setClientPortalSignedBy] = useState('');
  const [clientPortalError, setClientPortalError] = useState('');
  const [clientPortalSuccess, setClientPortalSuccess] = useState('');

  useEffect(() => {
    const handleNoCodeConfigUpdated = (event: Event) => {
      const customEvent = event as CustomEvent<NoCodeSiteConfig>;
      setNoCodeConfig(customEvent.detail ?? loadNoCodeConfig());
    };

    window.addEventListener('nocode-config-updated', handleNoCodeConfigUpdated);
    return () =>
      window.removeEventListener(
        'nocode-config-updated',
        handleNoCodeConfigUpdated
      );
  }, []);

  useEffect(() => {
    if (!clientPortalOpen && activeNavId !== 'owner_client_portal') return;
    const tenantId = clientPortalTenantId.trim();
    const siteCode = clientPortalSiteCode.trim();
    if (!tenantId || !siteCode) {
      setClientPortalTickets([]);
      return;
    }
    try {
      setClientPortalTickets(getSiteTickets(tenantId, siteCode));
      setClientPortalError('');
    } catch (error) {
      setClientPortalTickets([]);
      setClientPortalError(
        error instanceof Error ? error.message : 'ไม่สามารถโหลด Ticket ของไซต์ได้'
      );
    }
  }, [clientPortalOpen, activeNavId, clientPortalTenantId, clientPortalSiteCode]);

  const [pmSampleOpen, setPmSampleOpen] = useState(false);
  const [repairRequestOpen, setRepairRequestOpen] = useState(false);
  const [repairPrefill, setRepairPrefill] = useState<SimilarRepairPrefill | null>(null);
  const repairSubmittingRef = useRef(false);
  const [appDemoOpen, setAppDemoOpen] = useState(false);
  const [activeDemoDomain, setActiveDemoDomain] = useState<DemoSystemSlug | null>(
    () => initialCampaignRoute.autoOpenDemoSlug
  );
  const [activeLandingPrelimPkg, setActiveLandingPrelimPkg] =
    useState<PreliminaryPackageContext | null>(null);
  const [highlightedTierId, setHighlightedTierId] = useState<SolutionTierId | null>(
    () => initialCampaignRoute.highlightedTierId
  );

  // Persist inbound UTM / Campaign attribution in session & auto-scroll to matched landing section
  useEffect(() => {
    if (!initialCampaignRoute.hasCampaignParams) return;
    saveCampaignAttributionToSession(initialCampaignRoute.attribution);
    setCampaignAttribution(initialCampaignRoute.attribution);

    if (initialCampaignRoute.scrollTargetId) {
      const targetId = initialCampaignRoute.scrollTargetId;
      const fallbackMap: Record<string, string> = {
        'before-after-cases': 'solution-pricing',
        'landing-3zones': 'platform-overview',
      };
      const timer = window.setTimeout(() => {
        const el =
          document.getElementById(targetId) ||
          (fallbackMap[targetId] ? document.getElementById(fallbackMap[targetId]) : null) ||
          document.getElementById('catalog-services');
        el?.scrollIntoView({ behavior: 'smooth' });
      }, 180);
      return () => window.clearTimeout(timer);
    }
  }, [initialCampaignRoute]);
  const [handoverDocAppId, setHandoverDocAppId] = useState<string | null>(null);
  const [quotationDocId, setQuotationDocId] = useState<string | null>(null);
  const [invoiceDocId, setInvoiceDocId] = useState<string | null>(null);
  const [agreementDoc, setAgreementDoc] = useState<AgreementDraftInput | null>(null);
  const [lightbox, setLightbox] = useState<{ src: string; caption: string } | null>(null);
  const [workStats, setWorkStats] = useState<PortfolioWorkStats>({
    ...INITIAL_WORK_STATS,
    isLive: false,
  });

  useEffect(() => {
    const endpoint = state.liveStatsEndpoint?.trim();
    if (!endpoint) {
      setWorkStats({ ...INITIAL_WORK_STATS, isLive: false });
      return;
    }
    const valid = validateLiveStatsEndpoint(endpoint);
    if (!valid.ok || !valid.value) {
      setWorkStats({ ...INITIAL_WORK_STATS, isLive: false });
      return;
    }

    const controller = new AbortController();

    safeFetchJson<Record<string, unknown>>(valid.value, {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      signal: controller.signal,
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      allowTextJson: true,
    })
      .then((res) => {
        if (!res.ok || !res.data) {
          setWorkStats({ ...INITIAL_WORK_STATS, isLive: false });
          return;
        }
        setWorkStats(parseLiveStatsPayload(res.data, INITIAL_WORK_STATS));
      })
      .catch(() => {
        setWorkStats({ ...INITIAL_WORK_STATS, isLive: false });
      });

    return () => {
      controller.abort();
    };
  }, [state.liveStatsEndpoint]);

  useEffect(() => {
    safeStorageSet(STORAGE_KEY, state);
  }, [state]);

  useEffect(() => {
    safeStorageSet(SAAS_STORAGE_KEY, saasApps);
  }, [saasApps]);

  useEffect(() => {
    safeStorageSet(OWNER_EXTRAS_STORAGE_KEY, ownerExtras);
  }, [ownerExtras]);

  useEffect(() => {
    safeStorageSet(OWNER_HUB_STORAGE_KEY, ownerHub);
  }, [ownerHub]);

  useEffect(() => {
    safeStorageSet(MOTORCYCLE_STORAGE_KEY, motoWorkspace);
  }, [motoWorkspace]);

  useEffect(() => {
    safeStorageSet(COMMERCE_HUB_STORAGE_KEY, commerceHub);
  }, [commerceHub]);

  useEffect(() => {
    safeStorageSet(SUBSCRIPTIONS_STORAGE_KEY, subscriptions);
  }, [subscriptions]);

  useEffect(() => {
    safeStorageSet(APPS_REGISTRY_STORAGE_KEY, appsRegistry);
  }, [appsRegistry]);

  const fetchPublicMotorcycles = async (endpointUrl?: string) => {
    const urlToUse = endpointUrl ?? motoWorkspace.motoApiUrl;
    if (!urlToUse) return;
    const valid = validateMotoApiUrl(urlToUse);
    if (!valid.ok || !valid.value) return;
    setIsSyncingMotoGas(true);
    try {
      const res = await safeFetchJson<{ ok?: boolean; motorcycles?: MotorcycleItem[] }>(
        valid.value,
        {
          method: 'GET',
          mode: 'cors',
          cache: 'no-store',
          timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
          allowTextJson: true,
        }
      );
      if (
        res.ok &&
        res.data?.ok &&
        Array.isArray(res.data.motorcycles) &&
        res.data.motorcycles.length > 0
      ) {
        setMotoWorkspace((prev) => ({
          ...prev,
          motorcycles: res.data!.motorcycles!,
        }));
      }
    } catch {
      // Offline or unconfigured: keep local showroom inventory smoothly
    } finally {
      setIsSyncingMotoGas(false);
    }
  };

  useEffect(() => {
    if (motoWorkspace.motoApiUrl) {
      void fetchPublicMotorcycles(motoWorkspace.motoApiUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motoWorkspace.motoApiUrl]);

  const bumpUnsavedChanges = () => {
    setOwnerHub((prev) => ({
      ...prev,
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
  };

  const handleMarkBackupCompleted = () => {
    setOwnerHub((prev) => ({
      ...prev,
      lastBackupAt: new Date().toISOString(),
      unsavedChangesSinceBackup: 0,
    }));
  };

  const footerTapTimestampsRef = useRef<number[]>([]);

  const handleFooterSecretTap = () => {
    if (isOwnerMode) return;
    const now = Date.now();
    const recentTaps = footerTapTimestampsRef.current.filter((ts) => now - ts <= 3000);
    recentTaps.push(now);
    if (recentTaps.length >= 5) {
      footerTapTimestampsRef.current = [];
      setPinModalMode('unlock');
    } else {
      footerTapTimestampsRef.current = recentTaps;
    }
  };

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('owner') === '1') {
        setPinModalMode('unlock');
      }
    } catch {
      // Ignore URLSearchParams errors in restricted environments
    }
  }, []);

  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        if (isOwnerMode) {
          setIsOwnerMode(false);
          setOwnerSurface('workspace');
          setHandoverDocAppId(null);
          setQuotationDocId(null);
          setInvoiceDocId(null);
          setAgreementDoc(null);
          setActiveNavId((prev) => (isOwnerNavId(prev) ? 'home' : prev));
        } else {
          setPinModalMode('unlock');
        }
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [isOwnerMode]);

  const baseProfile = buildProfileWithResume(INITIAL_PROFILE, state);
  const resolvedPhoneDisplay = (() => {
    const overridePhone = state.profileOverrides?.phoneDisplay?.trim();
    if (overridePhone && overridePhone.replace(/[^\d]/g, '').length >= 9) {
      return overridePhone;
    }
    const cmsPhone = noCodeConfig.phone?.trim();
    if (cmsPhone && cmsPhone.replace(/[^\d]/g, '').length >= 9) {
      return cmsPhone;
    }
    return baseProfile.phoneDisplay;
  })();
  const resolvedPhoneDigits = resolvedPhoneDisplay.replace(/\D/g, '');
  const profile = {
    ...baseProfile,
    phoneDisplay: resolvedPhoneDisplay,
    phoneHref: resolvedPhoneDigits.length >= 9 ? `tel:${resolvedPhoneDigits}` : baseProfile.phoneHref,
  };
  const siteConfig: SiteConfig = {
    ...(state.siteConfig ?? DEFAULT_SITE_CONFIG),
    showMep: siteContent.showCategories.repair,
    showSoftware: siteContent.showCategories.software,
    showStore: siteContent.showCategories.store,
    showShowroom: siteContent.showCategories.showroom,
    announcementEnabled: siteContent.announcementEnabled,
    announcementText: siteContent.announcementText,
    repairShopAddress: siteContent.repairShopAddress,
  };
  const activeAffiliateItemsCount = siteContent.affiliateItems.filter(
    (item) => item.isVisible && item.status === 'ACTIVE' && Boolean(item.affiliateUrl)
  ).length;
  const availableSurplusCount = commerceHub.products.filter(
    (item) => item.status === 'AVAILABLE' && (Number(item.quantity) || 0) > 0
  ).length;
  const hasShowroomItems = motoWorkspace.motorcycles.length > 0;
  const hasPublicSoftwareItems =
    state.serviceCatalog.length > 0 ||
    appsRegistry.some((app) => app.Visibility === 'สาธารณะ');
  const effectiveSiteConfig: SiteConfig = {
    ...siteConfig,
    showShowroom: siteConfig.showShowroom && hasShowroomItems,
    showSoftware: siteConfig.showSoftware && hasPublicSoftwareItems,
  };
  const staffAppUrl = resolveStaffAppUrl(
    siteConfig.staffAppUrl,
    import.meta.env.VITE_STAFF_APP_URL
  );
  const pendingRepairsCount = countPendingRepairNotifications(commerceHub.repairJobs);
  const pendingOrdersCount = commerceHub.orders.filter(
    (o) => o.status === 'PENDING_SLIP'
  ).length;
  const visibleNav = resolveVisibleWebNavItems({
    isOwnerMode,
    showcaseCount,
    pendingRepairsCount,
    pendingOrdersCount,
    showStore: effectiveSiteConfig.showStore,
    showMep: effectiveSiteConfig.showMep,
    showSoftware: effectiveSiteConfig.showSoftware,
    showShowroom: effectiveSiteConfig.showShowroom,
  });
  const resolvedNavId: WebNavId = visibleNav.all.some((item) => item.id === activeNavId)
    ? activeNavId
    : visibleNav.storefront[0]?.id ?? 'home';
  const activeNavItem = getWebNavItemById(resolvedNavId);
  const backupReminder = computeBackupReminderStatus(
    ownerHub.lastBackupAt,
    ownerHub.unsavedChangesSinceBackup
  );
  const handoverDocProject =
    isOwnerMode && handoverDocAppId
      ? saasApps.find((item) => item.id === handoverDocAppId) || null
      : null;
  const activeQuotationDoc =
    isOwnerMode && quotationDocId
      ? ownerExtras.quotations.find((q) => q.id === quotationDocId) || null
      : null;
  const activeInvoiceDoc =
    isOwnerMode && invoiceDocId
      ? ownerExtras.billingHistory.find((b) => b.id === invoiceDocId) || null
      : null;

  const activeMotoInvoiceContract =
    isOwnerMode && motoInvoiceContractId
      ? motoWorkspace.contracts.find((c) => c.id === motoInvoiceContractId) || null
      : null;
  const activeMotoHireContract =
    isOwnerMode && motoHireContractId
      ? motoWorkspace.contracts.find((c) => c.id === motoHireContractId) || null
      : null;

  const applyOwnerNavSelection = (id: WebNavId) => {
    const nonce = Date.now();
    if (id === 'owner_dashboard') {
      setOwnerNavTarget({ tab: 'dashboard', nonce });
    } else if (id === 'owner_sales') {
      setOwnerNavTarget({ tab: 'sales', nonce });
    } else if (id === 'owner_repairs') {
      setOwnerNavTarget({ tab: 'repairs', nonce });
    } else if (id === 'owner_affiliate') {
      setOwnerNavTarget({ tab: 'affiliate', nonce });
    } else if (id === 'owner_showroom') {
      setOwnerNavTarget({ tab: 'vehicles', nonce });
    } else if (id === 'owner_backup') {
      setOwnerNavTarget({
        tab: 'cms',
        cmsSection: 'settings',
        settingsSection: 'backup_security',
        nonce,
      });
    }
  };

  const requireOwnerSession = (actionLabel?: string): boolean => {
    if (isOwnerMode) return true;
    setPinModalMode('unlock');
    emitAppToast(
      actionLabel
        ? `กรุณายืนยันรหัส PIN 6 หลัก (โหมด Owner) ก่อน${actionLabel}`
        : 'กรุณายืนยันรหัส PIN 6 หลัก (โหมด Owner) ก่อนดำเนินการ',
      'warning'
    );
    return false;
  };

  const handleSelectNav = (id: WebNavId) => {
    if (id === 'tracking') {
      setTrackingPortalPhone((prev) => prev ?? '');
    } else if (trackingPortalPhone !== null) {
      setTrackingPortalPhone(null);
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has('track')) {
          url.searchParams.delete('track');
          window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
        }
      } catch {
        // Ignore history restrictions
      }
    }
    if (isOwnerNavId(id)) {
      applyOwnerNavSelection(id);
      setOwnerSurface('workspace');
    } else if (isOwnerMode) {
      setOwnerSurface('portfolio');
    }
    setActiveNavId(id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCategory = (category: PublicCategoryId) => {
    if (category === 'store') {
      handleSelectNav('store');
    } else if (category === 'mep') {
      handleSelectNav('repair');
    } else if (category === 'showroom') {
      handleSelectNav('showroom');
    } else {
      handleSelectNav('software');
    }
  };

  const handleGoContact = () => {
    handleSelectNav('software');
    window.setTimeout(() => {
      const el = document.getElementById('contact');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  const handleHeaderBackupJson = () => {
    const baseObj = safeJsonParse<Record<string, unknown>>(
      exportFullOwnerBackupJson(saasApps, ownerExtras, ownerHub, state.serviceCatalog),
      {}
    );
    const fullBackup = {
      ...baseObj,
      siteConfig,
      siteContent,
      motoWorkspace: {
        motorcycles: motoWorkspace.motorcycles,
        contracts: motoWorkspace.contracts,
        bookings: motoWorkspace.bookings,
        motoApiUrl: motoWorkspace.motoApiUrl,
        motoSheetName: motoWorkspace.motoSheetName,
        motoSheetUrl: motoWorkspace.motoSheetUrl,
      },
      commerceHub: {
        products: commerceHub.products,
        orders: commerceHub.orders,
        repairJobs: commerceHub.repairJobs,
        commerceApiUrl: commerceHub.commerceApiUrl,
        commerceSheetName: commerceHub.commerceSheetName,
        commerceSheetUrl: commerceHub.commerceSheetUrl,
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
    handleMarkBackupCompleted();
    emitAppToast('ดาวน์โหลดไฟล์สำรองข้อมูล .json เรียบร้อยแล้ว', 'success', 3000);
  };

  const handleUnlockOwner = async (inputPin: string): Promise<boolean> => {
    const valid = await verifyOwnerPin(
      inputPin,
      state.ownerPin,
      state.liveStatsEndpoint
    );
    if (valid) {
      setIsOwnerMode(true);
      setOwnerSurface('workspace');
      applyOwnerNavSelection('owner_dashboard');
      setActiveNavId('owner_dashboard');
      emitAppToast('เข้าสู่โหมดเจ้าของระบบเรียบร้อยแล้ว', 'success', 3000);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      emitAppToast('รหัส PIN 6 หลักไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง', 'error');
    }
    return valid;
  };

  const handleLockOwner = () => {
    setIsOwnerMode(false);
    setOwnerSurface('workspace');
    setMotoSecretKey('');
    setCommerceSecretKey('');
    setHandoverDocAppId(null);
    setQuotationDocId(null);
    setInvoiceDocId(null);
    setAgreementDoc(null);
    setMotoInvoiceContractId(null);
    setMotoHireContractId(null);
    if (isOwnerNavId(activeNavId)) {
      setActiveNavId('home');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleChangePassword = async (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ) => {
    const res = await changeOwnerPassword(
      currentPassword,
      state.ownerPin,
      newPassword,
      confirmPassword
    );
    if (!res.ok || !res.value) {
      return { ok: false, error: res.error };
    }
    setState((prev) => ({ ...prev, ownerPin: res.value! }));
    return { ok: true };
  };

  const handleUpdateProfileOverrides = (draft: ProfileOverrides) => {
    const res = validateProfileOverrides(draft);
    if (!res.ok || !res.value) {
      return { ok: false, error: res.error };
    }
    setState((prev) => ({ ...prev, profileOverrides: res.value }));
    return { ok: true };
  };

  const handleSaveLiveStatsEndpoint = (rawUrl: string) => {
    const res = validateLiveStatsEndpoint(rawUrl);
    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    setState((prev) => ({
      ...prev,
      liveStatsEndpoint: res.value || undefined,
    }));
    return { ok: true };
  };

  const handleUpdateSiteConfig = (next: SiteConfig) => {
    const clean = validateSiteConfig(next);
    setState((prev) => ({
      ...prev,
      siteConfig: clean,
    }));
    const nextContent: SiteContent = {
      ...siteContentRef.current,
      showCategories: {
        ...siteContentRef.current.showCategories,
        repair: clean.showMep,
        software: clean.showSoftware,
        store: clean.showStore,
        showroom: clean.showShowroom,
      },
      announcementEnabled: clean.announcementEnabled,
      announcementText: clean.announcementText,
      repairShopAddress: clean.repairShopAddress,
    };
    siteContentRef.current = nextContent;
    setSiteContent(nextContent);
    saveSiteContent(nextContent);
    setAnnouncementDismissed(false);
    bumpUnsavedChanges();
  };

  const handleUpdateSiteContent = (next: SiteContent) => {
    siteContentRef.current = next;
    setSiteContent(next);
    saveSiteContent(next);
  };

  const handleRenewMaAndOpenInvoice = (app: SaasAppItem, renewalFeeThb: number) => {
    const billingMonth = getCurrentYearMonth();
    const nextMaEndDate = computeNextMaEndDateAfterRenewal(app);
    const renewalNote = `ค่าต่ออายุสัญญาดูแลระบบ (MA Renewal) ถึงวันที่ ${nextMaEndDate}`;
    const nextHistory = upsertBillingRecord(
      ownerExtras.billingHistory,
      {
        id: app.id,
        appName: `${app.appName} (ต่ออายุสัญญา MA)`,
        companyName: app.companyName,
        monthlyFeeThb: renewalFeeThb,
        dueDay: app.dueDay || 5,
      },
      billingMonth,
      'INVOICED',
      renewalNote
    );

    setOwnerExtras((prev) => ({
      ...prev,
      billingHistory: nextHistory,
      maStatusByAppId: { ...prev.maStatusByAppId, [app.id]: 'CONTACTED' },
    }));
    bumpUnsavedChanges();

    const target = nextHistory.find(
      (b) => b.appId === app.id && b.billingMonth === billingMonth
    );
    if (target) {
      setInvoiceDocId(target.id);
    }
  };

  const handleResetSystemData = () => {
    if (!requireOwnerSession('ล้างข้อมูลระบบ')) return;
    setState(getDefaultStoredState());
    setSaasApps([]);
    setOwnerExtras(createEmptyLiveOwnerExtras());
    setOwnerHub(getInitialOwnerHubData());
    setMotoWorkspace(createEmptyLiveMotoWorkspace());
    setCommerceHub(createEmptyLiveCommerceHubState());
    const defaultContent = structuredClone(DEFAULT_SITE_CONTENT);
    siteContentRef.current = defaultContent;
    setSiteContent(defaultContent);
    saveSiteContent(defaultContent);
    setSubscriptions([]);
    setAppsRegistry(INITIAL_APPS_REGISTRY);
    setMotoSecretKey('');
    setCommerceSecretKey('');
    setHandoverDocAppId(null);
    setQuotationDocId(null);
    setInvoiceDocId(null);
    setAgreementDoc(null);
    setMotoInvoiceContractId(null);
    setMotoHireContractId(null);
    emitAppToast('ล้างข้อมูลระบบกลับเป็นค่าเริ่มต้นที่สะอาดเรียบร้อยแล้ว', 'success', 3500);
  };

  // =========================================================================
  // CODE RENTAL SUBSCRIPTIONS HANDLERS (MONTHLY 30d / YEARLY 365d)
  // =========================================================================
  const handleSubmitCodeSubscription = async (
    draft: CodeSubscriptionDraft
  ): Promise<{ ok: boolean; error?: string; created?: CodeSubscriptionItem }> => {
    const res = createCodeSubscriptionRequest(subscriptions, draft);
    if (!res.ok || !res.value || !res.created) {
      return { ok: false, error: res.error || 'ไม่สามารถส่งคำขอเช่าระบบได้' };
    }
    if (commerceHub.commerceApiUrl) {
      try {
        await submitSubscriptionRemote(commerceHub.commerceApiUrl, res.created);
      } catch {
        // Offline-safe fallback to local storage
      }
    }
    setSubscriptions(res.value);
    bumpUnsavedChanges();
    return { ok: true, created: res.created };
  };

  const handleApproveCodeSubscription = (id: string) => {
    setSubscriptions((prev) => approveSubscriptionAndExtend(prev, id));
    bumpUnsavedChanges();
  };

  const handleExtendCodeSubscription = (id: string, extraDays: number) => {
    setSubscriptions((prev) => extendSubscriptionDays(prev, id, extraDays));
    bumpUnsavedChanges();
  };

  const handleSwitchCodeSubscriptionCycle = (
    id: string,
    nextCycle: SubscriptionBillingCycle
  ) => {
    setSubscriptions((prev) => switchSubscriptionBillingCycle(prev, id, nextCycle));
    bumpUnsavedChanges();
  };

  const handleToggleCodeSubscriptionSuspend = (id: string) => {
    setSubscriptions((prev) => toggleSubscriptionSuspend(prev, id));
    bumpUnsavedChanges();
  };

  const handleAddManualCodeSubscription = (draft: ManualCodeSubscriptionDraft) => {
    const res = addManualCodeSubscription(subscriptions, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setSubscriptions(res.value);
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleDeleteCodeSubscription = (id: string) => {
    if (!requireOwnerSession('ลบรายการสมาชิก')) return;
    setSubscriptions((prev) => deleteCodeSubscription(prev, id));
    bumpUnsavedChanges();
  };

  // =========================================================================
  // SURPLUS STORE, MAIL-IN REPAIRS & CUSTOMER TRACKING PORTAL HANDLERS
  // =========================================================================
  const handleOpenCustomerTracking = (prefillPhone?: string) => {
    setTrackingPortalPhone(prefillPhone?.trim() || '');
    setActiveNavId('tracking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExitCustomerTracking = () => {
    setTrackingPortalPhone(null);
    setActiveNavId('home');
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('track')) {
        url.searchParams.delete('track');
        window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
      }
    } catch {
      // Ignore history restrictions
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePlaceSurplusOrder = async (
    draft: SurplusOrderDraft
  ): Promise<{ ok: boolean; error?: string; createdOrder?: SurplusOrder }> => {
    let remoteSlipDriveUrl: string | undefined;
    if (commerceHub.commerceApiUrl) {
      try {
        const remote = await submitSurplusOrderRemote(commerceHub.commerceApiUrl, draft);
        if (!remote.ok) {
          // If the server explicitly rejected due to stock lock / validation (not a timeout/network outage), stop immediately to prevent double-booking!
          if (
            !remote.shouldFallbackLocal &&
            remote.error &&
            !remote.error.includes('เชื่อมต่อระบบหลังบ้านไม่สำเร็จ') &&
            !remote.error.includes('หมดเวลาการเชื่อมต่อ') &&
            !remote.error.includes('ยังไม่ได้ตั้งค่า')
          ) {
            return { ok: false, error: remote.error };
          }
        } else if (remote.slipDriveUrl) {
          remoteSlipDriveUrl = remote.slipDriveUrl;
        }
      } catch {
        // Offline fallback when network itself is unavailable
      }
    }

    const res = createSurplusOrderWithStockLock(
      commerceHub.products,
      commerceHub.orders,
      { ...draft, slipDriveUrl: remoteSlipDriveUrl || draft.slipDriveUrl }
    );
    if (!res.ok || !res.value) {
      return { ok: false, error: res.error || 'ไม่สามารถยืนยันคำสั่งซื้อได้' };
    }
    setCommerceHub((prev) => ({
      ...prev,
      products: res.value!.products,
      orders: res.value!.orders,
    }));
    bumpUnsavedChanges();
    const createdOrder = res.value.createdOrder;
    void sendLineAlertBestEffort({
      eventId: `order-${createdOrder.orderNo}`,
      eventType: 'NEW_ORDER',
      code: createdOrder.orderNo,
      title: createdOrder.productTitle,
      detail: `ผู้สั่ง: ${createdOrder.customerName} (${createdOrder.quantity} ชิ้น)`,
      phone: createdOrder.customerPhone,
      amount: createdOrder.totalThb,
    });
    return { ok: true, createdOrder };
  };

  const handleSubmitRepairSlip = async (
    jobId: string,
    phone: string,
    payload: { slipDataUrl: string; slipFileName?: string }
  ): Promise<{ ok: boolean; error?: string }> => {
    if (commerceHub.commerceApiUrl) {
      try {
        await submitRepairSlipRemote(commerceHub.commerceApiUrl, {
          jobId,
          phone,
          slipDataUrl: payload.slipDataUrl,
          slipFileName: payload.slipFileName,
        });
      } catch {
        // Fallback locally so customer slip is still captured
      }
    }

    const res = submitRepairPaymentSlipLocal(commerceHub.repairJobs, jobId, payload);
    if (!res.ok || !res.value) {
      return { ok: false, error: res.error || 'ไม่พบงานซ่อมนี้' };
    }
    setCommerceHub((prev) => ({
      ...prev,
      repairJobs: res.value!,
    }));
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleSubmitCustomerRepairRequest = async (
    draft: CustomerRepairRequestDraft
  ): Promise<{ ok: boolean; createdJob?: RepairJob; error?: string }> => {
    if (repairSubmittingRef.current) {
      return { ok: false, error: 'กำลังส่งใบแจ้งซ่อมอยู่ กรุณารอสักครู่' };
    }
    repairSubmittingRef.current = true;
    try {
      const res = createCustomerRepairRequest(commerceHub.repairJobs, draft);
      if (!res.ok || !res.value || !res.created) {
        return { ok: false, error: res.error || 'ไม่สามารถส่งใบแจ้งซ่อมได้' };
      }
      let createdJob = res.created;
      let nextJobs = res.value;

      const bridgeTasks: [
        Promise<{
          ok: boolean;
          rowIndex?: number;
          ticketId?: string;
          idempotencyKey?: string;
          deepLinkUrl?: string;
          error?: string;
        }>,
        Promise<{ ok: boolean; jobNo?: string; error?: string }> | null,
      ] = [
        submitRepairToStaffMainBridge(createdJob),
        commerceHub.commerceApiUrl
          ? submitRepairRequestRemote(commerceHub.commerceApiUrl, createdJob)
          : null,
      ];

      const [staffResult, commerceResult] = await Promise.allSettled([
        bridgeTasks[0],
        bridgeTasks[1] ??
          Promise.resolve<{ ok: boolean; jobNo?: string; error?: string }>({ ok: false }),
      ]);

      if (
        commerceResult.status === 'fulfilled' &&
        commerceResult.value.ok &&
        typeof commerceResult.value.jobNo === 'string' &&
        commerceResult.value.jobNo.trim()
      ) {
        createdJob = { ...createdJob, jobNo: commerceResult.value.jobNo };
        nextJobs = [createdJob, ...nextJobs.slice(1)];
      }

      const staffBridgeOk =
        staffResult.status === 'fulfilled' && Boolean(staffResult.value?.ok);
      const staffDeepLinkUrl =
        staffResult.status === 'fulfilled' && staffResult.value?.deepLinkUrl
          ? staffResult.value.deepLinkUrl
          : buildStaffTicketDeepLink(createdJob.jobNo);

      setCommerceHub((prev) => ({
        ...prev,
        repairJobs: nextJobs,
      }));
      bumpUnsavedChanges();

      void sendLineAlertBestEffort({
        eventId: `repair-${createdJob.jobNo}`,
        eventType: 'NEW_REPAIR',
        code: createdJob.jobNo,
        title: createdJob.deviceName,
        detail: createdJob.faultDescription,
        phone: createdJob.customerPhone,
        deepLinkUrl: staffDeepLinkUrl,
      });

      if (staffBridgeOk) {
        emitAppToast(
          `ส่งใบแจ้งซ่อม ${createdJob.jobNo} เข้าคิวระบบหลังบ้าน (staff-main) สำเร็จแล้ว`,
          'success'
        );
      } else {
        emitAppToast(
          `บันทึกใบแจ้งซ่อม ${createdJob.jobNo} ในเครื่องแล้ว (เชื่อมต่อคิวหลังบ้านไม่สำเร็จ — กรุณาแจ้งรหัสทาง LINE)`,
          'info'
        );
      }

      return { ok: true, createdJob };
    } finally {
      repairSubmittingRef.current = false;
    }
  };

  const handleSubmitRepairInbound = async (
    jobId: string,
    phone: string,
    payload: { inboundTrackingNo: string; inboundCarrierName?: string }
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = submitRepairInboundTrackingLocal(commerceHub.repairJobs, jobId, phone, payload);
    if (!res.ok || !res.value) {
      return { ok: false, error: res.error || 'ไม่สามารถบันทึกเลขพัสดุขาเข้าได้' };
    }
    if (commerceHub.commerceApiUrl) {
      try {
        await submitRepairInboundRemote(commerceHub.commerceApiUrl, {
          action: 'submitRepairInbound',
          jobId,
          phone,
          inboundTrackingNo: payload.inboundTrackingNo,
          inboundCarrierName: payload.inboundCarrierName,
        });
      } catch {
        // Keep local update smoothly when offline
      }
    }
    setCommerceHub((prev) => ({
      ...prev,
      repairJobs: res.value!,
    }));
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleCancelRepairByCustomer = async (
    jobId: string,
    phone: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = cancelRepairByCustomerLocal(commerceHub.repairJobs, jobId, phone);
    if (!res.ok || !res.value) {
      return { ok: false, error: res.error || 'ไม่สามารถยกเลิกใบซ่อมได้' };
    }
    if (commerceHub.commerceApiUrl) {
      try {
        await submitRepairInboundRemote(commerceHub.commerceApiUrl, {
          action: 'cancelRepairByCustomer',
          jobId,
          phone,
        });
      } catch {
        // Keep local update smoothly when offline
      }
    }
    setCommerceHub((prev) => ({
      ...prev,
      repairJobs: res.value!,
    }));
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleAddSurplusProduct = (draft: SurplusProductDraft) => {
    const res = addSurplusProduct(commerceHub.products, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setCommerceHub((prev) => ({ ...prev, products: res.value! }));
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleImportGearProducts = (
    items: GearProductItem[]
  ): { ok: boolean; error?: string } => {
    setCommerceHub((prev) => {
      const existingById = new Map(prev.products.map((item) => [item.id, item]));
      const nextById = new Map(prev.products.map((item) => [item.id, item]));
      for (const item of items) {
        const existing = existingById.get(item.id);
        const category =
          item.category === 'เครื่องใช้ไฟฟ้า'
            ? 'APPLIANCES'
            : item.category === 'อะไหล่มอเตอร์ไซค์'
              ? 'MOTO_PARTS'
              : item.category === 'อุปกรณ์ไฟฟ้า/อิเล็กทรอนิกส์'
                ? 'ELECTRONICS'
                : 'TOOLS';
        const status =
          item.status === 'ขายแล้ว'
            ? 'SOLD'
            : item.status === 'รอตรวจสอบยอด'
              ? 'PENDING_VERIFY'
              : 'AVAILABLE';
        const conditionLabel = String(item.conditionLabel || 'ตรวจเช็กโดยช่างแล้ว');
        const condition =
          conditionLabel.includes('ใหม่')
            ? 'NEW_OLD_STOCK'
            : conditionLabel.includes('ใช้งาน')
              ? 'USED_GOOD'
              : 'BENCH_TESTED';
        nextById.set(item.id, {
          id: item.id,
          title: item.name,
          category,
          condition,
          conditionLabel,
          priceThb: Number.isFinite(Number(item.price)) ? Number(item.price) : 0,
          shippingFeeThb: Number.isFinite(Number(item.shippingFee))
            ? Number(item.shippingFee)
            : 0,
          quantity: Number.isFinite(Number(item.stockQty)) ? Number(item.stockQty) : 1,
          status,
          imageUrl: item.imageUrl || existing?.imageUrl || '',
          description: item.warrantyNote || '',
          secretSerialMark: item.secretMarkOrSerial,
          updatedAt: new Date().toISOString(),
        });
      }
      const nextHub = { ...prev, products: Array.from(nextById.values()) };
      commerceHubRef.current = nextHub;
      return nextHub;
    });
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleUpdateSurplusProduct = (id: string, draft: SurplusProductDraft) => {
    const res = updateSurplusProduct(commerceHub.products, id, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setCommerceHub((prev) => ({ ...prev, products: res.value! }));
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleDeleteSurplusProduct = (id: string) => {
    if (!requireOwnerSession('ลบสินค้า')) return;
    setCommerceHub((prev) => ({
      ...prev,
      products: deleteSurplusProduct(prev.products, id),
    }));
    bumpUnsavedChanges();
  };

  const handleConfirmSurplusOrder = (orderId: string) => {
    if (!requireOwnerSession('ยืนยันยอดเงินออเดอร์')) return;
    setCommerceHub((prev) => {
      const targetOrder = prev.orders.find((o) => o.id === orderId);
      const next = confirmSurplusOrderPayment(prev.products, prev.orders, orderId);
      const nextConsignments = targetOrder
        ? syncConsignmentSoldByPublishedId(prev.consignments, targetOrder.productId)
        : prev.consignments;
      return {
        ...prev,
        products: next.products,
        orders: next.orders,
        consignments: nextConsignments,
      };
    });
    bumpUnsavedChanges();
  };

  const handleCancelSurplusOrderRestoreStock = (orderId: string) => {
    if (!requireOwnerSession('ยกเลิกออเดอร์และคืนสต็อก')) return;
    setCommerceHub((prev) => {
      const next = cancelSurplusOrderAndRestoreStock(prev.products, prev.orders, orderId);
      return { ...prev, products: next.products, orders: next.orders };
    });
    bumpUnsavedChanges();
  };

  const handleSaveSurplusOrderTracking = (
    orderId: string,
    trackingNo: string,
    carrierName?: string
  ) => {
    setCommerceHub((prev) => ({
      ...prev,
      orders: updateSurplusOrderTracking(prev.orders, orderId, trackingNo, carrierName),
    }));
    bumpUnsavedChanges();
  };

  const handleCreateChannelOrder = (draft: ChannelOrderDraft) => {
    const res = createChannelOrder(commerceHub.products, commerceHub.orders, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setCommerceHub((prev) => ({
      ...prev,
      products: res.value!.products,
      orders: res.value!.orders,
    }));
    bumpUnsavedChanges();
    return { ok: true, createdOrder: res.value.createdOrder };
  };

  const handleAddRepairJob = (draft: RepairJobDraft) => {
    const res = addRepairJob(commerceHub.repairJobs, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setCommerceHub((prev) => ({ ...prev, repairJobs: res.value! }));
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleUpdateRepairJob = (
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
  ) => {
    setCommerceHub((prev) => ({
      ...prev,
      repairJobs: updateRepairJob(prev.repairJobs, jobId, patch),
    }));
    bumpUnsavedChanges();
  };

  const handleDeleteRepairJob = (jobId: string) => {
    if (!requireOwnerSession('ลบใบงานซ่อม')) return;
    setCommerceHub((prev) => ({
      ...prev,
      repairJobs: deleteRepairJob(prev.repairJobs, jobId),
    }));
    bumpUnsavedChanges();
  };

  const handleUpdateCommerceSheetMeta = (sheetName: string, sheetUrl: string) => {
    const cleanName = sanitizeSheetDisplayName(sheetName);
    const cleanUrl = sanitizeGoogleSheetUrl(sheetUrl);
    setCommerceHub((prev) => ({
      ...prev,
      commerceSheetName: cleanName,
      commerceSheetUrl: cleanUrl,
    }));
  };

  const handleSaveCommerceApiConfig = async (
    rawUrl: string,
    secretKey: string,
    sheetName?: string,
    sheetUrl?: string
  ): Promise<{ ok: boolean; message: string }> => {
    const valid = validateMotoApiUrl(rawUrl);
    if (!valid.ok) {
      return { ok: false, message: valid.error || 'Web App URL ไม่ถูกต้อง' };
    }
    const cleanUrl = valid.value || '';
    const cleanSheetName = sanitizeSheetDisplayName(sheetName);
    const cleanSheetUrl = sanitizeGoogleSheetUrl(sheetUrl);
    setCommerceHub((prev) => ({
      ...prev,
      commerceApiUrl: cleanUrl || undefined,
      commerceSheetName: sheetName !== undefined ? cleanSheetName : prev.commerceSheetName,
      commerceSheetUrl: sheetUrl !== undefined ? cleanSheetUrl : prev.commerceSheetUrl,
    }));
    // Unified Single Web App URL: sync the exact same URL & session secret key to Motorcycle Showroom too
    setMotoWorkspace((prev) => ({
      ...prev,
      motoApiUrl: cleanUrl || undefined,
      motoSheetName: sheetName !== undefined ? cleanSheetName : prev.motoSheetName,
      motoSheetUrl: sheetUrl !== undefined ? cleanSheetUrl : prev.motoSheetUrl,
    }));
    setCommerceSecretKey(secretKey.trim());
    setMotoSecretKey(secretKey.trim());

    if (!cleanUrl) {
      return {
        ok: true,
        message: 'ล้าง Web App URL แล้ว ระบบจะทำงานแบบออฟไลน์บนเครื่องนี้',
      };
    }

    if (!secretKey.trim()) {
      return {
        ok: true,
        message: 'บันทึกการตั้งค่าแล้ว (กรอก OWNER_SECRET_KEY เพื่อทดสอบซิงก์กับ Google Sheets)',
      };
    }

    setIsSyncingCommerceGas(true);
    try {
      const ping = await callCommerceOwnerApi<{
        productsCount?: number;
        ordersCount?: number;
        repairsCount?: number;
        sheetName?: string;
        sheetUrl?: string;
      }>(cleanUrl, secretKey, 'ping');
      if (!ping.ok) {
        return {
          ok: false,
          message: `บันทึก URL แล้ว แต่ทดสอบไม่ผ่าน: ${ping.error || 'ตรวจสอบการ Deploy'}`,
        };
      }
      const remoteName = sanitizeSheetDisplayName(ping.data?.sheetName);
      const remoteUrl = sanitizeGoogleSheetUrl(ping.data?.sheetUrl);
      if (remoteName || remoteUrl) {
        setCommerceHub((prev) => ({
          ...prev,
          commerceSheetName: remoteName || prev.commerceSheetName,
          commerceSheetUrl: remoteUrl || prev.commerceSheetUrl,
        }));
      }
      const sheetLabel = remoteName ? ` · ชีต "${remoteName}"` : '';
      return {
        ok: true,
        message: `เชื่อมต่อสำเร็จ${sheetLabel} (สินค้า ${ping.data?.productsCount ?? 0} · ออเดอร์ ${ping.data?.ordersCount ?? 0} · งานซ่อม ${ping.data?.repairsCount ?? 0})`,
      };
    } finally {
      setIsSyncingCommerceGas(false);
    }
  };

  const handleRotateCommerceSecretKey = async (
    currentKey: string,
    newKey: string,
    confirmKey: string
  ): Promise<{ ok: boolean; message: string; appliedSecretKey?: string }> => {
    const valid = validateOwnerSecretKeyInput(newKey);
    if (!valid.ok || !valid.value) {
      return { ok: false, message: valid.error || 'รหัสลับใหม่ไม่ถูกต้อง' };
    }
    if (valid.value !== confirmKey.trim()) {
      return { ok: false, message: 'ยืนยัน OWNER_SECRET_KEY ใหม่ไม่ตรงกัน' };
    }
    const cleanCurrent = currentKey.trim();
    if (commerceHub.commerceApiUrl && cleanCurrent) {
      setIsSyncingCommerceGas(true);
      try {
        const res = await callCommerceOwnerApi<{
          sheetName?: string;
          sheetUrl?: string;
          message?: string;
        }>(commerceHub.commerceApiUrl, cleanCurrent, 'rotateOwnerSecret', {
          newSecretKey: valid.value,
        });
        if (!res.ok) {
          return {
            ok: false,
            message: res.error || 'เปลี่ยนรหัสบน Google Apps Script ไม่สำเร็จ (ตรวจสอบรหัสเดิมหรืออัปเดต Code.gs เวอร์ชันล่าสุด)',
          };
        }
        const remoteName = sanitizeSheetDisplayName(res.data?.sheetName);
        const remoteUrl = sanitizeGoogleSheetUrl(res.data?.sheetUrl);
        if (remoteName || remoteUrl) {
          setCommerceHub((prev) => ({
            ...prev,
            commerceSheetName: remoteName || prev.commerceSheetName,
            commerceSheetUrl: remoteUrl || prev.commerceSheetUrl,
          }));
        }
        setCommerceSecretKey(valid.value);
        return {
          ok: true,
          appliedSecretKey: valid.value,
          message:
            res.data?.message ||
            'อัปเดต OWNER_SECRET_KEY บน Google Apps Script และเซสชันนี้เรียบร้อยแล้ว',
        };
      } finally {
        setIsSyncingCommerceGas(false);
      }
    }

    setCommerceSecretKey(valid.value);
    return {
      ok: true,
      appliedSecretKey: valid.value,
      message:
        'ตั้งค่า OWNER_SECRET_KEY ใหม่ในเซสชันนี้แล้ว — นำรหัสนี้ไปวางที่ Script Properties (OWNER_SECRET_KEY) ใน Google Apps Script ได้เลย',
    };
  };

  const handlePushSyncCommerceGas = async (): Promise<{ ok: boolean; message: string }> => {
    const currentHub = commerceHubRef.current;
    const currentContent = siteContentRef.current;
    if (!currentHub.commerceApiUrl) {
      return { ok: false, message: 'กรุณาตั้งค่า Web App URL ก่อนกดซิงก์' };
    }
    setIsSyncingCommerceGas(true);
    try {
      const res = await callCommerceOwnerApi<{
        sheetName?: string;
        sheetUrl?: string;
      }>(currentHub.commerceApiUrl, commerceSecretKey, 'syncAll', {
        products: currentHub.products,
        orders: currentHub.orders,
        repairJobs: currentHub.repairJobs,
        consignments: currentHub.consignments,
        affiliateItems: currentContent.affiliateItems,
      });
      if (!res.ok) {
        return { ok: false, message: res.error || 'ซิงก์ขึ้น Google Sheets ไม่สำเร็จ' };
      }
      const remoteName = sanitizeSheetDisplayName(res.data?.sheetName);
      const remoteUrl = sanitizeGoogleSheetUrl(res.data?.sheetUrl);
      if (remoteName || remoteUrl) {
        setCommerceHub((prev) => ({
          ...prev,
          commerceSheetName: remoteName || prev.commerceSheetName,
          commerceSheetUrl: remoteUrl || prev.commerceSheetUrl,
        }));
      }
      return {
        ok: true,
        message: `ซิงก์ข้อมูลสินค้า (${currentHub.products.length}), ออเดอร์ (${currentHub.orders.length}), งานซ่อม (${currentHub.repairJobs.length}), ฝากขาย (${currentHub.consignments.length}) และพาร์ทเนอร์ (${currentContent.affiliateItems.length}) ขึ้น Google Sheets เรียบร้อยแล้ว`,
      };
    } finally {
      setIsSyncingCommerceGas(false);
    }
  };

  const handlePullSyncCommerceGas = async (): Promise<{ ok: boolean; message: string }> => {
    const currentHub = commerceHubRef.current;
    if (!currentHub.commerceApiUrl) {
      return { ok: false, message: 'กรุณาตั้งค่า Web App URL ก่อนดึงข้อมูล' };
    }
    setIsSyncingCommerceGas(true);
    try {
      const res = await callCommerceOwnerApi<{
        products?: SurplusProduct[];
        orders?: SurplusOrder[];
        repairJobs?: RepairJob[];
        consignments?: ConsignmentSubmission[];
        affiliateItems?: AffiliateShowcaseItem[];
        sheetName?: string;
        sheetUrl?: string;
      }>(currentHub.commerceApiUrl, commerceSecretKey, 'getOwnerData');
      if (!res.ok) {
        return { ok: false, message: res.error || 'ดึงข้อมูลจาก Google Sheets ไม่สำเร็จ' };
      }
      const remoteName = sanitizeSheetDisplayName(res.data?.sheetName);
      const remoteUrl = sanitizeGoogleSheetUrl(res.data?.sheetUrl);
      setCommerceHub((prev) => ({
        ...prev,
        products:
          Array.isArray(res.data?.products) && res.data.products.length > 0
            ? res.data.products
            : prev.products,
        orders: Array.isArray(res.data?.orders) ? res.data.orders : prev.orders,
        repairJobs: Array.isArray(res.data?.repairJobs)
          ? res.data.repairJobs
          : prev.repairJobs,
        consignments: Array.isArray(res.data?.consignments)
          ? sanitizeConsignmentList(res.data.consignments)
          : prev.consignments,
        commerceSheetName: remoteName || prev.commerceSheetName,
        commerceSheetUrl: remoteUrl || prev.commerceSheetUrl,
      }));
      if (Array.isArray(res.data?.affiliateItems)) {
        const nextContent: SiteContent = {
          ...siteContentRef.current,
          affiliateItems: res.data.affiliateItems,
        };
        handleUpdateSiteContent(nextContent);
      }
      return {
        ok: true,
        message: remoteName
          ? `ดึงข้อมูลล่าสุดจากชีต "${remoteName}" เรียบร้อยแล้ว`
          : 'ดึงข้อมูลล่าสุดจาก Google Sheets เรียบร้อยแล้ว',
      };
    } finally {
      setIsSyncingCommerceGas(false);
    }
  };

  // =========================================================================
  // CUSTOMER CONSIGNMENT (ฝากขายรถมอเตอร์ไซค์ & อะไหล่/อุปกรณ์ หัก % มาตรฐาน)
  // =========================================================================
  const handleSubmitConsignment = async (
    draft: ConsignmentDraft
  ): Promise<{ ok: boolean; error?: string; created?: ConsignmentSubmission }> => {
    const res = createConsignmentSubmission(
      commerceHub.consignments,
      draft,
      commerceHub.consignmentRates
    );
    if (!res.ok || !res.value) {
      return { ok: false, error: res.error || 'ไม่สามารถส่งคำขอฝากขายได้' };
    }
    let finalSubmission = res.value;
    if (commerceHub.commerceApiUrl) {
      try {
        const remote = await submitConsignmentRemote(
          commerceHub.commerceApiUrl,
          finalSubmission
        );
        if (remote.ok && remote.imageDriveUrl) {
          finalSubmission = { ...finalSubmission, imageDriveUrl: remote.imageDriveUrl };
        }
      } catch {
        // Still save locally cleanly when offline
      }
    }
    setCommerceHub((prev) => ({
      ...prev,
      consignments: [finalSubmission, ...prev.consignments],
    }));
    bumpUnsavedChanges();
    return { ok: true, created: finalSubmission };
  };

  const handleUpdateConsignmentRates = (next: ConsignmentRatesConfig) => {
    const clean = sanitizeConsignmentRates(next);
    setCommerceHub((prev) => ({ ...prev, consignmentRates: clean }));
    bumpUnsavedChanges();
  };

  const handleAddOwnerConsignment = (
    draft: ConsignmentDraft,
    autoPublish = false
  ): { ok: boolean; error?: string; created?: ConsignmentSubmission; publishedLabel?: string } => {
    const res = createConsignmentSubmission(
      commerceHub.consignments,
      draft,
      commerceHub.consignmentRates
    );
    if (!res.ok || !res.value) {
      return { ok: false, error: res.error || 'ไม่สามารถบันทึกรายการฝากขายได้' };
    }
    let created = res.value;
    let publishedLabel: string | undefined;

    if (autoPublish) {
      if (created.type === 'MOTORCYCLE') {
        const bike = buildMotorcycleFromConsignment(created, created.askingPriceThb);
        created = {
          ...created,
          status: 'APPROVED_LISTED',
          publishedItemId: bike.id,
        };
        publishedLabel = `${bike.model} (โชว์รูมรถมือ 2)`;
        setMotoWorkspace((prev) => ({
          ...prev,
          motorcycles: [bike, ...prev.motorcycles],
        }));
      } else {
        const product = buildSurplusProductFromConsignment(created, created.askingPriceThb);
        created = {
          ...created,
          status: 'APPROVED_LISTED',
          publishedItemId: product.id,
        };
        publishedLabel = `${product.title} (คลังอะไหล่)`;
        setCommerceHub((prev) => ({
          ...prev,
          products: [product, ...prev.products],
          consignments: [created, ...prev.consignments],
        }));
        bumpUnsavedChanges();
        return { ok: true, created, publishedLabel };
      }
    }

    setCommerceHub((prev) => ({
      ...prev,
      consignments: [created, ...prev.consignments],
    }));
    bumpUnsavedChanges();
    return { ok: true, created, publishedLabel };
  };

  const handleApprovePublishConsignment = (
    id: string,
    overrides: { askingPriceThb: number; commissionRatePct: number; ownerNote?: string }
  ): { ok: boolean; error?: string; publishedLabel?: string } => {
    const target = commerceHub.consignments.find((c) => c.id === id);
    if (!target) {
      return { ok: false, error: 'ไม่พบคำขอฝากขายนี้' };
    }
    const breakdown = calculateConsignmentBreakdown(
      overrides.askingPriceThb,
      target.type,
      commerceHub.consignmentRates,
      overrides.commissionRatePct
    );
    const today = new Date().toISOString().slice(0, 10);
    let publishedItemId = '';
    let publishedLabel = target.title;

    if (target.type === 'MOTORCYCLE') {
      const bike = buildMotorcycleFromConsignment(target, breakdown.askingPriceThb);
      publishedItemId = bike.id;
      publishedLabel = `${bike.model} (โชว์รูมรถมือ 2)`;
      setMotoWorkspace((prev) => ({
        ...prev,
        motorcycles: [bike, ...prev.motorcycles],
      }));
    } else {
      const product = buildSurplusProductFromConsignment(target, breakdown.askingPriceThb);
      publishedItemId = product.id;
      publishedLabel = `${product.title} (คลังอะไหล่)`;
      setCommerceHub((prev) => ({
        ...prev,
        products: [product, ...prev.products],
      }));
    }

    setCommerceHub((prev) => ({
      ...prev,
      consignments: prev.consignments.map((c) =>
        c.id === id
          ? {
              ...c,
              askingPriceThb: breakdown.askingPriceThb,
              commissionRatePct: breakdown.appliedRatePct,
              commissionFeeThb: breakdown.commissionFeeThb,
              netPayoutThb: breakdown.netPayoutThb,
              status: 'APPROVED_LISTED',
              publishedItemId,
              ownerNote: overrides.ownerNote?.trim() || c.ownerNote,
              updatedAt: today,
            }
          : c
      ),
    }));
    bumpUnsavedChanges();
    return { ok: true, publishedLabel };
  };

  const handleMarkConsignmentSold = (id: string) => {
    const target = commerceHub.consignments.find((c) => c.id === id);
    if (!target) return;
    const today = new Date().toISOString().slice(0, 10);
    if (target.publishedItemId) {
      if (target.type === 'MOTORCYCLE') {
        setMotoWorkspace((prev) => ({
          ...prev,
          motorcycles: prev.motorcycles.map((m) =>
            m.id === target.publishedItemId ? { ...m, status: 'SOLD', updatedAt: today } : m
          ),
        }));
      } else {
        setCommerceHub((prev) => ({
          ...prev,
          products: prev.products.map((p) =>
            p.id === target.publishedItemId
              ? { ...p, status: 'SOLD', quantity: 0, updatedAt: today }
              : p
          ),
        }));
      }
    }
    setCommerceHub((prev) => ({
      ...prev,
      consignments: prev.consignments.map((c) =>
        c.id === id
          ? { ...c, status: 'SOLD_PENDING_PAYOUT', soldAt: today, updatedAt: today }
          : c
      ),
    }));
    bumpUnsavedChanges();
  };

  const handleMarkConsignmentPaidOut = (id: string) => {
    const today = new Date().toISOString().slice(0, 10);
    setCommerceHub((prev) => ({
      ...prev,
      consignments: prev.consignments.map((c) =>
        c.id === id ? { ...c, status: 'PAID_OUT', paidOutAt: today, updatedAt: today } : c
      ),
    }));
    bumpUnsavedChanges();
  };

  const handleRejectConsignment = (id: string, ownerNote?: string) => {
    const today = new Date().toISOString().slice(0, 10);
    setCommerceHub((prev) => ({
      ...prev,
      consignments: prev.consignments.map((c) =>
        c.id === id
          ? {
              ...c,
              status: 'REJECTED',
              ownerNote: ownerNote?.trim() || c.ownerNote,
              updatedAt: today,
            }
          : c
      ),
    }));
    bumpUnsavedChanges();
  };

  const handleDeleteConsignment = (id: string) => {
    setCommerceHub((prev) => ({
      ...prev,
      consignments: prev.consignments.filter((c) => c.id !== id),
    }));
    bumpUnsavedChanges();
  };

  // Motorcycle Showroom & Installment Contract Handlers (Owner Mode)
  const handleAddMotorcycle = (draft: MotorcycleDraft) => {
    const res = addMotorcycleItem(motoWorkspace.motorcycles, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setMotoWorkspace((prev) => ({ ...prev, motorcycles: res.value! }));
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleUpdateMotorcycle = (id: string, draft: MotorcycleDraft) => {
    const res = updateMotorcycleItem(motoWorkspace.motorcycles, id, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setMotoWorkspace((prev) => ({ ...prev, motorcycles: res.value! }));
    if (draft.status === 'SOLD') {
      setCommerceHub((prev) => ({
        ...prev,
        consignments: syncConsignmentSoldByPublishedId(prev.consignments, id),
      }));
    }
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleImportMotorcycles = (
    items: MotorcycleItem[]
  ): { ok: boolean; error?: string } => {
    setMotoWorkspace((prev) => {
      const nextById = new Map(prev.motorcycles.map((item) => [item.id, item]));
      for (const item of items) {
        const existing = nextById.get(item.id);
        nextById.set(item.id, {
          ...item,
          mainImageUrl: item.mainImageUrl || existing?.mainImageUrl || '',
          updatedAt: new Date().toISOString(),
        });
      }
      return { ...prev, motorcycles: Array.from(nextById.values()) };
    });
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleDeleteMotorcycle = (id: string) => {
    setMotoWorkspace((prev) => ({
      ...prev,
      motorcycles: removeMotorcycleItem(prev.motorcycles, id),
    }));
    bumpUnsavedChanges();
  };

  const handleSubmitMotoBooking = async (
    draft: MotorcycleBookingDraft
  ): Promise<{ ok: boolean; bookingNo?: string; error?: string }> => {
    const localPreview = createMotorcycleBookingWithLock(
      motoWorkspace.motorcycles,
      motoWorkspace.bookings,
      draft
    );
    if (!localPreview.ok || !localPreview.value) {
      return { ok: false, error: localPreview.error || 'ไม่สามารถจองรถคันนี้ได้ในขณะนี้' };
    }

    let finalBooking = localPreview.value.createdBooking;
    let finalBookings = localPreview.value.bookings;
    const nextMotorcycles = localPreview.value.motorcycles;
    if (motoWorkspace.motoApiUrl) {
      try {
        const remote = await submitMotorcycleBookingRemote(motoWorkspace.motoApiUrl, draft);
        if (!remote.ok && remote.error && remote.error.includes('ติดจอง')) {
          return { ok: false, error: remote.error };
        }
        if (remote.ok && (remote.slipDriveUrl || remote.bookingNo)) {
          finalBooking = {
            ...finalBooking,
            bookingNo: remote.bookingNo || finalBooking.bookingNo,
            slipDriveUrl: remote.slipDriveUrl || finalBooking.slipDriveUrl,
          };
          finalBookings = [finalBooking, ...finalBookings.slice(1)];
        }
      } catch {
        // Offline-safe fallback to local storage
      }
    }

    setMotoWorkspace((prev) => ({
      ...prev,
      motorcycles: nextMotorcycles,
      bookings: finalBookings,
    }));
    bumpUnsavedChanges();
    return { ok: true, bookingNo: finalBooking.bookingNo };
  };

  const handleApproveMotoBooking = (bookingId: string) => {
    setMotoWorkspace((prev) => {
      const updated = approveMotorcycleBooking(prev.motorcycles, prev.bookings, bookingId);
      return {
        ...prev,
        bookings: updated.bookings,
        motorcycles: updated.motorcycles,
      };
    });
    bumpUnsavedChanges();
  };

  const handleCancelMotoBooking = (bookingId: string) => {
    setMotoWorkspace((prev) => {
      const updated = cancelMotorcycleBookingAndRestore(
        prev.motorcycles,
        prev.bookings,
        bookingId
      );
      return {
        ...prev,
        bookings: updated.bookings,
        motorcycles: updated.motorcycles,
      };
    });
    bumpUnsavedChanges();
  };

  const handleAddMotoContract = (
    draft: InstallmentContractDraft,
    sourceBookingId?: string
  ) => {
    const res = addInstallmentContract(motoWorkspace.contracts, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    const createdContract = res.value[0];
    setMotoWorkspace((prev) => {
      if (sourceBookingId && createdContract) {
        const converted = markMotorcycleBookingConverted(
          prev.motorcycles,
          prev.bookings,
          sourceBookingId,
          createdContract.contractNo
        );
        return {
          ...prev,
          contracts: res.value!,
          bookings: converted.bookings,
          motorcycles: converted.motorcycles,
        };
      }
      return { ...prev, contracts: res.value! };
    });
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleRecordMotoPaymentWithSlip = async (
    contractId: string,
    input: RecordPaymentSlipInput
  ): Promise<{ ok: boolean; error?: string; slipDriveUrl?: string }> => {
    let slipDriveUrl: string | undefined;

    // If Google Apps Script backend & secret key are configured, upload slip to Google Drive first
    if (motoWorkspace.motoApiUrl && motoSecretKey.trim()) {
      setIsSyncingMotoGas(true);
      try {
        const res = await callMotorcycleOwnerApi<{
          receiptNo?: string;
          slipDriveUrl?: string;
        }>(motoWorkspace.motoApiUrl, motoSecretKey, 'recordPaymentWithSlip', {
          contractId,
          paidDate: input.paidDate,
          amountThb: input.amountThb,
          slipDataUrl: input.slipDataUrl,
          slipFileName: input.slipFileName,
          note: input.note,
        });
        if (res.ok && res.data?.slipDriveUrl) {
          slipDriveUrl = res.data.slipDriveUrl;
        }
      } catch {
        // Still record payment locally so offline/field use never loses data
      } finally {
        setIsSyncingMotoGas(false);
      }
    }

    const result = recordInstallmentPaymentWithReceipt(motoWorkspace.contracts, contractId, {
      ...input,
      slipDriveUrl,
    });
    if (!result.createdRecord) {
      return { ok: false, error: 'ไม่พบสัญญาหรือสัญญานี้ชำระครบทุกงวดแล้ว' };
    }

    setMotoWorkspace((prev) => ({
      ...prev,
      contracts: result.contracts,
    }));
    bumpUnsavedChanges();

    const updatedContract = result.contracts.find((c) => c.id === contractId);
    if (updatedContract) {
      setActiveMotoReceipt({ contract: updatedContract, record: result.createdRecord });
    }

    return { ok: true, slipDriveUrl };
  };

  const handleApproveMotoPendingSlip = (contractId: string, submissionId: string) => {
    const result = approvePendingSlipLocal(motoWorkspace.contracts, contractId, submissionId);
    if (!result.createdRecord) return;
    setMotoWorkspace((prev) => ({
      ...prev,
      contracts: result.contracts,
    }));
    bumpUnsavedChanges();
    const updatedContract = result.contracts.find((c) => c.id === contractId);
    if (updatedContract) {
      setActiveMotoReceipt({ contract: updatedContract, record: result.createdRecord });
    }
  };

  const handleCustomerSubmitSlip = async (
    contract: InstallmentContractItem,
    payload: CustomerSlipSubmitPayload
  ): Promise<{
    ok: boolean;
    error?: string;
    slipDriveUrl?: string;
    updatedContract?: InstallmentContractItem;
  }> => {
    let slipDriveUrl: string | undefined;
    let remoteUpdatedContract: InstallmentContractItem | undefined;

    if (motoWorkspace.motoApiUrl) {
      try {
        const remoteRes = await submitCustomerSlipRemote(motoWorkspace.motoApiUrl, {
          contractNo: contract.contractNo,
          portalToken: payload.portalToken,
          phone: payload.phone,
          idLast4: payload.idLast4,
          amountThb: payload.amountThb,
          slipDataUrl: payload.slipDataUrl,
          slipFileName: payload.slipFileName,
          note: payload.note,
        });
        if (remoteRes.ok) {
          slipDriveUrl = remoteRes.slipDriveUrl;
          remoteUpdatedContract = remoteRes.contract;
        }
      } catch {
        // Fallback cleanly to local pending slip storage
      }
    }

    const existsLocally = motoWorkspace.contracts.some((c) => c.id === contract.id);
    if (existsLocally) {
      const localRes = submitCustomerSlipLocal(motoWorkspace.contracts, contract.id, {
        amountThb: payload.amountThb,
        slipDataUrl: payload.slipDataUrl,
        slipDriveUrl,
        slipFileName: payload.slipFileName,
        note: payload.note,
      });
      if (!localRes.submission) {
        return { ok: false, error: 'ไม่สามารถบันทึกสลิปได้ สัญญานี้อาจชำระครบทุกงวดแล้ว' };
      }
      setMotoWorkspace((prev) => ({
        ...prev,
        contracts: localRes.contracts,
      }));
      bumpUnsavedChanges();
      const updatedLocal = localRes.contracts.find((c) => c.id === contract.id);
      return {
        ok: true,
        slipDriveUrl,
        updatedContract: remoteUpdatedContract || updatedLocal,
      };
    }

    if (remoteUpdatedContract) {
      return { ok: true, slipDriveUrl, updatedContract: remoteUpdatedContract };
    }

    const syntheticLocal = submitCustomerSlipLocal([contract], contract.id, {
      amountThb: payload.amountThb,
      slipDataUrl: payload.slipDataUrl,
      slipDriveUrl,
      slipFileName: payload.slipFileName,
      note: payload.note,
    });
    return {
      ok: Boolean(syntheticLocal.submission),
      slipDriveUrl,
      updatedContract: syntheticLocal.contracts[0],
      error: syntheticLocal.submission ? undefined : 'ไม่สามารถส่งสลิปได้ในขณะนี้',
    };
  };

  const handleOpenCustomerPortal = () => {
    setPortalRequest({ contractNo: '', token: '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateClientTicket = async () => {
    const tenantId = clientPortalTenantId.trim();
    const siteCode = clientPortalSiteCode.trim();
    const title = clientPortalTicketTitle.trim();
    if (!tenantId || !siteCode || !title) {
      setClientPortalError('กรอก tenantId, siteCode และรายละเอียด Ticket ให้ครบ');
      setClientPortalSuccess('');
      return;
    }
    let created: ClientTicket;
    try {
      created = createSiteTicket({
        tenantId,
        siteCode,
        title,
        priority: clientPortalPriority,
      });
    } catch (error) {
      setClientPortalError(
        error instanceof Error ? error.message : 'ไม่สามารถสร้าง Ticket ได้'
      );
      setClientPortalSuccess('');
      return;
    }

    setClientPortalTickets(getSiteTickets(tenantId, siteCode));
    setClientPortalTicketTitle('');
    setClientPortalError('');
    setClientPortalSuccess(`สร้าง Ticket ${created.id} สำเร็จ`);

    const gasUrl = commerceHub.commerceApiUrl?.trim() || '';
    const apiKey = commerceSecretKey.trim();
    try {
      await pushToUnifiedSheet(gasUrl, apiKey, {
        tenantId,
        siteCode,
        sourceApp: 'WEB_PORTAL',
        eventType: 'TICKET_CREATED',
        jobId: created.id,
        eventId: created.id,
        record: {
          ticket_id: created.id,
          title: created.title,
          priority: created.priority,
          status: created.status,
          created_at: created.createdAt,
        },
      });
    } catch (error) {
      setClientPortalError(
        `สร้าง Ticket ${created.id} สำเร็จ แต่ซิงก์ข้อมูลไม่สำเร็จ: ${
          error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ'
        }`
      );
      setClientPortalSuccess('');
    }
  };

  const handleSignOffClientTicket = async (ticketId: string) => {
    const signedBy = clientPortalSignedBy.trim();
    if (!signedBy) {
      setClientPortalError('กรอกชื่อผู้เซ็นรับมอบงานก่อน');
      setClientPortalSuccess('');
      return;
    }
    const tenantId = clientPortalTenantId.trim();
    const siteCode = clientPortalSiteCode.trim();
    let signedTicket: ClientTicket | undefined;
    try {
      signOffTicket(ticketId, signedBy);
      const updatedTickets = getSiteTickets(tenantId, siteCode);
      signedTicket = updatedTickets.find((ticket) => ticket.id === ticketId);
      if (!signedTicket) {
        throw new Error('ไม่พบ Ticket ที่เซ็นรับมอบงาน');
      }
      setClientPortalTickets(updatedTickets);
      setClientPortalError('');
      setClientPortalSuccess(`เซ็นรับมอบงาน Ticket ${ticketId} สำเร็จ`);
    } catch (error) {
      setClientPortalError(
        error instanceof Error ? error.message : 'ไม่สามารถเซ็นรับมอบงานได้'
      );
      setClientPortalSuccess('');
      return;
    }

    const gasUrl = commerceHub.commerceApiUrl?.trim() || '';
    const apiKey = commerceSecretKey.trim();
    try {
      await pushToUnifiedSheet(gasUrl, apiKey, {
        tenantId,
        siteCode,
        sourceApp: 'WEB_PORTAL',
        eventType: 'TICKET_SIGNED_OFF',
        jobId: ticketId,
        eventId: `${ticketId}:SIGNED_OFF`,
        record: {
          ticket_id: ticketId,
          title: signedTicket.title,
          priority: signedTicket.priority,
          status: signedTicket.status,
          created_at: signedTicket.createdAt,
          signed_by: signedTicket.signedBy || signedBy,
          signed_at: signedTicket.signedAt || new Date().toISOString(),
        },
      });
    } catch (error) {
      setClientPortalError(
        `เซ็นรับมอบงาน Ticket ${ticketId} สำเร็จ แต่ซิงก์ข้อมูลไม่สำเร็จ: ${
          error instanceof Error ? error.message : 'ไม่ทราบสาเหตุ'
        }`
      );
      setClientPortalSuccess('');
    }
  };

  const handlePreviewMotoCustomerPortal = (contract: InstallmentContractItem) => {
    setPortalRequest({
      contractNo: contract.contractNo,
      token: contract.portalToken,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExitCustomerPortal = () => {
    setPortalRequest(null);
    try {
      const url = new URL(window.location.href);
      if (
        url.searchParams.has('portal') ||
        url.searchParams.has('token') ||
        url.searchParams.has('contract')
      ) {
        url.searchParams.delete('portal');
        url.searchParams.delete('token');
        url.searchParams.delete('contract');
        window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
      }
    } catch {
      // Ignore history errors in restricted environments
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteMotoContract = (contractId: string) => {
    if (motoInvoiceContractId === contractId) setMotoInvoiceContractId(null);
    if (motoHireContractId === contractId) setMotoHireContractId(null);
    if (activeMotoReceipt?.contract.id === contractId) setActiveMotoReceipt(null);
    setMotoWorkspace((prev) => ({
      ...prev,
      contracts: removeInstallmentContract(prev.contracts, contractId),
    }));
    bumpUnsavedChanges();
  };

  const handleUpdateMotoSheetMeta = (sheetName: string, sheetUrl: string) => {
    const cleanName = sanitizeSheetDisplayName(sheetName);
    const cleanUrl = sanitizeGoogleSheetUrl(sheetUrl);
    setMotoWorkspace((prev) => ({
      ...prev,
      motoSheetName: cleanName,
      motoSheetUrl: cleanUrl,
    }));
  };

  const handleSaveMotoApiConfig = async (
    rawUrl: string,
    secretKey: string,
    sheetName?: string,
    sheetUrl?: string
  ): Promise<{ ok: boolean; message: string }> => {
    const valid = validateMotoApiUrl(rawUrl);
    if (!valid.ok) {
      return { ok: false, message: valid.error || 'Web App URL ไม่ถูกต้อง' };
    }
    const cleanUrl = valid.value || '';
    const cleanSheetName = sanitizeSheetDisplayName(sheetName);
    const cleanSheetUrl = sanitizeGoogleSheetUrl(sheetUrl);
    setMotoWorkspace((prev) => ({
      ...prev,
      motoApiUrl: cleanUrl || undefined,
      motoSheetName: sheetName !== undefined ? cleanSheetName : prev.motoSheetName,
      motoSheetUrl: sheetUrl !== undefined ? cleanSheetUrl : prev.motoSheetUrl,
    }));
    setMotoSecretKey(secretKey.trim());

    if (!cleanUrl) {
      return {
        ok: true,
        message: 'ล้าง Web App URL แล้ว ระบบจะทำงานแบบออฟไลน์บนเครื่องนี้',
      };
    }

    if (!secretKey.trim()) {
      return {
        ok: true,
        message: 'บันทึกการตั้งค่าแล้ว (กรอก OWNER_SECRET_KEY เพื่อทดสอบซิงก์หลังบ้าน)',
      };
    }

    setIsSyncingMotoGas(true);
    try {
      const ping = await callMotorcycleOwnerApi<{
        message?: string;
        motorcyclesCount?: number;
        bookingsCount?: number;
        contractsCount?: number;
        sheetName?: string;
        sheetUrl?: string;
      }>(cleanUrl, secretKey, 'ping');
      if (!ping.ok) {
        return {
          ok: false,
          message: `บันทึก URL แล้ว แต่ทดสอบไม่ผ่าน: ${ping.error || 'ตรวจสอบการ Deploy'}`,
        };
      }
      const remoteName = sanitizeSheetDisplayName(ping.data?.sheetName);
      const remoteUrl = sanitizeGoogleSheetUrl(ping.data?.sheetUrl);
      if (remoteName || remoteUrl) {
        setMotoWorkspace((prev) => ({
          ...prev,
          motoSheetName: remoteName || prev.motoSheetName,
          motoSheetUrl: remoteUrl || prev.motoSheetUrl,
        }));
      }
      const sheetLabel = remoteName ? ` · ชีต "${remoteName}"` : '';
      return {
        ok: true,
        message: `เชื่อมต่อ Google Sheets สำเร็จ${sheetLabel} (รถ ${ping.data?.motorcyclesCount ?? 0} คัน · จอง ${ping.data?.bookingsCount ?? 0} · สัญญา ${ping.data?.contractsCount ?? 0} รายการ)`,
      };
    } finally {
      setIsSyncingMotoGas(false);
    }
  };

  const handleRotateMotoSecretKey = async (
    currentKey: string,
    newKey: string,
    confirmKey: string
  ): Promise<{ ok: boolean; message: string; appliedSecretKey?: string }> => {
    const valid = validateOwnerSecretKeyInput(newKey);
    if (!valid.ok || !valid.value) {
      return { ok: false, message: valid.error || 'รหัสลับใหม่ไม่ถูกต้อง' };
    }
    if (valid.value !== confirmKey.trim()) {
      return { ok: false, message: 'ยืนยัน OWNER_SECRET_KEY ใหม่ไม่ตรงกัน' };
    }
    const cleanCurrent = currentKey.trim();
    if (motoWorkspace.motoApiUrl && cleanCurrent) {
      setIsSyncingMotoGas(true);
      try {
        const res = await callMotorcycleOwnerApi<{
          sheetName?: string;
          sheetUrl?: string;
          message?: string;
        }>(motoWorkspace.motoApiUrl, cleanCurrent, 'rotateOwnerSecret', {
          newSecretKey: valid.value,
        });
        if (!res.ok) {
          return {
            ok: false,
            message:
              res.error ||
              'เปลี่ยนรหัสบน Google Apps Script ไม่สำเร็จ (ตรวจสอบรหัสเดิมหรืออัปเดต Code.gs เวอร์ชันล่าสุด)',
          };
        }
        const remoteName = sanitizeSheetDisplayName(res.data?.sheetName);
        const remoteUrl = sanitizeGoogleSheetUrl(res.data?.sheetUrl);
        if (remoteName || remoteUrl) {
          setMotoWorkspace((prev) => ({
            ...prev,
            motoSheetName: remoteName || prev.motoSheetName,
            motoSheetUrl: remoteUrl || prev.motoSheetUrl,
          }));
        }
        setMotoSecretKey(valid.value);
        return {
          ok: true,
          appliedSecretKey: valid.value,
          message:
            res.data?.message ||
            'อัปเดต OWNER_SECRET_KEY บน Google Apps Script และเซสชันนี้เรียบร้อยแล้ว',
        };
      } finally {
        setIsSyncingMotoGas(false);
      }
    }

    setMotoSecretKey(valid.value);
    return {
      ok: true,
      appliedSecretKey: valid.value,
      message:
        'ตั้งค่า OWNER_SECRET_KEY ใหม่ในเซสชันนี้แล้ว — นำรหัสนี้ไปวางที่ Script Properties (OWNER_SECRET_KEY) ใน Google Apps Script ได้เลย',
    };
  };

  const handlePushSyncMotoGas = async (): Promise<{ ok: boolean; message: string }> => {
    if (!motoWorkspace.motoApiUrl) {
      return { ok: false, message: 'กรุณาตั้งค่า Web App URL ในแท็บตั้งค่าก่อน' };
    }
    setIsSyncingMotoGas(true);
    try {
      const maContractsPayload = saasApps
        .map((app) => {
          const maEndDate = getAppMaExpiryDate(app);
          if (!maEndDate) return null;
          return {
            id: app.id,
            clientName: app.companyName,
            appName: app.appName,
            maEndDate,
            renewalFeeThb: getAppRenewalFeeThb(app),
            status: ownerExtras.maStatusByAppId[app.id] || 'PENDING',
          };
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      const res = await callMotorcycleOwnerApi(
        motoWorkspace.motoApiUrl,
        motoSecretKey,
        'syncAll',
        {
          motorcycles: motoWorkspace.motorcycles,
          bookings: motoWorkspace.bookings,
          contracts: motoWorkspace.contracts,
          maContracts: maContractsPayload,
          vehicleAffiliatePartners: siteContent.vehicleAffiliatePartners,
          vehicleStorefrontUrl: siteContent.vehicleStorefrontUrl,
        }
      );
      if (!res.ok) {
        return { ok: false, message: res.error || 'ซิงค์ขึ้น Google Sheets ไม่สำเร็จ' };
      }
      return {
        ok: true,
        message: `ซิงค์ข้อมูลรถ (${motoWorkspace.motorcycles.length} คัน), คำขอจอง (${motoWorkspace.bookings.length}), สัญญา (${motoWorkspace.contracts.length} รายการ) และสัญญา MA (${maContractsPayload.length} รายการ) ขึ้น Google Sheets เรียบร้อยแล้ว`,
      };
    } finally {
      setIsSyncingMotoGas(false);
    }
  };

  const handlePullSyncMotoGas = async (): Promise<{ ok: boolean; message: string }> => {
    if (!motoWorkspace.motoApiUrl) {
      return { ok: false, message: 'กรุณาตั้งค่า Web App URL ในแท็บตั้งค่าก่อน' };
    }
    setIsSyncingMotoGas(true);
    try {
      const res = await callMotorcycleOwnerApi<{
        motorcycles?: MotorcycleItem[];
        bookings?: MotorcycleBookingItem[];
        contracts?: InstallmentContractItem[];
        sheetName?: string;
        sheetUrl?: string;
      }>(motoWorkspace.motoApiUrl, motoSecretKey, 'getOwnerData');
      if (!res.ok) {
        return { ok: false, message: res.error || 'ดึงข้อมูลจาก Google Sheets ไม่สำเร็จ' };
      }
      const remoteName = sanitizeSheetDisplayName(res.data?.sheetName);
      const remoteUrl = sanitizeGoogleSheetUrl(res.data?.sheetUrl);
      setMotoWorkspace((prev) => ({
        ...prev,
        motorcycles:
          Array.isArray(res.data?.motorcycles) && res.data.motorcycles.length > 0
            ? res.data.motorcycles
            : prev.motorcycles,
        bookings: Array.isArray(res.data?.bookings) ? res.data.bookings : prev.bookings,
        contracts: Array.isArray(res.data?.contracts) ? res.data.contracts : prev.contracts,
        motoSheetName: remoteName || prev.motoSheetName,
        motoSheetUrl: remoteUrl || prev.motoSheetUrl,
      }));
      return {
        ok: true,
        message: remoteName
          ? `ดึงข้อมูลล่าสุดจากชีต "${remoteName}" เรียบร้อยแล้ว`
          : 'ดึงข้อมูลรถ คำขอจอง และสัญญาผ่อนล่าสุดจาก Google Sheets เรียบร้อยแล้ว',
      };
    } finally {
      setIsSyncingMotoGas(false);
    }
  };

  // Public Service & App Catalog CRUD handlers (Owner Mode inline)
  const handleAddServiceOffer = (draft: ServiceOfferDraft) => {
    const res = addServiceOffer(state.serviceCatalog, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setState((prev) => ({ ...prev, serviceCatalog: res.value! }));
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleUpdateServiceOffer = (id: string, draft: ServiceOfferDraft) => {
    const res = updateServiceOffer(state.serviceCatalog, id, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setState((prev) => ({ ...prev, serviceCatalog: res.value! }));
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleDeleteServiceOffer = (id: string) => {
    setState((prev) => ({
      ...prev,
      serviceCatalog: removeServiceOffer(prev.serviceCatalog, id),
    }));
    bumpUnsavedChanges();
  };

  const handleAddCertification = (draft: CertificationDraft) => {
    const res = addCertification(state.certifications, draft);
    if (!res.ok || !res.value) {
      return { ok: false, error: res.error };
    }
    setState((prev) => ({ ...prev, certifications: res.value! }));
    return { ok: true };
  };

  const handleUpdateCertification = (id: string, draft: CertificationDraft) => {
    const res = updateCertification(state.certifications, id, draft);
    if (!res.ok || !res.value) {
      return { ok: false, error: res.error };
    }
    setState((prev) => ({ ...prev, certifications: res.value! }));
    return { ok: true };
  };

  const handleDeleteCertification = (id: string) => {
    setState((prev) => ({
      ...prev,
      certifications: removeCertification(prev.certifications, id),
    }));
  };

  const handleUpdateCaseImage = (
    caseId: string,
    slot: 'main' | 'before' | 'after',
    dataUrl: string
  ) => {
    setState((prev) => ({
      ...prev,
      caseStudies: updateCaseStudyImage(prev.caseStudies, caseId, slot, dataUrl),
    }));
  };

  const handleUploadResumePdf = (dataUrl: string, fileName: string) => {
    setState((prev) => ({
      ...prev,
      customResumeDataUrl: dataUrl,
      customResumeFileName: fileName,
    }));
  };

  const handleClearResumePdf = () => {
    setState((prev) => ({
      ...prev,
      customResumeDataUrl: undefined,
      customResumeFileName: undefined,
    }));
  };

  const handleExportStandaloneHtml = async () => {
    // Strictly exports ONLY public portfolio data + embedded photos (ZERO Code Sales / Owner Workspace data)
    const html = await prepareStandaloneHtmlWithEmbeddedImages(
      profile,
      state.certifications,
      state.caseStudies
    );
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'portfolio-sophonwit-mep.html';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Code Sales & Multi-App SaaS Control handlers (Owner Mode only)
  const handleAddSaasApp = (draft: SaasAppDraft) => {
    const res = addSaasApp(saasApps, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setSaasApps(res.value);
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleUpdateSaasApp = (id: string, draft: SaasAppDraft) => {
    const res = updateSaasApp(saasApps, id, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setSaasApps(res.value);
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleDeleteSaasApp = (id: string) => {
    if (!requireOwnerSession('ลบโปรเจกต์')) return;
    if (handoverDocAppId === id) setHandoverDocAppId(null);
    setSaasApps((prev) => removeSaasApp(prev, id));
    bumpUnsavedChanges();
  };

  const handleReplaceWorkspace = (
    nextApps: SaasAppItem[],
    nextExtras?: OwnerWorkspaceExtras,
    nextHub?: OwnerHubData,
    nextServiceCatalog?: ServiceOfferItem[],
    nextMotoWorkspace?: StoredMotorcycleWorkspace,
    nextCommerceHub?: StoredCommerceHubState,
    nextSiteConfig?: SiteConfig,
    nextSiteContent?: SiteContent
  ) => {
    if (!requireOwnerSession('กู้คืนข้อมูลจากไฟล์ .json')) return;
    setSaasApps(nextApps);
    if (nextExtras) {
      setOwnerExtras(nextExtras);
    }
    if (nextHub) {
      setOwnerHub({ ...nextHub, unsavedChangesSinceBackup: 0 });
    }
    if (nextServiceCatalog || nextSiteConfig) {
      setState((prev) => ({
        ...prev,
        ...(nextServiceCatalog ? { serviceCatalog: nextServiceCatalog } : {}),
        ...(nextSiteConfig ? { siteConfig: validateSiteConfig(nextSiteConfig) } : {}),
      }));
    }
    if (nextMotoWorkspace) {
      setMotoWorkspace(nextMotoWorkspace);
    }
    if (nextCommerceHub) {
      setCommerceHub(nextCommerceHub);
    }
    if (nextSiteContent) {
      setSiteContent(nextSiteContent);
      saveSiteContent(nextSiteContent);
    }
  };

  const handleToggleChecklistStep = (id: string, stepKey: HandoverStepKey) => {
    setSaasApps((prev) => toggleHandoverChecklistStep(prev, id, stepKey));
  };

  const handleConfirmSaasPayment = (id: string, paidMonth?: string) => {
    const targetMonth = paidMonth || getCurrentYearMonth();
    const targetApp = saasApps.find((a) => a.id === id);
    setSaasApps((prev) => applyAppPaymentConfirmed(prev, id, targetMonth));
    if (targetApp) {
      setOwnerExtras((prev) => ({
        ...prev,
        billingHistory: upsertBillingRecord(
          prev.billingHistory,
          targetApp,
          targetMonth,
          'PAID'
        ),
      }));
    }
  };

  const handleToggleSaasStatus = (id: string, nextStatus: SaasSystemStatus) => {
    setSaasApps((prev) => applyAppStatusToggle(prev, id, nextStatus));
  };

  // Owner Workspace Extra Tabs handlers
  const handleAddQuotation = (draft: QuotationDraft) => {
    const res = addQuotation(ownerExtras.quotations, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setOwnerExtras((prev) => ({ ...prev, quotations: res.value! }));
    return { ok: true };
  };

  const handleSaveLeadQuotation = (input: PreliminaryLeadInput) => {
    const res = upsertLeadQuotation(ownerExtras.quotations, input);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setOwnerExtras((prev) => ({ ...prev, quotations: res.value! }));
    bumpUnsavedChanges();
    return { ok: true, docNumber: res.created?.docNumber };
  };

  const handleUpsertRegistryApp = (draft: AppRegistryDraft, editingAppId?: string | null) => {
    const res = upsertAppRegistryItem(appsRegistry, draft, editingAppId);
    if (!res.ok) return { ok: false, error: res.error };
    setAppsRegistry(res.items);
    bumpUnsavedChanges();
    return { ok: true };
  };

  const handleDeleteRegistryApp = (appId: string) => {
    setAppsRegistry((prev) => deleteAppRegistryItem(prev, appId));
    bumpUnsavedChanges();
  };

  const handleToggleRegistryAppVisibility = (appId: string) => {
    setAppsRegistry((prev) =>
      prev.map((app) =>
        app.App_ID === appId
          ? {
              ...app,
              Visibility: app.Visibility === 'สาธารณะ' ? 'เฉพาะ Owner Mode' : 'สาธารณะ',
              Updated_At: new Date().toISOString().slice(0, 10),
            }
          : app
      )
    );
    bumpUnsavedChanges();
  };

  const handleUpdateQuotationStatus = (id: string, status: QuotationStatus) => {
    setOwnerExtras((prev) => ({
      ...prev,
      quotations: updateQuotationStatus(prev.quotations, id, status),
    }));
  };

  const handleDeleteQuotation = (id: string) => {
    if (quotationDocId === id) setQuotationDocId(null);
    setOwnerExtras((prev) => ({
      ...prev,
      quotations: removeQuotation(prev.quotations, id),
    }));
  };

  const handleCreateOrUpdateInvoice = (
    app: SaasAppItem,
    billingMonth: string,
    status: BillingRecordStatus,
    openPdfAfter = false
  ) => {
    const nextHistory = upsertBillingRecord(
      ownerExtras.billingHistory,
      app,
      billingMonth,
      status
    );
    setOwnerExtras((prev) => ({ ...prev, billingHistory: nextHistory }));
    if (openPdfAfter) {
      const target = nextHistory.find(
        (b) => b.appId === app.id && b.billingMonth === billingMonth
      );
      if (target) setInvoiceDocId(target.id);
    }
  };

  const handleToggleBillingStatus = (record: BillingRecord) => {
    const nextStatus: BillingRecordStatus =
      record.status === 'PAID' ? 'INVOICED' : 'PAID';
    setOwnerExtras((prev) => ({
      ...prev,
      billingHistory: upsertBillingRecord(
        prev.billingHistory,
        {
          id: record.appId,
          appName: record.appName,
          companyName: record.companyName,
          monthlyFeeThb: record.amountThb,
          dueDay: record.dueDay,
        },
        record.billingMonth,
        nextStatus
      ),
    }));
  };

  const handleDeleteBillingRecord = (id: string) => {
    if (invoiceDocId === id) setInvoiceDocId(null);
    setOwnerExtras((prev) => ({
      ...prev,
      billingHistory: removeBillingRecord(prev.billingHistory, id),
    }));
  };

  const handleSetMaStatus = (appId: string, nextState: MaFollowUpState) => {
    setOwnerExtras((prev) => ({
      ...prev,
      maStatusByAppId: { ...prev.maStatusByAppId, [appId]: nextState },
    }));
  };

  const handleAddFuturePlan = (draft: {
    title: string;
    category: FuturePlanCategory;
    targetNote: string;
  }) => {
    const res = addFuturePlan(ownerExtras.futurePlans, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setOwnerExtras((prev) => ({ ...prev, futurePlans: res.value! }));
    return { ok: true };
  };

  const handleCycleFuturePlanStage = (id: string) => {
    setOwnerExtras((prev) => ({
      ...prev,
      futurePlans: cycleFuturePlanStage(prev.futurePlans, id),
    }));
  };

  const handleDeleteFuturePlan = (id: string) => {
    setOwnerExtras((prev) => ({
      ...prev,
      futurePlans: removeFuturePlan(prev.futurePlans, id),
    }));
  };

  const handleSavePaymentProfile = (draft: PaymentProfile) => {
    const res = updatePaymentProfile(draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setOwnerExtras((prev) => ({ ...prev, paymentProfile: res.value! }));
    return { ok: true };
  };

  const handleAddExpense = (draft: {
    date: string;
    category: ExpenseCategory;
    description: string;
    amountThb: number;
  }) => {
    const res = addExpense(ownerExtras.expenses, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setOwnerExtras((prev) => ({ ...prev, expenses: res.value! }));
    return { ok: true };
  };

  const handleDeleteExpense = (id: string) => {
    setOwnerExtras((prev) => ({
      ...prev,
      expenses: removeExpense(prev.expenses, id),
    }));
  };

  // Owner Operations Hub handlers (Pipeline, Milestones, Support, Launcher, Templates)
  const handleAddPipelineJob = (draft: Omit<PipelineJobItem, 'id'>) => {
    const res = addPipelineJob(ownerHub.pipelineJobs, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setOwnerHub((prev) => ({
      ...prev,
      pipelineJobs: res.value!,
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
    return { ok: true };
  };

  const handleMovePipelineStage = (id: string, stage: PipelineStage) => {
    setOwnerHub((prev) => ({
      ...prev,
      pipelineJobs: movePipelineJobStage(prev.pipelineJobs, id, stage),
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
  };

  const handleDeletePipelineJob = (id: string) => {
    setOwnerHub((prev) => ({
      ...prev,
      pipelineJobs: removePipelineJob(prev.pipelineJobs, id),
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
  };

  const handleAddMilestone = (
    draft: Omit<MilestonePaymentItem, 'id' | 'status' | 'paidAt'>
  ) => {
    const res = addMilestonePayment(ownerHub.milestones, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setOwnerHub((prev) => ({
      ...prev,
      milestones: res.value!,
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
    return { ok: true };
  };

  const handleToggleMilestonePaid = (id: string) => {
    setOwnerHub((prev) => ({
      ...prev,
      milestones: toggleMilestonePaid(prev.milestones, id),
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
  };

  const handleDeleteMilestone = (id: string) => {
    setOwnerHub((prev) => ({
      ...prev,
      milestones: removeMilestonePayment(prev.milestones, id),
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
  };

  const handleAddSupportTicket = (
    draft: Omit<SupportTicketItem, 'id' | 'status' | 'reportedDate'>
  ) => {
    const res = addSupportTicket(ownerHub.supportTickets, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setOwnerHub((prev) => ({
      ...prev,
      supportTickets: res.value!,
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
    return { ok: true };
  };

  const handleCycleSupportTicketStatus = (id: string) => {
    setOwnerHub((prev) => ({
      ...prev,
      supportTickets: cycleSupportTicketStatus(prev.supportTickets, id),
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
  };

  const handleDeleteSupportTicket = (id: string) => {
    setOwnerHub((prev) => ({
      ...prev,
      supportTickets: removeSupportTicket(prev.supportTickets, id),
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
  };

  const handleAddAppLink = (draft: Omit<AppLauncherItem, 'id'>) => {
    const res = addAppLauncherLink(ownerHub.appLinks, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setOwnerHub((prev) => ({
      ...prev,
      appLinks: res.value!,
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
    return { ok: true };
  };

  const handleDeleteAppLink = (id: string) => {
    setOwnerHub((prev) => ({
      ...prev,
      appLinks: removeAppLauncherLink(prev.appLinks, id),
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
  };

  const handleToggleTemplateStep = (templateId: string, stepId: string) => {
    setOwnerHub((prev) => ({
      ...prev,
      setupTemplates: toggleTemplateStep(prev.setupTemplates, templateId, stepId),
    }));
  };

  const handleResetTemplateSteps = (templateId: string) => {
    setOwnerHub((prev) => ({
      ...prev,
      setupTemplates: resetTemplateSteps(prev.setupTemplates, templateId),
    }));
  };

  const handleAddSetupTemplate = (draft: {
    title: string;
    category: string;
    stepsText: string;
  }) => {
    const res = addSetupTemplate(ownerHub.setupTemplates, draft);
    if (!res.ok || !res.value) return { ok: false, error: res.error };
    setOwnerHub((prev) => ({
      ...prev,
      setupTemplates: res.value!,
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
    return { ok: true };
  };

  const handleDeleteSetupTemplate = (id: string) => {
    setOwnerHub((prev) => ({
      ...prev,
      setupTemplates: removeSetupTemplate(prev.setupTemplates, id),
      unsavedChangesSinceBackup: prev.unsavedChangesSinceBackup + 1,
    }));
  };

  const handleOpenDemoDomain = (slug: DemoSystemSlug) => {
    setActiveDemoDomain(slug);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('demo', slug);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history API restrictions
    }
  };

  const handleOpenBudgetEstimator = () => {
    handleSelectCategory('software');
    window.setTimeout(() => {
      document.getElementById('quote-estimator')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 80);
  };

  const showDedicatedOwnerWorkspace = isOwnerMode && isOwnerNavId(resolvedNavId);
  const showPortfolioEditSurface = isOwnerMode && !showDedicatedOwnerWorkspace;

  const topBanners =
    !showDedicatedOwnerWorkspace &&
    siteConfig.announcementEnabled &&
    siteConfig.announcementText.trim().length > 0 &&
    !announcementDismissed ? (
      <div
        data-testid="site-announcement-bar"
        role="status"
        className="bg-[#0F244A] text-white border-b border-white/10 no-print"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-10 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Megaphone className="w-3.5 h-3.5 text-blue-300 shrink-0" aria-hidden="true" />
            <p className="truncate font-medium">{siteConfig.announcementText}</p>
          </div>
          <button
            type="button"
            aria-label="ปิดประกาศ"
            onClick={() => setAnnouncementDismissed(true)}
            className="p-1 text-blue-200 hover:text-white rounded transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    ) : null;

  return (
    <ToastProvider>
    <InlineEditProvider isOwnerMode={isOwnerMode}>
    <div className="min-h-screen min-w-0 overflow-x-clip flex flex-col bg-[#F4F7FB] text-slate-900">
      <OfflineIndicator />

      {portalRequest ? (
        <CustomerInstallmentPortal
          initialContractNo={portalRequest.contractNo}
          initialPortalToken={portalRequest.token}
          localContracts={motoWorkspace.contracts}
          localMotorcycles={motoWorkspace.motorcycles}
          motoApiUrl={motoWorkspace.motoApiUrl}
          profile={profile}
          paymentProfile={ownerExtras.paymentProfile}
          onBackToSite={handleExitCustomerPortal}
          onOpenReceipt={(contract, record) => setActiveMotoReceipt({ contract, record })}
          onCustomerSubmitSlip={handleCustomerSubmitSlip}
        />
      ) : (
        <>
          <WebAppShell
            activeNavId={resolvedNavId}
            activeNavItem={activeNavItem}
            storefrontItems={visibleNav.storefront}
            ownerItems={visibleNav.owner}
            isOwnerMode={isOwnerMode}
            staffAppUrl={staffAppUrl}
            phoneDisplay={profile.phoneDisplay}
            phoneHref={profile.phoneHref}
            lineId={profile.lineId}
            topBanners={topBanners}
            onSelectNav={handleSelectNav}
            onOpenRepairRequest={() => {
              setRepairPrefill(null);
              setRepairRequestOpen(true);
            }}
            onOpenTracking={() => handleOpenCustomerTracking('')}
            onOpenClientPortal={() => setClientPortalOpen(true)}
            onBackupJson={handleHeaderBackupJson}
            onLockOwnerMode={handleLockOwner}
            onFooterSecretTap={handleFooterSecretTap}
            onGoContact={handleGoContact}
          >
            {showDedicatedOwnerWorkspace && resolvedNavId === 'owner_client_portal' ? (
              <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-5 pb-28 lg:pb-10">
                <OwnerClientPortalPanel
                  tenantId={clientPortalTenantId}
                  siteCode={clientPortalSiteCode}
                  tickets={clientPortalTickets}
                  ticketTitle={clientPortalTicketTitle}
                  priority={clientPortalPriority}
                  signedBy={clientPortalSignedBy}
                  error={clientPortalError}
                  success={clientPortalSuccess}
                  onChangeTenantId={setClientPortalTenantId}
                  onChangeSiteCode={setClientPortalSiteCode}
                  onChangeTicketTitle={setClientPortalTicketTitle}
                  onChangePriority={setClientPortalPriority}
                  onChangeSignedBy={setClientPortalSignedBy}
                  onDismissSuccess={() => setClientPortalSuccess('')}
                  onCreateTicket={handleCreateClientTicket}
                  onSignOffTicket={handleSignOffClientTicket}
                />
              </div>
            ) : showDedicatedOwnerWorkspace ? (
              <OwnerSaasControlSection
                embeddedInAppShell
                onNavigateOwnerTab={(navId) => handleSelectNav(navId)}
                externalNavTarget={ownerNavTarget}
                profile={profile}
                customResumeFileName={state.customResumeFileName}
                apps={saasApps}
                extras={ownerExtras}
                hub={ownerHub}
                serviceCatalog={state.serviceCatalog}
                siteContent={siteContent}
                onUpdateSiteContent={handleUpdateSiteContent}
                backupReminder={backupReminder}
                onViewPortfolioEdit={() => {
                  handleSelectNav('home');
                }}
                onAddApp={handleAddSaasApp}
                onUpdateApp={handleUpdateSaasApp}
                onDeleteApp={handleDeleteSaasApp}
                onReplaceWorkspace={handleReplaceWorkspace}
                onMarkBackupCompleted={handleMarkBackupCompleted}
                onToggleChecklistStep={handleToggleChecklistStep}
                onOpenHandoverDoc={(app) => setHandoverDocAppId(app.id)}
                onConfirmPaymentLocal={handleConfirmSaasPayment}
                onToggleStatusLocal={handleToggleSaasStatus}
                onAddQuotation={handleAddQuotation}
                onUpdateQuotationStatus={handleUpdateQuotationStatus}
                onDeleteQuotation={handleDeleteQuotation}
                onOpenQuotationDoc={(id) => setQuotationDocId(id)}
                onCreateOrUpdateInvoice={handleCreateOrUpdateInvoice}
                onToggleBillingStatus={handleToggleBillingStatus}
                onDeleteBillingRecord={handleDeleteBillingRecord}
                onOpenInvoiceDoc={(id) => setInvoiceDocId(id)}
                onSetMaStatus={handleSetMaStatus}
                onAddFuturePlan={handleAddFuturePlan}
                onCycleFuturePlanStage={handleCycleFuturePlanStage}
                onDeleteFuturePlan={handleDeleteFuturePlan}
                onOpenAgreement={(draft) => setAgreementDoc(draft)}
                onSavePaymentProfile={handleSavePaymentProfile}
                onAddExpense={handleAddExpense}
                onDeleteExpense={handleDeleteExpense}
                onAddPipelineJob={handleAddPipelineJob}
                onMovePipelineStage={handleMovePipelineStage}
                onDeletePipelineJob={handleDeletePipelineJob}
                onAddMilestone={handleAddMilestone}
                onToggleMilestonePaid={handleToggleMilestonePaid}
                onDeleteMilestone={handleDeleteMilestone}
                onAddSupportTicket={handleAddSupportTicket}
                onCycleSupportTicketStatus={handleCycleSupportTicketStatus}
                onDeleteSupportTicket={handleDeleteSupportTicket}
                onAddAppLink={handleAddAppLink}
                onDeleteAppLink={handleDeleteAppLink}
                onToggleTemplateStep={handleToggleTemplateStep}
                onResetTemplateSteps={handleResetTemplateSteps}
                onAddSetupTemplate={handleAddSetupTemplate}
                onDeleteSetupTemplate={handleDeleteSetupTemplate}
                liveStatsEndpoint={state.liveStatsEndpoint}
                onSaveLiveStatsEndpoint={handleSaveLiveStatsEndpoint}
                onRenewMaAndOpenInvoice={handleRenewMaAndOpenInvoice}
                motorcycles={motoWorkspace.motorcycles}
                motoContracts={motoWorkspace.contracts}
                motoBookings={motoWorkspace.bookings}
                motoApiUrl={motoWorkspace.motoApiUrl}
                motoSheetName={motoWorkspace.motoSheetName}
                motoSheetUrl={motoWorkspace.motoSheetUrl}
                motoSecretKey={motoSecretKey}
                isSyncingMotoGas={isSyncingMotoGas}
                onAddMotorcycle={handleAddMotorcycle}
                onUpdateMotorcycle={handleUpdateMotorcycle}
                onImportMotorcycles={handleImportMotorcycles}
                onDeleteMotorcycle={handleDeleteMotorcycle}
                onApproveMotoBooking={handleApproveMotoBooking}
                onCancelMotoBooking={handleCancelMotoBooking}
                onAddMotoContract={handleAddMotoContract}
                onRecordMotoPaymentWithSlip={handleRecordMotoPaymentWithSlip}
                onApproveMotoPendingSlip={handleApproveMotoPendingSlip}
                onDeleteMotoContract={handleDeleteMotoContract}
                onOpenMotoInstallmentInvoice={(c) => setMotoInvoiceContractId(c.id)}
                onOpenMotoHirePurchaseContract={(c) => setMotoHireContractId(c.id)}
                onOpenMotoReceipt={(contract, record) => setActiveMotoReceipt({ contract, record })}
                onPreviewMotoCustomerPortal={handlePreviewMotoCustomerPortal}
                onSaveMotoApiConfig={handleSaveMotoApiConfig}
                onUpdateMotoSheetMeta={handleUpdateMotoSheetMeta}
                onRotateMotoSecretKey={handleRotateMotoSecretKey}
                onPushSyncMotoGas={handlePushSyncMotoGas}
                onPullSyncMotoGas={handlePullSyncMotoGas}
                surplusProducts={commerceHub.products}
                surplusOrders={commerceHub.orders}
                repairJobs={commerceHub.repairJobs}
                commerceApiUrl={commerceHub.commerceApiUrl}
                commerceSheetName={commerceHub.commerceSheetName}
                commerceSheetUrl={commerceHub.commerceSheetUrl}
                commerceSecretKey={commerceSecretKey}
                isSyncingCommerceGas={isSyncingCommerceGas}
                onAddSurplusProduct={handleAddSurplusProduct}
                onUpdateSurplusProduct={handleUpdateSurplusProduct}
                onImportGearProducts={handleImportGearProducts}
                onDeleteSurplusProduct={handleDeleteSurplusProduct}
                onConfirmSurplusOrder={handleConfirmSurplusOrder}
                onCancelSurplusOrderRestoreStock={handleCancelSurplusOrderRestoreStock}
                onSaveSurplusOrderTracking={handleSaveSurplusOrderTracking}
                onCreateChannelOrder={handleCreateChannelOrder}
                onAddRepairJob={handleAddRepairJob}
                onUpdateRepairJob={handleUpdateRepairJob}
                onDeleteRepairJob={handleDeleteRepairJob}
                onSaveCommerceApiConfig={handleSaveCommerceApiConfig}
                onUpdateCommerceSheetMeta={handleUpdateCommerceSheetMeta}
                onRotateCommerceSecretKey={handleRotateCommerceSecretKey}
                onPushSyncCommerceGas={handlePushSyncCommerceGas}
                onPullSyncCommerceGas={handlePullSyncCommerceGas}
                consignments={commerceHub.consignments}
                consignmentRates={commerceHub.consignmentRates}
                onUpdateConsignmentRates={handleUpdateConsignmentRates}
                onAddOwnerConsignment={handleAddOwnerConsignment}
                onApprovePublishConsignment={handleApprovePublishConsignment}
                onMarkConsignmentSold={handleMarkConsignmentSold}
                onMarkConsignmentPaidOut={handleMarkConsignmentPaidOut}
                onRejectConsignment={handleRejectConsignment}
                onDeleteConsignment={handleDeleteConsignment}
                subscriptions={subscriptions}
                onApproveSubscription={handleApproveCodeSubscription}
                onExtendSubscription={handleExtendCodeSubscription}
                onSwitchSubscriptionCycle={handleSwitchCodeSubscriptionCycle}
                onToggleSubscriptionSuspend={handleToggleCodeSubscriptionSuspend}
                onAddManualSubscription={handleAddManualCodeSubscription}
                onDeleteSubscription={handleDeleteCodeSubscription}
                appsRegistry={appsRegistry}
                onUpsertRegistryApp={handleUpsertRegistryApp}
                onDeleteRegistryApp={handleDeleteRegistryApp}
                onToggleRegistryAppVisibility={handleToggleRegistryAppVisibility}
                siteConfig={siteConfig}
                onUpdateSiteConfig={handleUpdateSiteConfig}
                onChangePassword={handleChangePassword}
                onUpdateProfile={handleUpdateProfileOverrides}
                onUploadResumePdf={handleUploadResumePdf}
                onClearResumePdf={handleClearResumePdf}
                onExportStandaloneHtml={handleExportStandaloneHtml}
                onLockOwnerMode={handleLockOwner}
                onResetSystemData={handleResetSystemData}
              />
            ) : (
              <>
                {showPortfolioEditSurface && (
                  <FloatingOwnerBar
                    onBackToWorkspace={() => {
                      handleSelectNav('owner_dashboard');
                    }}
                    onLockOwnerMode={handleLockOwner}
                  />
                )}

                {/* 1. หน้าหลัก (Hero + Owner Live Metrics Strip เมื่อเข้าโหมด Owner + ผลงานซ่อมล่าสุด) */}
                {resolvedNavId === 'home' && (
                  <>
                    {isOwnerMode && (
                      <section
                        data-testid="home-owner-live-strip"
                        className="max-w-6xl mx-auto px-4 sm:px-6 pt-4"
                        aria-label="สรุปสถิติจริงโหมด Owner"
                      >
                        <div className="rounded-2xl bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] p-4 text-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
                            <div>
                              <span className="text-blue-200 text-[11px] block">ยอดขายจริง</span>
                              <span className="font-mono font-extrabold tabular-nums">
                                ฿{(
                                  Number(
                                    commerceHub.orders
                                      .filter((o) => o.status === 'PACKING' || o.status === 'SHIPPED')
                                      .reduce((s, o) => s + (Number(o.totalThb) || 0), 0)
                                  ) || 0
                                ).toLocaleString('th-TH')}
                              </span>
                            </div>
                            <div className="h-7 w-px bg-white/15 hidden sm:block" />
                            <div>
                              <span className="text-blue-200 text-[11px] block">ออเดอร์รอตรวจ</span>
                              <span className="font-mono font-extrabold tabular-nums">
                                {(Number(pendingOrdersCount) || 0).toLocaleString('th-TH')} รายการ
                              </span>
                            </div>
                            <div className="h-7 w-px bg-white/15 hidden sm:block" />
                            <div>
                              <span className="text-blue-200 text-[11px] block">งานซ่อมค้าง</span>
                              <span className="font-mono font-extrabold tabular-nums">
                                {(Number(pendingRepairsCount) || 0).toLocaleString('th-TH')} ใบงาน
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSelectNav('owner_dashboard')}
                            className="inline-flex min-h-[38px] items-center justify-center rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 text-xs font-bold text-white shadow-xs transition cursor-pointer shrink-0"
                          >
                            เปิด Dashboard ภาพรวมธุรกิจ →
                          </button>
                        </div>
                      </section>
                    )}
                    <HeroSection
                      profile={profile}
                      lang={lang}
                      onExploreCatalog={() => handleSelectNav('store')}
                      onJumpToRepairPage={() => handleSelectNav('repair')}
                      onScrollToRoadmap={() => {
                        document
                          .getElementById('platform-roadmap')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      onOpenRepairRequest={() => {
                        setRepairPrefill(null);
                        setRepairRequestOpen(true);
                      }}
                      onOpenCustomerTracking={() => handleOpenCustomerTracking('')}
                    />

                    <RepairShowcaseSection
                      lang={lang}
                      isOwnerMode={isOwnerMode}
                      variant="home"
                      maxItems={3}
                      onViewAll={() => handleSelectNav('showcase')}
                      onRequestSimilarRepair={(prefill) => {
                        setRepairPrefill(prefill);
                        setRepairRequestOpen(true);
                      }}
                    />

                    <LandingOverviewSection
                      lang={lang}
                      availableProductsCount={availableSurplusCount}
                      activeAffiliateCount={activeAffiliateItemsCount}
                      onJumpToCatalog={() => handleSelectNav('store')}
                      onJumpToRepair={() => handleSelectNav('repair')}
                      onJumpToPricing={() => handleSelectNav('software')}
                      onJumpToRoadmap={() => {
                        document
                          .getElementById('platform-roadmap')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                    />
                  </>
                )}

                {/* 2. คลังอะไหล่ & ร้านแนะนำ */}
                {resolvedNavId === 'store' && (
                  <>
                    <div id="catalog-services" className="scroll-mt-20">
                      <SurplusStoreSection
                        products={commerceHub.products}
                        profile={profile}
                        paymentProfile={ownerExtras.paymentProfile}
                        affiliateItems={siteContent.affiliateItems}
                        lang={lang}
                        isOwnerMode={isOwnerMode}
                        isLoading={isSyncingCommerceGas}
                        surplusCommissionPct={commerceHub.consignmentRates.surplusCommissionPct}
                        onPlaceOrder={handlePlaceSurplusOrder}
                        onOpenCustomerTracking={handleOpenCustomerTracking}
                        onOpenConsignment={() => setConsignmentModalType('SURPLUS_ITEM')}
                        onUpdateAffiliateItemImage={(id, imageUrl) => {
                          const nextAffiliateItems = siteContentRef.current.affiliateItems.map((entry) =>
                            entry.id === id ? { ...entry, imageUrl } : entry
                          );
                          handleUpdateSiteContent({
                            ...siteContentRef.current,
                            affiliateItems: nextAffiliateItems,
                          });
                        }}
                      />
                    </div>

                    {initialCampaignRoute.hasCampaignParams && !campaignBannerDismissed && (
                      <div
                        role="region"
                        aria-label="แถบนำทางจากลิงก์แคมเปญ"
                        data-testid="campaign-landing-bar"
                        className="bg-slate-50 border-b border-slate-200"
                      >
                        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                          <p className="font-medium text-navy-900">
                            {initialCampaignRoute.headlineTh}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {initialCampaignRoute.autoOpenDemoSlug && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleOpenDemoDomain(initialCampaignRoute.autoOpenDemoSlug!)
                                }
                                className="px-3 py-1.5 font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap"
                              >
                                เปิดเดโมตรงเคสทันที
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                const matchedTier =
                                  SOLUTION_TIER_PACKAGES.find(
                                    (t) => t.id === (initialCampaignRoute.highlightedTierId ?? 'pro')
                                  ) ?? SOLUTION_TIER_PACKAGES[1];
                                setActiveLandingPrelimPkg(
                                  buildSolutionTierQuotationContext(matchedTier, 'MONTHLY')
                                );
                              }}
                              className="px-3 py-1.5 font-semibold text-navy-900 bg-white border border-slate-300 hover:border-navy-900 rounded-lg whitespace-nowrap"
                            >
                              ขอใบเสนอราคาตรงสายงาน
                            </button>
                            <button
                              type="button"
                              onClick={() => setCampaignBannerDismissed(true)}
                              className="px-2 py-1 text-slate-500 hover:text-navy-900"
                            >
                              ซ่อน
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* 3. ส่งซ่อมบอร์ด & แจ้งซ่อม */}
                {resolvedNavId === 'repair' && (
                  <>
                    <ElectronicsRepairSection
                      profile={profile}
                      lang={lang}
                      repairShopAddress={siteConfig.repairShopAddress}
                      requestModalOpen={false}
                      onRequestModalOpenChange={(open) => {
                        if (open) {
                          setRepairPrefill(null);
                          setRepairRequestOpen(true);
                        }
                      }}
                      onOpenCustomerTracking={handleOpenCustomerTracking}
                      onSubmitRepairRequest={handleSubmitCustomerRepairRequest}
                      content={siteContent}
                    />

                    <CertificationsSection
                      certifications={state.certifications}
                      isOwnerMode={showPortfolioEditSurface}
                      lang={lang}
                      customResumeFileName={state.customResumeFileName}
                      onAddCertification={handleAddCertification}
                      onUpdateCertification={handleUpdateCertification}
                      onDeleteCertification={handleDeleteCertification}
                      onUploadResumePdf={handleUploadResumePdf}
                      onClearResumePdf={handleClearResumePdf}
                      onExportStandaloneHtml={handleExportStandaloneHtml}
                      onOpenPinSettings={() => setPinModalMode('change')}
                      onLockOwnerMode={handleLockOwner}
                      onOpenLightbox={(src, caption) => setLightbox({ src, caption })}
                    />
                  </>
                )}

                {/* 4. ผลงานการซ่อมจริง (Opt-in PDPA Showcase) */}
                {resolvedNavId === 'showcase' && (
                  <RepairShowcaseSection
                    lang={lang}
                    isOwnerMode={isOwnerMode}
                    onRequestSimilarRepair={(prefill) => {
                      setRepairPrefill(prefill);
                      setRepairRequestOpen(true);
                    }}
                  />
                )}

                {/* 5. เช็กสถานะงานซ่อม / พัสดุ */}
                {resolvedNavId === 'tracking' && (
                  <CustomerTrackingPortal
                    initialPhone={trackingPortalPhone ?? ''}
                    orders={commerceHub.orders}
                    repairJobs={commerceHub.repairJobs}
                    motoBookings={motoWorkspace.bookings}
                    subscriptions={subscriptions}
                    commerceApiUrl={commerceHub.commerceApiUrl}
                    repairShopAddress={siteConfig.repairShopAddress}
                    profile={profile}
                    paymentProfile={ownerExtras.paymentProfile}
                    onBackToSite={handleExitCustomerTracking}
                    onSubmitRepairSlip={handleSubmitRepairSlip}
                    onSubmitRepairInbound={handleSubmitRepairInbound}
                    onCancelRepairJob={handleCancelRepairByCustomer}
                  />
                )}

                {/* 6. ระบบ & แอปพร้อมใช้ */}
                {resolvedNavId === 'software' && (
                  <>
                    <UnifiedPricingAppsHub
                      profile={profile}
                      paymentProfile={ownerExtras.paymentProfile}
                      lang={lang}
                      staffAppUrl={staffAppUrl}
                      isOwnerMode={showPortfolioEditSurface || isOwnerMode}
                      sectionId="unified-pricing-hub"
                      highlightedTierId={highlightedTierId}
                      onOpenDemoDomain={handleOpenDemoDomain}
                      onSubmitSubscription={handleSubmitCodeSubscription}
                      onSaveLeadQuotation={handleSaveLeadQuotation}
                      onOpenCustomerTracking={handleOpenCustomerTracking}
                      onOpenResume={() => setResumeOpen(true)}
                    />

                    <ExperienceAndContactSection
                      profile={profile}
                      isOwnerMode={showPortfolioEditSurface}
                      lang={lang}
                      hideFooter
                      onOpenResume={() => setResumeOpen(true)}
                      onOpenOwnerModal={() => setPinModalMode('unlock')}
                      onLockOwnerMode={handleLockOwner}
                    />
                  </>
                )}

                {/* โชว์รูมรถคัดสภาพ (แสดงเฉพาะเมื่อเปิดใช้งาน) */}
                {resolvedNavId === 'showroom' && (
                  <MotorcycleShowroomSection
                    motorcycles={motoWorkspace.motorcycles}
                    profile={profile}
                    paymentProfile={ownerExtras.paymentProfile}
                    lang={lang}
                    isSyncingRemote={isSyncingMotoGas}
                    hasRemoteBackend={Boolean(motoWorkspace.motoApiUrl)}
                    motoCommissionPct={commerceHub.consignmentRates.motoCommissionPct}
                    onRefreshRemote={() => void fetchPublicMotorcycles()}
                    onOpenCustomerPortal={handleOpenCustomerPortal}
                    onOpenConsignment={() => setConsignmentModalType('MOTORCYCLE')}
                    onSubmitBooking={handleSubmitMotoBooking}
                    vehicleAffiliatePartners={siteContent.vehicleAffiliatePartners}
                    vehicleStorefrontUrl={siteContent.vehicleStorefrontUrl}
                  />
                )}
              </>
            )}
          </WebAppShell>

          {/* General Inquiry Floating LINE Chat Button (Public Views Only, clears Mobile Bottom Nav) */}
          {!showDedicatedOwnerWorkspace && (
            <a
              href={`https://line.me/ti/p/~${encodeURIComponent(profile.lineId)}`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="floating-line-inquiry-btn"
              aria-label={lang === 'en' ? 'Contact via LINE' : 'ติดต่อสอบถามผ่าน LINE'}
              className="fixed right-4 bottom-[84px] lg:bottom-6 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-lg ring-2 ring-white/80 transition-colors no-print"
            >
              <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">
                {lang === 'en' ? 'Chat on LINE' : 'สอบถามผ่าน LINE'}
              </span>
              <span className="sm:hidden">LINE</span>
            </a>
          )}

          {!showDedicatedOwnerWorkspace && <MobileInstallBanner lang={lang} />}

          {!isOwnerMode && Boolean(clientPortalTenantId) && Boolean(clientPortalSiteCode) && (
            <button
              type="button"
              data-testid="client-portal-tab"
              onClick={() => setClientPortalOpen(true)}
              className="fixed left-0 top-1/2 -translate-y-1/2 -rotate-90 origin-left z-40 inline-flex items-center gap-2 px-4 py-2 rounded-b-lg bg-[#0F244A] hover:bg-[#173A7A] text-white text-xs font-semibold shadow-lg no-print"
              aria-label="เปิดพอร์ทัลลูกค้าองค์กร"
            >
              <Building2 className="w-4 h-4" aria-hidden="true" />
              Client Portal
            </button>
          )}
        </>
      )}

      {pinModalMode && (
        <OwnerPinModal
          mode={pinModalMode}
          onClose={() => setPinModalMode(null)}
          onUnlock={handleUnlockOwner}
          onChangePassword={handleChangePassword}
        />
      )}

      {resumeOpen && (
        <ResumePreviewModal
          profile={profile}
          certifications={state.certifications}
          caseStudies={state.caseStudies}
          lang={lang}
          onClose={() => setResumeOpen(false)}
        />
      )}

      {pmSampleOpen && (
        <PmChecklistSampleModal
          profile={profile}
          onClose={() => setPmSampleOpen(false)}
        />
      )}

      {appDemoOpen && (
        <FacilityAppDemoModal
          lang={lang}
          onClose={() => setAppDemoOpen(false)}
        />
      )}

      {activeDemoDomain && (
        <SystemDemoPlaygroundModal
          activeSlug={activeDemoDomain}
          lang={lang}
          promptPayId={ownerExtras.paymentProfile.promptPayId}
          onChangeSlug={(slug) => {
            setActiveDemoDomain(slug);
            try {
              const url = new URL(window.location.href);
              url.searchParams.set('demo', slug);
              window.history.replaceState({}, '', url.toString());
            } catch {
              // Ignore history API restrictions
            }
          }}
          onClose={() => {
            setActiveDemoDomain(null);
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('demo');
              window.history.replaceState({}, '', url.toString());
            } catch {
              // Ignore history API restrictions
            }
          }}
          onSelectCategory={handleSelectCategory}
          onOpenRealCustomerPortal={() => handleOpenCustomerTracking('')}
        />
      )}

      {handoverDocProject && (
        <HandoverDocumentModal
          profile={profile}
          project={handoverDocProject}
          warrantyEndDate={
            computeWarrantyStatus(
              handoverDocProject.handoverDate,
              handoverDocProject.warrantyDays
            ).warrantyEndDate
          }
          checklistSteps={HANDOVER_CHECKLIST_STEPS}
          onClose={() => setHandoverDocAppId(null)}
        />
      )}

      {activeQuotationDoc && (
        <QuotationDocumentModal
          profile={profile}
          quotation={activeQuotationDoc}
          paymentProfile={ownerExtras.paymentProfile}
          onClose={() => setQuotationDocId(null)}
        />
      )}

      {activeInvoiceDoc && (
        <InvoiceDocumentModal
          profile={profile}
          record={activeInvoiceDoc}
          paymentProfile={ownerExtras.paymentProfile}
          onClose={() => setInvoiceDocId(null)}
        />
      )}

      {isOwnerMode && agreementDoc && (
        <ServiceAgreementModal
          profile={profile}
          agreement={agreementDoc}
          paymentProfile={ownerExtras.paymentProfile}
          onClose={() => setAgreementDoc(null)}
        />
      )}

      {activeMotoInvoiceContract && (
        <InstallmentInvoiceModal
          profile={profile}
          contract={activeMotoInvoiceContract}
          paymentProfile={ownerExtras.paymentProfile}
          onClose={() => setMotoInvoiceContractId(null)}
        />
      )}

      {activeMotoHireContract && (
        <HirePurchaseContractModal
          profile={profile}
          contract={activeMotoHireContract}
          onClose={() => setMotoHireContractId(null)}
        />
      )}

      {activeMotoReceipt && (
        <InstallmentReceiptModal
          profile={profile}
          contract={activeMotoReceipt.contract}
          record={activeMotoReceipt.record}
          onClose={() => setActiveMotoReceipt(null)}
        />
      )}

      {consignmentModalType && (
        <ConsignmentSubmitModal
          initialType={consignmentModalType}
          rates={commerceHub.consignmentRates}
          profile={profile}
          lang={lang}
          onSubmitConsignment={handleSubmitConsignment}
          onClose={() => setConsignmentModalType(null)}
        />
      )}

      {activeLandingPrelimPkg && (
        <PreliminaryQuotationModal
          pkg={activeLandingPrelimPkg}
          profile={profile}
          campaignAttribution={campaignAttribution}
          onSaveLeadQuotation={handleSaveLeadQuotation}
          onClose={() => setActiveLandingPrelimPkg(null)}
        />
      )}

      {clientPortalOpen && (
        <div
          className="fixed inset-0 z-[70] bg-[#09152B]/65 backdrop-blur-xs p-0 sm:p-6 flex items-end sm:items-center justify-center no-print"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setClientPortalOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="client-portal-title"
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto scrollbar-thin rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl border border-slate-200/80"
          >
            <div className="sticky top-0 z-10 bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <h2 id="client-portal-title" className="text-lg font-bold">
                  พอร์ทัลลูกค้าองค์กร (Client Portal)
                </h2>
                <p className="text-xs text-blue-200">
                  กรองข้อมูลตาม tenantId + siteCode
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClientPortalOpen(false)}
                className="p-2 rounded-xl hover:bg-white/15 transition-colors cursor-pointer"
                aria-label="ปิดพอร์ทัลลูกค้าองค์กร"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="text-sm font-medium text-slate-700">
                  tenantId
                  <input
                    value={clientPortalTenantId}
                    onChange={(event) => setClientPortalTenantId(event.target.value)}
                    className="mt-1 h-11 w-full rounded-xl bg-slate-50/80 border border-slate-200 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    placeholder="เช่น tenant-001"
                  />
                </label>
                <label className="text-sm font-medium text-slate-700">
                  siteCode
                  <input
                    value={clientPortalSiteCode}
                    onChange={(event) => setClientPortalSiteCode(event.target.value)}
                    className="mt-1 h-11 w-full rounded-xl bg-slate-50/80 border border-slate-200 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    placeholder="เช่น SITE-A"
                  />
                </label>
              </div>

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  handleCreateClientTicket();
                }}
                className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
              >
                <h3 className="font-bold text-[#0F244A] flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-blue-600" aria-hidden="true" />
                  ส่งแจ้งซ่อม (Ticket)
                </h3>
                <div className="grid sm:grid-cols-[1fr_140px] gap-3">
                  <input
                    value={clientPortalTicketTitle}
                    onChange={(event) => setClientPortalTicketTitle(event.target.value)}
                    className="h-11 rounded-xl bg-white border border-slate-200 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    placeholder="รายละเอียดอุปกรณ์หรือปัญหา"
                  />
                  <select
                    value={clientPortalPriority}
                    onChange={(event) =>
                      setClientPortalPriority(event.target.value as ClientTicket['priority'])
                    }
                    className="h-11 rounded-xl bg-white border border-slate-200 px-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    <option value="NORMAL">ปกติ</option>
                    <option value="URGENT">เร่งด่วน</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm transition-colors cursor-pointer"
                >
                  ส่ง Ticket
                </button>
              </form>

              {(clientPortalError || clientPortalSuccess) && (
                <p
                  role="status"
                  className={`text-sm font-medium ${
                    clientPortalError ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {clientPortalError || clientPortalSuccess}
                </p>
              )}

              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <h3 className="font-bold text-[#0F244A]">Ticket ของไซต์</h3>
                  <label className="text-sm font-medium text-slate-700">
                    ผู้เซ็นรับมอบงาน
                    <input
                      value={clientPortalSignedBy}
                      onChange={(event) => setClientPortalSignedBy(event.target.value)}
                      className="mt-1 h-11 w-full sm:w-64 rounded-xl bg-slate-50/80 border border-slate-200 px-3.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      placeholder="ชื่อผู้รับมอบ"
                    />
                  </label>
                </div>

                {clientPortalTenantId.trim() && clientPortalSiteCode.trim() ? (
                  clientPortalTickets.length > 0 ? (
                    <div className="space-y-2.5">
                      {clientPortalTickets.map((ticket) => (
                        <article
                          key={ticket.id}
                          className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-[#0F244A]">{ticket.id}</span>
                              <span
                                className={`text-xs px-2.5 py-0.5 rounded-full font-medium ${
                                  ticket.priority === 'URGENT'
                                    ? 'bg-red-50 text-red-700 border border-red-200'
                                    : 'bg-blue-50 text-blue-700 border border-blue-200'
                                }`}
                              >
                                {ticket.priority === 'URGENT' ? 'เร่งด่วน' : 'ปกติ'}
                              </span>
                            </div>
                            <p className="text-sm text-slate-700 mt-1">{ticket.title}</p>
                            <p className="text-xs text-slate-500 mt-1">
                              {ticket.status}
                              {ticket.signedBy
                                ? ` · เซ็นโดย ${ticket.signedBy}`
                                : ''}
                            </p>
                          </div>
                          {ticket.status !== 'SIGNED_OFF' && (
                            <button
                              type="button"
                              onClick={() => handleSignOffClientTicket(ticket.id)}
                              className="inline-flex h-11 items-center justify-center gap-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors cursor-pointer"
                            >
                              <PenLine className="w-4 h-4" aria-hidden="true" />
                              เซ็นรับมอบงาน
                            </button>
                          )}
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">ยังไม่มี Ticket ของไซต์นี้</p>
                  )
                ) : (
                  <p className="text-sm text-slate-500">
                    กรุณากรอก tenantId และ siteCode เพื่อดู Ticket
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {repairRequestOpen && (
        <MailInRepairModal
          lang={lang}
          repairShopAddress={siteConfig.repairShopAddress}
          initialDeviceName={repairPrefill?.deviceName}
          initialFaultDescription={repairPrefill?.faultDescription}
          onClose={() => {
            setRepairRequestOpen(false);
            setRepairPrefill(null);
          }}
          onSubmitRepairRequest={handleSubmitCustomerRepairRequest}
          onOpenCustomerTracking={(phone) => {
            setRepairRequestOpen(false);
            handleOpenCustomerTracking(phone || '');
          }}
        />
      )}

      {lightbox && (
        <ImageLightbox
          src={lightbox.src}
          caption={lightbox.caption}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
    </InlineEditProvider>
    </ToastProvider>
  );
}

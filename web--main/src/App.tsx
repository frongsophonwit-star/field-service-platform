import { useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_PROFILE } from './data/portfolioData';
import { HEADER_I18N, PortfolioLang } from './data/portfolioI18n';
import {
  buildProfileWithResume,
  changeOwnerPassword,
  DEFAULT_SITE_CONFIG,
  parseStoredState,
  resolveStaffAppUrl,
  SiteConfig,
  STORAGE_KEY,
  StoredPortfolioState,
  verifyOwnerPin,
} from './utils/portfolioLogic';
import {
  OWNER_EXTRAS_STORAGE_KEY,
  OwnerWorkspaceExtras,
  parseStoredOwnerExtras,
  PaymentProfile,
  updatePaymentProfile,
} from './utils/ownerWorkspaceLogic';
import {
  addRepairJob,
  addSurplusProduct,
  callCommerceOwnerApi,
  cancelRepairByCustomerLocal,
  cancelSurplusOrderAndRestoreStock,
  ChannelOrderDraft,
  COMMERCE_HUB_STORAGE_KEY,
  confirmSurplusOrderPayment,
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
  submitRepairSlipRemote,
  submitRepairToStaffMainBridge,
  submitSurplusOrderRemote,
  SurplusOrder,
  SurplusOrderDraft,
  SurplusProduct,
  SurplusProductDraft,
  updateRepairJob,
  updateSurplusOrderTracking,
  updateSurplusProduct,
} from './utils/commerceHubLogic';
import type { GearProductItem } from './types/commerceHub';
import {
  loadSiteContent,
  saveSiteContent,
  SiteContent,
} from './utils/siteContent';
import {
  buildStaffTicketDeepLink,
  sendLineAlertBestEffort,
} from './utils/lineAlertClient';
import { loadRepairShowcaseWithSwr } from './utils/repairShowcaseBridge';
import {
  safeJsonParse,
  safeStorageGet,
  safeStorageGetString,
  safeStorageSet,
} from './utils/safeStorage';
import {
  getWebNavItemById,
  isOwnerNavId,
  parseInitialWebNavFromLocation,
  resolveVisibleWebNavItems,
  type WebNavId,
} from './config/webNavigation';
import { InlineEditProvider } from './contexts/InlineEditContext';
import { ToastProvider, emitAppToast } from './contexts/ToastContext';
import { WebAppShell } from './components/WebAppShell';
import { HeroSection } from './components/HeroSection';
import { SurplusStoreSection } from './components/SurplusStoreSection';
import { ElectronicsRepairSection } from './components/ElectronicsRepairSection';
import {
  RepairShowcaseSection,
  type SimilarRepairPrefill,
} from './components/RepairShowcaseSection';
import { CustomerTrackingPortal } from './components/CustomerTrackingPortal';
import { MailInRepairModal } from './components/MailInRepairModal';
import { OwnerPinModal } from './components/Modals';
import { FloatingOwnerBar } from './components/FloatingOwnerBar';
import { MobileInstallBanner, OfflineIndicator } from './components/PWAControls';
import {
  OwnerBusinessDashboard,
  type CompanyLedgerEntry,
  type LedgerEntryType,
} from './components/OwnerBusinessDashboard';
import {
  OwnerRepairsTab,
  OwnerSurplusTab,
} from './components/OwnerSurplusAndRepairsTab';
import { AffiliateManagerTab } from './components/OwnerWorkspaceTabs';
import {
  OwnerTeamAndSettingsTab,
  type CompanyTeamMember,
  type GasConnectionConfig,
} from './components/OwnerTeamAndSettingsTab';

const TECH_FLOW_BRAND_NAME = 'TechFlow';
HEADER_I18N.th.brandName = TECH_FLOW_BRAND_NAME;
HEADER_I18N.en.brandName = TECH_FLOW_BRAND_NAME;

const COMPANY_LEDGER_STORAGE_KEY = 'techflow_company_ledger_v1';
const COMPANY_TEAM_STORAGE_KEY = 'techflow_company_team_v1';
const GAS_CONFIG_STORAGE_KEY = 'techflow_gas_config_v1';
const LAST_BACKUP_STORAGE_KEY = 'techflow_last_backup_at_v1';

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

export default function App() {
  const [lang] = useState<PortfolioLang>('th');
  const [state, setState] = useState<StoredPortfolioState>(() =>
    parseStoredState(safeStorageGetString(STORAGE_KEY, '') || null)
  );
  const [ownerExtras, setOwnerExtras] = useState<OwnerWorkspaceExtras>(() => {
    const raw = safeStorageGetString(OWNER_EXTRAS_STORAGE_KEY, '');
    return raw ? parseStoredOwnerExtras(raw) : createEmptyLiveOwnerExtras();
  });
  const [commerceHub, setCommerceHub] = useState<StoredCommerceHubState>(() => {
    const raw = safeStorageGetString(COMMERCE_HUB_STORAGE_KEY, '');
    return raw ? parseStoredCommerceHubState(raw) : createEmptyLiveCommerceHubState();
  });
  const [siteContent, setSiteContent] = useState<SiteContent>(loadSiteContent);
  const [ledgerEntries, setLedgerEntries] = useState<CompanyLedgerEntry[]>(() =>
    safeStorageGet<CompanyLedgerEntry[]>(COMPANY_LEDGER_STORAGE_KEY, [])
  );
  const [teamMembers, setTeamMembers] = useState<CompanyTeamMember[]>(() =>
    safeStorageGet<CompanyTeamMember[]>(COMPANY_TEAM_STORAGE_KEY, [])
  );
  const [gasConfig, setGasConfig] = useState<GasConnectionConfig>(() =>
    safeStorageGet<GasConnectionConfig>(GAS_CONFIG_STORAGE_KEY, {
      activeEnv: 'PROD',
      prodUrl: '',
      devUrl: '',
    })
  );
  const [lastBackupAt, setLastBackupAt] = useState<string>(() =>
    safeStorageGetString(LAST_BACKUP_STORAGE_KEY, '')
  );

  // Session-only secret key (never saved to localStorage)
  const [commerceSecretKey, setCommerceSecretKey] = useState('');
  const [isSyncingGas, setIsSyncingGas] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [isOwnerMode, setIsOwnerMode] = useState(false);
  const [pinModalMode, setPinModalMode] = useState<'unlock' | 'change' | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('owner') === '1' ? 'unlock' : null;
  });

  const [activeNavId, setActiveNavId] = useState<WebNavId>(() =>
    parseInitialWebNavFromLocation(window.location.search, window.location.hash)
  );
  const [commerceSubTab, setCommerceSubTab] = useState<'orders_stock' | 'affiliate'>(
    'orders_stock'
  );
  const [trackingPhonePrefill, setTrackingPhonePrefill] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('track') || '').trim();
  });

  const [repairModalOpen, setRepairModalOpen] = useState(false);
  const [repairPrefill, setRepairPrefill] = useState<SimilarRepairPrefill | null>(null);
  const [remoteShowcaseCount, setRemoteShowcaseCount] = useState(0);

  const repairSubmittingRef = useRef(false);
  const footerTapTimestampsRef = useRef<number[]>([]);

  const activeGasUrl =
    gasConfig.activeEnv === 'PROD'
      ? gasConfig.prodUrl.trim() || commerceHub.commerceApiUrl?.trim() || ''
      : gasConfig.devUrl.trim() || commerceHub.commerceApiUrl?.trim() || '';

  // Persist states cleanly
  useEffect(() => {
    safeStorageSet(STORAGE_KEY, state);
  }, [state]);

  useEffect(() => {
    safeStorageSet(OWNER_EXTRAS_STORAGE_KEY, ownerExtras);
  }, [ownerExtras]);

  useEffect(() => {
    safeStorageSet(COMMERCE_HUB_STORAGE_KEY, commerceHub);
  }, [commerceHub]);

  useEffect(() => {
    saveSiteContent(siteContent);
  }, [siteContent]);

  useEffect(() => {
    safeStorageSet(COMPANY_LEDGER_STORAGE_KEY, ledgerEntries);
  }, [ledgerEntries]);

  useEffect(() => {
    safeStorageSet(COMPANY_TEAM_STORAGE_KEY, teamMembers);
  }, [teamMembers]);

  useEffect(() => {
    safeStorageSet(GAS_CONFIG_STORAGE_KEY, gasConfig);
  }, [gasConfig]);

  // Load remote opt-in repair showcase count (SWR)
  useEffect(() => {
    let active = true;
    void loadRepairShowcaseWithSwr({
      gasUrl: activeGasUrl || undefined,
      onRevalidated: (freshItems) => {
        if (active) setRemoteShowcaseCount(freshItems.length);
      },
    })
      .then((res) => {
        if (active) setRemoteShowcaseCount(res.items.length);
      })
      .catch(() => {
        if (active) setRemoteShowcaseCount(0);
      });
    return () => {
      active = false;
    };
  }, [activeGasUrl]);

  // Keyboard shortcut Ctrl+Shift+E to toggle Owner PIN modal / lock
  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        if (isOwnerMode) {
          setIsOwnerMode(false);
          setActiveNavId((prev) => (isOwnerNavId(prev) ? 'home' : prev));
        } else {
          setPinModalMode('unlock');
        }
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [isOwnerMode]);

  const localOptInShowcaseJobs = useMemo(
    () => commerceHub.repairJobs.filter((j) => Boolean(j.allowPublicShowcase)),
    [commerceHub.repairJobs]
  );

  const totalShowcaseCount = remoteShowcaseCount + localOptInShowcaseJobs.length;

  const pendingOrdersCount = useMemo(
    () => commerceHub.orders.filter((o) => o.status === 'PENDING_SLIP').length,
    [commerceHub.orders]
  );

  const pendingRepairsCount = useMemo(
    () =>
      commerceHub.repairJobs.filter(
        (j) =>
          j.status === 'WAITING_PARCEL' ||
          j.status === 'RECEIVED_REPAIRING' ||
          j.status === 'REPAIRED_UNPAID'
      ).length,
    [commerceHub.repairJobs]
  );

  const visibleNav = useMemo(
    () =>
      resolveVisibleWebNavItems({
        isOwnerMode,
        showcaseCount: totalShowcaseCount,
        pendingRepairsCount,
        pendingOrdersCount,
      }),
    [isOwnerMode, totalShowcaseCount, pendingRepairsCount, pendingOrdersCount]
  );

  // If user is on showcase when count drops to 0, or on owner route when locked, bounce to home
  useEffect(() => {
    if (!isOwnerMode && isOwnerNavId(activeNavId)) {
      setActiveNavId('home');
    } else if (activeNavId === 'showcase' && totalShowcaseCount <= 0 && !isOwnerMode) {
      setActiveNavId('home');
    }
  }, [isOwnerMode, activeNavId, totalShowcaseCount]);

  const activeNavItem = getWebNavItemById(activeNavId);

  const baseProfile = buildProfileWithResume(INITIAL_PROFILE, state);
  const resolvedPhoneDisplay =
    state.profileOverrides?.phoneDisplay?.trim() || baseProfile.phoneDisplay;
  const resolvedPhoneDigits = resolvedPhoneDisplay.replace(/\D/g, '');
  const profile = {
    ...baseProfile,
    phoneDisplay: resolvedPhoneDisplay,
    phoneHref:
      resolvedPhoneDigits.length >= 9
        ? `tel:${resolvedPhoneDigits}`
        : baseProfile.phoneHref,
  };
  const siteConfig: SiteConfig = {
    ...(state.siteConfig ?? DEFAULT_SITE_CONFIG),
  };
  const staffAppUrl = resolveStaffAppUrl(siteConfig.staffAppUrl);
  const repairShopAddress =
    siteContent.repairShopAddress?.trim() ||
    'TechFlow Service Center · 129/1 ซอยสาธุประดิษฐ์ แขวงช่องนนทรี เขตยานนาวา กรุงเทพฯ 10120 · โทร. 080-384-8064';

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

  const handleUnlockOwner = async (pinInput: string): Promise<boolean> => {
    const ok = await verifyOwnerPin(
      pinInput,
      state.ownerPin,
      activeGasUrl || undefined
    );
    if (ok) {
      setIsOwnerMode(true);
      setPinModalMode(null);
      setActiveNavId('owner_overview');
      emitAppToast('ปลดล็อกระบบจัดการบริษัท (TechFlow OS) สำเร็จ', 'success');
    }
    return ok;
  };

  const handleChangeOwnerPin = async (
    currentPin: string,
    newPin: string,
    confirmPin: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await changeOwnerPassword(
      state.ownerPin,
      currentPin,
      newPin,
      confirmPin
    );
    if (!res.ok || !res.value) {
      return { ok: false, error: res.error || 'ไม่สามารถเปลี่ยนรหัส PIN ได้' };
    }
    setState((prev) => ({ ...prev, ownerPin: res.value! }));
    setPinModalMode(null);
    emitAppToast('เปลี่ยนรหัส PIN 6 หลักเรียบร้อยแล้ว', 'success');
    return { ok: true };
  };

  const handleLockOwnerMode = () => {
    setIsOwnerMode(false);
    setActiveNavId((prev) => (isOwnerNavId(prev) ? 'home' : prev));
    emitAppToast('ออกจากโหมด Owner แล้ว', 'info');
  };

  // ==================== Storefront Actions ====================

  const handlePlaceSurplusOrder = async (
    draft: SurplusOrderDraft
  ): Promise<{ ok: boolean; error?: string; createdOrder?: SurplusOrder }> => {
    const localRes = createSurplusOrderWithStockLock(
      commerceHub.products,
      commerceHub.orders,
      draft
    );
    if (!localRes.ok || !localRes.value) {
      return { ok: false, error: localRes.error || 'สั่งซื้อไม่สำเร็จ' };
    }
    const { createdOrder, products: nextProducts, orders: nextOrders } = localRes.value;
    setCommerceHub((prev) => ({
      ...prev,
      products: nextProducts,
      orders: nextOrders,
    }));

    if (activeGasUrl && (typeof navigator === 'undefined' || navigator.onLine)) {
      void submitSurplusOrderRemote(activeGasUrl, draft);
    }

    void sendLineAlertBestEffort({
      eventId: `order-${createdOrder.id}`,
      eventType: 'NEW_ORDER',
      code: createdOrder.orderNo,
      title: `ออเดอร์ใหม่ ${createdOrder.orderNo} — ${createdOrder.productTitle}`,
      detail: `ลูกค้า: ${createdOrder.customerName} (${createdOrder.customerPhone})`,
      phone: createdOrder.customerPhone,
      amount: createdOrder.totalThb,
    });

    emitAppToast(`บันทึกออเดอร์ ${createdOrder.orderNo} เรียบร้อยแล้ว`, 'success');
    return { ok: true, createdOrder };
  };

  const handleSubmitRepairRequest = async (
    draft: CustomerRepairRequestDraft
  ): Promise<{ ok: boolean; createdJob?: RepairJob; error?: string }> => {
    if (repairSubmittingRef.current) {
      return { ok: false, error: 'กำลังส่งคำขออยู่ กรุณารอสักครู่' };
    }
    repairSubmittingRef.current = true;
    try {
      const localRes = createCustomerRepairRequest(commerceHub.repairJobs, draft);
      if (!localRes.ok || !localRes.value || !localRes.created) {
        return { ok: false, error: localRes.error || 'ข้อมูลแจ้งซ่อมไม่ครบถ้วน' };
      }
      const createdJob = localRes.created;
      const nextJobs = localRes.value;
      setCommerceHub((prev) => ({
        ...prev,
        repairJobs: nextJobs,
      }));

      const isOnlineNow = typeof navigator !== 'undefined' ? navigator.onLine : true;
      if (isOnlineNow) {
        if (activeGasUrl) {
          void submitRepairRequestRemote(activeGasUrl, createdJob);
        }
        void submitRepairToStaffMainBridge(createdJob);
        void sendLineAlertBestEffort({
          eventId: `repair-${createdJob.id}`,
          eventType: 'NEW_REPAIR',
          code: createdJob.jobNo,
          title: `แจ้งซ่อมใหม่ ${createdJob.jobNo} — ${createdJob.deviceName}`,
          detail: `${createdJob.faultDescription} · ลูกค้า: ${createdJob.customerName}`,
          phone: createdJob.customerPhone,
          deepLinkUrl: buildStaffTicketDeepLink(createdJob.jobNo),
        });
      }

      emitAppToast(`ออกรหัสใบงาน ${createdJob.jobNo} และส่งแจ้งเตือนแล้ว`, 'success');
      return { ok: true, createdJob };
    } finally {
      repairSubmittingRef.current = false;
    }
  };

  const handleCustomerSubmitRepairSlip = async (
    jobId: string,
    phone: string,
    payload: { slipDataUrl: string; slipFileName?: string }
  ): Promise<{ ok: boolean; error?: string }> => {
    const localRes = submitRepairPaymentSlipLocal(commerceHub.repairJobs, jobId, payload);
    if (!localRes.ok || !localRes.value) {
      return { ok: false, error: localRes.error || 'แนบสลิปไม่สำเร็จ' };
    }
    setCommerceHub((prev) => ({ ...prev, repairJobs: localRes.value! }));
    if (activeGasUrl && (typeof navigator === 'undefined' || navigator.onLine)) {
      void submitRepairSlipRemote(activeGasUrl, {
        jobId,
        phone,
        slipDataUrl: payload.slipDataUrl,
        slipFileName: payload.slipFileName,
      });
    }
    emitAppToast('ส่งสลิปค่าซ่อมเรียบร้อยแล้ว รอช่างตรวจสอบ', 'success');
    return { ok: true };
  };

  const handleCustomerSubmitRepairInbound = async (
    jobId: string,
    phone: string,
    payload: { inboundTrackingNo: string; inboundCarrierName?: string }
  ): Promise<{ ok: boolean; error?: string }> => {
    const localRes = submitRepairInboundTrackingLocal(
      commerceHub.repairJobs,
      jobId,
      phone,
      {
        inboundTrackingNo: payload.inboundTrackingNo,
        inboundCarrierName: payload.inboundCarrierName,
      }
    );
    if (!localRes.ok || !localRes.value) {
      return { ok: false, error: localRes.error || 'บันทึกเลขพัสดุไม่สำเร็จ' };
    }
    setCommerceHub((prev) => ({ ...prev, repairJobs: localRes.value! }));
    if (activeGasUrl && (typeof navigator === 'undefined' || navigator.onLine)) {
      void submitRepairInboundRemote(activeGasUrl, {
        action: 'submitRepairInbound',
        jobId,
        phone,
        inboundTrackingNo: payload.inboundTrackingNo,
        inboundCarrierName: payload.inboundCarrierName,
      });
    }
    emitAppToast('บันทึกเลขพัสดุขาเข้าเรียบร้อยแล้ว', 'success');
    return { ok: true };
  };

  const handleCustomerCancelRepair = async (
    jobId: string,
    phone: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const localRes = cancelRepairByCustomerLocal(commerceHub.repairJobs, jobId, phone);
    if (!localRes.ok || !localRes.value) {
      return { ok: false, error: localRes.error || 'ยกเลิกใบงานไม่สำเร็จ' };
    }
    setCommerceHub((prev) => ({ ...prev, repairJobs: localRes.value! }));
    if (activeGasUrl && (typeof navigator === 'undefined' || navigator.onLine)) {
      void submitRepairInboundRemote(activeGasUrl, {
        action: 'cancelRepairByCustomer',
        jobId,
        phone,
      });
    }
    emitAppToast('ยกเลิกใบงานซ่อมเรียบร้อยแล้ว', 'info');
    return { ok: true };
  };

  // ==================== Backoffice Company OS Actions ====================

  const handleAddLedgerEntry = (draft: {
    date: string;
    type: LedgerEntryType;
    category: string;
    description: string;
    amountThb: number;
  }): { ok: boolean; error?: string } => {
    const nextEntry: CompanyLedgerEntry = {
      id: `ledger-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: draft.date,
      type: draft.type,
      category: draft.category,
      description: draft.description,
      amountThb: Math.max(0, Math.round(Number(draft.amountThb) || 0)),
      createdAt: new Date().toISOString(),
    };
    setLedgerEntries((prev) => [nextEntry, ...prev]);
    return { ok: true };
  };

  const handleDeleteLedgerEntry = (id: string) => {
    setLedgerEntries((prev) => prev.filter((item) => item.id !== id));
  };

  const handleImportGearProducts = (
    items: GearProductItem[]
  ): { ok: boolean; error?: string } => {
    if (!items.length) {
      return { ok: false, error: 'ไม่พบรายการสินค้าที่นำเข้าได้' };
    }
    let nextProducts = [...commerceHub.products];
    for (const item of items) {
      const res = addSurplusProduct(nextProducts, {
        title: item.name,
        category: 'ELECTRONICS',
        condition: 'BENCH_TESTED',
        priceThb: Number(item.price) || 0,
        shippingFeeThb: Number(item.shippingFee) || 50,
        quantity: Math.max(1, Number(item.stockQty) || 1),
        status: 'AVAILABLE',
        imageUrl: item.imageUrl || '',
        description: item.conditionLabel || item.category || 'อะไหล่คัดเกรดพร้อมส่ง',
      });
      if (res.ok && res.value) {
        nextProducts = res.value;
      }
    }
    setCommerceHub((prev) => ({ ...prev, products: nextProducts }));
    emitAppToast(`นำเข้าสินค้าพร้อมส่ง ${(Number(items.length) || 0).toLocaleString('th-TH')} รายการแล้ว`, 'success');
    return { ok: true };
  };

  const handleSyncGasNow = async (
    overrideUrl?: string,
    overrideSecret?: string
  ): Promise<{ ok: boolean; message: string }> => {
    const url = (overrideUrl ?? activeGasUrl).trim();
    const key = (overrideSecret ?? commerceSecretKey).trim();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const msg = 'อุปกรณ์ออฟไลน์อยู่ ไม่สามารถเชื่อมต่อ Google Apps Script ได้';
      setSyncError(msg);
      return { ok: false, message: msg };
    }
    if (!url) {
      return {
        ok: false,
        message: `ยังไม่ได้ตั้งค่า Google Apps Script URL สำหรับ ${gasConfig.activeEnv}`,
      };
    }
    if (!key) {
      return {
        ok: false,
        message: 'กรุณากรอก OWNER_SECRET_KEY ก่อนซิงก์ข้อมูลกับฐานข้อมูล',
      };
    }

    setIsSyncingGas(true);
    setSyncError(null);
    try {
      const res = await callCommerceOwnerApi<{
        products?: SurplusProduct[];
        orders?: SurplusOrder[];
        repairJobs?: RepairJob[];
      }>(url, key, 'syncOwnerState', {
        products: commerceHub.products,
        orders: commerceHub.orders,
        repairJobs: commerceHub.repairJobs,
      });
      if (!res.ok) {
        const msg = res.error || 'เชื่อมต่อ Google Apps Script ไม่สำเร็จ';
        setSyncError(msg);
        return { ok: false, message: msg };
      }
      if (res.data) {
        setCommerceHub((prev) => ({
          ...prev,
          commerceApiUrl: url,
          products: Array.isArray(res.data?.products)
            ? res.data!.products!
            : prev.products,
          orders: Array.isArray(res.data?.orders) ? res.data!.orders! : prev.orders,
          repairJobs: Array.isArray(res.data?.repairJobs)
            ? res.data!.repairJobs!
            : prev.repairJobs,
        }));
      }
      const okMsg = `เชื่อมต่อและซิงก์ฐานข้อมูล (${gasConfig.activeEnv}) สำเร็จ`;
      emitAppToast(okMsg, 'success');
      return { ok: true, message: okMsg };
    } finally {
      setIsSyncingGas(false);
    }
  };

  const handleSaveGasConfig = async (
    nextConfig: GasConnectionConfig,
    secretKey: string
  ): Promise<{ ok: boolean; message: string }> => {
    setGasConfig(nextConfig);
    setCommerceSecretKey(secretKey);
    const selectedUrl =
      nextConfig.activeEnv === 'PROD'
        ? nextConfig.prodUrl.trim()
        : nextConfig.devUrl.trim();
    setCommerceHub((prev) => ({
      ...prev,
      commerceApiUrl: selectedUrl || undefined,
    }));
    if (selectedUrl && secretKey.trim()) {
      return handleSyncGasNow(selectedUrl, secretKey.trim());
    }
    return {
      ok: true,
      message: `บันทึกการตั้งค่าฐานข้อมูล (${nextConfig.activeEnv}) เรียบร้อยแล้ว`,
    };
  };

  const handleBackupJson = () => {
    const nowIso = new Date().toISOString();
    const payload = {
      schemaVersion: 'techflow-core-v1',
      exportedAt: nowIso,
      commerceHub,
      ledgerEntries,
      teamMembers,
      gasConfig,
      siteContent,
      paymentProfile: ownerExtras.paymentProfile,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `techflow-core-backup-${nowIso.slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setLastBackupAt(nowIso);
    safeStorageSet(LAST_BACKUP_STORAGE_KEY, nowIso);
    emitAppToast('ดาวน์โหลดไฟล์สำรองข้อมูล .json เรียบร้อยแล้ว', 'success');
  };

  const handleRestoreJsonFile = async (
    file: File
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const text = await file.text();
      const parsed = safeJsonParse<Record<string, unknown> | null>(text, null);
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, message: 'ไฟล์ .json ไม่ถูกต้องหรือไม่สามารถอ่านได้' };
      }
      if (parsed.commerceHub && typeof parsed.commerceHub === 'object') {
        setCommerceHub(parseStoredCommerceHubState(JSON.stringify(parsed.commerceHub)));
      }
      if (Array.isArray(parsed.ledgerEntries)) {
        setLedgerEntries(parsed.ledgerEntries as CompanyLedgerEntry[]);
      }
      if (Array.isArray(parsed.teamMembers)) {
        setTeamMembers(parsed.teamMembers as CompanyTeamMember[]);
      }
      if (parsed.gasConfig && typeof parsed.gasConfig === 'object') {
        const gc = parsed.gasConfig as Partial<GasConnectionConfig>;
        setGasConfig({
          activeEnv: gc.activeEnv === 'DEV' ? 'DEV' : 'PROD',
          prodUrl: typeof gc.prodUrl === 'string' ? gc.prodUrl : '',
          devUrl: typeof gc.devUrl === 'string' ? gc.devUrl : '',
        });
      }
      if (parsed.siteContent && typeof parsed.siteContent === 'object') {
        setSiteContent((prev) => ({ ...prev, ...(parsed.siteContent as Partial<SiteContent>) }));
      }
      if (parsed.paymentProfile && typeof parsed.paymentProfile === 'object') {
        const res = updatePaymentProfile(
          parsed.paymentProfile as PaymentProfile
        );
        if (res.ok && res.value) {
          setOwnerExtras((prev) => ({ ...prev, paymentProfile: res.value! }));
        }
      }
      emitAppToast('กู้คืนข้อมูลจากไฟล์ .json เรียบร้อยแล้ว', 'success');
      return { ok: true, message: 'กู้คืนข้อมูลจากไฟล์ .json สำเร็จ' };
    } catch {
      return { ok: false, message: 'เกิดข้อผิดพลาดระหว่างอ่านไฟล์ .json' };
    }
  };

  const handleSaveShopConfig = (
    nextAddress: string,
    nextPayment: PaymentProfile
  ): { ok: boolean; error?: string } => {
    if (nextAddress) {
      setSiteContent((prev) => ({ ...prev, repairShopAddress: nextAddress }));
    }
    const payRes = updatePaymentProfile(nextPayment);
    if (!payRes.ok || !payRes.value) {
      return { ok: false, error: payRes.error || 'ข้อมูล PromptPay ไม่ถูกต้อง' };
    }
    setOwnerExtras((prev) => ({ ...prev, paymentProfile: payRes.value! }));
    emitAppToast('บันทึกข้อมูลร้านและบัญชี PromptPay เรียบร้อยแล้ว', 'success');
    return { ok: true };
  };

  const openTrackingWithPhone = (phone?: string) => {
    if (typeof phone === 'string' && phone.trim()) {
      setTrackingPhonePrefill(phone.trim());
    }
    setActiveNavId('tracking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openRepairModalWithPrefill = (prefill?: SimilarRepairPrefill) => {
    setRepairPrefill(prefill ?? null);
    setRepairModalOpen(true);
  };

  return (
    <ToastProvider>
      <InlineEditProvider isOwnerMode={isOwnerMode}>
        <WebAppShell
          activeNavId={activeNavId}
          activeNavItem={activeNavItem}
          storefrontItems={visibleNav.storefront}
          ownerItems={visibleNav.owner}
          isOwnerMode={isOwnerMode}
          staffAppUrl={staffAppUrl}
          phoneDisplay={profile.phoneDisplay}
          phoneHref={profile.phoneHref}
          lineId={profile.lineId}
          onSelectNav={(id) => {
            setActiveNavId(id);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenRepairRequest={() => openRepairModalWithPrefill()}
          onOpenTracking={() => openTrackingWithPhone()}
          onBackupJson={handleBackupJson}
          onLockOwnerMode={handleLockOwnerMode}
          onFooterSecretTap={handleFooterSecretTap}
        >
          {/* ================= PUBLIC STOREFRONT (5 CORE MENUS) ================= */}
          {activeNavId === 'home' && (
            <div className="space-y-8 pb-8">
              <HeroSection
                profile={profile}
                lang={lang}
                onExploreCatalog={() => {
                  setActiveNavId('store');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onOpenRepairRequest={() => openRepairModalWithPrefill()}
                onOpenCustomerTracking={() => openTrackingWithPhone()}
                onJumpToRepairPage={() => {
                  setActiveNavId('repair');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />

              {totalShowcaseCount > 0 && (
                <RepairShowcaseSection
                  lang={lang}
                  isOwnerMode={isOwnerMode}
                  gasUrl={activeGasUrl || undefined}
                  localShowcaseJobs={localOptInShowcaseJobs}
                  variant="home"
                  maxItems={3}
                  onViewAll={() => {
                    setActiveNavId('showcase');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onRequestSimilarRepair={(prefill) => openRepairModalWithPrefill(prefill)}
                />
              )}
            </div>
          )}

          {activeNavId === 'store' && (
            <SurplusStoreSection
              products={commerceHub.products}
              profile={profile}
              paymentProfile={ownerExtras.paymentProfile}
              affiliateItems={siteContent.affiliateItems}
              lang={lang}
              isOwnerMode={isOwnerMode}
              isLoading={isSyncingGas}
              loadError={syncError}
              onPlaceOrder={handlePlaceSurplusOrder}
              onOpenCustomerTracking={(phone) => openTrackingWithPhone(phone)}
              onOpenConsignment={() => {
                setActiveNavId('repair');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onUpdateAffiliateItemImage={(id, imageUrl) => {
                setSiteContent((prev) => ({
                  ...prev,
                  affiliateItems: prev.affiliateItems.map((item) =>
                    item.id === id ? { ...item, imageUrl } : item
                  ),
                }));
              }}
            />
          )}

          {activeNavId === 'repair' && (
            <ElectronicsRepairSection
              profile={profile}
              lang={lang}
              repairShopAddress={repairShopAddress}
              requestModalOpen={repairModalOpen}
              onRequestModalOpenChange={setRepairModalOpen}
              onOpenCustomerTracking={(phone) => openTrackingWithPhone(phone)}
              onSubmitRepairRequest={handleSubmitRepairRequest}
              content={siteContent}
            />
          )}

          {activeNavId === 'showcase' && (
            <RepairShowcaseSection
              lang={lang}
              isOwnerMode={isOwnerMode}
              gasUrl={activeGasUrl || undefined}
              localShowcaseJobs={localOptInShowcaseJobs}
              variant="page"
              onRequestSimilarRepair={(prefill) => openRepairModalWithPrefill(prefill)}
            />
          )}

          {activeNavId === 'tracking' && (
            <CustomerTrackingPortal
              initialPhone={trackingPhonePrefill}
              orders={commerceHub.orders}
              repairJobs={commerceHub.repairJobs}
              commerceApiUrl={activeGasUrl || undefined}
              repairShopAddress={repairShopAddress}
              profile={profile}
              paymentProfile={ownerExtras.paymentProfile}
              onBackToSite={() => {
                setActiveNavId('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onSubmitRepairSlip={handleCustomerSubmitRepairSlip}
              onSubmitRepairInbound={handleCustomerSubmitRepairInbound}
              onCancelRepairJob={handleCustomerCancelRepair}
            />
          )}

          {/* ================= BACKOFFICE COMPANY OS (4 CORE MENUS) ================= */}
          {isOwnerMode && activeNavId === 'owner_overview' && (
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
              <OwnerBusinessDashboard
                orders={commerceHub.orders}
                products={commerceHub.products}
                repairJobs={commerceHub.repairJobs}
                ledgerEntries={ledgerEntries}
                isSyncing={isSyncingGas}
                syncError={syncError}
                lastBackupAt={lastBackupAt || undefined}
                onAddLedgerEntry={handleAddLedgerEntry}
                onDeleteLedgerEntry={handleDeleteLedgerEntry}
                onRetrySync={() => void handleSyncGasNow()}
                onGoCommerce={() => setActiveNavId('owner_commerce')}
                onGoRepairs={() => setActiveNavId('owner_repairs')}
                onGoSettings={() => setActiveNavId('owner_settings')}
              />
            </div>
          )}

          {isOwnerMode && activeNavId === 'owner_commerce' && (
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
              <div className="flex flex-wrap items-center gap-2 bg-white rounded-2xl border border-slate-200/80 p-2 shadow-xs">
                <button
                  type="button"
                  data-testid="owner-commerce-subtab-stock"
                  onClick={() => setCommerceSubTab('orders_stock')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                    commerceSubTab === 'orders_stock'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  ออเดอร์ &amp; คลังสินค้าพร้อมส่ง ({(Number(commerceHub.orders.length) || 0).toLocaleString('th-TH')})
                </button>
                <button
                  type="button"
                  data-testid="owner-commerce-subtab-affiliate"
                  onClick={() => setCommerceSubTab('affiliate')}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                    commerceSubTab === 'affiliate'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  สินค้าแนะนำ Affiliate ({(Number(siteContent.affiliateItems.length) || 0).toLocaleString('th-TH')})
                </button>
              </div>

              {commerceSubTab === 'orders_stock' ? (
                <OwnerSurplusTab
                  products={commerceHub.products}
                  orders={commerceHub.orders}
                  onAddProduct={(draft: SurplusProductDraft) => {
                    const res = addSurplusProduct(commerceHub.products, draft);
                    if (res.ok && res.value) {
                      setCommerceHub((prev) => ({ ...prev, products: res.value! }));
                    }
                    return { ok: res.ok, error: res.error };
                  }}
                  onUpdateProduct={(id: string, draft: SurplusProductDraft) => {
                    const res = updateSurplusProduct(commerceHub.products, id, draft);
                    if (res.ok && res.value) {
                      setCommerceHub((prev) => ({ ...prev, products: res.value! }));
                    }
                    return { ok: res.ok, error: res.error };
                  }}
                  onDeleteProduct={(id: string) => {
                    setCommerceHub((prev) => ({
                      ...prev,
                      products: deleteSurplusProduct(prev.products, id),
                    }));
                  }}
                  onConfirmOrder={(orderId: string) => {
                    const next = confirmSurplusOrderPayment(
                      commerceHub.products,
                      commerceHub.orders,
                      orderId
                    );
                    setCommerceHub((prev) => ({
                      ...prev,
                      products: next.products,
                      orders: next.orders,
                    }));
                  }}
                  onCancelOrderRestoreStock={(orderId: string) => {
                    const next = cancelSurplusOrderAndRestoreStock(
                      commerceHub.products,
                      commerceHub.orders,
                      orderId
                    );
                    setCommerceHub((prev) => ({
                      ...prev,
                      products: next.products,
                      orders: next.orders,
                    }));
                  }}
                  onSaveOrderTracking={(
                    orderId: string,
                    trackingNo: string,
                    carrierName?: string
                  ) => {
                    setCommerceHub((prev) => ({
                      ...prev,
                      orders: updateSurplusOrderTracking(
                        prev.orders,
                        orderId,
                        trackingNo,
                        carrierName
                      ),
                    }));
                  }}
                  onCreateChannelOrder={(draft: ChannelOrderDraft) => {
                    const res = createChannelOrder(
                      commerceHub.products,
                      commerceHub.orders,
                      draft
                    );
                    if (!res.ok || !res.value) {
                      return { ok: false, error: res.error };
                    }
                    setCommerceHub((prev) => ({
                      ...prev,
                      products: res.value!.products,
                      orders: res.value!.orders,
                    }));
                    return { ok: true, createdOrder: res.value.createdOrder };
                  }}
                  onImportGearProducts={handleImportGearProducts}
                  onPushSyncRemote={() => handleSyncGasNow()}
                  onPullSyncRemote={() => handleSyncGasNow()}
                  onMoveToMotorcycles={() => setCommerceSubTab('affiliate')}
                />
              ) : (
                <AffiliateManagerTab
                  items={siteContent.affiliateItems}
                  onUpdateItems={(nextItems) => {
                    setSiteContent((prev) => ({
                      ...prev,
                      affiliateItems: nextItems,
                    }));
                  }}
                  onSyncGoogleSheets={activeGasUrl ? () => handleSyncGasNow() : undefined}
                />
              )}
            </div>
          )}

          {isOwnerMode && activeNavId === 'owner_repairs' && (
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
              <OwnerRepairsTab
                repairJobs={commerceHub.repairJobs}
                paymentProfile={ownerExtras.paymentProfile}
                ownerName={profile.fullName}
                onAddRepairJob={(draft: RepairJobDraft) => {
                  const res = addRepairJob(commerceHub.repairJobs, draft);
                  if (res.ok && res.value) {
                    setCommerceHub((prev) => ({ ...prev, repairJobs: res.value! }));
                  }
                  return { ok: res.ok, error: res.error };
                }}
                onUpdateRepairJob={(jobId, patch) => {
                  setCommerceHub((prev) => ({
                    ...prev,
                    repairJobs: updateRepairJob(prev.repairJobs, jobId, patch),
                  }));
                }}
                onDeleteRepairJob={(jobId: string) => {
                  setCommerceHub((prev) => ({
                    ...prev,
                    repairJobs: deleteRepairJob(prev.repairJobs, jobId),
                  }));
                }}
              />
            </div>
          )}

          {isOwnerMode && activeNavId === 'owner_settings' && (
            <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
              <OwnerTeamAndSettingsTab
                teamMembers={teamMembers}
                gasConfig={gasConfig}
                commerceSecretKey={commerceSecretKey}
                isSyncingGas={isSyncingGas}
                repairShopAddress={repairShopAddress}
                paymentProfile={ownerExtras.paymentProfile}
                lastBackupAt={lastBackupAt || undefined}
                onAddTeamMember={(draft) => {
                  setTeamMembers((prev) => [
                    ...prev,
                    {
                      ...draft,
                      id: `team-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    },
                  ]);
                }}
                onToggleTeamMemberActive={(id) => {
                  setTeamMembers((prev) =>
                    prev.map((m) => (m.id === id ? { ...m, active: !m.active } : m))
                  );
                }}
                onDeleteTeamMember={(id) => {
                  setTeamMembers((prev) => prev.filter((m) => m.id !== id));
                }}
                onSaveGasConfig={handleSaveGasConfig}
                onSyncGasNow={() => handleSyncGasNow()}
                onSaveShopConfig={handleSaveShopConfig}
                onBackupJson={handleBackupJson}
                onRestoreJsonFile={handleRestoreJsonFile}
                onOpenChangePin={() => setPinModalMode('change')}
              />
            </div>
          )}
        </WebAppShell>

        {/* Global Mail-in Repair Modal (accessible from header/hero/showcase) */}
        {repairModalOpen && activeNavId !== 'repair' && (
          <MailInRepairModal
            lang={lang}
            repairShopAddress={repairShopAddress}
            initialDeviceName={repairPrefill?.deviceName || ''}
            initialFaultDescription={repairPrefill?.faultDescription || ''}
            onClose={() => {
              setRepairModalOpen(false);
              setRepairPrefill(null);
            }}
            onSubmitRepairRequest={handleSubmitRepairRequest}
            onOpenCustomerTracking={(phone) => {
              setRepairModalOpen(false);
              setRepairPrefill(null);
              openTrackingWithPhone(phone);
            }}
          />
        )}

        {/* Unified 6-Digit PIN Modal */}
        {pinModalMode && (
          <OwnerPinModal
            mode={pinModalMode}
            onClose={() => setPinModalMode(null)}
            onUnlock={handleUnlockOwner}
            onChangePassword={handleChangeOwnerPin}
          />
        )}

        {/* Floating Owner Bar + PWA Controls */}
        <FloatingOwnerBar
          onBackToWorkspace={() => setActiveNavId('owner_overview')}
          onLockOwnerMode={handleLockOwnerMode}
        />
        <OfflineIndicator />
        <MobileInstallBanner />
      </InlineEditProvider>
    </ToastProvider>
  );
}

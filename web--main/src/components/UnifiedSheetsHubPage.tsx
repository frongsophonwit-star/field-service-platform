import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bike,
  Check,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  LayoutGrid,
  Lock,
  PackageSearch,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShoppingBag,
  Sparkles,
  Table2,
  Trash2,
  Unlock,
  Wrench,
  X,
} from 'lucide-react';
import { PortfolioLang } from '../data/portfolioI18n';
import {
  DEFAULT_WEBMAIN_GAS_URL,
  generateWebMainAppsScriptCode,
} from '../utils/commerceEngine';
import {
  CORE_SHEET_LABELS,
  discoverAllSheetsRemote,
  DYNAMIC_HUB_STORAGE_KEY,
  DYNAMIC_SHEET_PRESETS,
  DynamicSheetRecord,
  DynamicSheetTab,
  exportDynamicSheetToCsv,
  filterDynamicSheetRows,
  formatDynamicSheetTitle,
  inferFieldKind,
  isPrivateSheetName,
  mergeDiscoveredSheetsInOrder,
  parseStoredDynamicHubConfig,
  postDynamicSheetAction,
  StoredDynamicHubConfig,
  validateWebMainGasUrl,
} from '../utils/dynamicSheetEngine';
import {
  InstallmentContractItem,
  MotorcycleBookingItem,
  MotorcycleItem,
} from '../utils/motorcycleLogic';
import {
  RepairJob,
  SurplusOrder,
  SurplusProduct,
} from '../utils/commerceHubLogic';
import { CodeSubscriptionItem } from '../utils/subscriptionLogic';
import { ConsignmentSubmission } from '../utils/consignmentLogic';
import { AppRegistryItem } from '../utils/appsRegistryLogic';
import { PublicCategoryId } from './CategoryShortcutCards';

interface UnifiedSheetsHubPageProps {
  lang: PortfolioLang;
  isOwnerMode: boolean;
  embedded?: boolean;
  motorcycles: MotorcycleItem[];
  motoContracts: InstallmentContractItem[];
  motoBookings: MotorcycleBookingItem[];
  surplusProducts: SurplusProduct[];
  surplusOrders: SurplusOrder[];
  repairJobs: RepairJob[];
  subscriptions?: CodeSubscriptionItem[];
  consignments?: ConsignmentSubmission[];
  appsRegistry?: AppRegistryItem[];
  onSelectCategory?: (category: PublicCategoryId) => void;
  onSwitchOwnerTab?: (tab: 'motorcycles' | 'surplus' | 'repairs' | 'clients') => void;
  onOpenCustomerPortal?: () => void;
  onOpenCustomerTracking?: () => void;
}

function isSafeDisplayUrl(val: string): boolean {
  const trimmed = val.trim();
  return trimmed.startsWith('https://') || trimmed.startsWith('http://');
}

function isSafeImageSrc(val: string): boolean {
  const trimmed = val.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/')
  );
}

function statusBadgeStyle(statusText: string): string {
  const s = statusText.trim().toLowerCase();
  if (
    s.includes('พร้อม') ||
    s.includes('available') ||
    s.includes('ว่าง') ||
    s.includes('เสร็จ') ||
    s.includes('ยืนยัน') ||
    s.includes('active') ||
    s.includes('ปกติ')
  ) {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (
    s.includes('จอง') ||
    s.includes('รอ') ||
    s.includes('pending') ||
    s.includes('กำลัง') ||
    s.includes('ประเมิน')
  ) {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  if (
    s.includes('ขายแล้ว') ||
    s.includes('sold') ||
    s.includes('ยกเลิก') ||
    s.includes('cancel')
  ) {
    return 'bg-slate-100 text-slate-600 border-slate-200';
  }
  return 'bg-blue-50 text-blue-800 border-blue-200';
}

export function UnifiedSheetsHubPage({
  lang,
  isOwnerMode,
  embedded = false,
  motorcycles,
  motoContracts,
  motoBookings,
  surplusProducts,
  surplusOrders,
  repairJobs,
  subscriptions = [],
  consignments = [],
  appsRegistry = [],
  onSelectCategory,
  onSwitchOwnerTab,
  onOpenCustomerPortal,
  onOpenCustomerTracking,
}: UnifiedSheetsHubPageProps) {
  const isEn = lang === 'en';

  const [hubConfig, setHubConfig] = useState<StoredDynamicHubConfig>(() => {
    try {
      return parseStoredDynamicHubConfig(window.localStorage.getItem(DYNAMIC_HUB_STORAGE_KEY));
    } catch {
      return parseStoredDynamicHubConfig(null);
    }
  });
  const [urlDraft, setUrlDraft] = useState(hubConfig.webAppUrl);
  // Session-only owner key (never saved to localStorage)
  const [ownerKey, setOwnerKey] = useState('');
  const [remoteSheets, setRemoteSheets] = useState<DynamicSheetTab[] | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [authRequiredWarning, setAuthRequiredWarning] = useState(false);
  const [legacyCatalogWarning, setLegacyCatalogWarning] = useState(false);
  const [remoteOwnerUnlocked, setRemoteOwnerUnlocked] = useState(false);

  const [activeTab, setActiveTab] = useState<string>('ALL_OVERVIEW');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [globalSearch, setGlobalSearch] = useState('');
  const [showSettingsPanel, setShowSettingsPanel] = useState(false);
  const [copiedCodeGs, setCopiedCodeGs] = useState(false);

  // Create New Sheet Modal
  const [showCreateSheetModal, setShowCreateSheetModal] = useState(false);
  const [newSheetName, setNewSheetName] = useState('');
  const [newSheetHeadersText, setNewSheetHeadersText] = useState(
    'ID, ชื่อรายการ, หมวดหมู่, ราคา, สถานะ, รูปภาพ, หมายเหตุ'
  );
  const [createSheetError, setCreateSheetError] = useState<string | null>(null);
  const [isCreatingSheet, setIsCreatingSheet] = useState(false);

  // Add / Edit Row Modal
  const [rowModalState, setRowModalState] = useState<{
    sheet: DynamicSheetTab;
    mode: 'add' | 'edit';
    initialValues: Record<string, string>;
  } | null>(null);
  const [rowFormValues, setRowFormValues] = useState<Record<string, string>>({});
  const [isSavingRow, setIsSavingRow] = useState(false);
  const [rowFormError, setRowFormError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(DYNAMIC_HUB_STORAGE_KEY, JSON.stringify(hubConfig));
    } catch {
      // Ignore quota errors safely
    }
  }, [hubConfig]);

  // Build local fallback core sheets from current web--main workspace data
  const localCoreSheets: DynamicSheetTab[] = useMemo(() => {
    const motoRows: DynamicSheetRecord[] = motorcycles.map((m) => ({
      ID: m.id,
      Brand_Model: `${m.brand} ${m.model}`.trim(),
      Year: m.year,
      Category: m.category,
      Mileage_Km: m.mileageKm,
      Cash_Price: m.cashPriceThb,
      Interest_Rate: m.monthlyInterestRatePct,
      Status:
        m.status === 'AVAILABLE'
          ? 'พร้อมขาย'
          : m.status === 'RESERVED' || m.status === 'PENDING_BOOKING'
            ? 'ติดจอง'
            : 'ขายแล้ว',
      Image: m.mainImageUrl,
    }));

    const productRows: DynamicSheetRecord[] = surplusProducts.map((p) => ({
      ID: p.id,
      Name: p.title,
      Category: p.category,
      Condition_Label: p.conditionLabel,
      Price: p.priceThb,
      Shipping_Fee: p.shippingFeeThb,
      Stock_Qty: p.quantity,
      Status:
        p.status === 'AVAILABLE'
          ? 'พร้อมส่ง'
          : p.status === 'PENDING_VERIFY'
            ? 'รอตรวจสอบยอด'
            : 'ขายแล้ว',
      Image: p.imageUrl,
    }));

    const orderRows: DynamicSheetRecord[] = [
      ...motoBookings.map((b) => ({
        Order_ID: b.bookingNo,
        Type: 'MOTO_BOOKING',
        Item_Title: b.motorcycleLabel,
        Customer_Name: b.customerName,
        Phone: b.customerPhone,
        Total_Amount: b.depositAmountThb,
        Tracking_No: '-',
        Status:
          b.status === 'PENDING_VERIFY'
            ? 'รอตรวจสอบยอด'
            : b.status === 'APPROVED_RESERVED'
              ? 'ยืนยันยอดแล้ว'
              : b.status === 'CONVERTED_TO_CONTRACT'
                ? 'เสร็จสิ้น'
                : 'ยกเลิก/คืนสต็อก',
        Created_At: b.createdAt,
      })),
      ...surplusOrders.map((o) => ({
        Order_ID: o.orderNo,
        Type: 'GEAR_ORDER',
        Item_Title: o.productTitle,
        Customer_Name: o.customerName,
        Phone: o.customerPhone,
        Total_Amount: o.totalThb,
        Tracking_No: o.trackingNo || '-',
        Status:
          o.status === 'PENDING_SLIP'
            ? 'รอตรวจสอบยอด'
            : o.status === 'PACKING'
              ? 'ยืนยันยอดแล้ว'
              : o.status === 'SHIPPED'
                ? 'จัดส่งแล้ว'
                : 'ยกเลิก/คืนสต็อก',
        Created_At: o.createdAt,
      })),
    ];

    const contractRows: DynamicSheetRecord[] = motoContracts.map((c) => ({
      Contract_ID: c.contractNo,
      Moto_Name: c.motorcycleLabel,
      Customer_Name: c.buyerName,
      Phone: c.buyerPhone,
      Down_Payment: c.downPaymentThb,
      Monthly_Payment: c.monthlyInstallmentThb,
      Total_Months: c.termMonths,
      Paid_Months: c.paidInstallments,
      Next_Due_Date: `ทุกวันที่ ${c.dueDay} ของเดือน`,
      Status:
        c.status === 'ACTIVE'
          ? 'กำลังผ่อนชำระ'
          : c.status === 'OVERDUE'
            ? 'ค้างชำระ'
            : 'ปิดบัญชีแล้ว',
    }));

    const repairRows: DynamicSheetRecord[] = repairJobs.map((r) => ({
      Job_ID: r.jobNo,
      Customer_Name: r.customerName,
      Phone: r.customerPhone,
      Device_Name: r.deviceName,
      Issue: r.faultDescription,
      Quote_Price: r.repairFeeThb + r.returnShippingFeeThb,
      Tracking_No: r.trackingNo || '-',
      Status:
        r.status === 'WAITING_PARCEL'
          ? 'รอรับพัสดุ / รอประเมิน'
          : r.status === 'PENDING_QUOTE' || r.status === 'QUOTED_WAIT_SHIP'
            ? 'รอรับพัสดุ / รอประเมิน'
            : r.status === 'RECEIVED_REPAIRING'
              ? 'ได้รับพัสดุ / กำลังซ่อม'
              : r.status === 'REPAIRED_UNPAID'
                ? 'ซ่อมเสร็จ / รอชำระเงิน'
                : r.status === 'SHIPPED_BACK'
                  ? 'จัดส่งกลับแล้ว'
                  : 'ยกเลิกโดยลูกค้า',
    }));

    const subscriptionRows: DynamicSheetRecord[] = subscriptions.map((s) => ({
      Sub_ID: s.subNo || s.id,
      Product_Name: s.productName,
      Billing_Cycle: s.billingCycle,
      Duration_Days: s.durationDays,
      Price_THB: s.priceThb,
      Customer_Name: s.customerName,
      Phone: s.customerPhone,
      Org_Or_Domain: s.customerOrgOrDomain || '-',
      Status: s.status,
      Start_Date: s.startDate || '-',
      Expiry_Date: s.expiryDate || '-',
      Updated_At: s.updatedAt,
    }));

    const consignmentRows: DynamicSheetRecord[] = consignments.map((c) => ({
      ID: c.id,
      Code: c.code,
      Type: c.type,
      Title: c.title,
      Category_Label: c.categoryLabel,
      Asking_Price_THB: c.askingPriceThb,
      Commission_Rate_Pct: c.commissionRatePct,
      Commission_Fee_THB: c.commissionFeeThb,
      Net_Payout_THB: c.netPayoutThb,
      Location_Area: c.locationArea,
      Seller_Name: c.sellerName,
      Seller_Phone: c.sellerPhone,
      Status: c.status,
      Published_Item_ID: c.publishedItemId || '-',
      Updated_At: c.updatedAt,
    }));

    const appsRegistryRows: DynamicSheetRecord[] = appsRegistry.map((a) => ({
      App_ID: a.App_ID,
      Title: a.Title,
      Category: a.Category,
      Description: a.Description,
      Live_URL: a.Live_URL,
      Pricing_Model: a.Pricing_Model,
      Monthly_Price: a.Monthly_Price,
      Yearly_Price: a.Yearly_Price,
      Buyout_Price: a.Buyout_Price,
      Visibility: a.Visibility,
      Badge_Text: a.Badge_Text,
      Updated_At: a.Updated_At,
    }));

    const canSeePrivate = isOwnerMode || remoteOwnerUnlocked || Boolean(ownerKey.trim());

    return [
      {
        index: 1,
        name: 'Products',
        isCore: true,
        isPrivate: false,
        locked: false,
        headers: [
          'ID',
          'Name',
          'Category',
          'Condition_Label',
          'Price',
          'Shipping_Fee',
          'Stock_Qty',
          'Status',
          'Image',
        ],
        rowCount: productRows.length,
        rows: productRows,
        source: 'local',
      },
      {
        index: 2,
        name: 'Orders',
        isCore: true,
        isPrivate: true,
        locked: !canSeePrivate,
        headers: [
          'Order_ID',
          'Type',
          'Item_Title',
          'Customer_Name',
          'Phone',
          'Total_Amount',
          'Tracking_No',
          'Status',
          'Created_At',
        ],
        rowCount: orderRows.length,
        rows: canSeePrivate ? orderRows : [],
        source: 'local',
      },
      {
        index: 3,
        name: 'Repair_Jobs',
        isCore: true,
        isPrivate: true,
        locked: !canSeePrivate,
        headers: [
          'Job_ID',
          'Customer_Name',
          'Phone',
          'Device_Name',
          'Issue',
          'Quote_Price',
          'Tracking_No',
          'Status',
        ],
        rowCount: repairRows.length,
        rows: canSeePrivate ? repairRows : [],
        source: 'local',
      },
      {
        index: 4,
        name: 'Motorcycles',
        isCore: true,
        isPrivate: false,
        locked: false,
        headers: [
          'ID',
          'Brand_Model',
          'Year',
          'Category',
          'Mileage_Km',
          'Cash_Price',
          'Interest_Rate',
          'Status',
          'Image',
        ],
        rowCount: motoRows.length,
        rows: motoRows,
        source: 'local',
      },
      {
        index: 5,
        name: 'Installment_Contracts',
        isCore: true,
        isPrivate: true,
        locked: !canSeePrivate,
        headers: [
          'Contract_ID',
          'Moto_Name',
          'Customer_Name',
          'Phone',
          'Down_Payment',
          'Monthly_Payment',
          'Total_Months',
          'Paid_Months',
          'Next_Due_Date',
          'Status',
        ],
        rowCount: contractRows.length,
        rows: canSeePrivate ? contractRows : [],
        source: 'local',
      },
      {
        index: 6,
        name: 'Subscriptions',
        isCore: true,
        isPrivate: true,
        locked: !canSeePrivate,
        headers: [
          'Sub_ID',
          'Product_Name',
          'Billing_Cycle',
          'Duration_Days',
          'Price_THB',
          'Customer_Name',
          'Phone',
          'Org_Or_Domain',
          'Status',
          'Start_Date',
          'Expiry_Date',
          'Updated_At',
        ],
        rowCount: subscriptionRows.length,
        rows: canSeePrivate ? subscriptionRows : [],
        source: 'local',
      },
      {
        index: 7,
        name: 'Consignments',
        isCore: true,
        isPrivate: true,
        locked: !canSeePrivate,
        headers: [
          'ID',
          'Code',
          'Type',
          'Title',
          'Category_Label',
          'Asking_Price_THB',
          'Commission_Rate_Pct',
          'Commission_Fee_THB',
          'Net_Payout_THB',
          'Location_Area',
          'Seller_Name',
          'Seller_Phone',
          'Status',
          'Published_Item_ID',
          'Updated_At',
        ],
        rowCount: consignmentRows.length,
        rows: canSeePrivate ? consignmentRows : [],
        source: 'local',
      },
      {
        index: 8,
        name: 'Apps_Registry',
        isCore: true,
        isPrivate: false,
        locked: false,
        headers: [
          'App_ID',
          'Title',
          'Category',
          'Description',
          'Live_URL',
          'Pricing_Model',
          'Monthly_Price',
          'Yearly_Price',
          'Buyout_Price',
          'Visibility',
          'Badge_Text',
          'Updated_At',
        ],
        rowCount: appsRegistryRows.length,
        rows: appsRegistryRows,
        source: 'local',
      },
    ];
  }, [
    appsRegistry,
    consignments,
    isOwnerMode,
    motoBookings,
    motoContracts,
    motorcycles,
    ownerKey,
    remoteOwnerUnlocked,
    repairJobs,
    subscriptions,
    surplusOrders,
    surplusProducts,
  ]);

  // Merge remote discovered sheets + local core fallbacks + user-created custom local sheets
  // while strictly preserving the exact sheet order (`index`) returned by Code.gs
  const allSheets: DynamicSheetTab[] = useMemo(
    () => mergeDiscoveredSheetsInOrder(remoteSheets, localCoreSheets, hubConfig.customLocalSheets),
    [hubConfig.customLocalSheets, localCoreSheets, remoteSheets]
  );

  const customDiscoveredSheets = useMemo(
    () => allSheets.filter((s) => !s.isCore),
    [allSheets]
  );

  const selectedSheet = useMemo(
    () => allSheets.find((s) => s.name === activeTab) || null,
    [activeTab, allSheets]
  );

  const handleSyncSheets = async (targetUrl?: string, targetKey?: string) => {
    const urlToSync = (targetUrl ?? urlDraft).trim();
    const keyToUse = targetKey ?? ownerKey;
    const valid = validateWebMainGasUrl(urlToSync);
    if (!valid.ok || !valid.value) {
      setSyncError(valid.error || 'URL ไม่ถูกต้อง');
      return;
    }

    setIsSyncing(true);
    setSyncError(null);
    setSyncNotice(null);
    setAuthRequiredWarning(false);
    setLegacyCatalogWarning(false);

    const res = await discoverAllSheetsRemote(valid.value, keyToUse);
    setIsSyncing(false);

    if (!res.ok || !res.sheets) {
      setAuthRequiredWarning(Boolean(res.authRequiredWarning));
      setSyncError(res.error || 'ไม่สามารถซิงค์ข้อมูลจาก Google Sheets ได้');
      return;
    }

    setRemoteSheets(res.sheets);
    setRemoteOwnerUnlocked(Boolean(res.ownerUnlocked));
    setLegacyCatalogWarning(Boolean(res.fallbackFromLegacyCatalog));
    setHubConfig((prev) => ({
      ...prev,
      webAppUrl: valid.value!,
      spreadsheetName: res.spreadsheetName || prev.spreadsheetName,
      spreadsheetUrl: res.spreadsheetUrl || prev.spreadsheetUrl,
      lastSyncedAt: new Date().toISOString(),
    }));

    const extraCount = res.sheets.filter((s) => !s.isCore).length;
    setSyncNotice(
      extraCount > 0
        ? `ซิงค์สำเร็จ! พบทั้งหมด ${res.sheets.length} ชีต (รวมชีตใหม่ที่สร้างหน้าอัตโนมัติ ${extraCount} หน้า)`
        : `ซิงค์สำเร็จ! เชื่อมต่อ ${res.sheets.length} ชีตเรียบร้อยแล้ว`
    );
  };

  // Auto-discover sheets silently on first mount using saved/default URL
  useEffect(() => {
    void handleSyncSheets(hubConfig.webAppUrl, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCopyAutoSheetCodeGs = async () => {
    const source = generateWebMainAppsScriptCode();
    try {
      await navigator.clipboard.writeText(source);
    } catch {
      const el = document.createElement('textarea');
      el.value = source;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedCodeGs(true);
    window.setTimeout(() => setCopiedCodeGs(false), 3500);
  };

  const handleCreateNewSheet = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedName = newSheetName.trim();
    if (!cleanedName) {
      setCreateSheetError('กรุณาระบุชื่อชีตใหม่ (เช่น Tool_Rentals หรือ คลังเช่าเครื่องมือ)');
      return;
    }
    if (allSheets.some((s) => s.name.toLowerCase() === cleanedName.toLowerCase())) {
      setCreateSheetError('มีชีตชื่อนี้อยู่ในระบบแล้ว กรุณาใช้ชื่ออื่น');
      return;
    }

    const headers = newSheetHeadersText
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean);
    const finalHeaders =
      headers.length > 0
        ? headers
        : ['ID', 'ชื่อรายการ', 'หมวดหมู่', 'ราคา', 'สถานะ', 'หมายเหตุ'];

    setIsCreatingSheet(true);
    setCreateSheetError(null);

    let remoteCreated = false;
    let remoteMsg = '';
    if (hubConfig.webAppUrl && (ownerKey.trim() || remoteOwnerUnlocked)) {
      const apiRes = await postDynamicSheetAction(hubConfig.webAppUrl, {
        action: 'createDynamicSheet',
        ownerKey: ownerKey.trim(),
        data: { sheetName: cleanedName, headers: finalHeaders },
      });
      if (apiRes.ok) {
        remoteCreated = true;
      } else if (apiRes.error) {
        remoteMsg = apiRes.error;
      }
    }

    const createdTab: DynamicSheetTab = {
      name: cleanedName,
      isCore: false,
      isPrivate: isPrivateSheetName(cleanedName),
      locked: false,
      headers: finalHeaders,
      rowCount: 0,
      rows: [],
      source: remoteCreated ? 'remote' : 'local',
    };

    if (remoteCreated) {
      setRemoteSheets((prev) => [...(prev || []), createdTab]);
    } else {
      setHubConfig((prev) => ({
        ...prev,
        customLocalSheets: [...prev.customLocalSheets, createdTab],
      }));
    }

    setIsCreatingSheet(false);
    setShowCreateSheetModal(false);
    setNewSheetName('');
    setActiveTab(cleanedName);
    setSyncNotice(
      remoteCreated
        ? `สร้างชีต "${cleanedName}" บน Google Sheets และเปิดหน้าใช้งานอัตโนมัติเรียบร้อยแล้ว`
        : `สร้างหน้าใช้งานอัตโนมัติสำหรับชีต "${cleanedName}" แล้ว${remoteMsg ? ` (${remoteMsg})` : ' — เมื่อวาง Code.gs รุ่นล่าสุดและกรอก Owner Key จะซิงค์เข้า Google Sheets ให้อัตโนมัติ'}`
    );
  };

  const openAddRowModal = (sheet: DynamicSheetTab) => {
    const init: Record<string, string> = {};
    const prefix = sheet.name
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 4)
      .toUpperCase() || 'ITEM';
    sheet.headers.forEach((h, idx) => {
      if (idx === 0) {
        init[h] = `${prefix}-${Date.now().toString().slice(-5)}`;
      } else if (inferFieldKind(h, idx) === 'status') {
        init[h] = 'พร้อมใช้งาน';
      } else {
        init[h] = '';
      }
    });
    setRowFormValues(init);
    setRowFormError(null);
    setRowModalState({ sheet, mode: 'add', initialValues: init });
  };

  const openEditRowModal = (sheet: DynamicSheetTab, row: DynamicSheetRecord) => {
    const init: Record<string, string> = {};
    sheet.headers.forEach((h) => {
      init[h] = String(row[h] ?? '');
    });
    setRowFormValues(init);
    setRowFormError(null);
    setRowModalState({ sheet, mode: 'edit', initialValues: init });
  };

  const handleSaveDynamicRow = async (e: FormEvent) => {
    e.preventDefault();
    if (!rowModalState) return;
    const { sheet } = rowModalState;
    const idCol = sheet.headers[0] || 'ID';
    const rowId = (rowFormValues[idCol] || '').trim() || `ROW-${Date.now().toString().slice(-5)}`;

    const record: DynamicSheetRecord = {};
    sheet.headers.forEach((h, idx) => {
      const raw = (rowFormValues[h] ?? '').trim();
      if (idx === 0) {
        record[h] = rowId;
      } else {
        const kind = inferFieldKind(h, idx);
        if ((kind === 'price' || kind === 'number') && raw !== '' && !Number.isNaN(Number(raw))) {
          record[h] = Number(raw);
        } else {
          record[h] = raw;
        }
      }
    });

    setIsSavingRow(true);
    setRowFormError(null);

    let syncedRemote = false;
    if (hubConfig.webAppUrl && (sheet.source === 'remote' || ownerKey.trim())) {
      const apiRes = await postDynamicSheetAction(hubConfig.webAppUrl, {
        action: 'upsertDynamicRow',
        ownerKey: ownerKey.trim(),
        data: { sheetName: sheet.name, row: record },
      });
      if (apiRes.ok) {
        syncedRemote = true;
      }
    }

    const upsertInList = (tabs: DynamicSheetTab[]) =>
      tabs.map((tab) => {
        if (tab.name !== sheet.name) return tab;
        const exists = tab.rows.some((r) => String(r[idCol] ?? '') === rowId);
        const nextRows = exists
          ? tab.rows.map((r) => (String(r[idCol] ?? '') === rowId ? record : r))
          : [record, ...tab.rows];
        return { ...tab, rows: nextRows, rowCount: nextRows.length };
      });

    if (remoteSheets && remoteSheets.some((s) => s.name === sheet.name)) {
      setRemoteSheets((prev) => (prev ? upsertInList(prev) : prev));
    } else {
      setHubConfig((prev) => {
        const existsLocal = prev.customLocalSheets.some((s) => s.name === sheet.name);
        if (existsLocal) {
          return { ...prev, customLocalSheets: upsertInList(prev.customLocalSheets) };
        }
        return {
          ...prev,
          customLocalSheets: [
            ...prev.customLocalSheets,
            {
              ...sheet,
              rows: [record, ...sheet.rows],
              rowCount: sheet.rows.length + 1,
            },
          ],
        };
      });
    }

    setIsSavingRow(false);
    setRowModalState(null);
    setSyncNotice(
      syncedRemote
        ? `บันทึกข้อมูล "${rowId}" ลงชีต ${sheet.name} บน Google Sheets เรียบร้อยแล้ว`
        : `บันทึกข้อมูล "${rowId}" ในหน้า ${sheet.name} แล้ว (หากต้องการซิงค์ลงชีตจริง โปรดกรอก Owner Key และกดซิงค์)`
    );
  };

  const handleDeleteDynamicRow = async (sheet: DynamicSheetTab, row: DynamicSheetRecord) => {
    const idCol = sheet.headers[0] || 'ID';
    const rowId = String(row[idCol] ?? '');
    if (!rowId) return;

    if (hubConfig.webAppUrl && (sheet.source === 'remote' || ownerKey.trim())) {
      await postDynamicSheetAction(hubConfig.webAppUrl, {
        action: 'deleteDynamicRow',
        ownerKey: ownerKey.trim(),
        data: { sheetName: sheet.name, rowId },
      });
    }

    const removeInList = (tabs: DynamicSheetTab[]) =>
      tabs.map((tab) => {
        if (tab.name !== sheet.name) return tab;
        const nextRows = tab.rows.filter((r) => String(r[idCol] ?? '') !== rowId);
        return { ...tab, rows: nextRows, rowCount: nextRows.length };
      });

    if (remoteSheets && remoteSheets.some((s) => s.name === sheet.name)) {
      setRemoteSheets((prev) => (prev ? removeInList(prev) : prev));
    }
    setHubConfig((prev) => ({
      ...prev,
      customLocalSheets: removeInList(prev.customLocalSheets),
    }));
  };

  const handleExportCsv = (sheet: DynamicSheetTab) => {
    const csv = exportDynamicSheetToCsv(sheet);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${sheet.name}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Global cross-sheet search results
  const globalSearchMatches = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ sheet: DynamicSheetTab; row: DynamicSheetRecord }> = [];
    for (const sheet of allSheets) {
      if (sheet.locked) continue;
      for (const row of sheet.rows) {
        const hit = Object.values(row).some((val) =>
          String(val ?? '').toLowerCase().includes(q)
        );
        if (hit) {
          results.push({ sheet, row });
          if (results.length >= 20) return results;
        }
      }
    }
    return results;
  }, [allSheets, globalSearch]);

  // Unique statuses in selected sheet
  const availableStatuses = useMemo(() => {
    if (!selectedSheet) return [];
    const statusHeader = selectedSheet.headers.find(
      (h) => h.toLowerCase() === 'status' || h.includes('สถานะ')
    );
    if (!statusHeader) return [];
    const set = new Set<string>();
    selectedSheet.rows.forEach((r) => {
      const v = String(r[statusHeader] ?? '').trim();
      if (v) set.add(v);
    });
    return Array.from(set);
  }, [selectedSheet]);

  const filteredSelectedRows = useMemo(() => {
    if (!selectedSheet) return [];
    return filterDynamicSheetRows(selectedSheet.rows, searchQuery, statusFilter);
  }, [searchQuery, selectedSheet, statusFilter]);

  const visibleHeadersForDisplay = useMemo(() => {
    if (!selectedSheet) return [];
    return selectedSheet.headers.filter((h) => h.toLowerCase() !== 'payload_json');
  }, [selectedSheet]);

  return (
    <section
      data-testid="unified-sheets-hub-page"
      className={embedded ? 'space-y-4' : 'bg-slate-50 min-h-[75vh] py-8 sm:py-10'}
    >
      <div className={embedded ? 'space-y-4' : 'max-w-6xl mx-auto px-4 sm:px-6 space-y-6'}>
        {/* Top Command Header */}
        <div
          className={
            embedded
              ? 'bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4'
              : 'bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4'
          }
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-800">
                <Database className="w-4 h-4" aria-hidden="true" />
                <span>
                  {isEn
                    ? 'All-in-One Live Hub · Auto-Sheet Engine'
                    : 'ศูนย์รวมทุกหมวดหมู่ web--main · เชื่อมต่อชีตอัตโนมัติ'}
                </span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                  {allSheets.length} ชีตพร้อมใช้งาน
                </span>
                {embedded && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    เฉพาะเจ้าของระบบ (ซ่อนจากลูกค้า)
                  </span>
                )}
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-navy-900 mt-1.5">
                {isEn
                  ? 'Unified web--main Command Hub & Dynamic Sheet Pages'
                  : 'ศูนย์รวมทุกระบบ web--main & หน้าใช้งานอัตโนมัติตามชีต Google Sheets'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed max-w-3xl">
                {isEn
                  ? 'Access every web--main module in one place. Whenever you add a new tab in Google Sheets, click Sync to auto-generate a ready-to-use interactive page.'
                  : 'ใช้งานครบทุกหมวดหมู่ในหน้าเดียว (งานช่าง · ซอฟต์แวร์ · โชว์รูมรถ · คลังอะไหล่ · ออเดอร์ & สัญญาผ่อน) และเมื่อเพิ่มชีตใหม่ใน Google Sheets กดซิงค์เพื่อสร้างหน้าใช้งานให้อัตโนมัติทันทีโดยไม่ต้องแก้โค้ด'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="hub-sync-sheets-btn"
                disabled={isSyncing}
                onClick={() => void handleSyncSheets()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-lg transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isSyncing ? 'กำลังสแกนชีต...' : 'ซิงค์ & สแกนชีตทั้งหมด'}</span>
              </button>

              <button
                type="button"
                data-testid="hub-create-sheet-btn"
                onClick={() => {
                  setCreateSheetError(null);
                  setShowCreateSheetModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>เพิ่มชีตใหม่ (สร้างหน้าอัตโนมัติ)</span>
              </button>

              <button
                type="button"
                data-testid="hub-toggle-settings-btn"
                onClick={() => setShowSettingsPanel((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors"
              >
                <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>ตั้งค่าลิงก์ &amp; Code.gs</span>
              </button>
            </div>
          </div>

          {/* Collapsible Live Connection & Code.gs Bar */}
          {(showSettingsPanel || authRequiredWarning || legacyCatalogWarning) && (
            <div
              data-testid="hub-connection-panel"
              className="pt-4 border-t border-slate-200 space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-7">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Google Apps Script Web App URL (บันทึกอัตโนมัติ ไม่ต้องแก้โค้ด)
                  </label>
                  <input
                    type="url"
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    placeholder={DEFAULT_WEBMAIN_GAS_URL}
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    OWNER_SECRET_KEY (ปลดล็อกชีตลับ &amp; แก้ไข)
                  </label>
                  <input
                    type="password"
                    value={ownerKey}
                    onChange={(e) => setOwnerKey(e.target.value)}
                    placeholder="กรอกเฉพาะตอนจัดการหลังบ้าน"
                    className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="md:col-span-2 flex items-end">
                  <button
                    type="button"
                    onClick={() => void handleSyncSheets(urlDraft, ownerKey)}
                    className="w-full px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                  >
                    เชื่อมต่อ &amp; บันทึก
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs">
                <div className="flex items-center gap-2 text-slate-700">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span>
                    เพื่อให้ระบบตรวจจับชีตใหม่ได้อัตโนมัติ ให้นำโค้ด <strong>Code.gs รุ่น Auto-Sheet</strong> ไปวางใน Apps Script แล้ว Deploy แบบ <strong>Who has access: Anyone (ทุกคน)</strong>
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid="hub-copy-autosheet-codegs-btn"
                    onClick={() => void handleCopyAutoSheetCodeGs()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors"
                  >
                    {copiedCodeGs ? (
                      <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {copiedCodeGs ? 'คัดลอก Code.gs แล้ว!' : 'คัดลอก Code.gs รุ่นรองรับชีตอัตโนมัติ'}
                    </span>
                  </button>
                  {hubConfig.spreadsheetUrl && isSafeDisplayUrl(hubConfig.spreadsheetUrl) && (
                    <a
                      href={hubConfig.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors"
                    >
                      <span>เปิดไฟล์ Google Sheets</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Sync Status / Helpful Diagnostic Notice */}
          {syncError && (
            <div
              role="alert"
              data-testid="hub-sync-error"
              className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900"
            >
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold">{syncError}</p>
                <p className="text-amber-800">
                  ระหว่างนี้คุณยังสามารถใช้งานทุกหมวดหมู่และสร้างชีตทดลองในหน้านี้ได้ทันทีครับ
                </p>
              </div>
            </div>
          )}

          {legacyCatalogWarning && !syncError && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
              <Sparkles className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                เชื่อมต่อแคตตาล็อกเดิมสำเร็จแล้ว หากต้องการให้ตรวจจับ <strong>ชีตใหม่ที่เพิ่มเองอัตโนมัติ</strong> กดปุ่ม{' '}
                <strong>“คัดลอก Code.gs รุ่นรองรับชีตอัตโนมัติ”</strong> ด้านบนไปวางอัปเดตใน Apps Script ได้เลยครับ
              </p>
            </div>
          )}

          {syncNotice && (
            <div
              role="status"
              data-testid="hub-sync-notice"
              className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900"
            >
              <span>{syncNotice}</span>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                className="text-emerald-700 hover:text-emerald-950 p-0.5"
                aria-label="ปิดการแจ้งเตือน"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Dynamic Sheet & Module Navigation Bar */}
        <div className="bg-white border border-slate-200 rounded-2xl p-2 shadow-xs overflow-x-auto">
          <div className="flex items-center gap-1.5 min-w-max">
            <button
              type="button"
              data-testid="hub-tab-overview"
              onClick={() => {
                setActiveTab('ALL_OVERVIEW');
                setSearchQuery('');
                setStatusFilter('ALL');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors ${
                activeTab === 'ALL_OVERVIEW'
                  ? 'bg-navy-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-navy-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ภาพรวมทุกหมวด</span>
            </button>

            <span className="w-px h-5 bg-slate-200 mx-1" aria-hidden="true" />

            {allSheets.map((sheet) => {
              const active = activeTab === sheet.name;
              return (
                <button
                  key={sheet.name}
                  type="button"
                  data-testid={`hub-tab-sheet-${sheet.name}`}
                  onClick={() => {
                    setActiveTab(sheet.name);
                    setSearchQuery('');
                    setStatusFilter('ALL');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl transition-colors ${
                    active
                      ? 'bg-navy-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-navy-900'
                  }`}
                >
                  {sheet.locked ? (
                    <Lock className="w-3 h-3 opacity-75" aria-hidden="true" />
                  ) : !sheet.isCore ? (
                    <Sparkles className="w-3 h-3 text-blue-500" aria-hidden="true" />
                  ) : (
                    <FileSpreadsheet className="w-3 h-3 opacity-75" aria-hidden="true" />
                  )}
                  <span>{formatDynamicSheetTitle(sheet.name)}</span>
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                      active
                        ? 'bg-white/15 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {sheet.rowCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* VIEW A: ALL-IN-ONE OVERVIEW */}
        {activeTab === 'ALL_OVERVIEW' && (
          <div className="space-y-6">
            {/* Global Search Across Every Sheet */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h2 className="font-display text-sm sm:text-base font-bold text-navy-900">
                  ค้นหาด่วนรวมทุกชีต &amp; ทุกหมวดหมู่
                </h2>
                <span className="text-xs text-slate-500">
                  พิมพ์รุ่นรถ ชื่ออะไหล่ ชื่อชีต เบอร์โทร หรือรหัสออเดอร์
                </span>
              </div>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  data-testid="hub-global-search-input"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="ค้นหาข้ามทุกชีต เช่น Wave 110i, มัลติมิเตอร์, ORD-..."
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {globalSearch.trim() && (
                <div className="pt-2 space-y-2">
                  {globalSearchMatches.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      ไม่พบรายการที่ตรงกับ “{globalSearch}” ในชีตที่เปิดดูได้
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {globalSearchMatches.map(({ sheet, row }, idx) => {
                        const firstHeader = sheet.headers[0] || Object.keys(row)[0];
                        const secondHeader = sheet.headers[1] || Object.keys(row)[1];
                        return (
                          <button
                            key={`${sheet.name}-${idx}`}
                            type="button"
                            onClick={() => {
                              setActiveTab(sheet.name);
                              setSearchQuery(globalSearch);
                            }}
                            className="text-left p-3 rounded-xl border border-slate-200 hover:border-navy-900 bg-slate-50/70 hover:bg-white transition-colors flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <span className="text-[10px] font-mono font-semibold text-blue-800 uppercase">
                                {formatDynamicSheetTitle(sheet.name)} ({sheet.name})
                              </span>
                              <p className="text-xs font-bold text-navy-900 truncate mt-0.5">
                                {String(row[secondHeader] || row[firstHeader] || '-')}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {firstHeader}: {String(row[firstHeader] ?? '-')}
                              </p>
                            </div>
                            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 4 Core web--main Modules Quick Launch */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() =>
                  onSwitchOwnerTab
                    ? onSwitchOwnerTab('motorcycles')
                    : onSelectCategory?.('showroom')
                }
                className="text-left bg-white border border-slate-200 hover:border-navy-900 rounded-2xl p-4 transition-all hover:shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between">
                  <Bike className="w-5 h-5 text-navy-900" aria-hidden="true" />
                  <span className="font-mono text-xs font-bold text-emerald-700">
                    {motorcycles.filter((m) => m.status === 'AVAILABLE').length} พร้อมขาย
                  </span>
                </div>
                <h3 className="font-display text-sm font-bold text-navy-900">
                  โชว์รูมรถมือ 2 (สด &amp; ผ่อน)
                </h3>
                <p className="text-xs text-slate-600">
                  จัดการสต็อกรถ คำขอจอง และสัญญาผ่อนชำระทั้งหมด
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  onSwitchOwnerTab
                    ? onSwitchOwnerTab('surplus')
                    : onSelectCategory?.('store')
                }
                className="text-left bg-white border border-slate-200 hover:border-navy-900 rounded-2xl p-4 transition-all hover:shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between">
                  <ShoppingBag className="w-5 h-5 text-blue-800" aria-hidden="true" />
                  <span className="font-mono text-xs font-bold text-blue-800">
                    {surplusProducts.filter((p) => p.status === 'AVAILABLE').length} พร้อมส่ง
                  </span>
                </div>
                <h3 className="font-display text-sm font-bold text-navy-900">
                  คลังอะไหล่ &amp; เครื่องมือแบ่งปัน
                </h3>
                <p className="text-xs text-slate-600">
                  จัดการสต็อก ออเดอร์ตรวจสลิป และเลขพัสดุจัดส่ง
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  onSwitchOwnerTab
                    ? onSwitchOwnerTab('repairs')
                    : onSelectCategory?.('mep')
                }
                className="text-left bg-white border border-slate-200 hover:border-navy-900 rounded-2xl p-4 transition-all hover:shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between">
                  <Wrench className="w-5 h-5 text-slate-700" aria-hidden="true" />
                  <span className="font-mono text-xs font-semibold text-slate-600">
                    {repairJobs.length} งานซ่อม
                  </span>
                </div>
                <h3 className="font-display text-sm font-bold text-navy-900">
                  งานช่างอาคาร &amp; ซ่อมพัสดุ
                </h3>
                <p className="text-xs text-slate-600">
                  จัดการใบรับซ่อมอิเล็กทรอนิกส์ เสนอราคา และส่งคืน
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  onSwitchOwnerTab
                    ? onSwitchOwnerTab('clients')
                    : onSelectCategory?.('software')
                }
                className="text-left bg-white border border-slate-200 hover:border-navy-900 rounded-2xl p-4 transition-all hover:shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between">
                  <Code2 className="w-5 h-5 text-slate-700" aria-hidden="true" />
                  <span className="font-mono text-xs font-semibold text-slate-600">Web App</span>
                </div>
                <h3 className="font-display text-sm font-bold text-navy-900">
                  ซอฟต์แวร์ &amp; โปรเจกต์ลูกค้า
                </h3>
                <p className="text-xs text-slate-600">
                  จัดการโปรเจกต์ สัญญา MA และใบเสนอราคาลูกค้า
                </p>
              </button>
            </div>

            {/* Customer Self-Service Strip (shown only when callbacks provided) */}
            {(onOpenCustomerPortal || onOpenCustomerTracking) && (
              <div className="flex flex-wrap items-center gap-2.5">
                {onOpenCustomerPortal && (
                  <button
                    type="button"
                    onClick={onOpenCustomerPortal}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-xl hover:bg-blue-100 transition-colors"
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>พอร์ทัลลูกค้า: เช็กยอดผ่อน / ส่งสลิปค่างวด</span>
                  </button>
                )}
                {onOpenCustomerTracking && (
                  <button
                    type="button"
                    onClick={onOpenCustomerTracking}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors"
                  >
                    <PackageSearch className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    <span>เช็กสถานะจองรถ / พัสดุ / งานส่งซ่อมด้วยเบอร์โทร</span>
                  </button>
                )}
              </div>
            )}

            {/* All Connected & Auto-Discovered Sheet Pages Grid */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-navy-900">
                    หน้าใช้งานตามชีต Google Sheets ทั้งหมด ({allSheets.length} ชีต)
                  </h2>
                  <p className="text-xs text-slate-500">
                    ทุกชีตในไฟล์ Google Sheets ของคุณจะแสดงเป็นหน้าใช้งานอัตโนมัติ (พบชีตเพิ่มเติมเอง {customDiscoveredSheets.length} ชีต)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {allSheets.map((sheet) => {
                  const coreMeta = CORE_SHEET_LABELS[sheet.name];
                  return (
                    <article
                      key={sheet.name}
                      data-testid={`hub-sheet-card-${sheet.name}`}
                      className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-navy-900 transition-colors"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {!sheet.isCore ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                                  <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                                  ชีตอัตโนมัติ
                                </span>
                              ) : (
                                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                                  ชีตหลัก
                                </span>
                              )}
                              {sheet.source === 'remote' && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  Live Sheet
                                </span>
                              )}
                              {sheet.locked && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                                  เฉพาะเจ้าของร้าน
                                </span>
                              )}
                            </div>
                            <h3 className="font-display text-base font-bold text-navy-900 mt-1.5 truncate">
                              {formatDynamicSheetTitle(sheet.name)}
                            </h3>
                            <p className="font-mono text-[11px] text-slate-500 truncate">
                              Tab: {sheet.name}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="font-mono text-lg font-bold text-navy-900">
                              {sheet.rowCount}
                            </span>
                            <p className="text-[10px] text-slate-500">รายการ</p>
                          </div>
                        </div>

                        <p className="text-xs text-slate-600 leading-relaxed">
                          {coreMeta
                            ? coreMeta.desc
                            : `หน้าใช้งานสร้างอัตโนมัติจากหัวตาราง ${sheet.headers.length} คอลัมน์: ${sheet.headers.slice(0, 5).join(', ')}${sheet.headers.length > 5 ? '...' : ''}`}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab(sheet.name)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors"
                        >
                          <span>เปิดหน้าใช้งาน</span>
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {!sheet.locked && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab(sheet.name);
                              openAddRowModal(sheet);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>เพิ่มข้อมูล</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}

                {/* Quick "+ Add New Auto Sheet" Card */}
                <button
                  type="button"
                  onClick={() => {
                    setCreateSheetError(null);
                    setShowCreateSheetModal(true);
                  }}
                  className="border-2 border-dashed border-slate-300 hover:border-blue-600 bg-white/60 hover:bg-blue-50/40 rounded-2xl p-5 flex flex-col items-center justify-center text-center gap-2 transition-colors min-h-[180px]"
                >
                  <span className="w-10 h-10 rounded-xl bg-blue-50 text-blue-800 flex items-center justify-center">
                    <Plus className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <span className="font-display text-sm font-bold text-navy-900">
                    เพิ่มชีตใหม่ → สร้างหน้าอัตโนมัติ
                  </span>
                  <span className="text-xs text-slate-500 max-w-[220px]">
                    เลือกเทมเพลตหรือกำหนดคอลัมน์เอง ระบบสร้างหน้าตาราง การ์ด ค้นหา และฟอร์มกรอกให้ทันที
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VIEW B: AUTO-GENERATED DYNAMIC SHEET PAGE */}
        {activeTab !== 'ALL_OVERVIEW' && selectedSheet && (
          <div
            data-testid={`dynamic-sheet-workspace-${selectedSheet.name}`}
            className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5"
          >
            {/* Sheet Page Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                    Sheet: {selectedSheet.name}
                  </span>
                  <span className="text-xs font-medium text-slate-500">
                    {selectedSheet.headers.length} คอลัมน์ · {selectedSheet.rowCount} รายการ
                  </span>
                  {selectedSheet.source === 'remote' && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                      เชื่อมต่อ Google Sheets สด
                    </span>
                  )}
                </div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-navy-900 mt-1">
                  {formatDynamicSheetTitle(selectedSheet.name)}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!selectedSheet.locked && (
                  <>
                    <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setViewMode('cards')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          viewMode === 'cards'
                            ? 'bg-white text-navy-900 shadow-xs'
                            : 'text-slate-600 hover:text-navy-900'
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>การ์ด</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('table')}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          viewMode === 'table'
                            ? 'bg-white text-navy-900 shadow-xs'
                            : 'text-slate-600 hover:text-navy-900'
                        }`}
                      >
                        <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ตาราง</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleExportCsv(selectedSheet)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>ส่งออก CSV</span>
                    </button>

                    <button
                      type="button"
                      data-testid="dynamic-sheet-add-row-btn"
                      onClick={() => openAddRowModal(selectedSheet)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>เพิ่มข้อมูลใหม่</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Locked Private Sheet Guard */}
            {selectedSheet.locked ? (
              <div className="py-10 text-center max-w-md mx-auto space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-base font-bold text-navy-900">
                    ชีตนี้เก็บข้อมูลเฉพาะเจ้าของร้าน
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    เพื่อคุ้มครองข้อมูลลูกค้าและเบอร์โทรศัพท์ กรุณากรอกรหัส{' '}
                    <code className="font-mono text-navy-900">OWNER_SECRET_KEY</code> เพื่อปลดล็อกดูและจัดการชีต{' '}
                    <strong>{selectedSheet.name}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={ownerKey}
                    onChange={(e) => setOwnerKey(e.target.value)}
                    placeholder="กรอก OWNER_SECRET_KEY"
                    className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSyncSheets(urlDraft, ownerKey)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors"
                  >
                    <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>ปลดล็อก</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Search & Status Filter Toolbar */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="relative flex-1">
                    <Search
                      className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={`ค้นหาในชีต ${selectedSheet.name}...`}
                      className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  {availableStatuses.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setStatusFilter('ALL')}
                        className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                          statusFilter === 'ALL'
                            ? 'bg-navy-900 text-white border-navy-900'
                            : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        ทั้งหมด ({selectedSheet.rows.length})
                      </button>
                      {availableStatuses.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setStatusFilter(st)}
                          className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                            statusFilter === st
                              ? 'bg-navy-900 text-white border-navy-900'
                              : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Empty State */}
                {filteredSelectedRows.length === 0 ? (
                  <div className="py-12 text-center border border-dashed border-slate-300 rounded-2xl bg-slate-50/50 space-y-3">
                    <p className="text-sm font-semibold text-navy-900">
                      {selectedSheet.rows.length === 0
                        ? `ยังไม่มีข้อมูลในชีต ${selectedSheet.name}`
                        : 'ไม่พบข้อมูลที่ตรงกับคำค้นหา'}
                    </p>
                    <button
                      type="button"
                      onClick={() => openAddRowModal(selectedSheet)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>เพิ่มรายการแรกเลย</span>
                    </button>
                  </div>
                ) : viewMode === 'cards' ? (
                  /* SMART AUTO-RENDERED CARDS VIEW */
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredSelectedRows.map((row, rowIdx) => {
                      const idHeader = visibleHeadersForDisplay[0] || 'ID';
                      const titleHeader = visibleHeadersForDisplay[1] || idHeader;
                      const imageHeader = visibleHeadersForDisplay.find(
                        (h, i) => inferFieldKind(h, i) === 'image'
                      );
                      const statusHeader = visibleHeadersForDisplay.find(
                        (h, i) => inferFieldKind(h, i) === 'status'
                      );
                      const priceHeader = visibleHeadersForDisplay.find(
                        (h, i) => inferFieldKind(h, i) === 'price'
                      );
                      const imgVal = imageHeader ? String(row[imageHeader] ?? '') : '';
                      const statusVal = statusHeader ? String(row[statusHeader] ?? '') : '';
                      const priceVal = priceHeader ? row[priceHeader] : undefined;

                      const detailHeaders = visibleHeadersForDisplay.filter(
                        (h) =>
                          h !== idHeader &&
                          h !== titleHeader &&
                          h !== imageHeader &&
                          h !== statusHeader &&
                          h !== priceHeader
                      );

                      return (
                        <article
                          key={`${String(row[idHeader] ?? rowIdx)}-${rowIdx}`}
                          className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between hover:border-navy-900 transition-colors"
                        >
                          <div>
                            {imgVal && isSafeImageSrc(imgVal) && (
                              <div className="aspect-[16/10] bg-slate-100 overflow-hidden border-b border-slate-100">
                                <img
                                  src={imgVal}
                                  alt={String(row[titleHeader] ?? '')}
                                  loading="lazy"
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            )}

                            <div className="p-4 space-y-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <span className="font-mono text-[11px] text-slate-500">
                                  {String(row[idHeader] ?? `#${rowIdx + 1}`)}
                                </span>
                                {statusVal && (
                                  <span
                                    className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${statusBadgeStyle(statusVal)}`}
                                  >
                                    {statusVal}
                                  </span>
                                )}
                              </div>

                              <h3 className="font-display text-sm sm:text-base font-bold text-navy-900 leading-snug">
                                {String(row[titleHeader] ?? '-')}
                              </h3>

                              {priceVal !== undefined &&
                                priceVal !== '' &&
                                !Number.isNaN(Number(priceVal)) && (
                                  <p className="font-mono text-base font-bold text-blue-800">
                                    ฿{(Number(priceVal) || 0).toLocaleString('th-TH')}
                                  </p>
                                )}

                              {detailHeaders.length > 0 && (
                                <dl className="space-y-1 pt-2 border-t border-slate-100 text-xs">
                                  {detailHeaders.slice(0, 5).map((h) => {
                                    const raw = String(row[h] ?? '').trim();
                                    if (!raw) return null;
                                    const kind = inferFieldKind(h, 1);
                                    return (
                                      <div
                                        key={h}
                                        className="flex items-start justify-between gap-2"
                                      >
                                        <dt className="text-slate-500 shrink-0">{h}:</dt>
                                        <dd className="text-slate-800 font-medium text-right break-words min-w-0">
                                          {kind === 'phone' ? (
                                            <a
                                              href={`tel:${raw.replace(/[^0-9+]/g, '')}`}
                                              className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                                            >
                                              <Phone className="w-3 h-3" aria-hidden="true" />
                                              <span>{raw}</span>
                                            </a>
                                          ) : kind === 'url' && isSafeDisplayUrl(raw) ? (
                                            <a
                                              href={raw}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                                            >
                                              <span>เปิดลิงก์</span>
                                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                            </a>
                                          ) : kind === 'price' && !Number.isNaN(Number(raw)) ? (
                                            `฿${(Number(raw) || 0).toLocaleString('th-TH')}`
                                          ) : (
                                            raw
                                          )}
                                        </dd>
                                      </div>
                                    );
                                  })}
                                </dl>
                              )}
                            </div>
                          </div>

                          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditRowModal(selectedSheet, row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-navy-900 bg-white border border-slate-200 rounded-md transition-colors"
                            >
                              <Pencil className="w-3 h-3" aria-hidden="true" />
                              <span>แก้ไข</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteDynamicRow(selectedSheet, row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 bg-white border border-rose-200 rounded-md transition-colors"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                              <span>ลบ</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  /* SMART AUTO-RENDERED TABLE VIEW */
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          {visibleHeadersForDisplay.map((h) => (
                            <th
                              key={h}
                              className="px-3.5 py-2.5 font-semibold whitespace-nowrap"
                            >
                              {h}
                            </th>
                          ))}
                          <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">
                            จัดการ
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 bg-white">
                        {filteredSelectedRows.map((row, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            {visibleHeadersForDisplay.map((h, colIdx) => {
                              const raw = String(row[h] ?? '');
                              const kind = inferFieldKind(h, colIdx);
                              return (
                                <td
                                  key={h}
                                  className="px-3.5 py-2.5 text-slate-700 whitespace-nowrap max-w-[260px] truncate"
                                >
                                  {kind === 'image' && isSafeImageSrc(raw) ? (
                                    <img
                                      src={raw}
                                      alt=""
                                      className="w-10 h-8 object-cover rounded border border-slate-200"
                                    />
                                  ) : kind === 'status' && raw ? (
                                    <span
                                      className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded border ${statusBadgeStyle(raw)}`}
                                    >
                                      {raw}
                                    </span>
                                  ) : kind === 'price' && raw && !Number.isNaN(Number(raw)) ? (
                                    <span className="font-mono font-semibold text-navy-900">
                                      ฿{(Number(raw) || 0).toLocaleString('th-TH')}
                                    </span>
                                  ) : kind === 'url' && isSafeDisplayUrl(raw) ? (
                                    <a
                                      href={raw}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-blue-700 hover:underline inline-flex items-center gap-1"
                                    >
                                      <span>เปิดลิงก์</span>
                                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                    </a>
                                  ) : (
                                    raw || '-'
                                  )}
                                </td>
                              );
                            })}
                            <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditRowModal(selectedSheet, row)}
                                  className="p-1.5 text-slate-600 hover:text-navy-900 hover:bg-slate-100 rounded"
                                  aria-label="แก้ไขแถว"
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteDynamicRow(selectedSheet, row)}
                                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded"
                                  aria-label="ลบแถว"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* MODAL 1: CREATE NEW SHEET (AUTO-GENERATES LIVE PAGE) */}
      {showCreateSheetModal && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="create-dynamic-sheet-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowCreateSheetModal(false);
          }}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-navy-900">
                  เพิ่มชีตใหม่ → สร้างหน้าใช้งานอัตโนมัติ
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  เลือกเทมเพลตสำเร็จรูปหรือกำหนดชื่อชีตกับหัวคอลัมน์เองได้ทันที
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateSheetModal(false)}
                className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg"
                aria-label="ปิด"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleCreateNewSheet} className="p-5 space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700">เลือกเทมเพลตด่วน (คลิกเพื่อเติมอัตโนมัติ)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DYNAMIC_SHEET_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setNewSheetName(preset.sheetName);
                        setNewSheetHeadersText(preset.headers.join(', '));
                        setCreateSheetError(null);
                      }}
                      className="text-left p-2.5 rounded-xl border border-slate-200 hover:border-blue-600 hover:bg-blue-50/40 transition-colors"
                    >
                      <p className="text-xs font-bold text-navy-900">{preset.label}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                        {preset.description}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อแท็บชีตใหม่ (เช่น Tool_Rentals หรือ ตารางงานซ่อม)
                </label>
                <input
                  type="text"
                  required
                  data-testid="create-sheet-name-input"
                  value={newSheetName}
                  onChange={(e) => setNewSheetName(e.target.value)}
                  placeholder="ระบุชื่อชีตใหม่..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  หัวคอลัมน์ (คั่นด้วยเครื่องหมายจุลภาค , — ระบบจะสร้างฟอร์มและการ์ดให้อัตโนมัติ)
                </label>
                <textarea
                  rows={3}
                  value={newSheetHeadersText}
                  onChange={(e) => setNewSheetHeadersText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {createSheetError && (
                <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-lg">
                  {createSheetError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateSheetModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  data-testid="create-sheet-submit-btn"
                  disabled={isCreatingSheet}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-60 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isCreatingSheet ? 'กำลังสร้างชีต...' : 'สร้างชีต & เปิดหน้าทันที'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: AUTO-GENERATED ADD / EDIT ROW FORM */}
      {rowModalState && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="dynamic-row-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRowModalState(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-display text-base font-bold text-navy-900">
                  {rowModalState.mode === 'add' ? 'เพิ่มข้อมูลใหม่' : 'แก้ไขข้อมูล'} ·{' '}
                  {formatDynamicSheetTitle(rowModalState.sheet.name)}
                </h3>
                <p className="font-mono text-[11px] text-slate-500">
                  Sheet: {rowModalState.sheet.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRowModalState(null)}
                className="p-2 text-slate-500 hover:bg-slate-100 rounded-lg"
                aria-label="ปิด"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleSaveDynamicRow}
              className="p-5 space-y-3.5 overflow-y-auto flex-1"
            >
              {rowModalState.sheet.headers
                .filter((h) => h.toLowerCase() !== 'payload_json')
                .map((header, idx) => {
                  const kind = inferFieldKind(header, idx);
                  const value = rowFormValues[header] ?? '';
                  return (
                    <div key={header}>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {header}
                      </label>
                      {kind === 'textarea' ? (
                        <textarea
                          rows={2}
                          value={value}
                          onChange={(e) =>
                            setRowFormValues((prev) => ({
                              ...prev,
                              [header]: e.target.value,
                            }))
                          }
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      ) : (
                        <input
                          type={
                            kind === 'price' || kind === 'number'
                              ? 'number'
                              : kind === 'url' || kind === 'image'
                                ? 'url'
                                : 'text'
                          }
                          step={kind === 'number' ? 'any' : undefined}
                          value={value}
                          readOnly={rowModalState.mode === 'edit' && idx === 0}
                          onChange={(e) =>
                            setRowFormValues((prev) => ({
                              ...prev,
                              [header]: e.target.value,
                            }))
                          }
                          placeholder={
                            kind === 'image'
                              ? 'https://... (ลิงก์รูปภาพ)'
                              : kind === 'status'
                                ? 'เช่น พร้อมใช้งาน / ติดจอง / เสร็จสิ้น'
                                : ''
                          }
                          className={`w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                            rowModalState.mode === 'edit' && idx === 0
                              ? 'bg-slate-100 text-slate-500 font-mono'
                              : 'bg-slate-50'
                          }`}
                        />
                      )}
                    </div>
                  );
                })}

              {rowFormError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-lg">
                  {rowFormError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setRowModalState(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  data-testid="dynamic-row-submit-btn"
                  disabled={isSavingRow}
                  className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 disabled:opacity-60 rounded-lg"
                >
                  {isSavingRow ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

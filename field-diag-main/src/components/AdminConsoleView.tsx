import React, { useEffect, useMemo, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Plus,
  Edit3,
  Trash2,
  Upload,
  Download,
  Search,
  X,
  Package,
  ExternalLink,
  Star,
  ArrowLeft,
  Image as ImageIcon,
  Link2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Megaphone,
  Sparkles,
  Store,
  ClipboardList,
  BarChart3,
  Layers,
} from 'lucide-react';
import {
  createProduct,
  updateProduct,
  toggleProductActive,
  deleteProduct,
  createVerifiedKnowledge,
  updateVerifiedKnowledge,
  deleteVerifiedKnowledge,
  saveAdSettings,
  subscribePersonalOrdersAdmin,
  listProductClicksAdmin,
} from '../services/firestoreService';
import { apiClient } from '../services/apiClient';
import {
  buildCsvImportPreview,
  parseProductsCsv,
  validateSafeExternalUrl,
  type CsvImportPreviewRow,
} from '../utils/marketplaceMatcher';
import { DEFAULT_VISION_HUB_CONFIG } from '../utils/visionHubDefaults';
import { DISCIPLINE_OPTIONS } from './VerifiedKnowledgeView';
import { ConfirmDialog } from './ConfirmDialog';
import { AdminPersonalOrdersTab } from './AdminPersonalOrdersTab';
import { AdminClickAnalyticsTab } from './AdminClickAnalyticsTab';
import { AdminCsvPreviewModal } from './AdminCsvPreviewModal';
import { AdminVisionBlocksTab } from './AdminVisionBlocksTab';
import type {
  AdBannerSettings,
  CompatibilityStatus,
  EngineeringDiscipline,
  MarketplaceName,
  PersonalOrder,
  ProductCatalogItem,
  ProductClickEvent,
  ReferenceLinkStatus,
  SparePartCategory,
  StockStatus,
  VerifiedKnowledgeEntry,
  VerifiedKnowledgeSourceType,
  VerifiedKnowledgeType,
  VisionHubConfig,
} from '../types/engineering';

export type AdminTab =
  | 'products'
  | 'orders'
  | 'analytics'
  | 'verified_knowledge'
  | 'ads'
  | 'vision_blocks';

interface AdminConsoleViewProps {
  uid: string;
  adminEmail: string;
  verifierName: string;
  isStrictAdmin: boolean;
  products: ProductCatalogItem[];
  verifiedKnowledge: VerifiedKnowledgeEntry[];
  adSettings: AdBannerSettings;
  visionHubConfig?: VisionHubConfig;
  initialTab?: AdminTab;
  onRefresh: () => void;
  onRedirectHome: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const PRODUCT_CATEGORIES: Array<{ value: SparePartCategory; label: string }> = [
  { value: 'Electrical', label: 'ไฟฟ้าอาคาร & ตู้คอนโทรล (MEP)' },
  { value: 'Automotive', label: 'รถยนต์ (EV/Auto)' },
  { value: 'Motorcycle', label: 'มอเตอร์ไซค์ (EV/Auto)' },
  { value: 'Electronics', label: 'อิเล็กทรอนิกส์ & บอร์ด (PCB)' },
  { value: 'Mechanical', label: 'เครื่องกล & ปั๊ม (Mechanical)' },
  { value: 'Plumbing', label: 'ระบบท่อ & วาล์ว (P&ID / Piping)' },
  { value: 'HVAC', label: 'ปรับอากาศ & ชิลเลอร์ (HVAC)' },
  { value: 'Industrial Equipment', label: 'โยธา & เครือข่าย / เครื่องมืออุตสาหกรรม (Civil/Network)' },
];

const KNOWLEDGE_TYPES: Array<{ id: VerifiedKnowledgeType; label: string }> = [
  { id: 'Equipment Spec', label: 'สเปกอุปกรณ์จริง (Equipment Spec)' },
  { id: 'Verified Circuit', label: 'วงจรที่ตรวจยืนยันแล้ว (Verified Circuit)' },
  { id: 'SOP', label: 'ขั้นตอนปฏิบัติงานมาตรฐาน (SOP)' },
  { id: 'Troubleshooting Guide', label: 'วิธีเช็กจุดเสียที่พิสูจน์แล้ว (Troubleshooting)' },
];

export const SOURCE_TYPE_OPTIONS: VerifiedKnowledgeSourceType[] = [
  'มาตรฐานสากล/วสท. (IEC/IEEE/ISO/EIT)',
  'Datasheet / คู่มือผู้ผลิต',
  'ตรวจวัดหน้างานจริง (Field Verified)',
];

export const LINK_STATUS_META: Record<
  ReferenceLinkStatus,
  { label: string; className: string }
> = {
  verified: {
    label: 'ลิงก์ใช้งานได้ (Verified)',
    className: 'text-emerald-800 bg-emerald-50 border-emerald-200',
  },
  unverified: {
    label: 'รอตรวจลิงก์ (Unverified)',
    className: 'text-amber-800 bg-amber-50 border-amber-200',
  },
  broken: {
    label: 'ลิงก์เสีย / เปิดไม่ได้ (Broken)',
    className: 'text-red-800 bg-red-50 border-red-200',
  },
  'no-link': {
    label: 'ไม่มีลิงก์ภายนอก (No Link)',
    className: 'text-slate-700 bg-slate-100 border-slate-200',
  },
};

function ImagePreviewBox({ url, heightClass = 'h-36' }: { url: string; heightClass?: string }) {
  const [failed, setFailed] = useState(false);
  const safe = url.trim() && validateSafeExternalUrl(url.trim()).valid ? url.trim() : '';

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!safe || failed) {
    return (
      <div
        className={`w-full ${heightClass} rounded-lg bg-slate-50 border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 text-xs p-3 text-center`}
      >
        <ImageIcon className="w-5 h-5 mb-1.5" />
        <span>{failed ? 'ไม่สามารถโหลดรูปจาก URL นี้ได้' : 'พรีวิวรูปภาพจะแสดงที่นี่'}</span>
      </div>
    );
  }

  return (
    <div
      className={`w-full ${heightClass} rounded-lg bg-slate-50 border border-slate-200 overflow-hidden flex items-center justify-center`}
    >
      <img
        src={safe}
        alt="พรีวิวรูปภาพ"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-contain"
      />
    </div>
  );
}

export function AdminConsoleView({
  uid,
  adminEmail,
  verifierName,
  isStrictAdmin,
  products,
  verifiedKnowledge,
  adSettings,
  visionHubConfig = DEFAULT_VISION_HUB_CONFIG,
  initialTab,
  onRefresh,
  onRedirectHome,
  onNotify,
}: AdminConsoleViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab || 'products');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Strict redirect guard for non-admin users navigating to /admin
  useEffect(() => {
    if (!isStrictAdmin) {
      onNotify('ไม่มีสิทธิ์เข้าถึงหน้าผู้ดูแลระบบ (/admin) — กำลังพากลับหน้าแรก', 'error');
      const timer = setTimeout(() => {
        onRedirectHome();
      }, 1800);
      return () => clearTimeout(timer);
    }
  }, [isStrictAdmin, onNotify, onRedirectHome]);

  // --- TAB 1: PRODUCTS STATE ---
  const [prodSearch, setProdSearch] = useState('');
  const [prodPlatformFilter, setProdPlatformFilter] = useState<'ALL' | 'Shopee' | 'Lazada' | 'Personal'>('ALL');
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductCatalogItem | null>(null);
  const [deleteProductTarget, setDeleteProductTarget] = useState<ProductCatalogItem | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [metaFetchNotice, setMetaFetchNotice] = useState<{ type: 'ok' | 'warn'; text: string } | null>(null);

  const [productName, setProductName] = useState('');
  const [brand, setBrand] = useState('');
  const [partNumber, setPartNumber] = useState('');
  const [modelNumber, setModelNumber] = useState('');
  const [category, setCategory] = useState<SparePartCategory>('Electrical');
  const [specifications, setSpecifications] = useState('');
  const [compatibilityStatus, setCompatibilityStatus] = useState<CompatibilityStatus>('EXACT MATCH');
  const [marketplace, setMarketplace] = useState<MarketplaceName>('Shopee Thailand');
  const [sellerName, setSellerName] = useState('');
  const [price, setPrice] = useState('');
  const [rating, setRating] = useState('4.8');
  const [reviewCount, setReviewCount] = useState('');
  const [stockQty, setStockQty] = useState('1');
  const [shippingTerms, setShippingTerms] = useState('');
  const [sellerContact, setSellerContact] = useState('');
  const [productImage, setProductImage] = useState('');
  const [productUrl, setProductUrl] = useState('');
  const [affiliateUrl, setAffiliateUrl] = useState('');
  const [isActive, setIsActive] = useState(true);

  // --- TAB 2: VERIFIED KNOWLEDGE STATE ---
  const [vkSearch, setVkSearch] = useState('');
  const [vkDisciplineFilter, setVkDisciplineFilter] = useState<'ALL' | EngineeringDiscipline>('ALL');
  const [vkSourceFilter, setVkSourceFilter] = useState<'ALL' | VerifiedKnowledgeSourceType>('ALL');
  const [vkLinkStatusFilter, setVkLinkStatusFilter] = useState<'ALL' | ReferenceLinkStatus>('ALL');
  const [showVkForm, setShowVkForm] = useState(false);
  const [editingVk, setEditingVk] = useState<VerifiedKnowledgeEntry | null>(null);
  const [deleteVkTarget, setDeleteVkTarget] = useState<VerifiedKnowledgeEntry | null>(null);
  const [savingVk, setSavingVk] = useState(false);
  const [checkingLink, setCheckingLink] = useState(false);
  const [linkCheckFeedback, setLinkCheckFeedback] = useState<string | null>(null);

  const [vkTitle, setVkTitle] = useState('');
  const [vkDiscipline, setVkDiscipline] = useState<EngineeringDiscipline>('MEP');
  const [vkType, setVkType] = useState<VerifiedKnowledgeType>('Equipment Spec');
  const [vkSourceType, setVkSourceType] = useState<VerifiedKnowledgeSourceType>('ตรวจวัดหน้างานจริง (Field Verified)');
  const [vkReferenceTitle, setVkReferenceTitle] = useState('');
  const [vkReferenceUrl, setVkReferenceUrl] = useState('');
  const [vkLinkStatus, setVkLinkStatus] = useState<ReferenceLinkStatus>('no-link');
  const [vkLastCheckedAt, setVkLastCheckedAt] = useState('');
  const [vkVerifiedBy, setVkVerifiedBy] = useState(adminEmail || verifierName);
  const [vkSystem, setVkSystem] = useState('');
  const [vkDate, setVkDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [vkContent, setVkContent] = useState('');
  const [vkKeySpecs, setVkKeySpecs] = useState('');
  const [vkSafetyNotes, setVkSafetyNotes] = useState('');
  const [vkMermaidCode, setVkMermaidCode] = useState('');
  const [vkTagsText, setVkTagsText] = useState('');

  // --- TAB 3: AD BANNER SETTINGS STATE ---
  const [adEnabled, setAdEnabled] = useState(adSettings.enabled);
  const [adSponsorLabel, setAdSponsorLabel] = useState(adSettings.sponsorLabel);
  const [adTitle, setAdTitle] = useState(adSettings.title);
  const [adDescription, setAdDescription] = useState(adSettings.description);
  const [adCtaLabel, setAdCtaLabel] = useState(adSettings.ctaLabel);
  const [adTargetUrl, setAdTargetUrl] = useState(adSettings.targetUrl);
  const [adImageUrl, setAdImageUrl] = useState(adSettings.imageUrl);
  const [savingAds, setSavingAds] = useState(false);

  // --- TAB 4: PERSONAL ORDERS & CLICK ANALYTICS & CSV PREVIEW STATE ---
  const [personalOrders, setPersonalOrders] = useState<PersonalOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [productClicks, setProductClicks] = useState<ProductClickEvent[]>([]);
  const [clicksLoading, setClicksLoading] = useState(false);
  const [csvPreviewFileName, setCsvPreviewFileName] = useState('');
  const [csvPreviewRows, setCsvPreviewRows] = useState<CsvImportPreviewRow[] | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);

  useEffect(() => {
    setAdEnabled(adSettings.enabled);
    setAdSponsorLabel(adSettings.sponsorLabel);
    setAdTitle(adSettings.title);
    setAdDescription(adSettings.description);
    setAdCtaLabel(adSettings.ctaLabel);
    setAdTargetUrl(adSettings.targetUrl);
    setAdImageUrl(adSettings.imageUrl);
  }, [adSettings]);

  // Real-time Personal Store Orders listener (strict Admin only)
  useEffect(() => {
    if (!isStrictAdmin) {
      setPersonalOrders([]);
      return;
    }
    setOrdersLoading(true);
    const unsub = subscribePersonalOrdersAdmin(
      (liveOrders) => {
        setPersonalOrders(liveOrders);
        setOrdersLoading(false);
      },
      () => {
        setOrdersLoading(false);
      }
    );
    return () => unsub();
  }, [isStrictAdmin]);

  // Quota-efficient one-time fetch for Click Analytics (with manual refresh button)
  const loadProductClicks = React.useCallback(async () => {
    if (!isStrictAdmin) return;
    setClicksLoading(true);
    try {
      const items = await listProductClicksAdmin(500);
      setProductClicks(items);
    } catch {
      // keep existing state cleanly
    } finally {
      setClicksLoading(false);
    }
  }, [isStrictAdmin]);

  useEffect(() => {
    if (isStrictAdmin) {
      void loadProductClicks();
    }
  }, [isStrictAdmin, loadProductClicks]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (prodPlatformFilter === 'Shopee' && p.marketplace !== 'Shopee Thailand') return false;
      if (prodPlatformFilter === 'Lazada' && p.marketplace !== 'Lazada Thailand') return false;
      if (
        prodPlatformFilter === 'Personal' &&
        p.marketplace !== 'Personal Store' &&
        p.marketplace !== 'Manual Catalog'
      ) {
        return false;
      }
      if (!q) return true;
      return `${p.productName} ${p.partNumber} ${p.brand} ${p.modelNumber} ${p.specifications} ${p.sellerName} ${p.shippingTerms || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [products, prodSearch, prodPlatformFilter]);

  const filteredVk = useMemo(() => {
    const q = vkSearch.trim().toLowerCase();
    return verifiedKnowledge.filter((v) => {
      if (vkDisciplineFilter !== 'ALL' && v.discipline !== vkDisciplineFilter) return false;
      const entrySource = v.sourceType || 'ตรวจวัดหน้างานจริง (Field Verified)';
      if (vkSourceFilter !== 'ALL' && entrySource !== vkSourceFilter) return false;
      const entryLinkStatus: ReferenceLinkStatus =
        v.linkStatus || (v.referenceUrl ? 'unverified' : 'no-link');
      if (vkLinkStatusFilter !== 'ALL' && entryLinkStatus !== vkLinkStatusFilter) return false;
      if (!q) return true;
      return `${v.title} ${v.systemOrBuilding} ${v.content} ${v.keySpecs} ${v.referenceTitle || ''} ${v.referenceUrl || ''} ${v.tags.join(' ')}`
        .toLowerCase()
        .includes(q);
    });
  }, [verifiedKnowledge, vkSearch, vkDisciplineFilter, vkSourceFilter, vkLinkStatusFilter]);

  if (!isStrictAdmin) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8 max-w-lg mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-xl bg-red-50 text-red-700 border border-red-200 flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-slate-900">ไม่มีสิทธิ์เข้าถึงหน้าผู้ดูแลระบบ (/admin)</h1>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            หน้าจัดการสินค้า คลังความรู้จริง และพื้นที่โฆษณาสงวนสิทธิ์เฉพาะผู้ดูแลระบบเท่านั้น ระบบกำลังพากลับสู่หน้าแรก
          </p>
        </div>
        <button
          type="button"
          onClick={onRedirectHome}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          กลับหน้าแรกทันที
        </button>
      </div>
    );
  }

  const isPersonalMarketplace = marketplace === 'Personal Store' || marketplace === 'Manual Catalog';

  // --- PRODUCT HANDLERS ---
  const resetProductForm = () => {
    setEditingProduct(null);
    setProductName('');
    setBrand('');
    setPartNumber('');
    setModelNumber('');
    setCategory('Electrical');
    setSpecifications('');
    setCompatibilityStatus('EXACT MATCH');
    setMarketplace('Shopee Thailand');
    setSellerName('');
    setPrice('');
    setRating('4.8');
    setReviewCount('');
    setStockQty('1');
    setShippingTerms('');
    setSellerContact('');
    setProductImage('');
    setProductUrl('');
    setAffiliateUrl('');
    setIsActive(true);
    setMetaFetchNotice(null);
  };

  const openEditProduct = (item: ProductCatalogItem) => {
    setEditingProduct(item);
    setProductName(item.productName);
    setBrand(item.brand);
    setPartNumber(item.partNumber);
    setModelNumber(item.modelNumber);
    setCategory(item.category);
    setSpecifications(item.specifications);
    setCompatibilityStatus(item.compatibilityStatus);
    setMarketplace(item.marketplace);
    setSellerName(item.sellerName);
    setPrice(item.price > 0 ? String(item.price) : '');
    setRating(item.rating > 0 ? String(item.rating) : '');
    setReviewCount(item.reviewCount > 0 ? String(item.reviewCount) : '');
    setStockQty(typeof item.stockQty === 'number' ? String(item.stockQty) : '1');
    setShippingTerms(item.shippingTerms || '');
    setSellerContact(item.sellerContact || '');
    setProductImage(item.productImage || '');
    setProductUrl(item.productUrl || '');
    setAffiliateUrl(item.affiliateUrl || '');
    setIsActive(item.isActive);
    setMetaFetchNotice(null);
    setShowProductForm(true);
  };

  const handleFetchProductMetadata = async () => {
    const candidateUrl = productUrl.trim() || affiliateUrl.trim();
    if (!candidateUrl) {
      onNotify('กรุณาวางลิงก์สินค้า (Product URL หรือ Affiliate URL) ก่อนกดดึงข้อมูลอัตโนมัติ', 'error');
      return;
    }
    const localCheck = validateSafeExternalUrl(candidateUrl);
    if (!localCheck.valid) {
      onNotify(localCheck.reason || 'ลิงก์ไม่ถูกต้อง (ต้องเป็น https://)', 'error');
      return;
    }

    setFetchingMeta(true);
    setMetaFetchNotice(null);
    try {
      const { result } = await apiClient.fetchProductMetadata(candidateUrl);
      if (result.fetched) {
        if (result.imageUrl) setProductImage(result.imageUrl);
        if (result.title && !productName.trim()) setProductName(result.title.slice(0, 220));
        if (result.description && !specifications.trim()) {
          setSpecifications(result.description.slice(0, 350));
        }
        setMetaFetchNotice({ type: 'ok', text: result.message });
        onNotify('ดึงรูปและข้อมูลสินค้าเบื้องต้นเรียบร้อยแล้ว กรุณาตรวจสอบก่อนบันทึก', 'success');
      } else {
        setMetaFetchNotice({ type: 'warn', text: result.message });
        onNotify('เว็บไซต์ปลายทางจำกัดการดึงอัตโนมัติ — กรุณาวาง URL รูปภาพด้วยตนเอง', 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ดึงข้อมูลจากลิงก์ไม่สำเร็จ';
      setMetaFetchNotice({ type: 'warn', text: `${msg} — สามารถวาง URL รูปภาพและกรอกสเปกด้วยตนเองได้ทันที` });
    } finally {
      setFetchingMeta(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productName.trim() || !partNumber.trim()) {
      onNotify('กรุณาระบุชื่อสินค้าและรหัสรุ่น (Part Number)', 'error');
      return;
    }

    if (productImage.trim()) {
      const check = validateSafeExternalUrl(productImage.trim());
      if (!check.valid) {
        onNotify(`URL รูปภาพไม่ถูกต้อง: ${check.reason}`, 'error');
        return;
      }
    }

    const linkToCheck = affiliateUrl.trim() || productUrl.trim();
    if (linkToCheck) {
      try {
        const res = await apiClient.validateMarketplaceUrl(linkToCheck, marketplace);
        if (!res.validation.valid) {
          onNotify(res.validation.reason || 'ลิงก์ Affiliate / สินค้าไม่ถูกต้อง', 'error');
          return;
        }
      } catch {
        const local = validateSafeExternalUrl(linkToCheck);
        if (!local.valid) {
          onNotify(local.reason || 'ลิงก์สินค้าไม่ถูกต้อง', 'error');
          return;
        }
      }
    }

    setSavingProduct(true);
    const parsedQty = Math.max(0, Math.floor(Number(stockQty) || 0));
    const stockStatus: StockStatus =
      isActive && (!isPersonalMarketplace || parsedQty > 0) ? 'Active' : 'Inactive';
    const payload = {
      productName: productName.trim(),
      brand: brand.trim(),
      partNumber: partNumber.trim(),
      oemNumber: '',
      modelNumber: modelNumber.trim(),
      category,
      specifications: specifications.trim(),
      compatibleModels: [],
      compatibilityStatus,
      productImage: productImage.trim(),
      marketplace,
      marketplaceProductId: '',
      sellerName: sellerName.trim() || (isPersonalMarketplace ? 'ร้าน EngHelper โดยผู้ดูแล' : ''),
      price: price ? Math.max(0, Number(price) || 0) : 0,
      currency: 'THB',
      stockStatus,
      stockQty: isPersonalMarketplace ? parsedQty : Math.max(0, parsedQty),
      shippingTerms: shippingTerms.trim(),
      sellerContact: sellerContact.trim(),
      rating: rating ? Math.min(5, Math.max(0, Number(rating) || 0)) : 0,
      reviewCount: reviewCount ? Math.max(0, Math.floor(Number(reviewCount) || 0)) : 0,
      productUrl: productUrl.trim() || affiliateUrl.trim(),
      affiliateUrl: affiliateUrl.trim(),
      sourceType: 'MANUAL' as const,
      sourceReference: isPersonalMarketplace
        ? 'Admin Personal Store'
        : affiliateUrl.trim()
          ? 'Admin Affiliate Entry'
          : 'Admin Manual Entry',
      verifiedAt: new Date().toISOString(),
      isActive,
      visibility: 'workspace' as const,
    };

    try {
      if (editingProduct) {
        await updateProduct(editingProduct.productId, payload);
        onNotify('อัปเดตสินค้าเรียบร้อยแล้ว — หน้าร้าน /shop อัปเดตอัตโนมัติ', 'success');
      } else {
        await createProduct(uid, payload);
        onNotify('เพิ่มสินค้าใหม่เข้า Firestore แล้ว — แสดงบน /shop ทันที', 'success');
      }
      resetProductForm();
      setShowProductForm(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกสินค้าไม่สำเร็จ', 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleActive = async (item: ProductCatalogItem) => {
    setTogglingId(item.productId);
    try {
      await toggleProductActive(item.productId, !item.isActive, item.partNumber);
      onNotify(
        !item.isActive
          ? `เปิดขาย "${item.productName}" บนหน้าร้าน /shop แล้ว`
          : `ปิดการขายชั่วคราว "${item.productName}" แล้ว`,
        'success'
      );
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'เปลี่ยนสถานะพร้อมขายไม่สำเร็จ', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!deleteProductTarget) return;
    try {
      await deleteProduct(deleteProductTarget.productId, deleteProductTarget.partNumber);
      onNotify('ลบสินค้าออกจาก Firestore แล้ว', 'success');
      setDeleteProductTarget(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบสินค้าไม่สำเร็จ', 'error');
    }
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('ไฟล์ CSV ต้องมีขนาดไม่เกิน 2 MB', 'error');
      e.target.value = '';
      return;
    }
    const text = await file.text();
    const parsed = parseProductsCsv(text);
    if (parsed.length === 0) {
      onNotify('ไม่พบแถวข้อมูลสินค้า (ต้องมีคอลัมน์ productName และ partNumber)', 'error');
      e.target.value = '';
      return;
    }

    const preview = buildCsvImportPreview(parsed, products);
    setCsvPreviewFileName(file.name);
    setCsvPreviewRows(preview);
    e.target.value = '';
  };

  const handleConfirmCsvImport = async () => {
    if (!csvPreviewRows) return;
    const toImport = csvPreviewRows.filter((r) => r.selected && !r.isDuplicate);
    if (toImport.length === 0) {
      onNotify('กรุณาเลือกอย่างน้อย 1 รายการเพื่อนำเข้า', 'error');
      return;
    }

    setImportingCsv(true);
    let imported = 0;
    const skipped = csvPreviewRows.length - toImport.length;
    try {
      for (const item of toImport) {
        const row = item.draft;
        const partNo = row.partNumber || '';
        const safeImg =
          row.productImage && validateSafeExternalUrl(row.productImage).valid ? row.productImage : '';
        const safeAff =
          row.affiliateUrl && validateSafeExternalUrl(row.affiliateUrl).valid ? row.affiliateUrl : '';
        const safeUrl =
          row.productUrl && validateSafeExternalUrl(row.productUrl).valid ? row.productUrl : safeAff;
        const rowIsActive =
          typeof row.isActive === 'boolean'
            ? row.isActive
            : row.stockStatus !== 'Inactive';

        await createProduct(uid, {
          productName: row.productName || 'Imported Product',
          brand: row.brand || '',
          partNumber: partNo,
          oemNumber: row.oemNumber || '',
          modelNumber: row.modelNumber || '',
          category: row.category || 'Electrical',
          specifications: row.specifications || '',
          compatibleModels: row.compatibleModels || [],
          compatibilityStatus: row.compatibilityStatus || 'EXACT MATCH',
          productImage: safeImg,
          marketplace: item.marketplace,
          marketplaceProductId: '',
          sellerName: row.sellerName || '',
          price: row.price || 0,
          currency: row.currency || 'THB',
          stockStatus: row.stockStatus || (rowIsActive ? 'Active' : 'Inactive'),
          stockQty: typeof row.stockQty === 'number' ? row.stockQty : 1,
          shippingTerms: row.shippingTerms || '',
          sellerContact: row.sellerContact || '',
          rating: row.rating || 4.8,
          reviewCount: row.reviewCount || 0,
          productUrl: safeUrl,
          affiliateUrl: safeAff,
          sourceType: 'CSV_IMPORT',
          sourceReference: csvPreviewFileName || 'CSV Import',
          verifiedAt: new Date().toISOString(),
          isActive: rowIsActive,
          visibility: 'workspace',
        });
        imported += 1;
      }
      setCsvPreviewRows(null);
      setCsvPreviewFileName('');
      onRefresh();
      onNotify(`นำเข้าสินค้าผ่าน CSV สำเร็จ ${imported} รายการ (ข้าม ${skipped} รายการ)`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'นำเข้าสินค้าผ่าน CSV ไม่สำเร็จ', 'error');
    } finally {
      setImportingCsv(false);
    }
  };

  const handleDownloadCsvTemplate = () => {
    const csv = [
      'productName,brand,partNumber,modelNumber,category,specifications,marketplace,sellerName,price,inStock,stockQty,shippingTerms,sellerContact,rating,reviewCount,productImage,productUrl,affiliateUrl',
      '"Schneider Magnetic Contactor 25A 220V","Schneider Electric","LC1D25M7","TeSys D","Electrical","3P 25A AC-3 Coil 220VAC 1NO+1NC","Shopee Thailand","Schneider Official",1450,TRUE,20,"ส่งด่วน Shopee","","4.9",185,"","https://shopee.co.th/",""',
      '"Fluke 117 True-RMS Multimeter","Fluke","FLUKE-117","117","Electronics","600V AC/DC AutoVolt VoltAlert","Lazada Thailand","Fluke Mall TH",7890,1,15,"LazMall ประกันศูนย์","","4.9",94,"","https://www.lazada.co.th/",""',
      '"ชุดตรวจเช็กเฟสและขั้วสายตู้คอนโทรล (ประกอบเองพร้อมส่ง)","EngHelper Custom","EH-TEST-01","V2","Electrical","กล่องทดสอบรีเลย์ 24VDC/220VAC พร้อมสายปากคีบ","Personal Store","ร้านของฉัน (EngHelper)",1250,TRUE,5,"ส่ง Flash/Kerry 50 บาท หรือนัดรับ กทม.","LINE: @enghelper หรือโทร 08x-xxx-xxxx",5.0,12,"","",""',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'enghelper_admin_products_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // --- VERIFIED KNOWLEDGE HANDLERS ---
  const resetVkForm = () => {
    setEditingVk(null);
    setVkTitle('');
    setVkDiscipline('MEP');
    setVkType('Equipment Spec');
    setVkSourceType('ตรวจวัดหน้างานจริง (Field Verified)');
    setVkReferenceTitle('');
    setVkReferenceUrl('');
    setVkLinkStatus('no-link');
    setVkLastCheckedAt('');
    setVkVerifiedBy(adminEmail || verifierName);
    setVkSystem('');
    setVkDate(new Date().toISOString().slice(0, 10));
    setVkContent('');
    setVkKeySpecs('');
    setVkSafetyNotes('');
    setVkMermaidCode('');
    setVkTagsText('');
    setLinkCheckFeedback(null);
  };

  const openEditVk = (entry: VerifiedKnowledgeEntry) => {
    setEditingVk(entry);
    setVkTitle(entry.title);
    setVkDiscipline(entry.discipline);
    setVkType(entry.knowledgeType);
    setVkSourceType(entry.sourceType || 'ตรวจวัดหน้างานจริง (Field Verified)');
    setVkReferenceTitle(entry.referenceTitle || '');
    setVkReferenceUrl(entry.referenceUrl || '');
    setVkLinkStatus(entry.linkStatus || (entry.referenceUrl ? 'unverified' : 'no-link'));
    setVkLastCheckedAt(entry.lastCheckedAt || '');
    setVkVerifiedBy(entry.verifiedBy || entry.verifiedByName || adminEmail);
    setVkSystem(entry.systemOrBuilding);
    setVkDate(entry.verifiedDate || new Date().toISOString().slice(0, 10));
    setVkContent(entry.content);
    setVkKeySpecs(entry.keySpecs || '');
    setVkSafetyNotes(entry.safetyNotes || '');
    setVkMermaidCode(entry.mermaidCode || '');
    setVkTagsText((entry.tags || []).join(', '));
    setLinkCheckFeedback(null);
    setShowVkForm(true);
  };

  const handleCheckReferenceLink = async () => {
    const trimmed = vkReferenceUrl.trim();
    if (!trimmed) {
      setVkLinkStatus('no-link');
      setVkLastCheckedAt(new Date().toISOString());
      setLinkCheckFeedback('ยังไม่ได้กรอก URL อ้างอิง — ตั้งสถานะเป็นไม่มีลิงก์ภายนอก (no-link)');
      return;
    }
    setCheckingLink(true);
    setLinkCheckFeedback(null);
    try {
      const { result } = await apiClient.checkReferenceLink(trimmed);
      setVkLinkStatus(result.linkStatus);
      setVkLastCheckedAt(result.checkedAt);
      setLinkCheckFeedback(result.message);
      onNotify(
        result.linkStatus === 'verified'
          ? 'ตรวจลิงก์สำเร็จ: เปิดใช้งานได้จริง (Verified)'
          : result.message,
        result.linkStatus === 'broken' ? 'error' : 'success'
      );
    } catch (err) {
      setVkLinkStatus('unverified');
      const msg = err instanceof Error ? err.message : 'ตรวจลิงก์ไม่สำเร็จ';
      setLinkCheckFeedback(msg);
      onNotify(msg, 'error');
    } finally {
      setCheckingLink(false);
    }
  };

  const handleSaveVk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vkTitle.trim() || !vkContent.trim()) {
      onNotify('กรุณากรอกหัวข้อและเนื้อหาความรู้จริง', 'error');
      return;
    }
    const trimmedRefUrl = vkReferenceUrl.trim();
    if (trimmedRefUrl) {
      const check = validateSafeExternalUrl(trimmedRefUrl);
      if (!check.valid) {
        onNotify(`ลิงก์อ้างอิงไม่ถูกต้อง: ${check.reason}`, 'error');
        return;
      }
    }

    setSavingVk(true);
    const resolvedLinkStatus: ReferenceLinkStatus = trimmedRefUrl
      ? vkLinkStatus === 'no-link'
        ? 'unverified'
        : vkLinkStatus
      : 'no-link';

    const payload = {
      verifiedByName: verifierName,
      verifiedBy: vkVerifiedBy.trim() || adminEmail || verifierName,
      title: vkTitle.trim(),
      discipline: vkDiscipline,
      knowledgeType: vkType,
      sourceType: vkSourceType,
      referenceTitle: vkReferenceTitle.trim(),
      referenceUrl: trimmedRefUrl,
      linkStatus: resolvedLinkStatus,
      lastCheckedAt: vkLastCheckedAt,
      systemOrBuilding: vkSystem.trim() || 'ทั่วไป',
      content: vkContent.trim(),
      keySpecs: vkKeySpecs.trim(),
      safetyNotes: vkSafetyNotes.trim(),
      mermaidCode: vkMermaidCode.trim(),
      tags: vkTagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 15),
      verifiedDate: vkDate || new Date().toISOString().slice(0, 10),
    };

    try {
      if (editingVk) {
        await updateVerifiedKnowledge(editingVk.id, payload);
        onNotify('อัปเดตข้อมูลในคลังความรู้จริง (verified_knowledge) แล้ว', 'success');
      } else {
        await createVerifiedKnowledge(uid, payload);
        onNotify('เพิ่มความรู้จริงลงคลัง Verified KB เรียบร้อยแล้ว', 'success');
      }
      resetVkForm();
      setShowVkForm(false);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกคลังความรู้จริงไม่สำเร็จ', 'error');
    } finally {
      setSavingVk(false);
    }
  };

  const handleConfirmDeleteVk = async () => {
    if (!deleteVkTarget) return;
    try {
      await deleteVerifiedKnowledge(deleteVkTarget.id, deleteVkTarget.title);
      onNotify('ลบข้อมูลออกจากคลังความรู้จริงแล้ว', 'success');
      setDeleteVkTarget(null);
      onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบไม่สำเร็จ', 'error');
    }
  };

  // --- AD BANNER SETTINGS HANDLER ---
  const handleSaveAds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adTargetUrl.trim()) {
      const check = validateSafeExternalUrl(adTargetUrl.trim());
      if (!check.valid) {
        onNotify(`ลิงก์ปลายทางโฆษณาไม่ถูกต้อง: ${check.reason}`, 'error');
        return;
      }
    }
    if (adImageUrl.trim()) {
      const check = validateSafeExternalUrl(adImageUrl.trim());
      if (!check.valid) {
        onNotify(`URL รูปแบนเนอร์ไม่ถูกต้อง: ${check.reason}`, 'error');
        return;
      }
    }

    setSavingAds(true);
    try {
      await saveAdSettings({
        enabled: adEnabled,
        sponsorLabel: adSponsorLabel.trim() || 'พื้นที่ผู้สนับสนุน / พันธมิตรงานช่าง',
        title: adTitle.trim(),
        description: adDescription.trim(),
        ctaLabel: adCtaLabel.trim() || 'ดูรายละเอียด',
        targetUrl: adTargetUrl.trim(),
        imageUrl: adImageUrl.trim(),
        updatedBy: adminEmail,
      });
      onNotify(
        adEnabled
          ? 'บันทึกและเปิดแสดงพื้นที่โฆษณาบนหน้าร้าน /shop แล้ว'
          : 'บันทึกและปิดซ่อนพื้นที่โฆษณาบนหน้าร้าน /shop แล้ว',
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกตั้งค่าโฆษณาไม่สำเร็จ', 'error');
    } finally {
      setSavingAds(false);
    }
  };

  const activeProductsCount = products.filter((p) => p.isActive).length;
  const verifiedLinksCount = verifiedKnowledge.filter((v) => v.linkStatus === 'verified').length;

  const pendingOrdersCount = personalOrders.filter((o) => o.status === 'รอติดต่อ').length;

  return (
    <div className="space-y-6">
      {/* Header & Admin Scope */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-sky-700">/admin · EngHelper Admin Console</p>
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 mt-1">
              ระบบผู้ดูแลระบบ (สินค้า · ออเดอร์ · สถิติคลิก · คลังความรู้ · โฆษณา)
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              บัญชีผู้ดูแลระบบที่ได้รับสิทธิ์: <span className="font-mono text-slate-900">{adminEmail}</span> — การแก้ไขทั้งหมดอัปเดตเรียลไทม์ผ่าน Firestore
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-700 shrink-0">
            <div>
              <p className="text-[11px] text-slate-500">สินค้าเปิดขาย</p>
              <p className="text-lg font-semibold text-slate-900">
                {activeProductsCount}/{products.length}
              </p>
            </div>
            <div className="h-8 w-px bg-slate-200" />
            <div>
              <p className="text-[11px] text-slate-500">ออเดอร์รอติดต่อ</p>
              <p className="text-lg font-semibold text-amber-700">{pendingOrdersCount}</p>
            </div>
            <div className="h-8 w-px bg-slate-200" />
            <div>
              <p className="text-[11px] text-slate-500">ยอดคลิกรวม</p>
              <p className="text-lg font-semibold text-sky-700">{productClicks.length}</p>
            </div>
            <div className="h-8 w-px bg-slate-200 hidden sm:block" />
            <div className="hidden sm:block">
              <p className="text-[11px] text-slate-500">KB (ลิงก์ผ่าน)</p>
              <p className="text-lg font-semibold text-slate-900">
                {verifiedKnowledge.length} <span className="text-xs text-emerald-700">({verifiedLinksCount})</span>
              </p>
            </div>
          </div>
        </div>

        {/* 5 Primary Admin Tabs */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('products')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors min-h-[44px] whitespace-nowrap ${
              activeTab === 'products'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            จัดการสินค้า &amp; ร้านของฉัน · {products.length}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors min-h-[44px] whitespace-nowrap ${
              activeTab === 'orders'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            ออเดอร์ร้านของฉัน · {personalOrders.length}
            {pendingOrdersCount > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-amber-500 text-white">
                {pendingOrdersCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors min-h-[44px] whitespace-nowrap ${
              activeTab === 'analytics'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            สถิติการคลิกสินค้า · {productClicks.length}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('verified_knowledge')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors min-h-[44px] whitespace-nowrap ${
              activeTab === 'verified_knowledge'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            คลังความรู้จริง &amp; ตรวจลิงก์ · {verifiedKnowledge.length}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ads')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors min-h-[44px] whitespace-nowrap ${
              activeTab === 'ads'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Megaphone className="w-4 h-4" />
            พื้นที่โฆษณา /shop ({adSettings.enabled ? 'เปิดอยู่' : 'ปิดอยู่'})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('vision_blocks')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-medium rounded-lg border transition-colors min-h-[44px] whitespace-nowrap ${
              activeTab === 'vision_blocks'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-4 h-4" />
            บล็อคข้อความ &amp; เครื่องมือ 5 สาขา
          </button>
        </div>
      </div>

      {/* ================= TAB 1: PRODUCTS MANAGEMENT ================= */}
      {activeTab === 'products' && (
        <div className="space-y-5">
          {/* Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="ค้นหาชื่อสินค้า, Part Number, ร้านค้า..."
                  className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'ALL', label: 'ทั้งหมด' },
                    { id: 'Shopee', label: 'Shopee' },
                    { id: 'Lazada', label: 'Lazada' },
                    { id: 'Personal', label: 'ร้านของฉัน' },
                  ] as const
                ).map((pf) => (
                  <button
                    key={pf.id}
                    type="button"
                    onClick={() => setProdPlatformFilter(pf.id)}
                    className={`px-2.5 py-2 text-xs font-medium rounded-lg border min-h-[40px] whitespace-nowrap ${
                      prodPlatformFilter === pf.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {pf.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadCsvTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg min-h-[40px]"
              >
                <Download className="w-3.5 h-3.5" />
                ตัวอย่าง CSV
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer min-h-[40px]">
                <Upload className="w-3.5 h-3.5" />
                นำเข้า CSV หลายชิ้น
                <input type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
              </label>
              <button
                type="button"
                onClick={() => {
                  resetProductForm();
                  setShowProductForm(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg min-h-[40px]"
              >
                <Plus className="w-3.5 h-3.5" />
                เพิ่มสินค้าใหม่
              </button>
            </div>
          </div>

          {/* Add / Edit Product Form */}
          {showProductForm && (
            <form onSubmit={handleSaveProduct} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h2 className="text-base font-semibold text-slate-900">
                  {editingProduct ? 'แก้ไขข้อมูลสินค้า' : 'เพิ่มสินค้าใหม่เข้าหน้าร้าน /shop'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setShowProductForm(false);
                    resetProductForm();
                  }}
                  className="p-2 text-slate-500 hover:text-slate-900"
                  aria-label="ปิดฟอร์ม"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-8 space-y-4">
                  {/* Platform + Category */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">ช่องทางขาย / แพลตฟอร์ม</label>
                      <select
                        value={marketplace}
                        onChange={(e) => setMarketplace(e.target.value as MarketplaceName)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="Shopee Thailand">Shopee Thailand (Affiliate)</option>
                        <option value="Lazada Thailand">Lazada Thailand (Affiliate)</option>
                        <option value="Personal Store">ขายของส่วนตัว (ร้านของฉัน)</option>
                        <option value="Manual Catalog">Catalog ทั่วไป</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">หมวดหมู่ 5 สาขา</label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as SparePartCategory)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {PRODUCT_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* URL + Auto Fetch Metadata */}
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-slate-900">
                          {isPersonalMarketplace
                            ? 'ลิงก์รายละเอียดเพิ่มเติม (ไม่บังคับสำหรับร้านของฉัน)'
                            : 'ลิงก์สินค้า & Affiliate (รองรับดึงรูป/ชื่อสินค้าอัตโนมัติ)'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          วางลิงก์แล้วกดปุ่มเพื่อดึงรูปภาพและชื่อสินค้า หากเว็บปลายทางป้องกันบอทสามารถวาง URL รูปเองด้านขวาได้ทันที
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={fetchingMeta || (!productUrl.trim() && !affiliateUrl.trim())}
                        onClick={handleFetchProductMetadata}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-sky-700 hover:bg-sky-800 text-white rounded-lg disabled:opacity-50 min-h-[40px] shrink-0"
                      >
                        {fetchingMeta ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        {fetchingMeta ? 'กำลังดึงข้อมูล...' : 'ดึงรูปและข้อมูลสินค้าอัตโนมัติ'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          ลิงก์สินค้าหลัก (Product URL)
                        </label>
                        <input
                          type="url"
                          value={productUrl}
                          onChange={(e) => setProductUrl(e.target.value)}
                          placeholder="https://shopee.co.th/... หรือ https://www.lazada.co.th/..."
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          ลิงก์ Affiliate URL (ถ้ามี)
                        </label>
                        <input
                          type="url"
                          value={affiliateUrl}
                          onChange={(e) => setAffiliateUrl(e.target.value)}
                          placeholder="https://s.shopee.co.th/... หรือ https://s.lazada.co.th/..."
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    {metaFetchNotice && (
                      <div
                        className={`text-xs px-3 py-2 rounded-lg border flex items-start gap-2 ${
                          metaFetchNotice.type === 'ok'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        {metaFetchNotice.type === 'ok' ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                        )}
                        <span>{metaFetchNotice.text}</span>
                      </div>
                    )}
                  </div>

                  {/* Basic info */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อสินค้า *</label>
                      <input
                        type="text"
                        required
                        value={productName}
                        onChange={(e) => setProductName(e.target.value)}
                        placeholder="เช่น Schneider Magnetic Contactor 25A 220V รุ่น LC1D25M7"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Part Number / รหัสรุ่น *</label>
                      <input
                        type="text"
                        required
                        value={partNumber}
                        onChange={(e) => setPartNumber(e.target.value)}
                        placeholder="เช่น LC1D25M7"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">ยี่ห้อ / รุ่นซีรีส์</label>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={brand}
                          onChange={(e) => setBrand(e.target.value)}
                          placeholder="ยี่ห้อ"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                        <input
                          type="text"
                          value={modelNumber}
                          onChange={(e) => setModelNumber(e.target.value)}
                          placeholder="ซีรีส์"
                          className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">สเปกสั้นๆ (Key Specifications)</label>
                    <input
                      type="text"
                      value={specifications}
                      onChange={(e) => setSpecifications(e.target.value)}
                      placeholder="เช่น 3P 25A AC-3 Coil 220VAC หน้าสัมผัส 1NO+1NC"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">ราคา (THB)</label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">จำนวนคงเหลือ (ชิ้น)</label>
                      <input
                        type="number"
                        min={0}
                        value={stockQty}
                        onChange={(e) => setStockQty(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">คะแนน (0-5)</label>
                      <input
                        type="number"
                        min={0}
                        max={5}
                        step="0.1"
                        value={rating}
                        onChange={(e) => setRating(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">จำนวนรีวิว</label>
                      <input
                        type="number"
                        min={0}
                        value={reviewCount}
                        onChange={(e) => setReviewCount(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Personal Store / Shipping & Seller Contact */}
                  <div
                    className={`p-3.5 rounded-lg border space-y-3 ${
                      isPersonalMarketplace
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                      <Store className={`w-4 h-4 ${isPersonalMarketplace ? 'text-emerald-700' : 'text-slate-500'}`} />
                      <span>
                        {isPersonalMarketplace
                          ? 'ข้อมูลร้านของฉัน (แสดงในหน้าต่างสั่งซื้อกับผู้ขายโดยตรง — ไม่เด้งไป Shopee/Lazada)'
                          : 'ข้อมูลร้านค้า & เงื่อนไขจัดส่งเพิ่มเติม'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">ชื่อร้านค้า</label>
                        <input
                          type="text"
                          value={sellerName}
                          onChange={(e) => setSellerName(e.target.value)}
                          placeholder={isPersonalMarketplace ? 'ร้านของฉัน (EngHelper)' : 'Official Store'}
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          เงื่อนไขจัดส่ง / นัดรับ / สั่งทำ
                        </label>
                        <input
                          type="text"
                          value={shippingTerms}
                          onChange={(e) => setShippingTerms(e.target.value)}
                          placeholder="เช่น ส่ง Flash 50฿ / นัดรับ กทม. / สั่งทำ 3 วัน"
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          ช่องทางติดต่อผู้ขาย (LINE / โทร)
                        </label>
                        <input
                          type="text"
                          value={sellerContact}
                          onChange={(e) => setSellerContact(e.target.value)}
                          placeholder="เช่น LINE: @myshop หรือ 08x-xxx-xxxx"
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Image URL + Live Preview + Active Switch */}
                <div className="lg:col-span-4 space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">URL รูปภาพสินค้า (พร้อมพรีวิว)</label>
                    <input
                      type="url"
                      value={productImage}
                      onChange={(e) => setProductImage(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg mb-2"
                    />
                    <ImagePreviewBox url={productImage} />
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-slate-900">สถานะพร้อมขายบน /shop</p>
                      <p className="text-[11px] text-slate-500">
                        {isActive ? 'เปิดขาย (แสดงบนหน้าร้านทันที)' : 'ปิดชั่วคราว (ซ่อนจากหน้าร้าน)'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isActive}
                      onClick={() => setIsActive((v) => !v)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                        isActive ? 'bg-emerald-600' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                          isActive ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowProductForm(false);
                    resetProductForm();
                  }}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg min-h-[40px]"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="px-4 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50 min-h-[40px]"
                >
                  {savingProduct ? 'กำลังบันทึก...' : editingProduct ? 'บันทึกการแก้ไขสินค้า' : 'เพิ่มสินค้าเข้าหน้าร้าน'}
                </button>
              </div>
            </form>
          )}

          {/* Products Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredProducts.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Package className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-900">ไม่พบสินค้าที่ตรงกับตัวกรอง</p>
                <p className="text-xs text-slate-500">
                  กด &ldquo;เพิ่มสินค้าใหม่&rdquo; หรือ &ldquo;นำเข้า CSV หลายชิ้น&rdquo; เพื่อเริ่มแสดงสินค้าจริงบนหน้าร้าน /shop แบบเรียลไทม์
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">สินค้า / รุ่น / สเปก</th>
                      <th className="py-3 px-4 font-semibold">ช่องทาง &amp; หมวด</th>
                      <th className="py-3 px-4 font-semibold text-right">ราคา / สต็อกหรือคะแนน</th>
                      <th className="py-3 px-4 font-semibold text-center">พร้อมขาย</th>
                      <th className="py-3 px-4 font-semibold text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredProducts.map((item) => {
                      const isShopee = item.marketplace === 'Shopee Thailand';
                      const isLazada = item.marketplace === 'Lazada Thailand';
                      const isPersonal =
                        item.marketplace === 'Personal Store' || item.marketplace === 'Manual Catalog';
                      const safeExtUrl =
                        (item.affiliateUrl && validateSafeExternalUrl(item.affiliateUrl).valid && item.affiliateUrl) ||
                        (item.productUrl && validateSafeExternalUrl(item.productUrl).valid && item.productUrl) ||
                        '';
                      return (
                        <tr key={item.productId} className="hover:bg-slate-50/70 align-middle">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-[240px]">
                              <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                                {item.productImage && validateSafeExternalUrl(item.productImage).valid ? (
                                  <img
                                    src={item.productImage}
                                    alt={item.productName}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Package className="w-4 h-4 text-slate-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-slate-900 truncate max-w-[300px]">
                                  {item.productName}
                                </p>
                                <p className="text-[11px] font-mono text-slate-500 truncate max-w-[300px]">
                                  PN: {item.partNumber} {item.specifications ? `· ${item.specifications}` : ''}
                                </p>
                                {isPersonal && item.shippingTerms && (
                                  <p className="text-[11px] text-emerald-800 truncate max-w-[300px]">
                                    จัดส่ง: {item.shippingTerms}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                                isShopee
                                  ? 'text-[#C2410C] bg-orange-50 border-orange-200'
                                  : isLazada
                                    ? 'text-[#0F146D] bg-blue-50 border-blue-200'
                                    : 'text-emerald-800 bg-emerald-50 border-emerald-200'
                              }`}
                            >
                              {isShopee ? 'Shopee' : isLazada ? 'Lazada' : 'ร้านของฉัน'}
                            </span>
                            <p className="text-[11px] text-slate-500 mt-1">{item.category}</p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                            <p className="text-sm font-semibold text-slate-900">
                              {item.price > 0 ? `฿${(Number(item.price) || 0).toLocaleString('th-TH')}` : '—'}
                            </p>
                            {isPersonal ? (
                              <p className="text-[11px] text-emerald-700">
                                คงเหลือ {typeof item.stockQty === 'number' ? item.stockQty : 1} ชิ้น
                              </p>
                            ) : (
                              <p className="text-[11px] text-slate-500 inline-flex items-center gap-0.5 justify-end">
                                <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                                {item.rating > 0 ? item.rating.toFixed(1) : '—'} ({item.reviewCount})
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={item.isActive}
                              disabled={togglingId === item.productId}
                              onClick={() => void handleToggleActive(item)}
                              title={item.isActive ? 'กำลังเปิดขาย (คลิกเพื่อปิด)' : 'ปิดขายอยู่ (คลิกเพื่อเปิด)'}
                              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-50 ${
                                item.isActive ? 'bg-emerald-600' : 'bg-slate-300'
                              }`}
                            >
                              <span
                                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                                  item.isActive ? 'translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {safeExtUrl && (
                                <a
                                  href={safeExtUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-2 text-sky-700 hover:bg-sky-50 rounded-md"
                                  title="เปิดลิงก์ Affiliate / สินค้า"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditProduct(item)}
                                className="p-2 text-slate-600 hover:bg-slate-100 rounded-md"
                                title="แก้ไขสินค้า"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteProductTarget(item)}
                                className="p-2 text-red-700 hover:bg-red-50 rounded-md"
                                title="ลบสินค้า"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 2: VERIFIED KNOWLEDGE MANAGEMENT ================= */}
      {activeTab === 'verified_knowledge' && (
        <div className="space-y-5">
          {/* Toolbar & Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={vkSearch}
                  onChange={(e) => setVkSearch(e.target.value)}
                  placeholder="ค้นหาหัวข้อ อาคาร/ระบบ ชื่อเอกสารอ้างอิง หรือแท็ก..."
                  className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  resetVkForm();
                  setShowVkForm(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg min-h-[42px] shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                เพิ่มความรู้จริงใหม่
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={vkDisciplineFilter}
                onChange={(e) => setVkDisciplineFilter(e.target.value as 'ALL' | EngineeringDiscipline)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">ทุกสาขา (5 สาขา)</option>
                {DISCIPLINE_OPTIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
              <select
                value={vkSourceFilter}
                onChange={(e) => setVkSourceFilter(e.target.value as 'ALL' | VerifiedKnowledgeSourceType)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">ทุกประเภทแหล่งที่มา (Source Type)</option>
                {SOURCE_TYPE_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={vkLinkStatusFilter}
                onChange={(e) => setVkLinkStatusFilter(e.target.value as 'ALL' | ReferenceLinkStatus)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">ทุกสถานะลิงก์อ้างอิง</option>
                <option value="verified">ลิงก์ใช้งานได้ (Verified)</option>
                <option value="unverified">รอตรวจลิงก์ (Unverified)</option>
                <option value="broken">ลิงก์เสีย / เปิดไม่ได้ (Broken)</option>
                <option value="no-link">ไม่มีลิงก์ภายนอก (No Link)</option>
              </select>
            </div>
          </div>

          {/* Add / Edit Verified Knowledge Form */}
          {showVkForm && (
            <form onSubmit={handleSaveVk} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h2 className="text-base font-semibold text-slate-900">
                  {editingVk ? 'แก้ไขข้อมูลในคลังความรู้จริง' : 'เพิ่มความรู้จริงลง Firestore (verified_knowledge)'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setShowVkForm(false);
                    resetVkForm();
                  }}
                  className="p-2 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">หัวข้อความรู้จริง *</label>
                  <input
                    type="text"
                    required
                    value={vkTitle}
                    onChange={(e) => setVkTitle(e.target.value)}
                    placeholder="เช่น การไล่วงจรตู้ ATS อาคาร A และค่ามาตรฐานการตรวจวัด"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อระบบ / อาคาร / เครื่องจักร *</label>
                  <input
                    type="text"
                    required
                    value={vkSystem}
                    onChange={(e) => setVkSystem(e.target.value)}
                    placeholder="เช่น อาคารสำนักงาน A ชั้นใต้ดิน — ตู้ MDB-01"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">หมวดงาน (5 สาขา)</label>
                  <select
                    value={vkDiscipline}
                    onChange={(e) => setVkDiscipline(e.target.value as EngineeringDiscipline)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {DISCIPLINE_OPTIONS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ประเภทความรู้</label>
                  <select
                    value={vkType}
                    onChange={(e) => setVkType(e.target.value as VerifiedKnowledgeType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {KNOWLEDGE_TYPES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">วันที่อัปเดต / ยืนยัน</label>
                  <input
                    type="date"
                    value={vkDate}
                    onChange={(e) => setVkDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              {/* Source Attribution & Link Checker Block */}
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Link2 className="w-4 h-4 text-sky-700" />
                    <span>แหล่งที่มาเอกสารอ้างอิง &amp; ระบบตรวจลิงก์ (AI จะใช้อ้างอิงเฉพาะลิงก์ที่มีจริงเท่านั้น)</span>
                  </div>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded border ${LINK_STATUS_META[vkLinkStatus].className}`}
                  >
                    {LINK_STATUS_META[vkLinkStatus].label}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      ประเภทแหล่งที่มา (sourceType)
                    </label>
                    <select
                      value={vkSourceType}
                      onChange={(e) => setVkSourceType(e.target.value as VerifiedKnowledgeSourceType)}
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      {SOURCE_TYPE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      ชื่อมาตรฐาน / เอกสารอ้างอิง (referenceTitle)
                    </label>
                    <input
                      type="text"
                      value={vkReferenceTitle}
                      onChange={(e) => setVkReferenceTitle(e.target.value)}
                      placeholder="เช่น มาตรฐานการติดตั้งทางไฟฟ้า วสท. 2564 หรือ Schneider TeSys D Datasheet"
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-7">
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      ลิงก์อ้างอิงต้นฉบับ (referenceUrl · เฉพาะ https://)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="url"
                        value={vkReferenceUrl}
                        onChange={(e) => {
                          const val = e.target.value;
                          setVkReferenceUrl(val);
                          if (!val.trim()) {
                            setVkLinkStatus('no-link');
                          } else if (vkLinkStatus === 'no-link') {
                            setVkLinkStatus('unverified');
                          }
                        }}
                        placeholder="https://www.se.com/... หรือปล่อยว่างหากเป็นการวัดหน้างานจริง"
                        className="flex-1 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={checkingLink}
                        onClick={handleCheckReferenceLink}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-sky-700 hover:bg-sky-800 text-white rounded-lg disabled:opacity-50 min-h-[40px] shrink-0"
                      >
                        {checkingLink ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        ตรวจลิงก์
                      </button>
                    </div>
                  </div>
                  <div className="md:col-span-5">
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      ผู้ยืนยันข้อมูล (verifiedBy)
                    </label>
                    <input
                      type="text"
                      value={vkVerifiedBy}
                      onChange={(e) => setVkVerifiedBy(e.target.value)}
                      placeholder={adminEmail}
                      className="w-full px-3 py-2 text-xs sm:text-sm font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                {linkCheckFeedback && (
                  <p className="text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2">
                    ผลการตรวจลิงก์: {linkCheckFeedback}
                    {vkLastCheckedAt ? ` (${new Date(vkLastCheckedAt).toLocaleString('th-TH')})` : ''}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  เนื้อหาความรู้ที่ยืนยันแล้ว (SOP / วงจร / วิธีเช็กจุดเสีย) *
                </label>
                <textarea
                  rows={5}
                  required
                  value={vkContent}
                  onChange={(e) => setVkContent(e.target.value)}
                  placeholder="ระบุข้อเท็จจริง ขั้นตอนปฏิบัติงาน หรือค่ามาตรฐานที่ตรวจสอบหน้างานจริงแล้ว"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">สเปกอุปกรณ์สำคัญ (Key Specs)</label>
                  <textarea
                    rows={2}
                    value={vkKeySpecs}
                    onChange={(e) => setVkKeySpecs(e.target.value)}
                    placeholder="เช่น Contactor LC1D25M7, Coil 220VAC, Overload LRD22"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ข้อควรระวังความปลอดภัย</label>
                  <textarea
                    rows={2}
                    value={vkSafetyNotes}
                    onChange={(e) => setVkSafetyNotes(e.target.value)}
                    placeholder="เช่น ตัดไฟ Lockout/Tagout และวัดไฟ 0V ก่อนแตะบัสบาร์"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">โค้ด Mermaid.js (ถ้ามี)</label>
                  <textarea
                    rows={3}
                    value={vkMermaidCode}
                    onChange={(e) => setVkMermaidCode(e.target.value)}
                    placeholder="flowchart TD ..."
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">แท็กค้นหา (คั่นด้วยลูกน้ำ)</label>
                  <input
                    type="text"
                    value={vkTagsText}
                    onChange={(e) => setVkTagsText(e.target.value)}
                    placeholder="เช่น MDB, ATS, อาคารA, 3-Phase"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowVkForm(false);
                    resetVkForm();
                  }}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-700 rounded-lg min-h-[40px]"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingVk}
                  className="px-4 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50 min-h-[40px]"
                >
                  {savingVk ? 'กำลังบันทึก...' : editingVk ? 'บันทึกการแก้ไขความรู้' : 'บันทึกลงคลังความรู้จริง'}
                </button>
              </div>
            </form>
          )}

          {/* Verified Knowledge List */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredVk.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-900">ไม่พบรายการในคลังความรู้จริงที่ตรงกับตัวกรอง</p>
                <p className="text-xs text-slate-500">
                  เพิ่มความรู้ที่ผ่านการยืนยันแล้วที่นี่ หรือกด &ldquo;บันทึกลงคลังความรู้จริง&rdquo; จากหน้าวิเคราะห์ภาพ
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {filteredVk.map((entry) => {
                  const status: ReferenceLinkStatus =
                    entry.linkStatus || (entry.referenceUrl ? 'unverified' : 'no-link');
                  const safeRefUrl =
                    entry.referenceUrl && validateSafeExternalUrl(entry.referenceUrl).valid
                      ? entry.referenceUrl
                      : '';
                  return (
                    <div
                      key={entry.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-slate-50/60"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-sky-800">{entry.discipline}</span>
                          <span>·</span>
                          <span>{entry.sourceType || 'ตรวจวัดหน้างานจริง (Field Verified)'}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">อัปเดต {entry.verifiedDate}</span>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded border ${LINK_STATUS_META[status].className}`}
                          >
                            {LINK_STATUS_META[status].label}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900">{entry.title}</h3>
                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">{entry.content}</p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          <span>ระบบ: {entry.systemOrBuilding}</span>
                          {entry.referenceTitle && <span>เอกสาร: {entry.referenceTitle}</span>}
                          {entry.verifiedBy && <span className="font-mono">ยืนยันโดย: {entry.verifiedBy}</span>}
                          {safeRefUrl && (
                            <a
                              href={safeRefUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-sky-700 hover:underline font-medium"
                            >
                              เปิดลิงก์อ้างอิง <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditVk(entry)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-lg min-h-[38px]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          แก้ไข
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteVkTarget(entry)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium border border-red-200 text-red-700 hover:bg-red-50 rounded-lg min-h-[38px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          ลบ
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= TAB 3: AD BANNER SLOT SETTINGS ================= */}
      {activeTab === 'ads' && (
        <form onSubmit={handleSaveAds} className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                พื้นที่โฆษณา / ผู้สนับสนุนบนหน้าร้าน (/shop Ad Banner Slot)
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                แสดงผลในตำแหน่งเฉพาะด้านบนรายการสินค้าบน `/shop` อย่างสุภาพ ไม่บังปุ่มหลัก แถบเมนูมือถือ หรือคำเตือนด้านความปลอดภัย
              </p>
            </div>
            <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 shrink-0">
              <span className="text-xs font-semibold text-slate-900">
                {adEnabled ? 'เปิดแสดงโฆษณา' : 'ปิดซ่อนโฆษณา'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={adEnabled}
                onClick={() => setAdEnabled((v) => !v)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  adEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
                    adEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ป้ายกำกับผู้สนับสนุน</label>
                  <input
                    type="text"
                    value={adSponsorLabel}
                    onChange={(e) => setAdSponsorLabel(e.target.value)}
                    placeholder="เช่น พื้นที่ผู้สนับสนุน / พันธมิตรงานช่าง"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ข้อความปุ่มกด (CTA)</label>
                  <input
                    type="text"
                    value={adCtaLabel}
                    onChange={(e) => setAdCtaLabel(e.target.value)}
                    placeholder="เช่น ดูรายละเอียดโปรโมชัน"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">หัวข้อแบนเนอร์โฆษณา</label>
                <input
                  type="text"
                  value={adTitle}
                  onChange={(e) => setAdTitle(e.target.value)}
                  placeholder="เช่น ส่วนลดพิเศษมิเตอร์วัดไฟและอุปกรณ์ PPE สำหรับสมาชิก EngHelper"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">คำอธิบายสั้น (ไม่เกิน 2 บรรทัด)</label>
                <textarea
                  rows={2}
                  value={adDescription}
                  onChange={(e) => setAdDescription(e.target.value)}
                  placeholder="ระบุรายละเอียดโปรโมชันหรือข้อมูลพันธมิตร"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ลิงก์ปลายทางเมื่อคลิก (https://)</label>
                  <input
                    type="url"
                    value={adTargetUrl}
                    onChange={(e) => setAdTargetUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">URL รูปภาพแบนเนอร์ (ไม่บังคับ)</label>
                  <input
                    type="url"
                    value={adImageUrl}
                    onChange={(e) => setAdImageUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <p className="text-xs font-semibold text-slate-700">พรีวิวการแสดงผลบนหน้าร้าน /shop</p>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-[11px] font-medium text-sky-800">
                      {adSponsorLabel || 'พื้นที่ผู้สนับสนุน'}
                    </p>
                    <p className="text-sm font-semibold text-slate-900">
                      {adTitle || 'หัวข้อแบนเนอร์โฆษณา'}
                    </p>
                    <p className="text-xs text-slate-600 line-clamp-2">
                      {adDescription || 'คำอธิบายสั้นสำหรับผู้สนับสนุนหรือพันธมิตรงานช่าง'}
                    </p>
                  </div>
                  {adImageUrl && validateSafeExternalUrl(adImageUrl).valid && (
                    <div className="w-20 h-16 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                      <img
                        src={adImageUrl}
                        alt="พรีวิวโฆษณา"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                  <span className="text-[11px] text-slate-500">
                    สถานะปัจจุบัน: {adEnabled ? 'เปิดแสดงผลบน /shop' : 'ปิดซ่อนอยู่'}
                  </span>
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg">
                    {adCtaLabel || 'ดูรายละเอียด'}
                    <ExternalLink className="w-3 h-3" />
                  </span>
                </div>
              </div>
              <ImagePreviewBox url={adImageUrl} heightClass="h-28" />
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-100">
            <button
              type="submit"
              disabled={savingAds}
              className="px-5 py-2.5 text-xs sm:text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-50 min-h-[44px]"
            >
              {savingAds ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าพื้นที่โฆษณา'}
            </button>
          </div>
        </form>
      )}

      {/* ================= TAB: PERSONAL STORE ORDERS ================= */}
      {activeTab === 'orders' && (
        <AdminPersonalOrdersTab
          orders={personalOrders}
          products={products}
          loading={ordersLoading}
          onRefresh={onRefresh}
          onNotify={onNotify}
        />
      )}

      {/* ================= TAB: PRODUCT CLICK ANALYTICS ================= */}
      {activeTab === 'analytics' && (
        <AdminClickAnalyticsTab
          clicks={productClicks}
          products={products}
          loading={clicksLoading}
          onRefreshClicks={() => void loadProductClicks()}
          onEditProduct={(item) => {
            setActiveTab('products');
            openEditProduct(item);
          }}
        />
      )}

      {/* ================= TAB: ADMIN EDITABLE VISION BLOCKS & SPECIAL TOOLS ================= */}
      {activeTab === 'vision_blocks' && (
        <AdminVisionBlocksTab
          adminEmail={adminEmail}
          visionHubConfig={visionHubConfig}
          onOpenProductsTab={() => setActiveTab('products')}
          onNotify={onNotify}
        />
      )}

      {csvPreviewRows && (
        <AdminCsvPreviewModal
          fileName={csvPreviewFileName}
          rows={csvPreviewRows}
          existingProducts={products}
          importing={importingCsv}
          onChangeRows={setCsvPreviewRows}
          onConfirmImport={() => void handleConfirmCsvImport()}
          onClose={() => {
            if (!importingCsv) {
              setCsvPreviewRows(null);
              setCsvPreviewFileName('');
            }
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteProductTarget)}
        title="ยืนยันการลบสินค้า"
        description={`ต้องการลบ "${deleteProductTarget?.productName}" (${deleteProductTarget?.partNumber}) ออกจากฐานข้อมูลหรือไม่?`}
        confirmLabel="ลบสินค้า"
        destructive
        onConfirm={handleConfirmDeleteProduct}
        onCancel={() => setDeleteProductTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteVkTarget)}
        title="ยืนยันการลบความรู้จริง"
        description={`ต้องการลบ "${deleteVkTarget?.title}" ออกจากคลัง verified_knowledge หรือไม่?`}
        confirmLabel="ลบข้อมูล"
        destructive
        onConfirm={handleConfirmDeleteVk}
        onCancel={() => setDeleteVkTarget(null)}
      />
    </div>
  );
}

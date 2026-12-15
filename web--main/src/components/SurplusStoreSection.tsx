import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  ExternalLink,
  Handshake,
  Link2,
  Loader2,
  Megaphone,
  PackageSearch,
  PlugZap,
  QrCode,
  Search,
  ShieldCheck,
  ShoppingBag,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { ProfileData } from '../data/portfolioData';
import { safeStorageGet, safeStorageSet } from '../utils/safeStorage';
import { PortfolioLang } from '../data/portfolioI18n';
import {
  compressImageFileToDataUrl,
  filterSurplusProducts,
  SEVEN_DAY_WARRANTY_TERMS,
  SURPLUS_CATEGORY_LABELS,
  SURPLUS_STATUS_LABELS,
  SurplusFilter,
  SurplusOrder,
  SurplusOrderDraft,
  SurplusProduct,
} from '../utils/commerceHubLogic';
import { PaymentProfile } from '../utils/ownerWorkspaceLogic';
import { buildPromptPayPayload, formatPromptPayDisplay } from '../utils/promptPay';
import { AffiliateShowcaseItem } from '../utils/siteContent';
import { compressImageFile } from '../utils/imageCompressor';
import { EditableImage } from './EditableImage';
import { EditableText } from './EditableText';
import { MultiImageGallery } from './MultiImageGallery';
import { QrCodeSvg } from './QrCodeSvg';
import { emitAppToast } from '../contexts/ToastContext';

interface SurplusStoreSectionProps {
  products: SurplusProduct[];
  profile: ProfileData;
  paymentProfile: PaymentProfile;
  affiliateItems: AffiliateShowcaseItem[];
  lang: PortfolioLang;
  isOwnerMode?: boolean;
  isLoading?: boolean;
  loadError?: string | null;
  surplusCommissionPct?: number;
  onPlaceOrder: (
    draft: SurplusOrderDraft
  ) => Promise<{ ok: boolean; error?: string; createdOrder?: SurplusOrder }>;
  onOpenCustomerTracking: (prefillPhone?: string) => void;
  onOpenConsignment: () => void;
  onUpdateAffiliateItemImage?: (id: string, imageUrl: string) => void;
}

const CATEGORY_CIRCLE_BUTTONS: Array<{
  id: Extract<SurplusFilter, 'ELECTRONICS' | 'TOOLS' | 'APPLIANCES' | 'MOTO_PARTS'>;
  labelTh: string;
  labelEn: string;
  icon: typeof Cpu;
}> = [
  { id: 'ELECTRONICS', labelTh: 'อิเล็กทรอนิกส์', labelEn: 'Electronics', icon: Cpu },
  { id: 'TOOLS', labelTh: 'เครื่องมือช่าง', labelEn: 'Tools', icon: Wrench },
  { id: 'APPLIANCES', labelTh: 'อะไหล่ไฟฟ้า', labelEn: 'Appliances', icon: PlugZap },
  { id: 'MOTO_PARTS', labelTh: 'รถยนต์/มอไซค์', labelEn: 'Auto / Moto', icon: Car },
];

type StatusChipId = 'ALL' | 'AVAILABLE' | 'PARTNER';

const STATUS_CHIPS: Array<{ id: StatusChipId; labelTh: string; labelEn: string }> = [
  { id: 'ALL', labelTh: 'ทั้งหมด', labelEn: 'All' },
  { id: 'AVAILABLE', labelTh: 'พร้อมส่ง', labelEn: 'Ready to Ship' },
  { id: 'PARTNER', labelTh: 'ร้านแนะนำ', labelEn: 'Partner Picks' },
];

const SHOPEE_STOREFRONT_URL =
  'https://collshp.com/6ap5pfiktq769?view=storefront';
const PROMO_CATEGORIES = [
  'ทั้งหมด',
  'เครื่องมือวัด & หัวแร้ง',
  'อุปกรณ์สแกน OBD2',
  'อะไหล่อิเล็กทรอนิกส์',
  'อะไหล่มอเตอร์ไซค์',
] as const;

function buildCampaignUrl(rawUrl: string, source: string, content?: string): string {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return '#';
    }
    url.searchParams.set('utm_source', source);
    url.searchParams.set('utm_medium', 'affiliate');
    url.searchParams.set('utm_campaign', 'field-service-promo');
    if (content) url.searchParams.set('utm_content', content);
    return url.toString();
  } catch {
    return '#';
  }
}

function recordAffiliateClick(source: string): void {
  const stats = safeStorageGet<Record<string, number>>('affiliate_click_stats', {});
  stats[source] = (Number(stats[source]) || 0) + 1;
  safeStorageSet('affiliate_click_stats', stats);
}

function formatThb(amount: number): string {
  return `฿${(Number(amount) || 0).toLocaleString('th-TH')}`;
}

function getVisibleAffiliateSpecNote(specNote: string, isOwnerMode: boolean): string {
  const raw = String(specNote || '').trim();
  if (!raw) return '';
  if (isOwnerMode) return raw;
  const cleanedSegments = raw
    .split(/\s*[·|]\s*/)
    .map((segment) =>
      segment
        .replace(/ค่าคอม(?:มิชชัน)?\s*[:：]?\s*[\d.,]+\s*%?/gi, '')
        .replace(/commission\s*[:：]?\s*[\d.,]+\s*%?/gi, '')
        .trim()
    )
    .filter(Boolean);
  return cleanedSegments.join(' · ');
}

export function SurplusStoreSection({
  products,
  profile,
  paymentProfile,
  affiliateItems,
  lang,
  isOwnerMode = false,
  isLoading = false,
  loadError = null,
  surplusCommissionPct = 10,
  onPlaceOrder,
  onOpenCustomerTracking,
  onOpenConsignment,
  onUpdateAffiliateItemImage,
}: SurplusStoreSectionProps) {
  const isEn = lang === 'en';
  const [selectedCategory, setSelectedCategory] = useState<
    Extract<SurplusFilter, 'ELECTRONICS' | 'TOOLS' | 'APPLIANCES' | 'MOTO_PARTS'> | null
  >(null);
  const [statusChip, setStatusChip] = useState<StatusChipId>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [sortBy, setSortBy] = useState<'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC'>('DEFAULT');
  const [selectedProduct, setSelectedProduct] = useState<SurplusProduct | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [editingAffiliateImageItem, setEditingAffiliateImageItem] =
    useState<AffiliateShowcaseItem | null>(null);
  const [affiliateImgUrlDraft, setAffiliateImgUrlDraft] = useState('');
  const [affiliateImgPreviewBroken, setAffiliateImgPreviewBroken] = useState(false);
  const [affiliateImgBusy, setAffiliateImgBusy] = useState(false);
  const [affiliateImgSummary, setAffiliateImgSummary] = useState<string | null>(null);
  const [affiliateImgError, setAffiliateImgError] = useState<string | null>(null);
  const [promoMode, setPromoMode] = useState(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('promo') === 'affiliate'
      : false
  );
  const [promoCategory, setPromoCategory] = useState<(typeof PROMO_CATEGORIES)[number]>(
    'ทั้งหมด'
  );

  // Checkout state
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [slipDataUrl, setSlipDataUrl] = useState('');
  const [slipFileName, setSlipFileName] = useState('');
  const [notes, setNotes] = useState('');
  const [agreedWarranty, setAgreedWarranty] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<SurplusOrder | null>(null);

  const visibleProducts = useMemo(() => {
    if (statusChip === 'PARTNER') return [];
    let filtered = selectedCategory
      ? filterSurplusProducts(products, selectedCategory)
      : products;
    if (statusChip === 'AVAILABLE') {
      filtered = filterSurplusProducts(filtered, 'AVAILABLE');
    }
    const q = searchInput.trim().toLowerCase();
    const searched = q
      ? filtered.filter((item) =>
          [
            item.title,
            item.description,
            item.conditionLabel,
            SURPLUS_CATEGORY_LABELS[item.category],
          ]
            .join(' ')
            .toLowerCase()
            .includes(q)
        )
      : filtered;
    if (sortBy === 'PRICE_ASC') {
      return [...searched].sort(
        (a, b) => (Number(a.priceThb) || 0) - (Number(b.priceThb) || 0)
      );
    }
    if (sortBy === 'PRICE_DESC') {
      return [...searched].sort(
        (a, b) => (Number(b.priceThb) || 0) - (Number(a.priceThb) || 0)
      );
    }
    return searched;
  }, [products, selectedCategory, statusChip, searchInput, sortBy]);

  const openCheckout = (product: SurplusProduct) => {
    setSelectedProduct(product);
    setCustomerName('');
    setCustomerPhone('');
    setShippingAddress('');
    setSlipDataUrl('');
    setSlipFileName('');
    setNotes('');
    setAgreedWarranty(false);
    setCheckoutError(null);
    setCompletedOrder(null);
  };

  const handleSlipUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await compressImageFileToDataUrl(file, 960, 0.72);
      if (!res.ok || !res.dataUrl) {
        const msg = res.error || 'ไม่สามารถอ่านรูปสลิปได้';
        setCheckoutError(msg);
        emitAppToast(msg, 'error');
        return;
      }
      setSlipDataUrl(res.dataUrl);
      setSlipFileName(file.name);
      setCheckoutError(null);
      emitAppToast('แนบรูปสลิปโอนเงินเรียบร้อยแล้ว', 'success');
    } catch {
      const msg = 'ไม่สามารถบีบอัดรูปสลิปได้ กรุณาลองเลือกรูปใหม่อีกครั้ง';
      setCheckoutError(msg);
      emitAppToast(msg, 'error');
    }
  };

  const handleConfirmOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;
    if (!agreedWarranty) {
      const msg = 'กรุณาติ๊กยอมรับเงื่อนไขการรับประกันใจ 7 วันก่อนยืนยันคำสั่งซื้อ';
      setCheckoutError(msg);
      emitAppToast(msg, 'error');
      return;
    }
    if (!slipDataUrl) {
      const msg = 'กรุณาอัปโหลดรูปสลิปโอนเงินเพื่อล็อกสินค้าและส่งให้ช่างตรวจสอบยอด';
      setCheckoutError(msg);
      emitAppToast(msg, 'error');
      return;
    }
    setSubmitting(true);
    setCheckoutError(null);
    try {
      const res = await onPlaceOrder({
        productId: selectedProduct.id,
        customerName,
        customerPhone,
        shippingAddress,
        slipDataUrl,
        slipFileName,
        notes,
      });
      if (!res.ok || !res.createdOrder) {
        const msg = res.error || 'ไม่สามารถส่งคำสั่งซื้อได้';
        setCheckoutError(msg);
        emitAppToast(msg, 'error');
        return;
      }
      setCompletedOrder(res.createdOrder);
      emitAppToast(
        `ส่งคำสั่งซื้อ ${res.createdOrder.orderNo} เรียบร้อยแล้ว`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถส่งคำสั่งซื้อได้';
      setCheckoutError(msg);
      emitAppToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const checkoutTotal = selectedProduct
    ? (Number(selectedProduct.priceThb) || 0) + (Number(selectedProduct.shippingFeeThb) || 0)
    : 0;
  const promptPayPayload = selectedProduct
    ? buildPromptPayPayload(paymentProfile.promptPayId, checkoutTotal)
    : '';
  const showAffiliateAdminControls = isOwnerMode || promoMode;
  const visibleAffiliateItems = affiliateItems.filter((item) => {
    if (!item.isVisible) return false;
    const isClickable = item.status === 'ACTIVE' && Boolean(item.affiliateUrl);
    if (!showAffiliateAdminControls && !isClickable) return false;
    if (promoMode && promoCategory !== 'ทั้งหมด' && item.category !== promoCategory) {
      return false;
    }
    return true;
  });

  const storefrontCampaignUrl = buildCampaignUrl(
    SHOPEE_STOREFRONT_URL,
    'shopee_storefront'
  );

  const togglePromoMode = () => {
    const next = !promoMode;
    setPromoMode(next);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (next) url.searchParams.set('promo', 'affiliate');
      else url.searchParams.delete('promo');
      window.history.replaceState({}, '', url);
    }
  };

  const copyCampaignLink = async () => {
    try {
      await navigator.clipboard.writeText(storefrontCampaignUrl);
    } catch {
      window.prompt('คัดลอกลิงก์แคมเปญ', storefrontCampaignUrl);
    }
  };

  const openAffiliateImageEditor = (item: AffiliateShowcaseItem) => {
    setEditingAffiliateImageItem(item);
    setAffiliateImgUrlDraft(item.imageUrl || '');
    setAffiliateImgPreviewBroken(false);
    setAffiliateImgSummary(null);
    setAffiliateImgError(null);
  };

  const handleAffiliateImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAffiliateImgBusy(true);
    setAffiliateImgError(null);
    setAffiliateImgSummary(null);
    try {
      const res = await compressImageFile(file, {
        maxWidth: 640,
        maxHeight: 640,
        quality: 0.72,
        maxTargetBytes: 120 * 1024,
      });
      if (!res.ok || !res.dataUrl) {
        setAffiliateImgError(res.error || 'ไม่สามารถบีบอัดรูปสินค้าได้');
        return;
      }
      setAffiliateImgUrlDraft(res.dataUrl);
      setAffiliateImgPreviewBroken(false);
      setAffiliateImgSummary(res.summaryText || 'บีบอัดรูปพร้อมใช้งานแล้ว');
    } catch {
      setAffiliateImgError('เกิดข้อผิดพลาดระหว่างประมวลผลรูปภาพ');
    } finally {
      setAffiliateImgBusy(false);
    }
  };

  const handleSaveAffiliateImage = (e: FormEvent) => {
    e.preventDefault();
    if (!editingAffiliateImageItem || !onUpdateAffiliateItemImage) return;
    const trimmed = affiliateImgUrlDraft.trim();
    if (trimmed && !/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          setAffiliateImgError('รองรับเฉพาะลิงก์ https:// หรือ http:// เท่านั้น');
          return;
        }
      } catch {
        setAffiliateImgError('รูปแบบลิงก์รูปภาพไม่ถูกต้อง');
        return;
      }
    }
    onUpdateAffiliateItemImage(editingAffiliateImageItem.id, trimmed);
    emitAppToast('บันทึกรูปสินค้าแนะนำเรียบร้อยแล้ว', 'success');
    setEditingAffiliateImageItem(null);
  };

  return (
    <section
      id="surplus-store"
      data-testid="surplus-store-section"
      aria-label={isEn ? 'Surplus & Technician Gear Store' : 'คลังอะไหล่และเครื่องมือช่างแบ่งปัน'}
      className="bg-[#F4F7FB] py-6 sm:py-8 min-h-[70vh]"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-5">
        {/* Navy Gradient Header Banner */}
        <div className="bg-gradient-to-br from-[#09152B] via-[#0F244A] to-[#173A7A] rounded-2xl p-5 sm:p-7 text-white shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="max-w-2xl space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/20 px-3 py-1 text-[11px] font-semibold text-blue-100">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
              <span>{isEn ? 'Bench-Tested · 7-Day Warranty' : 'อะไหล่เทสต์จริงก่อนส่ง · ประกันใจ 7 วัน'}</span>
            </div>
            <EditableText
              as="h2"
              id={`store.title.${lang}`}
              className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight"
              defaultValue={
                isEn
                  ? 'Tested Spare Parts & Workshop Tools'
                  : 'คลังอะไหล่ & ร้านแนะนำ'
              }
            />
            <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
              {isEn
                ? 'Bench-tested spare parts with 7-day warranty and PromptPay QR checkout.'
                : 'อะไหล่และเครื่องมือช่างเทสต์จริงก่อนส่ง ประกันใจ 7 วัน สแกนจ่าย QR พร้อมเพย์'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {showAffiliateAdminControls && (
              <button
                type="button"
                onClick={togglePromoMode}
                className="inline-flex h-11 items-center justify-center gap-1.5 px-4 text-xs font-medium text-white bg-blue-500/30 border border-blue-300/40 rounded-xl hover:bg-blue-500/40 transition-colors cursor-pointer"
              >
                <Megaphone className="w-3.5 h-3.5" aria-hidden="true" />
                {promoMode ? 'ปิดโหมดโปรโมต' : 'โหมดโปรโมต Affiliate'}
              </button>
            )}
            <button
              type="button"
              data-testid="store-consignment-btn"
              onClick={onOpenConsignment}
              className="inline-flex h-11 items-center justify-center gap-1.5 px-4 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl shadow-sm transition-colors whitespace-nowrap cursor-pointer"
            >
              <Handshake className="w-4 h-4" aria-hidden="true" />
              <span>{isEn ? 'Consign Parts' : 'ฝากขายอะไหล่'}</span>
            </button>

            <button
              type="button"
              data-testid="store-open-tracking-btn"
              onClick={() => onOpenCustomerTracking()}
              className="inline-flex h-11 items-center justify-center gap-1.5 px-4 text-xs font-medium text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <PackageSearch className="w-4 h-4 text-blue-200" aria-hidden="true" />
              <span>{isEn ? 'Track Order' : 'เช็กสถานะคำสั่งซื้อ'}</span>
            </button>
          </div>
        </div>

        {/* Loading & Error States */}
        {isLoading && (
          <div
            role="status"
            data-testid="store-loading-state"
            className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-xs sm:text-sm font-medium text-blue-900"
          >
            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
            <span>
              {isEn
                ? 'Syncing latest product catalog...'
                : 'กำลังอัปเดตรายการสินค้าล่าสุด...'}
            </span>
          </div>
        )}

        {loadError && (
          <div
            role="alert"
            data-testid="store-error-state"
            className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm font-medium text-red-800"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
        )}

        {/* Top Search Bar + Sort */}
        <form
          onSubmit={(e) => e.preventDefault()}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="store-search-input"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                isEn
                  ? 'Search tools, ECU, PCB boards, motorcycle parts...'
                  : 'ค้นหาชื่อสินค้า รุ่นอะไหล่ เครื่องมือช่าง เช่น มิเตอร์, ECU, บอร์ดแอร์...'
              }
              aria-label={isEn ? 'Search store products' : 'ค้นหาสินค้าในคลังอะไหล่'}
              className="w-full h-11 pl-11 pr-9 text-sm bg-white border border-slate-200/90 rounded-2xl shadow-xs focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
            />
            {searchInput && (
              <button
                type="button"
                data-testid="store-search-clear"
                onClick={() => setSearchInput('')}
                aria-label="ล้างคำค้นหา"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#0F244A] rounded-full cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              data-testid="store-search-btn"
              className="inline-flex h-11 items-center justify-center gap-1.5 px-5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors whitespace-nowrap cursor-pointer"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>{isEn ? 'Search' : 'ค้นหา'}</span>
            </button>

            <label className="inline-flex h-11 items-center gap-1.5 px-3.5 text-xs bg-white border border-slate-200/90 rounded-xl shadow-xs text-slate-700">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <select
                data-testid="store-sort-select"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC')
                }
                aria-label="เรียงลำดับสินค้า"
                className="bg-transparent text-xs font-semibold text-[#0F244A] focus:outline-none cursor-pointer"
              >
                <option value="DEFAULT">{isEn ? 'Latest' : 'แนะนำ / ล่าสุด'}</option>
                <option value="PRICE_ASC">{isEn ? 'Price: Low → High' : 'ราคา: ต่ำ → สูง'}</option>
                <option value="PRICE_DESC">{isEn ? 'Price: High → Low' : 'ราคา: สูง → ต่ำ'}</option>
              </select>
            </label>
          </div>
        </form>

        {/* Circular Category Icon Buttons */}
        <div
          aria-label="หมวดหมู่สินค้า"
          className="grid grid-cols-4 gap-2 sm:gap-4 max-w-2xl"
        >
          {CATEGORY_CIRCLE_BUTTONS.map((cat) => {
            const Icon = cat.icon;
            const active = selectedCategory === cat.id && statusChip !== 'PARTNER';
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`store-filter-${cat.id}`}
                onClick={() => {
                  if (statusChip === 'PARTNER') setStatusChip('ALL');
                  setSelectedCategory((prev) => (prev === cat.id ? null : cat.id));
                }}
                className="group flex flex-col items-center gap-2 py-1.5 cursor-pointer"
              >
                <span
                  className={`w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center transition-all shadow-xs ${
                    active
                      ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25 ring-4 ring-blue-100'
                      : 'bg-white text-[#0F244A] border border-slate-200/80 group-hover:border-blue-300 group-hover:text-blue-600'
                  }`}
                >
                  <Icon className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden="true" />
                </span>
                <span
                  className={`text-[11px] sm:text-xs font-semibold text-center leading-tight ${
                    active ? 'text-blue-700 font-bold' : 'text-slate-700'
                  }`}
                >
                  {isEn ? cat.labelEn : cat.labelTh}
                </span>
              </button>
            );
          })}
        </div>

        {/* Status Filter Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div role="tablist" aria-label="ตัวกรองสถานะสินค้า" className="flex flex-wrap items-center gap-2">
            {STATUS_CHIPS.map((chip) => {
              const active = statusChip === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`store-filter-${chip.id}`}
                  onClick={() => {
                    setStatusChip(chip.id);
                    if (chip.id === 'PARTNER') setSelectedCategory(null);
                  }}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-white text-slate-600 border border-slate-200/80 hover:border-blue-300 hover:text-blue-700'
                  }`}
                >
                  {isEn ? chip.labelEn : chip.labelTh}
                </button>
              );
            })}
            {selectedCategory && (
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
              >
                <span>ล้างหมวดหมู่</span>
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
          </div>

          {statusChip !== 'PARTNER' && (
            <p className="text-xs text-slate-500 whitespace-nowrap tabular-nums">
              {isEn
                ? `Showing ${(Number(visibleProducts.length) || 0).toLocaleString('en-US')} items`
                : `แสดง ${(Number(visibleProducts.length) || 0).toLocaleString('th-TH')} จาก ${(Number(products.length) || 0).toLocaleString('th-TH')} รายการ`}
            </p>
          )}
        </div>

        {/* Product Grid */}
        {statusChip !== 'PARTNER' && (
          visibleProducts.length === 0 ? (
            <div className="bg-white border border-slate-200/80 rounded-2xl p-10 text-center space-y-2 shadow-sm">
              <p className="text-sm font-semibold text-[#0F244A]">
                {searchInput.trim()
                  ? `ไม่พบสินค้าที่ตรงกับคำค้นหา "${searchInput.trim()}"`
                  : 'ยังไม่มีสินค้าในหมวดหมู่หรือสถานะที่เลือก'}
              </p>
              {(searchInput.trim() || selectedCategory || statusChip !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSelectedCategory(null);
                    setStatusChip('ALL');
                  }}
                  className="text-xs font-bold text-blue-600 hover:text-blue-700 underline underline-offset-4 cursor-pointer"
                >
                  ล้างตัวกรองและแสดงสินค้าทั้งหมด
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {visibleProducts.map((item) => {
                const isAvailable = item.status === 'AVAILABLE' && item.quantity > 0;
                const isPending = item.status === 'PENDING_VERIFY';
                const productImages =
                  Array.isArray(item.images) && item.images.length > 0
                    ? item.images
                    : item.imageUrl
                      ? [item.imageUrl]
                      : [];
                const statusBadge = (
                  <span
                    data-testid={`surplus-status-${item.id}`}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-full shadow-xs ${
                      isAvailable
                        ? 'bg-emerald-600 text-white'
                        : isPending
                          ? 'bg-amber-500 text-white'
                          : 'bg-slate-800/90 text-white'
                    }`}
                  >
                    {isAvailable ? 'พร้อมส่ง' : SURPLUS_STATUS_LABELS[item.status]}
                  </span>
                );
                return (
                  <article
                    key={item.id}
                    data-testid={`surplus-card-${item.id}`}
                    className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm hover:shadow-md hover:border-blue-200 flex flex-col justify-between transition-all"
                  >
                    <div>
                      {productImages.length > 1 ? (
                        <MultiImageGallery
                          images={productImages}
                          alt={item.title}
                          aspectClass="aspect-[4/3]"
                          showThumbnails
                          overlayTopLeft={statusBadge}
                          fallback={
                            <div className="w-full h-full flex items-center justify-center text-slate-300 bg-slate-50">
                              <ShoppingBag className="w-10 h-10" aria-hidden="true" />
                            </div>
                          }
                        />
                      ) : (
                        <div className="relative aspect-[4/3] bg-slate-50 overflow-hidden">
                          <EditableImage
                            id={`store.product.img.${item.id}`}
                            defaultSrc={item.imageUrl || ''}
                            alt={item.title}
                            className={`w-full h-full object-cover ${
                              item.status === 'SOLD' ? 'grayscale opacity-75' : ''
                            }`}
                            containerClassName="relative w-full h-full"
                            fallback={
                              <div className="w-full h-full flex items-center justify-center text-slate-300">
                                <ShoppingBag className="w-10 h-10" aria-hidden="true" />
                              </div>
                            }
                          />
                          <div className="absolute top-3 left-3">{statusBadge}</div>
                        </div>
                      )}

                      <div className="p-4 sm:p-5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="inline-block rounded-md bg-blue-50 px-2 py-0.5 text-blue-700 font-bold">
                            {SURPLUS_CATEGORY_LABELS[item.category]}
                            {item.isConsignment ? ' · ฝากขาย' : ''}
                          </span>
                          <span className="text-slate-500 font-medium">{item.conditionLabel}</span>
                        </div>

                        <EditableText
                          as="h3"
                          id={`store.product.title.${item.id}`}
                          className="font-display text-base font-bold text-[#0F244A] leading-snug line-clamp-2"
                          defaultValue={item.title}
                        />

                        <EditableText
                          as="p"
                          id={`store.product.desc.${item.id}`}
                          multiline
                          className="text-xs text-slate-600 leading-relaxed line-clamp-2"
                          defaultValue={item.description}
                        />
                      </div>
                    </div>

                    <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 border-t border-slate-100 space-y-3">
                      <div className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="font-mono text-xl sm:text-2xl font-extrabold text-blue-700 tabular-nums">
                            {formatThb(item.priceThb)}
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            ส่ง {formatThb(item.shippingFeeThb)} · เหลือ{' '}
                            <span className="font-mono font-bold text-[#0F244A]">
                              {(Number(item.quantity) || 0).toLocaleString('th-TH')}
                            </span>{' '}
                            ชิ้น
                          </p>
                        </div>

                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/70 text-[11px] font-semibold text-emerald-700">
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>เทสต์จริงแล้ว / ประกันใจ 7 วัน</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!isAvailable}
                        data-testid={`order-product-btn-${item.id}`}
                        onClick={() => openCheckout(item)}
                        className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold rounded-xl transition-colors ${
                          isAvailable
                            ? 'bg-blue-600 text-white hover:bg-blue-700 shadow-xs cursor-pointer'
                            : isPending
                              ? 'bg-amber-50 text-amber-800 border border-amber-200 cursor-not-allowed'
                              : 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        {isAvailable ? (
                          <>
                            <QrCode className="w-4 h-4" aria-hidden="true" />
                            <span>สั่งซื้อ &amp; สแกน QR</span>
                          </>
                        ) : isPending ? (
                          <>
                            <Clock className="w-4 h-4" aria-hidden="true" />
                            <span>รอตรวจสอบยอดโอน</span>
                          </>
                        ) : (
                          <span>ขายแล้ว</span>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        )}

        {/* Partner Affiliate Showcase (Clickable Shopee Storefront + Active Affiliate Items) */}
        <section
          data-testid="affiliate-showcase-section"
          aria-labelledby="affiliate-showcase-title"
          className="border-t border-slate-200 pt-8 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-blue-800">
                ร้านพาร์ทเนอร์ &amp; อุปกรณ์ช่างแนะนำ
              </p>
              <h2
                id="affiliate-showcase-title"
                className="font-display text-xl font-bold text-navy-900 mt-1"
              >
                Shopee / Lazada Affiliate
              </h2>
            </div>

            <p className="text-[11px] text-slate-500 bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 max-w-xl leading-relaxed">
              ลิงก์แนะนำพาร์ทเนอร์ — ร้านอาจได้รับค่าคอมมิชชันโดยไม่บวกราคาเพิ่มจากผู้ซื้อ
            </p>
          </div>

          <div
            className={
              promoMode ? 'grid gap-4 lg:grid-cols-[1.4fr_1fr]' : 'grid gap-4'
            }
          >
            <a
              href={storefrontCampaignUrl}
              target="_blank"
              rel="sponsored noopener noreferrer"
              onClick={() => recordAffiliateClick('shopee_storefront')}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] text-white hover:brightness-110 transition-all shadow-md"
            >
              <div>
                <p className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-500/25 border border-blue-300/30 text-[11px] font-bold uppercase tracking-wide text-blue-100">
                  Shopee Partner Storefront
                </p>
                <p className="mt-2 text-lg font-bold">
                  รวมร้านค้าและอุปกรณ์ช่างแนะนำบน Shopee
                </p>
                <p className="mt-1 text-xs sm:text-sm text-blue-100/90">
                  เลือกดูเครื่องมือช่าง อะไหล่ และอุปกรณ์เสริมที่คัดสรรจากร้านพาร์ทเนอร์โดยตรง
                </p>
              </div>
              <span className="inline-flex h-11 items-center gap-1.5 px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm whitespace-nowrap shrink-0 self-start sm:self-center">
                เปิด Shopee Storefront <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
            </a>

            {promoMode && (
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                <p className="text-sm font-semibold text-navy-900">ลิงก์แคมเปญพร้อม UTM</p>
                <code className="block text-[10px] break-all text-slate-600">{storefrontCampaignUrl}</code>
                <button
                  type="button"
                  onClick={() => void copyCampaignLink()}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" /> คัดลอกลิงก์
                </button>
              </div>
            )}
          </div>

          {promoMode && (
            <div className="flex flex-wrap gap-2">
              {PROMO_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  onClick={() => setPromoCategory(category)}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold border ${
                    promoCategory === category
                      ? 'bg-navy-900 text-white border-navy-900'
                      : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {category}
                </button>
              ))}
            </div>
          )}

          {visibleAffiliateItems.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
              {visibleAffiliateItems.map((item) => {
                const isActive = item.status === 'ACTIVE' && Boolean(item.affiliateUrl);
                const imgKey = `${item.id}:${item.imageUrl || ''}`;
                const visibleSpecNote = getVisibleAffiliateSpecNote(item.specNote, isOwnerMode);
                const canEditImage = isOwnerMode && Boolean(onUpdateAffiliateItemImage);
                return (
                  <article
                    key={item.id}
                    data-testid={`affiliate-card-${item.id}`}
                    className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col"
                  >
                    <div
                      onClick={canEditImage ? () => openAffiliateImageEditor(item) : undefined}
                      role={canEditImage ? 'button' : undefined}
                      tabIndex={canEditImage ? 0 : undefined}
                      onKeyDown={
                        canEditImage
                          ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openAffiliateImageEditor(item);
                              }
                            }
                          : undefined
                      }
                      aria-label={canEditImage ? `เปลี่ยนรูปสินค้า ${item.title}` : undefined}
                      className={`relative aspect-square w-full bg-gradient-to-br from-slate-100 to-slate-200 overflow-hidden ${
                        canEditImage ? 'cursor-pointer group' : ''
                      }`}
                    >
                      {item.imageUrl && !brokenImages[imgKey] ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [imgKey]: true }))
                          }
                          className="aspect-square w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <ShoppingBag className="w-8 h-8 sm:w-10 sm:h-10" aria-hidden="true" />
                        </div>
                      )}
                      <span
                        className={`absolute top-2 right-2 px-1.5 py-0.5 text-[10px] font-bold rounded ${
                          item.platform === 'SHOPEE'
                            ? 'bg-orange-500 text-white'
                            : 'bg-gradient-to-r from-blue-600 to-pink-500 text-white'
                        }`}
                      >
                        {item.platform === 'SHOPEE' ? 'Shopee' : 'Lazada'}
                      </span>
                      {canEditImage && (
                        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-950/80 group-hover:bg-amber-500 text-white group-hover:text-slate-950 border border-amber-400/70 text-[10px] font-semibold shadow transition-colors no-print">
                          <Camera className="w-3 h-3" aria-hidden="true" />
                          <span>เปลี่ยนรูป</span>
                        </span>
                      )}
                    </div>

                    <div className="p-2.5 sm:p-4 flex-1 flex flex-col gap-1 sm:gap-1.5">
                      <p className="text-[10px] sm:text-[11px] font-semibold text-blue-800 truncate">
                        {item.category}
                      </p>
                      <h3 className="font-display text-xs sm:text-sm font-bold text-navy-900 leading-snug line-clamp-2 min-h-[2rem]">
                        {item.title}
                      </h3>
                      <p className="text-[11px] sm:text-xs text-slate-600 truncate">
                        {item.shopName}
                      </p>
                      {visibleSpecNote && (
                        <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed line-clamp-1 sm:line-clamp-2">
                          {visibleSpecNote}
                        </p>
                      )}
                      <p className="text-sm sm:text-base font-bold text-navy-900 mt-auto pt-0.5 truncate">
                        {item.priceHint}
                      </p>
                    </div>

                    <div className="px-2.5 pb-2.5 sm:px-4 sm:pb-4 pt-0">
                      {isActive ? (
                        <a
                          href={buildCampaignUrl(
                            item.affiliateUrl,
                            `affiliate_${item.platform.toLowerCase()}`,
                            item.id
                          )}
                          target="_blank"
                          rel="sponsored noopener noreferrer"
                          onClick={() =>
                            recordAffiliateClick(`affiliate_${item.platform.toLowerCase()}`)
                          }
                          data-testid={`affiliate-link-${item.id}`}
                          className={`w-full inline-flex h-10 items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold px-3 text-white rounded-xl transition-colors truncate ${
                            item.platform === 'SHOPEE'
                              ? 'bg-[#0F244A] hover:bg-[#173A7A]'
                              : 'bg-blue-600 hover:bg-blue-700'
                          }`}
                        >
                          <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            สั่งซื้อผ่าน {item.platform === 'SHOPEE' ? 'Shopee' : 'Lazada'}
                          </span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled
                          data-testid={`affiliate-pending-${item.id}`}
                          className="w-full inline-flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-sm font-semibold py-2 px-2 text-amber-900 bg-amber-50 border border-amber-200 rounded-lg cursor-not-allowed truncate"
                        >
                          <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">รออนุมัติลิงก์</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Owner Quick Image Editor Modal for Affiliate Card */}
          {editingAffiliateImageItem && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="เปลี่ยนรูปสินค้าแนะนำ"
              className="fixed inset-0 z-[100] bg-[#09152B]/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setEditingAffiliateImageItem(null);
              }}
            >
              <form
                onSubmit={handleSaveAffiliateImage}
                className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 overflow-hidden"
              >
                <div className="px-5 py-4 bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] text-white flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-blue-300 shrink-0" aria-hidden="true" />
                      <span>เปลี่ยนรูปสินค้าแนะนำ</span>
                    </h3>
                    <p className="text-[11px] text-blue-200 truncate mt-0.5">
                      {editingAffiliateImageItem.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingAffiliateImageItem(null)}
                    aria-label="ปิดหน้าต่าง"
                    className="p-2 rounded-xl text-blue-100 hover:bg-white/15 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="p-5 space-y-4">
                  <div className="flex items-center justify-center">
                    <div className="w-32 h-32 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center">
                      {affiliateImgUrlDraft.trim() && !affiliateImgPreviewBroken ? (
                        <img
                          src={affiliateImgUrlDraft.trim()}
                          alt={editingAffiliateImageItem.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() => setAffiliateImgPreviewBroken(true)}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ShoppingBag className="w-10 h-10 text-slate-400" aria-hidden="true" />
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      วางลิงก์รูปภาพ (https://...)
                    </label>
                    <div className="relative">
                      <Link2
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={affiliateImgUrlDraft}
                        onChange={(e) => {
                          setAffiliateImgUrlDraft(e.target.value);
                          setAffiliateImgPreviewBroken(false);
                          setAffiliateImgSummary(null);
                          setAffiliateImgError(null);
                        }}
                        placeholder="https://cf.shopee.co.th/file/..."
                        className="w-full h-11 pl-9 pr-3 text-xs border border-slate-200 rounded-xl bg-slate-50/80 text-slate-900 focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 text-xs sm:text-sm font-medium cursor-pointer transition-colors">
                      {affiliateImgBusy ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>กำลังบีบอัดรูป...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4" aria-hidden="true" />
                          <span>อัปโหลดรูปจากมือถือ / คอมพิวเตอร์</span>
                        </>
                      )}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={affiliateImgBusy}
                        onChange={handleAffiliateImageUpload}
                        className="hidden"
                      />
                    </label>
                    <p className="text-[11px] text-slate-500 text-center">
                      บีบอัดอัตโนมัติ (กว้างสูงสุด 640px, quality 0.72) เพื่อประหยัดพื้นที่ Storage
                    </p>
                  </div>

                  {affiliateImgSummary && (
                    <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                      {affiliateImgSummary}
                    </p>
                  )}
                  {affiliateImgError && (
                    <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                      {affiliateImgError}
                    </p>
                  )}

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    {affiliateImgUrlDraft.trim() ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAffiliateImgUrlDraft('');
                          setAffiliateImgPreviewBroken(false);
                          setAffiliateImgSummary(null);
                        }}
                        className="h-11 px-3.5 rounded-xl text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 cursor-pointer"
                      >
                        ลบรูป
                      </button>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingAffiliateImageItem(null)}
                        className="h-11 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="submit"
                        disabled={affiliateImgBusy}
                        className="h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shadow-sm disabled:opacity-60 cursor-pointer"
                      >
                        บันทึกรูป
                      </button>
                    </div>
                  </div>
                </div>
              </form>
            </div>
          )}
        </section>
      </div>

      {/* Checkout + Anti-Fraud Stock Lock Modal */}
      {selectedProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="surplus-checkout-title"
          data-testid="surplus-checkout-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedProduct(null);
          }}
          className="fixed inset-0 z-50 bg-[#09152B]/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-5 overflow-y-auto"
        >
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden sm:my-auto">
            {/* Modal Header */}
            <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#09152B] via-[#0F244A] to-[#173A7A] text-white flex items-start justify-between gap-3 shrink-0">
              <div>
                <p className="text-[11px] font-semibold text-blue-200">
                  สั่งซื้อสินค้า · ชำระผ่าน QR PromptPay พร้อมระบบล็อกสต็อก
                </p>
                <h2
                  id="surplus-checkout-title"
                  className="font-display text-base sm:text-lg font-bold text-white mt-0.5"
                >
                  {selectedProduct.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                aria-label="ปิดหน้าต่างสั่งซื้อ"
                className="p-2 text-blue-100 hover:text-white hover:bg-white/15 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto scrollbar-thin space-y-5">
              {completedOrder ? (
                <div
                  data-testid="checkout-success-panel"
                  className="space-y-4 text-center py-4"
                >
                  <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" aria-hidden="true" />
                  <div className="space-y-1">
                    <h3 className="font-display text-lg font-bold text-navy-900">
                      ส่งสลิปและล็อกสินค้าเรียบร้อยแล้ว!
                    </h3>
                    <p className="text-xs text-slate-600">
                      เลขออเดอร์{' '}
                      <span className="font-mono font-bold text-navy-900">
                        {completedOrder.orderNo}
                      </span>{' '}
                      · สถานะสินค้าเปลี่ยนเป็น <strong>"รอตรวจสอบยอด"</strong> ชั่วคราวแล้ว
                    </p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-700 space-y-1 text-left max-w-md mx-auto">
                    <p>
                      <strong>สินค้า:</strong> {completedOrder.productTitle}
                    </p>
                    <p>
                      <strong>ยอดโอนรวมค่าส่ง:</strong>{' '}
                      <span className="font-mono font-bold text-navy-900">
                        {formatThb(completedOrder.totalThb)}
                      </span>
                    </p>
                    <p>
                      <strong>ผู้รับ:</strong> {completedOrder.customerName} (
                      {completedOrder.customerPhone})
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                    <button
                      type="button"
                      data-testid="checkout-go-tracking-btn"
                      onClick={() => {
                        const phone = completedOrder.customerPhone;
                        setSelectedProduct(null);
                        onOpenCustomerTracking(phone);
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 rounded-lg hover:bg-navy-800 transition-colors"
                    >
                      <PackageSearch className="w-4 h-4" aria-hidden="true" />
                      <span>ไปหน้าเช็กสถานะพัสดุของฉัน</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(null)}
                      className="px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      ปิดหน้าต่าง
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleConfirmOrder} className="space-y-5">
                  {/* Price Summary + PromptPay QR */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4 items-center">
                    <div className="space-y-2 text-xs">
                      <p className="font-semibold text-navy-900">สรุปยอดชำระอัตโนมัติ</p>
                      <div className="flex justify-between text-slate-600">
                        <span>ราคาสินค้า (1 ชิ้น)</span>
                        <span className="font-mono font-semibold text-navy-900">
                          {formatThb(selectedProduct.priceThb)}
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>ค่าจัดส่งพัสดุ</span>
                        <span className="font-mono font-semibold text-navy-900">
                          {formatThb(selectedProduct.shippingFeeThb)}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-slate-200 flex justify-between items-baseline">
                        <span className="font-semibold text-navy-900">ยอดโอนสุทธิ</span>
                        <span
                          data-testid="checkout-total-label"
                          className="font-mono text-lg font-bold text-blue-800 tabular-nums"
                        >
                          {formatThb(checkoutTotal)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 pt-1">
                        พร้อมเพย์: {formatPromptPayDisplay(paymentProfile.promptPayId)} (
                        {paymentProfile.accountName || profile.fullName})
                      </p>
                    </div>

                    <div className="flex flex-col items-center justify-center bg-white border border-slate-200 rounded-xl p-3">
                      {promptPayPayload ? (
                        <QrCodeSvg
                          value={promptPayPayload}
                          size={148}
                          label={`PromptPay QR ${formatThb(checkoutTotal)}`}
                        />
                      ) : (
                        <p className="text-xs text-slate-500 py-8">ไม่พบรหัสพร้อมเพย์</p>
                      )}
                      <span className="text-[11px] font-medium text-slate-600 mt-1.5">
                        สแกนจ่ายยอด {formatThb(checkoutTotal)} อัตโนมัติ
                      </span>
                    </div>
                  </div>

                  {/* Customer Shipping Details */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ชื่อ-นามสกุลผู้รับ *
                      </label>
                      <input
                        type="text"
                        required
                        data-testid="checkout-name"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="เช่น คุณสมชาย ใจดี"
                        className="w-full h-11 px-3.5 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        เบอร์โทรศัพท์ (ใช้เช็กพัสดุ) *
                      </label>
                      <input
                        type="tel"
                        required
                        data-testid="checkout-phone"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="เช่น 08x-xxx-xxxx"
                        className="w-full h-11 px-3.5 text-sm font-mono bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ที่อยู่จัดส่งพัสดุ (บ้านเลขที่ / ถนน / ตำบล / อำเภอ / จังหวัด / รหัสไปรษณีย์) *
                      </label>
                      <textarea
                        rows={2}
                        required
                        data-testid="checkout-address"
                        value={shippingAddress}
                        onChange={(e) => setShippingAddress(e.target.value)}
                        placeholder="กรอกที่อยู่จัดส่งให้ครบถ้วนเพื่อความรวดเร็วในการออกใบปะหน้า"
                        className="w-full px-3.5 py-2.5 text-sm bg-slate-50/80 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                      />
                    </div>
                  </div>

                  {/* Slip Upload */}
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      อัปโหลดรูปสลิปโอนเงิน (เพื่อล็อกสินค้ารอตรวจสอบยอด) *
                    </label>
                    <label className="flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer text-xs font-semibold text-navy-900 transition-colors">
                      <Upload className="w-4 h-4 text-blue-700" aria-hidden="true" />
                      <span>
                        {slipFileName
                          ? `แนบไฟล์แล้ว: ${slipFileName} (กดเพื่อเปลี่ยนรูป)`
                          : 'เลือกรูปสลิปโอนเงิน (PNG / JPG / WebP)'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        data-testid="checkout-slip-input"
                        onChange={handleSlipUpload}
                        className="hidden"
                      />
                    </label>
                    {slipDataUrl && (
                      <div className="flex items-center gap-3 p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg">
                        <img
                          src={slipDataUrl}
                          alt="ตัวอย่างสลิปโอนเงิน"
                          className="w-12 h-12 object-cover rounded border border-emerald-300"
                        />
                        <p className="text-xs text-emerald-800 font-medium">
                          พร้อมส่งสลิปตรวจสอบยอดและล็อกสินค้าทันที
                        </p>
                      </div>
                    )}
                  </div>

                  {/* 7-Day Personal Warranty Box */}
                  <div
                    data-testid="warranty-7day-box"
                    className="bg-blue-50/60 border border-blue-200 rounded-xl p-4 space-y-2"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-navy-900">
                      <ShieldCheck className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                      <span>{SEVEN_DAY_WARRANTY_TERMS.title}</span>
                    </div>
                    <ul className="space-y-1 text-[11px] text-slate-700 list-disc list-inside leading-relaxed">
                      {SEVEN_DAY_WARRANTY_TERMS.bullets.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                    <label className="pt-2 flex items-start gap-2 text-xs font-semibold text-navy-900 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="checkout-warranty-agree"
                        checked={agreedWarranty}
                        onChange={(e) => setAgreedWarranty(e.target.checked)}
                        className="mt-0.5 rounded border-slate-400"
                      />
                      <span>
                        รับทราบและยอมรับเงื่อนไขการรับประกันใจ 7 วัน (ถ่ายคลิปขณะแกะกล่อง ไม่ดัดแปลง/ต่อผิดขั้ว)
                      </span>
                    </label>
                  </div>

                  {checkoutError && (
                    <p
                      role="alert"
                      data-testid="checkout-error"
                      className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5"
                    >
                      {checkoutError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedProduct(null)}
                      className="h-11 px-4 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      data-testid="checkout-submit-btn"
                      className="inline-flex h-11 items-center gap-2 px-5 text-xs font-medium text-white bg-blue-600 rounded-xl hover:bg-blue-700 shadow-sm disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {submitting
                          ? 'กำลังบันทึกคำสั่งซื้อ...'
                          : 'ยืนยันคำสั่งซื้อ & ล็อกสินค้ารอตรวจสลิป'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

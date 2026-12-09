import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  ShoppingBag,
  ExternalLink,
  Shuffle,
  Star,
  Package,
  CheckCircle2,
  AlertTriangle,
  LogIn,
  ShieldCheck,
  Store,
  Truck,
  X,
  Copy,
  Check,
  Megaphone,
  Loader2,
} from 'lucide-react';
import type { SystemHealthResponse } from '../services/apiClient';
import { createPersonalOrder, recordProductClick } from '../services/firestoreService';
import {
  buildSmartFallbackMarketplaceUrl,
  isPlaceholderOrEmptyProductUrl,
  rankMarketplaceProducts,
  validateSafeExternalUrl,
} from '../utils/marketplaceMatcher';
import type {
  AdBannerSettings,
  EngineeringDiscipline,
  ProductCatalogItem,
  SparePartCategory,
} from '../types/engineering';

interface ShopPageViewProps {
  uid: string | null;
  isStrictAdmin?: boolean;
  products: ProductCatalogItem[];
  loading: boolean;
  health: SystemHealthResponse | null;
  adSettings?: AdBannerSettings;
  initialQuery?: string;
  initialDiscipline?: EngineeringDiscipline | 'ALL';
  onClearInitialFilter?: () => void;
  onOpenAdminProducts?: () => void;
  onSignInRequested?: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

type DisciplineFilter = 'ALL' | EngineeringDiscipline;
type PlatformFilter = 'ALL' | 'Shopee' | 'Lazada' | 'Personal';

const SHOP_DISCIPLINES: Array<{
  id: DisciplineFilter;
  label: string;
  defaultSearchKeyword: string;
  categories: SparePartCategory[];
  keywords: string[];
}> = [
  {
    id: 'ALL',
    label: 'ทุกสาขางาน',
    defaultSearchKeyword: 'เครื่องมือช่าง อะไหล่ไฟฟ้า มัลติมิเตอร์',
    categories: [],
    keywords: [],
  },
  {
    id: 'MEP',
    label: 'ไฟฟ้าอาคาร & ตู้คอนโทรล (MEP)',
    defaultSearchKeyword: 'แมกเนติกคอนแทคเตอร์ เบรกเกอร์ MCB โอเวอร์โหลดรีเลย์',
    categories: ['Electrical', 'Industrial Equipment'],
    keywords: ['mdb', 'mcb', 'mccb', 'rccb', 'contactor', 'relay', 'plc', 'inverter', 'breaker', 'เบรกเกอร์', 'ตู้ไฟ'],
  },
  {
    id: 'EV/Auto',
    label: 'รถยนต์ & มอเตอร์ไซค์ (EV/Auto)',
    defaultSearchKeyword: 'OBD2 สแกนเนอร์ รีเลย์รถยนต์ ฟิวส์เสียบ แบตเตอรี่',
    categories: ['Automotive', 'Motorcycle'],
    keywords: ['ev', 'auto', 'obd', 'ecu', 'รถยนต์', 'มอเตอร์ไซค์', 'แบตเตอรี่', 'ฟิวส์', 'ไดชาร์จ'],
  },
  {
    id: 'PCB',
    label: 'อิเล็กทรอนิกส์ & บอร์ด (PCB)',
    defaultSearchKeyword: 'หัวแร้งบัดกรี คาปาซิเตอร์ MOSFET มัลติมิเตอร์ดิจิตอล',
    categories: ['Electronics'],
    keywords: ['pcb', 'mosfet', 'ic', 'capacitor', 'resistor', 'diode', 'บอร์ด', 'อิเล็กทรอนิกส์', 'หัวแร้ง'],
  },
  {
    id: 'Mechanical/Piping',
    label: 'เครื่องกล & ระบบท่อ (P&ID)',
    defaultSearchKeyword: 'โซลินอยด์วาล์ว เกจวัดแรงดัน ซีลปั๊มน้ำ นิวเมติกส์',
    categories: ['Mechanical', 'Plumbing', 'HVAC'],
    keywords: ['pump', 'valve', 'seal', 'bearing', 'hvac', 'chiller', 'hydraulic', 'pneumatic', 'ปั๊ม', 'วาล์ว', 'ท่อ'],
  },
  {
    id: 'Civil/Network',
    label: 'โยธา & เครือข่าย (Civil / CCTV)',
    defaultSearchKeyword: 'สายแลน CAT6 สวิตช์ PoE เครื่องวัดระยะเลเซอร์ กล้อง CCTV',
    categories: ['Industrial Equipment', 'Electronics', 'Electrical'],
    keywords: ['cctv', 'poe', 'lan', 'cat6', 'fiber', 'telecom', 'network', 'civil', 'laser', 'เลเซอร์', 'เครือข่าย'],
  },
];

interface SampleReferenceItem {
  id: string;
  discipline: EngineeringDiscipline;
  productName: string;
  brand: string;
  partNumber: string;
  specifications: string;
  marketplace: 'Shopee Thailand' | 'Lazada Thailand';
  searchKeyword: string;
}

const SAMPLE_REFERENCE_ITEMS: SampleReferenceItem[] = [
  {
    id: 'sample_mep_1',
    discipline: 'MEP',
    productName: 'Schneider Magnetic Contactor 25A Coil 220VAC',
    brand: 'Schneider Electric',
    partNumber: 'LC1D25M7',
    specifications: '3P AC-3 25A 440V · คอยล์ 220VAC 50/60Hz · หน้าสัมผัสช่วย 1NO+1NC',
    marketplace: 'Shopee Thailand',
    searchKeyword: 'Schneider LC1D25M7 Magnetic Contactor 220V',
  },
  {
    id: 'sample_mep_2',
    discipline: 'MEP',
    productName: 'Fluke 302+ Digital AC Clamp Meter 400A',
    brand: 'Fluke',
    partNumber: 'FLUKE-302+',
    specifications: 'วัดกระแส AC สูงสุด 400A · แรงดัน AC/DC 600V · CAT IV 300V / CAT III 600V',
    marketplace: 'Lazada Thailand',
    searchKeyword: 'Fluke 302+ Digital Clamp Meter',
  },
  {
    id: 'sample_auto_1',
    discipline: 'EV/Auto',
    productName: 'เครื่องสแกนโค้ดรถยนต์ OBD2 Scanner ภาษาไทย/อังกฤษ',
    brand: 'OBD2 Tool',
    partNumber: 'OBD2-CAN-PRO',
    specifications: 'อ่าน/ลบโค้ด DTC · ดู Live Data ECU · รองรับ CAN-BUS รถยนต์ 12V',
    marketplace: 'Shopee Thailand',
    searchKeyword: 'OBD2 Scanner อ่านลบโค้ดรถยนต์',
  },
  {
    id: 'sample_pcb_1',
    discipline: 'PCB',
    productName: 'หัวแร้งบัดกรีปรับอุณหภูมิดิจิตอล 60W–90W พร้อมปลายสำรอง',
    brand: 'Soldering Station',
    partNumber: 'IRON-DIGI-90W',
    specifications: 'ปรับอุณหภูมิ 180–480°C · ทำความร้อนไว · เหมาะสำหรับงานซ่อมบอร์ด PCB / SMD',
    marketplace: 'Lazada Thailand',
    searchKeyword: 'หัวแร้งบัดกรีปรับอุณหภูมิดิจิตอล PCB',
  },
  {
    id: 'sample_mech_1',
    discipline: 'Mechanical/Piping',
    productName: 'โซลินอยด์วาล์วทองเหลือง 2W-160-15 ขนาด 1/2 นิ้ว 220V / 24VDC',
    brand: 'Industrial Valve',
    partNumber: '2W-160-15',
    specifications: 'Normal Close (NC) · เกลียว 1/2" · รองรับน้ำ ลม น้ำมัน แรงดัน 0–10 bar',
    marketplace: 'Shopee Thailand',
    searchKeyword: 'โซลินอยด์วาล์ว 2W-160-15 1/2 นิ้ว',
  },
  {
    id: 'sample_civil_1',
    discipline: 'Civil/Network',
    productName: 'เครื่องวัดระยะเลเซอร์ดิจิตอล 60m + สายแลน CAT6 / PoE Tester',
    brand: 'Field Measure',
    partNumber: 'LASER-60M-NET',
    specifications: 'วัดระยะความแม่นยำ ±2mm · คำนวณพื้นที่/ปริมาตร · งานสำรวจโยธาและเดินสาย CCTV',
    marketplace: 'Lazada Thailand',
    searchKeyword: 'เครื่องวัดระยะเลเซอร์ 60m ช่างโยธา',
  },
];

function isPersonalStoreItem(item: ProductCatalogItem): boolean {
  return item.marketplace === 'Personal Store' || item.marketplace === 'Manual Catalog';
}

function matchesDiscipline(item: ProductCatalogItem, discipline: DisciplineFilter): boolean {
  if (discipline === 'ALL') return true;
  const spec = SHOP_DISCIPLINES.find((d) => d.id === discipline);
  if (!spec) return true;
  const hay = `${item.productName} ${item.brand} ${item.partNumber} ${item.modelNumber} ${item.specifications} ${item.category}`.toLowerCase();
  if (discipline === 'Civil/Network') {
    return spec.keywords.some((k) => hay.includes(k)) || item.category === 'Industrial Equipment';
  }
  return spec.categories.includes(item.category) || spec.keywords.some((k) => hay.includes(k));
}

function ProductImageCard({
  src,
  alt,
  partNumber,
  category,
}: {
  src: string;
  alt: string;
  partNumber: string;
  category: string;
}) {
  const [failed, setFailed] = useState(false);
  const safeSrc = src && validateSafeExternalUrl(src).valid ? src : '';

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!safeSrc || failed) {
    return (
      <div className="aspect-[4/3] w-full bg-slate-100 border-b border-slate-200 flex flex-col items-center justify-center p-4 text-center">
        <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-500">
          <Package className="w-5 h-5" />
        </div>
        <p className="mt-2.5 text-xs font-mono font-semibold text-slate-700 truncate max-w-full">
          {partNumber || 'SPARE PART'}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-500">{category}</p>
      </div>
    );
  }

  return (
    <div className="aspect-[4/3] w-full bg-slate-50 border-b border-slate-200 overflow-hidden">
      <img
        src={safeSrc}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}

function AdBannerSlot({ settings }: { settings: AdBannerSettings }) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeTarget =
    settings.targetUrl && validateSafeExternalUrl(settings.targetUrl).valid
      ? settings.targetUrl
      : '';
  const safeImage =
    settings.imageUrl && validateSafeExternalUrl(settings.imageUrl).valid
      ? settings.imageUrl
      : '';

  useEffect(() => {
    setImgFailed(false);
  }, [settings.imageUrl]);

  if (!settings.enabled || (!settings.title.trim() && !settings.description.trim())) {
    return null;
  }

  return (
    <aside
      aria-label="พื้นที่ผู้สนับสนุน"
      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="flex items-start gap-3.5 min-w-0">
        {safeImage && !imgFailed ? (
          <div className="w-20 h-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-50 shrink-0">
            <img
              src={safeImage}
              alt={settings.title || 'ผู้สนับสนุน'}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          <div className="w-10 h-10 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-700 shrink-0">
            <Megaphone className="w-4 h-4" />
          </div>
        )}
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-medium text-sky-800">
            {settings.sponsorLabel || 'พื้นที่ผู้สนับสนุน'}
          </p>
          <p className="text-sm font-semibold text-slate-900 leading-snug">
            {settings.title}
          </p>
          {settings.description && (
            <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
              {settings.description}
            </p>
          )}
        </div>
      </div>

      {safeTarget && (
        <a
          href={safeTarget}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg whitespace-nowrap shrink-0 min-h-[42px]"
        >
          {settings.ctaLabel || 'ดูรายละเอียด'}
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      )}
    </aside>
  );
}

function PersonalOrderModal({
  item,
  onClose,
  onCopied,
}: {
  item: ProductCatalogItem;
  onClose: () => void;
  onCopied?: (msg: string) => void;
}) {
  const maxStock = typeof item.stockQty === 'number' && item.stockQty > 0 ? item.stockQty : 99;
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [qty, setQty] = useState('1');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [savedOrderId, setSavedOrderId] = useState<string | null>(null);
  const [saveWarning, setSaveWarning] = useState<string | null>(null);
  const [submittedSummary, setSubmittedSummary] = useState('');
  const [copied, setCopied] = useState(false);

  const safeContactLink = useMemo(() => {
    const raw = (item.sellerContact || '').trim();
    if (!raw) return '';
    const match = raw.match(/https:\/\/[^\s]+/i);
    if (match && validateSafeExternalUrl(match[0]).valid) return match[0];
    return '';
  }, [item.sellerContact]);

  const handleGenerateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const numericQty = Math.max(1, Math.min(maxStock, Math.floor(Number(qty) || 1)));
    const total = item.price > 0 ? `฿${(item.price * numericQty).toLocaleString('th-TH')}` : 'สอบถามราคาผู้ขาย';

    setSubmitting(true);
    setSaveWarning(null);
    let createdOrderId: string | null = null;

    try {
      const saved = await createPersonalOrder({
        productId: item.productId,
        productName: item.productName,
        partNumber: item.partNumber,
        unitPrice: item.price || 0,
        quantity: numericQty,
        buyerName: buyerName.trim(),
        buyerPhone: buyerPhone.trim(),
        buyerNote: note.trim(),
      });
      createdOrderId = saved.orderId;
      setSavedOrderId(saved.orderId);
      onCopied?.(`บันทึกคำสั่งซื้อ #${saved.orderId} เรียบร้อยแล้ว (สถานะ: รอติดต่อ)`);
    } catch {
      setSaveWarning('ไม่สามารถบันทึกลงระบบออนไลน์ได้ชั่วคราว แต่สร้างสรุปคำสั่งซื้อให้คัดลอกส่งผู้ขายได้ทันที');
    } finally {
      setSubmitting(false);
    }

    const lines = [
      '=== คำสั่งซื้อสินค้า (ร้านของฉัน · EngHelper) ===',
      createdOrderId ? `เลขออเดอร์: ${createdOrderId} (สถานะ: รอติดต่อ)` : '',
      `สินค้า: ${item.productName}`,
      `รหัสรุ่น (PN): ${item.partNumber}`,
      `จำนวน: ${numericQty} ชิ้น · ยอดรวมโดยประมาณ: ${total}`,
      item.shippingTerms ? `เงื่อนไขจัดส่ง: ${item.shippingTerms}` : '',
      `ผู้สั่งซื้อ: ${buyerName.trim()}`,
      `เบอร์โทรติดต่อ: ${buyerPhone.trim()}`,
      note.trim() ? `หมายเหตุ/ที่อยู่: ${note.trim()}` : '',
    ].filter(Boolean);
    setSubmittedSummary(lines.join('\n'));
  };

  const handleCopySummary = async () => {
    if (!submittedSummary) return;
    try {
      await navigator.clipboard.writeText(submittedSummary);
      setCopied(true);
      onCopied?.('คัดลอกสรุปคำสั่งซื้อแล้ว — ส่งให้ผู้ขายผ่านช่องทางติดต่อด้านล่างได้ทันที');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      onCopied?.('กรุณาคัดลอกข้อความสรุปคำสั่งซื้อในกรอบด้านบน');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="สั่งซื้อสินค้ากับผู้ขายโดยตรง"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <p className="text-[11px] font-semibold text-emerald-800">
              ร้านของฉัน · สั่งซื้อกับผู้ขายโดยตรง (ไม่ผ่าน Shopee/Lazada)
            </p>
            <h2 className="text-base font-semibold text-slate-900 mt-0.5">{item.productName}</h2>
            <p className="text-xs font-mono text-slate-500 mt-0.5">
              PN: {item.partNumber}
              {item.price > 0 ? ` · ฿${item.price.toLocaleString('th-TH')} / ชิ้น` : ''}
              {typeof item.stockQty === 'number' ? ` · คงเหลือ ${item.stockQty} ชิ้น` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {(item.shippingTerms || item.sellerContact) && (
          <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950 space-y-1">
            {item.shippingTerms && (
              <p className="flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>
                  <strong className="font-semibold">การจัดส่ง/นัดรับ:</strong> {item.shippingTerms}
                </span>
              </p>
            )}
            {item.sellerContact && (
              <p>
                <strong className="font-semibold">ช่องทางติดต่อผู้ขาย:</strong> {item.sellerContact}
              </p>
            )}
          </div>
        )}

        <form onSubmit={handleGenerateOrder} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อผู้สั่งซื้อ *</label>
              <input
                type="text"
                required
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="ชื่อ-นามสกุล หรือชื่อช่าง"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">เบอร์โทรศัพท์ *</label>
              <input
                type="tel"
                required
                value={buyerPhone}
                onChange={(e) => setBuyerPhone(e.target.value)}
                placeholder="08x-xxx-xxxx"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">จำนวน (ชิ้น) *</label>
              <input
                type="number"
                required
                min={1}
                max={maxStock}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">ที่อยู่จัดส่ง / หมายเหตุ / นัดรับ</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="ระบุที่อยู่จัดส่ง หรือวันเวลานัดรับ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-xs sm:text-sm font-semibold bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white rounded-lg min-h-[44px] inline-flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>กำลังบันทึกคำสั่งซื้อ...</span>
              </>
            ) : (
              <span>ยืนยันสั่งซื้อและสร้างสรุปคำสั่งซื้อ</span>
            )}
          </button>
        </form>

        {submittedSummary && (
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
            {savedOrderId && (
              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  ส่งคำสั่งซื้อเข้าระบบร้านแล้ว (<span className="font-mono font-semibold">{savedOrderId}</span> · สถานะ: รอติดต่อ)
                </span>
              </div>
            )}
            {saveWarning && (
              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>{saveWarning}</span>
              </div>
            )}
            <p className="text-xs font-semibold text-slate-900">สรุปคำสั่งซื้อพร้อมส่ง</p>
            <pre className="text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed bg-white border border-slate-200 rounded-lg p-3">
              {submittedSummary}
            </pre>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopySummary()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg min-h-[40px]"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'คัดลอกเรียบร้อยแล้ว' : 'คัดลอกสรุปคำสั่งซื้อ'}
              </button>
              {safeContactLink && (
                <a
                  href={safeContactLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 rounded-lg min-h-[40px]"
                >
                  เปิดแชตผู้ขาย
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ShopPageView({
  uid,
  isStrictAdmin = false,
  products,
  loading,
  health,
  adSettings,
  initialQuery = '',
  initialDiscipline = 'ALL',
  onClearInitialFilter,
  onOpenAdminProducts,
  onSignInRequested,
  onNotify,
}: ShopPageViewProps) {
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [discipline, setDiscipline] = useState<DisciplineFilter>(initialDiscipline);
  const [platform, setPlatform] = useState<PlatformFilter>('ALL');
  const [qualityOnly, setQualityOnly] = useState(true);
  const [shuffleSeed, setShuffleSeed] = useState<number>(0);
  const [orderModalItem, setOrderModalItem] = useState<ProductCatalogItem | null>(null);

  useEffect(() => {
    if (initialQuery) setSearchQuery(initialQuery);
    if (initialDiscipline && initialDiscipline !== 'ALL') setDiscipline(initialDiscipline);
    if ((initialQuery || (initialDiscipline && initialDiscipline !== 'ALL')) && onClearInitialFilter) {
      onClearInitialFilter();
    }
  }, [initialQuery, initialDiscipline, onClearInitialFilter]);

  const activeDbProducts = useMemo(() => products.filter((p) => p.isActive), [products]);
  const usingSampleFallback = activeDbProducts.length === 0;

  // Filter + Rank + optional fair quality shuffle for live Firestore products
  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = activeDbProducts.filter((p) => {
      const personal = isPersonalStoreItem(p);
      if (platform === 'Shopee' && p.marketplace !== 'Shopee Thailand') return false;
      if (platform === 'Lazada' && p.marketplace !== 'Lazada Thailand') return false;
      if (platform === 'Personal' && !personal) return false;
      if (!matchesDiscipline(p, discipline)) return false;
      if (qualityOnly) {
        if (personal) {
          if (p.stockStatus === 'Inactive') return false;
          if (typeof p.stockQty === 'number' && p.stockQty <= 0) return false;
        } else {
          if (p.stockStatus !== 'Active' || p.rating < 4.5) return false;
        }
      }
      if (!q) return true;
      const hay = `${p.productName} ${p.brand} ${p.partNumber} ${p.oemNumber} ${p.modelNumber} ${p.specifications} ${p.sellerName} ${p.shippingTerms || ''}`.toLowerCase();
      return hay.includes(q);
    });

    const ranked = rankMarketplaceProducts(filtered);
    if (shuffleSeed === 0) return ranked;

    const copy = [...ranked];
    let s = shuffleSeed;
    for (let i = copy.length - 1; i > 0; i--) {
      s = (s * 1664525 + 1013904223) % 4294967296;
      const j = s % (i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }, [activeDbProducts, searchQuery, discipline, platform, qualityOnly, shuffleSeed]);

  // Filter + shuffle for sample reference fallback items when Firestore products is empty
  const visibleSamples = useMemo(() => {
    if (platform === 'Personal') return [];
    const q = searchQuery.trim().toLowerCase();
    const filtered = SAMPLE_REFERENCE_ITEMS.filter((item) => {
      if (platform === 'Shopee' && item.marketplace !== 'Shopee Thailand') return false;
      if (platform === 'Lazada' && item.marketplace !== 'Lazada Thailand') return false;
      if (discipline !== 'ALL' && item.discipline !== discipline) return false;
      if (!q) return true;
      return `${item.productName} ${item.brand} ${item.partNumber} ${item.specifications} ${item.searchKeyword}`
        .toLowerCase()
        .includes(q);
    });
    if (shuffleSeed === 0) return filtered;
    const copy = [...filtered];
    let s = shuffleSeed;
    for (let i = copy.length - 1; i > 0; i--) {
      s = (s * 1664525 + 1013904223) % 4294967296;
      const j = s % (i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }, [searchQuery, discipline, platform, shuffleSeed]);

  const activeDisciplineObj = SHOP_DISCIPLINES.find((d) => d.id === discipline) || SHOP_DISCIPLINES[0];
  const effectiveKeyword = searchQuery.trim() || activeDisciplineObj.defaultSearchKeyword;
  const shopeeSearchUrl = buildSmartFallbackMarketplaceUrl('Shopee Thailand', effectiveKeyword);
  const lazadaSearchUrl = buildSmartFallbackMarketplaceUrl('Lazada Thailand', effectiveKeyword);

  const affiliateConfigured =
    health?.marketplaces.shopee.status === 'CONNECTED' ||
    health?.marketplaces.lazada.status === 'CONNECTED';

  return (
    <div className="space-y-6">
      {/* Storefront Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-sky-700">/shop · EngHelper Spare Parts &amp; Tools Store</p>
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 mt-1">
              หน้าร้านอะไหล่และเครื่องมือช่าง (Shopee · Lazada · ร้านของฉัน)
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              อัปเดตสินค้าแบบเรียลไทม์จาก Firestore แยกครบ 5 สาขางาน รองรับทั้งลิงก์ Affiliate (พร้อม Smart Fallback Link) และสั่งซื้อสินค้าจากร้านของฉันโดยตรง
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isStrictAdmin && onOpenAdminProducts && (
              <button
                type="button"
                onClick={onOpenAdminProducts}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg min-h-[42px] whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                จัดการสินค้าใน /admin
              </button>
            )}
            {!uid && onSignInRequested && (
              <button
                type="button"
                onClick={onSignInRequested}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg min-h-[42px] whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                เข้าสู่ระบบด้วย Google
              </button>
            )}
          </div>
        </div>

        {/* Search + Platform Filter + Quality & Shuffle Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2">
          <div className="relative lg:col-span-4">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่ออะไหล่, Part Number, รุ่น..."
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          {/* 4-Channel Platform Filter */}
          <div className="lg:col-span-4 grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'ALL', label: 'ทั้งหมด' },
                { id: 'Shopee', label: 'Shopee' },
                { id: 'Lazada', label: 'Lazada' },
                { id: 'Personal', label: 'ร้านของฉัน' },
              ] as const
            ).map((pf) => {
              const active = platform === pf.id;
              const activeClass =
                pf.id === 'Shopee'
                  ? 'bg-[#EE4D2D] text-white border-[#EE4D2D]'
                  : pf.id === 'Lazada'
                    ? 'bg-[#0F146D] text-white border-[#0F146D]'
                    : pf.id === 'Personal'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-900 text-white border-slate-900';
              return (
                <button
                  key={pf.id}
                  type="button"
                  onClick={() => setPlatform(pf.id)}
                  className={`px-2 py-2 text-xs font-medium rounded-lg border transition-colors min-h-[44px] whitespace-nowrap ${
                    active
                      ? activeClass
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {pf.label}
                </button>
              );
            })}
          </div>

          {/* Quality Filter & Shuffle Quality Stores */}
          <div className="lg:col-span-4 flex flex-wrap sm:flex-nowrap items-center gap-2">
            <button
              type="button"
              onClick={() => setQualityOnly((v) => !v)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors min-h-[44px] whitespace-nowrap ${
                qualityOnly
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-400'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              มีสต็อก &amp; คะแนน ≥ 4.5
            </button>
            <button
              type="button"
              onClick={() => setShuffleSeed((s) => (s === 0 ? Date.now() % 100000 : s + 97))}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 rounded-lg min-h-[44px] whitespace-nowrap"
              title="สุ่มลำดับร้านค้าคุณภาพ"
            >
              <Shuffle className="w-3.5 h-3.5" />
              สุ่มร้านคุณภาพ
            </button>
          </div>
        </div>

        {/* 5-Discipline Category Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {SHOP_DISCIPLINES.map((d) => {
            const active = discipline === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setDiscipline(d.id)}
                className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[42px] ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Non-Intrusive Admin-Controlled Ad Banner Slot */}
      {adSettings && <AdBannerSlot settings={adSettings} />}

      {/* Zero-Error Direct Search Fallback Bar */}
      {platform !== 'Personal' && (
        <section className="bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              {affiliateConfigured ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              )}
              {affiliateConfigured
                ? 'เชื่อมต่อ Affiliate API แล้ว + ค้นหาตรง Shopee & Lazada'
                : 'พร้อมใช้งานทันที — ดึงสินค้าจาก Firestore พร้อม Smart Fallback Link ไป Shopee & Lazada'}
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              ค้นหาคำว่า <span className="font-mono font-semibold text-slate-900">&ldquo;{effectiveKeyword}&rdquo;</span> บนร้านค้าจริงได้ทันทีไม่มีลิงก์ตาย
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {(platform === 'ALL' || platform === 'Shopee') && (
              <a
                href={shopeeSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#EE4D2D] hover:bg-[#D73B1C] text-white rounded-lg whitespace-nowrap min-h-[44px]"
              >
                ค้นหาบน Shopee Thailand
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            {(platform === 'ALL' || platform === 'Lazada') && (
              <a
                href={lazadaSearchUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold bg-[#0F146D] hover:bg-[#192299] text-white rounded-lg whitespace-nowrap min-h-[44px]"
              >
                ค้นหาบน Lazada Thailand
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </section>
      )}

      {/* Results Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>
          {usingSampleFallback ? (
            <>
              กำลังแสดงรายการตัวอย่างอ้างอิง <span className="font-mono font-semibold text-slate-900">{visibleSamples.length}</span> รายการ (เชื่อมค้นหาจริง Shopee/Lazada — ยังไม่มีสินค้าใน Firestore `products`)
            </>
          ) : (
            <>
              แสดงสินค้าจริงจาก Firestore <span className="font-mono font-semibold text-slate-900">{visibleProducts.length}</span> รายการ
              {qualityOnly ? ' (กรองเฉพาะมีสต็อก & คะแนน ≥ 4.5 สำหรับ Affiliate)' : ''}
              {shuffleSeed > 0 ? ' · สุ่มลำดับร้านคุณภาพแล้ว' : ''}
            </>
          )}
        </span>
        {(searchQuery || discipline !== 'ALL' || platform !== 'ALL' || !qualityOnly || shuffleSeed > 0) && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setDiscipline('ALL');
              setPlatform('ALL');
              setQualityOnly(true);
              setShuffleSeed(0);
            }}
            className="text-sky-700 hover:underline font-medium"
          >
            รีเซ็ตตัวกรอง
          </button>
        )}
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center text-sm text-slate-500">
          กำลังซิงก์รายการสินค้าจาก Firestore...
        </div>
      ) : usingSampleFallback ? (
        <div className="space-y-4">
          {visibleSamples.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {visibleSamples.map((item) => {
                const isShopee = item.marketplace === 'Shopee Thailand';
                const directUrl = buildSmartFallbackMarketplaceUrl(item.marketplace, item.searchKeyword);
                return (
                  <article
                    key={item.id}
                    className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden flex flex-col transition-colors"
                  >
                    <ProductImageCard
                      src=""
                      alt={item.productName}
                      partNumber={item.partNumber}
                      category={`${item.discipline} · ตัวอย่างอ้างอิง`}
                    />
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span
                            className={`font-semibold px-2 py-0.5 rounded border ${
                              isShopee
                                ? 'text-[#C2410C] bg-orange-50 border-orange-200'
                                : 'text-[#0F146D] bg-blue-50 border-blue-200'
                            }`}
                          >
                            {isShopee ? 'Shopee' : 'Lazada'}
                          </span>
                          <span className="font-mono text-slate-500">รายการตัวอย่างอ้างอิง</span>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                          {item.productName}
                        </h3>
                        <p className="text-xs font-mono text-slate-600 truncate">
                          PN: {item.partNumber} · {item.brand}
                        </p>
                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {item.specifications}
                        </p>
                      </div>
                      <div className="pt-3 border-t border-slate-100 space-y-2.5">
                        <div className="flex items-center justify-between text-xs text-slate-600">
                          <span>ราคา &amp; คะแนนร้าน</span>
                          <span className="font-mono font-medium text-slate-900">เช็กจริงบนหน้าเว็บ</span>
                        </div>
                        <a
                          href={directUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white rounded-lg transition-colors min-h-[44px] ${
                            isShopee
                              ? 'bg-[#EE4D2D] hover:bg-[#D73B1C]'
                              : 'bg-[#0F146D] hover:bg-[#192299]'
                          }`}
                        >
                          เปิดค้นหาบน {isShopee ? 'Shopee' : 'Lazada'}
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <Store className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-900">
                {platform === 'Personal'
                  ? 'ยังไม่มีสินค้าในหมวด "ร้านของฉัน (Personal Store)"'
                  : `ไม่พบรายการตัวอย่างที่ตรงกับ "${searchQuery}"`}
              </p>
              <p className="text-xs text-slate-600">
                {platform === 'Personal'
                  ? 'ผู้ดูแลระบบสามารถเพิ่มสินค้าขายเองพร้อมสต็อกและเงื่อนไขจัดส่งได้ทันทีในหน้า /admin'
                  : 'กดปุ่มค้นหาตรงบน Shopee Thailand หรือ Lazada Thailand ด้านบนเพื่อเช็กสินค้าจริงได้ทันที'}
              </p>
            </div>
          )}
        </div>
      ) : visibleProducts.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <ShoppingBag className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">
            ไม่พบสินค้าใน Firestore ที่ตรงกับเงื่อนไขการกรองนี้
          </p>
          <p className="text-xs text-slate-600">
            ลองปิดตัวกรอง &ldquo;มีสต็อก &amp; คะแนน ≥ 4.5&rdquo; เปลี่ยนหมวดสาขา หรือกดค้นหาตรงบน Shopee / Lazada ด้านบน
          </p>
          {qualityOnly && (
            <button
              type="button"
              onClick={() => setQualityOnly(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 text-slate-800 hover:bg-slate-50 rounded-lg min-h-[40px]"
            >
              แสดงสินค้าที่เปิดขายทั้งหมด ({activeDbProducts.length} รายการ)
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
          {visibleProducts.map((item) => {
            const isShopee = item.marketplace === 'Shopee Thailand';
            const isLazada = item.marketplace === 'Lazada Thailand';
            const isPersonal = isPersonalStoreItem(item);

            const candidateUrl = (item.affiliateUrl || item.productUrl || '').trim();
            const hasRealDirectUrl =
              !isPersonal &&
              !isPlaceholderOrEmptyProductUrl(candidateUrl) &&
              validateSafeExternalUrl(candidateUrl).valid;

            const smartFallbackUrl = buildSmartFallbackMarketplaceUrl(
              isLazada ? 'Lazada Thailand' : 'Shopee Thailand',
              `${item.brand} ${item.partNumber} ${item.productName}`.trim()
            );

            return (
              <article
                key={item.productId}
                className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl overflow-hidden flex flex-col transition-colors"
              >
                <ProductImageCard
                  src={item.productImage}
                  alt={item.productName}
                  partNumber={item.partNumber}
                  category={item.category}
                />

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`font-semibold px-2 py-0.5 rounded border ${
                          isShopee
                            ? 'text-[#C2410C] bg-orange-50 border-orange-200'
                            : isLazada
                              ? 'text-[#0F146D] bg-blue-50 border-blue-200'
                              : 'text-emerald-800 bg-emerald-50 border-emerald-200'
                        }`}
                      >
                        {isShopee ? 'Shopee' : isLazada ? 'Lazada' : 'ร้านของฉัน'}
                      </span>
                      <span className="font-mono tabular-nums text-emerald-700">
                        {isPersonal
                          ? `คงเหลือ ${typeof item.stockQty === 'number' ? item.stockQty : 1} ชิ้น`
                          : item.stockStatus === 'Active'
                            ? 'พร้อมส่ง'
                            : 'เช็กสต็อก'}
                      </span>
                    </div>

                    <h3 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                      {item.productName}
                    </h3>

                    <p className="text-xs font-mono text-slate-600 truncate">
                      PN: {item.partNumber}
                      {item.modelNumber ? ` · ${item.modelNumber}` : ''}
                      {item.brand ? ` · ${item.brand}` : ''}
                    </p>

                    {item.specifications && (
                      <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {item.specifications}
                      </p>
                    )}

                    {isPersonal && item.shippingTerms && (
                      <p className="text-[11px] text-emerald-900 bg-emerald-50/70 border border-emerald-200/80 rounded-md px-2.5 py-1.5 flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span className="truncate">{item.shippingTerms}</span>
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 space-y-3">
                    <div className="flex items-end justify-between gap-2">
                      <div>
                        <p className="text-[11px] text-slate-500 truncate max-w-[165px]">
                          {item.sellerName || (isPersonal ? 'ร้านของฉัน (EngHelper)' : item.marketplace)}
                        </p>
                        {isPersonal ? (
                          <p className="mt-0.5 text-[11px] font-medium text-emerald-800">
                            สั่งซื้อตรงกับผู้ขาย
                          </p>
                        ) : (
                          <div className="flex items-center gap-1 mt-0.5 text-xs font-mono tabular-nums text-slate-700">
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                            <span>{item.rating > 0 ? item.rating.toFixed(1) : '—'}</span>
                            <span className="text-slate-400">
                              ({item.reviewCount > 0 ? `${item.reviewCount.toLocaleString('th-TH')} รีวิว` : 'ใหม่'})
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
                          {item.price > 0 ? `฿${item.price.toLocaleString('th-TH')}` : 'เช็กราคา'}
                        </p>
                        <p className="text-[10px] font-mono text-slate-500">{item.compatibilityStatus}</p>
                      </div>
                    </div>

                    {isPersonal ? (
                      <button
                        type="button"
                        onClick={() => {
                          void recordProductClick(item);
                          setOrderModalItem(item);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg transition-colors min-h-[44px]"
                      >
                        <Store className="w-3.5 h-3.5" />
                        สั่งซื้อกับผู้ขาย
                      </button>
                    ) : (
                      <a
                        href={hasRealDirectUrl ? candidateUrl : smartFallbackUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => void recordProductClick(item)}
                        className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-white rounded-lg transition-colors min-h-[44px] ${
                          isShopee
                            ? 'bg-[#EE4D2D] hover:bg-[#D73B1C]'
                            : 'bg-[#0F146D] hover:bg-[#192299]'
                        }`}
                      >
                        {hasRealDirectUrl
                          ? `กดสั่งซื้อบน ${isLazada ? 'Lazada' : 'Shopee'}`
                          : `ค้นหาสินค้าบน ${isLazada ? 'Lazada' : 'Shopee'}`}
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {orderModalItem && (
        <PersonalOrderModal
          item={orderModalItem}
          onClose={() => setOrderModalItem(null)}
          onCopied={(msg) => onNotify?.(msg, 'success')}
        />
      )}
    </div>
  );
}

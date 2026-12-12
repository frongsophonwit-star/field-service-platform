import {
  isSafeMediaUrl,
  MotorcycleCategory,
  MotorcycleItem,
  validateMotoApiUrl,
} from './motorcycleLogic';
import type {
  SurplusCategory,
  SurplusCondition,
  SurplusProduct,
} from './commerceHubLogic';
import { DEFAULT_HTTP_TIMEOUT_MS, fetchWithTimeout } from './safeHttp';

const CONSIGNMENT_SURPLUS_CAT_LABELS: Record<SurplusCategory, string> = {
  TOOLS: 'เครื่องมือช่าง',
  MOTO_PARTS: 'อะไหล่มอเตอร์ไซค์',
  ELECTRONICS: 'อุปกรณ์ไฟฟ้า/อิเล็กทรอนิกส์',
  APPLIANCES: 'เครื่องใช้ไฟฟ้า',
};

const CONSIGNMENT_SURPLUS_COND_LABELS: Record<SurplusCondition, string> = {
  NEW_OLD_STOCK: 'ของใหม่ค้างสต็อก',
  USED_GOOD: 'มือสองสภาพดี',
  BENCH_TESTED: 'ตรวจเช็กวงจรโดยช่างแล้ว',
};

function getTodayIsoDateLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function normalizePhoneDigitsLocal(raw: string): string {
  return String(raw || '').replace(/[^\d]/g, '');
}

export type ConsignmentType = 'MOTORCYCLE' | 'SURPLUS_ITEM';

export type ConsignmentStatus =
  | 'PENDING_REVIEW'
  | 'APPROVED_LISTED'
  | 'SOLD_PENDING_PAYOUT'
  | 'PAID_OUT'
  | 'REJECTED';

export interface ConsignmentRatesConfig {
  /** Standard commission % for used motorcycles (e.g. 5%) */
  motoCommissionPct: number;
  /** Minimum fee in THB for motorcycle consignment (e.g. 1500 THB) */
  motoMinFeeThb: number;
  /** Standard commission % for spare parts / workshop tools (e.g. 10%) */
  surplusCommissionPct: number;
  /** Minimum fee in THB for parts / tools consignment (e.g. 100 THB) */
  surplusMinFeeThb: number;
}

export const DEFAULT_CONSIGNMENT_RATES: ConsignmentRatesConfig = {
  motoCommissionPct: 5,
  motoMinFeeThb: 0,
  surplusCommissionPct: 10,
  surplusMinFeeThb: 0,
};

export interface ConsignmentSubmission {
  id: string;
  code: string;
  type: ConsignmentType;
  title: string;
  categoryLabel: string;
  // Motorcycle-specific optional fields
  brand?: string;
  year?: number;
  mileageKm?: number;
  engineCc?: number;
  color?: string;
  motoCategory?: MotorcycleCategory;
  hasGreenBook?: boolean;
  // Surplus-specific optional fields
  surplusCategory?: SurplusCategory;
  condition?: SurplusCondition;
  shippingFeeThb?: number;
  // Pricing & transparent commission breakdown
  askingPriceThb: number;
  commissionRatePct: number;
  commissionFeeThb: number;
  netPayoutThb: number;
  // Details & media
  locationArea: string;
  description: string;
  imageUrl: string;
  imageDriveUrl?: string;
  // Owner-only private seller contact (NEVER copied to public listings)
  sellerName: string;
  sellerPhone: string;
  sellerLineId?: string;
  // Lifecycle
  status: ConsignmentStatus;
  publishedItemId?: string;
  ownerNote?: string;
  createdAt: string;
  updatedAt: string;
  soldAt?: string;
  paidOutAt?: string;
}

export interface ConsignmentDraft {
  type: ConsignmentType;
  title: string;
  categoryLabel?: string;
  brand?: string;
  year?: number;
  mileageKm?: number;
  engineCc?: number;
  color?: string;
  motoCategory?: MotorcycleCategory;
  hasGreenBook?: boolean;
  surplusCategory?: SurplusCategory;
  condition?: SurplusCondition;
  askingPriceThb: number;
  commissionRatePct?: number;
  locationArea: string;
  description: string;
  imageUrl?: string;
  imageDriveUrl?: string;
  sellerName: string;
  sellerPhone: string;
  sellerLineId?: string;
  ownerNote?: string;
}

export function isSafeConsignmentDriveUrl(rawUrl?: string): boolean {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface ConsignmentBreakdown {
  askingPriceThb: number;
  appliedRatePct: number;
  calculatedPctFeeThb: number;
  minFeeThb: number;
  minFeeApplied: boolean;
  commissionFeeThb: number;
  netPayoutThb: number;
  formulaText: string;
}

export type EstimatorConditionGrade = 'EXCELLENT' | 'GOOD' | 'FAIR';

export interface MotorcycleEstimatorPreset {
  id: string;
  label: string;
  brand: string;
  engineCc: number;
  motoCategory: MotorcycleCategory;
  msrpThb: number;
}

export const MOTORCYCLE_ESTIMATOR_PRESETS: MotorcycleEstimatorPreset[] = [
  { id: 'wave110', label: 'Honda Wave 110i (ราคามือ 1 ~฿46,500)', brand: 'Honda', engineCc: 110, motoCategory: 'CLASSIC_GEAR', msrpThb: 46500 },
  { id: 'wave125', label: 'Honda Wave 125i (ราคามือ 1 ~฿56,000)', brand: 'Honda', engineCc: 125, motoCategory: 'CLASSIC_GEAR', msrpThb: 56000 },
  { id: 'lead125', label: 'Honda Lead 125 (ราคามือ 1 ~฿59,500)', brand: 'Honda', engineCc: 125, motoCategory: 'AUTOMATIC', msrpThb: 59500 },
  { id: 'filano', label: 'Yamaha Grand Filano 125 (ราคามือ 1 ~฿64,000)', brand: 'Yamaha', engineCc: 125, motoCategory: 'AUTOMATIC', msrpThb: 64000 },
  { id: 'click160', label: 'Honda Click 160 (ราคามือ 1 ~฿69,900)', brand: 'Honda', engineCc: 160, motoCategory: 'AUTOMATIC', msrpThb: 69900 },
  { id: 'pcx160', label: 'Honda PCX 160 (ราคามือ 1 ~฿93,900)', brand: 'Honda', engineCc: 160, motoCategory: 'AUTOMATIC', msrpThb: 93900 },
  { id: 'nmax155', label: 'Yamaha NMAX 155 (ราคามือ 1 ~฿95,000)', brand: 'Yamaha', engineCc: 155, motoCategory: 'AUTOMATIC', msrpThb: 95000 },
  { id: 'ct125', label: 'Honda CT125 (ราคามือ 1 ~฿88,900)', brand: 'Honda', engineCc: 125, motoCategory: 'CLASSIC_GEAR', msrpThb: 88900 },
  { id: 'vespa150', label: 'Vespa Sprint 150 (ราคามือ 1 ~฿136,900)', brand: 'Vespa', engineCc: 150, motoCategory: 'AUTOMATIC', msrpThb: 136900 },
  { id: 'custom', label: 'รุ่นอื่นๆ (กรอกราคามือ 1 เอง)', brand: '', engineCc: 125, motoCategory: 'AUTOMATIC', msrpThb: 65000 },
];

export interface MarketValuationResult {
  minThb: number;
  recommendedThb: number;
  maxThb: number;
  factors: string[];
}

/**
 * Real-world Thai used motorcycle market valuation based on:
 * - New MSRP reference
 * - Standard Thai age depreciation curve (Yr 1 ~82%, Yr 2 ~74%, Yr 3 ~66%, Yr 4 ~59%, Yr 5 ~53%, Yr 6+ -4.5%/yr floor 28%)
 * - Annual mileage baseline (6,000 km/yr)
 * - Physical/mechanical condition grade
 * - Legal green book (เล่มทะเบียนเขียวพร้อมโอน)
 */
export function estimateMotorcycleMarketValue(input: {
  msrpThb: number;
  year: number;
  mileageKm: number;
  conditionGrade: EstimatorConditionGrade;
  hasGreenBook: boolean;
  currentYear?: number;
}): MarketValuationResult {
  const safeMsrp = Math.max(20000, Math.min(2000000, Math.round(Number(input.msrpThb) || 65000)));
  const nowYear = input.currentYear || new Date().getFullYear();
  const clampedYear = Math.min(nowYear, Math.max(1995, Math.round(Number(input.year) || nowYear)));
  const ageYears = Math.max(0, nowYear - clampedYear);
  const mileageKm = Math.max(0, Math.round(Number(input.mileageKm) || 0));

  // Thai market standard depreciation factor by age
  let ageFactor = 0.85;
  if (ageYears === 0) ageFactor = 0.85;
  else if (ageYears === 1) ageFactor = 0.80;
  else if (ageYears === 2) ageFactor = 0.73;
  else if (ageYears === 3) ageFactor = 0.66;
  else if (ageYears === 4) ageFactor = 0.59;
  else if (ageYears === 5) ageFactor = 0.53;
  else ageFactor = Math.max(0.28, 0.53 - (ageYears - 5) * 0.045);

  // Mileage adjustment vs 6,000 km/year standard
  const expectedKm = Math.max(3000, Math.max(1, ageYears) * 6000);
  let mileageFactor = 1.0;
  let mileageNote = `ไมล์ ${(Number(mileageKm) || 0).toLocaleString('th-TH')} กม. (เกณฑ์มาตรฐาน ~${(Number(expectedKm) || 0).toLocaleString('th-TH')} กม.)`;
  if (mileageKm > 0 && mileageKm <= expectedKm * 0.6) {
    mileageFactor = 1.04;
    mileageNote = `ไมล์น้อยกว่าเกณฑ์เฉลี่ย (${(Number(mileageKm) || 0).toLocaleString('th-TH')} กม. · +4%)`;
  } else if (mileageKm > expectedKm * 2.5) {
    mileageFactor = 0.88;
    mileageNote = `ไมล์ใช้งานค่อนข้างสูง (${(Number(mileageKm) || 0).toLocaleString('th-TH')} กม. · -12%)`;
  } else if (mileageKm > expectedKm * 1.5) {
    mileageFactor = 0.94;
    mileageNote = `ไมล์สูงกว่าเกณฑ์เฉลี่ยเล็กน้อย (${(Number(mileageKm) || 0).toLocaleString('th-TH')} กม. · -6%)`;
  }

  // Condition grade
  const condFactor =
    input.conditionGrade === 'EXCELLENT'
      ? 1.05
      : input.conditionGrade === 'FAIR'
        ? 0.90
        : 1.0;
  const condNote =
    input.conditionGrade === 'EXCELLENT'
      ? 'สภาพสวยมาก/เดิมศูนย์ (+5%)'
      : input.conditionGrade === 'FAIR'
        ? 'มีรอย/ต้องเก็บงานบางจุด (-10%)'
        : 'สภาพดีพร้อมใช้งาน (มาตรฐาน)';

  // Legal green book
  const docFactor = input.hasGreenBook ? 1.0 : 0.72;
  const docNote = input.hasGreenBook
    ? 'เล่มเขียวพร้อมโอนถูกต้อง (เต็มราคาตลาด)'
    : 'ไม่มีเล่ม/เอกสารไม่ครบ (-28% ตามเกณฑ์ตลาด)';

  const rawRecommended = safeMsrp * ageFactor * mileageFactor * condFactor * docFactor;
  const round500 = (n: number) => Math.max(5000, Math.round(n / 500) * 500);
  const recommendedThb = round500(rawRecommended);
  const minThb = round500(rawRecommended * 0.93);
  const maxThb = round500(rawRecommended * 1.07);

  return {
    minThb,
    recommendedThb,
    maxThb,
    factors: [
      `อ้างอิงราคามือ 1 ฿${(Number(safeMsrp) || 0).toLocaleString('th-TH')} · อายุรถ ${ageYears} ปี (คงเหลือ ${Math.round(ageFactor * 100)}%)`,
      mileageNote,
      condNote,
      docNote,
    ],
  };
}

/**
 * Real-world Thai resale valuation for spare parts, workshop tools & electronics boards
 */
export function estimateSurplusMarketValue(input: {
  originalPriceThb: number;
  condition: SurplusCondition;
  category: SurplusCategory;
}): MarketValuationResult {
  const safeOriginal = Math.max(200, Math.min(500000, Math.round(Number(input.originalPriceThb) || 1500)));

  const baseRatio =
    input.condition === 'NEW_OLD_STOCK'
      ? 0.80
      : input.condition === 'BENCH_TESTED'
        ? 0.70
        : 0.60;

  const catAdjust =
    input.category === 'TOOLS' ? 0.04 : input.category === 'ELECTRONICS' ? -0.04 : 0;

  const finalRatio = Math.min(0.88, Math.max(0.42, baseRatio + catAdjust));
  const round50 = (n: number) => Math.max(150, Math.round(n / 50) * 50);

  const recommendedThb = round50(safeOriginal * finalRatio);
  const minThb = round50(safeOriginal * Math.max(0.35, finalRatio - 0.07));
  const maxThb = round50(safeOriginal * Math.min(0.92, finalRatio + 0.07));

  const condLabel = CONSIGNMENT_SURPLUS_COND_LABELS[input.condition];
  const catLabel = CONSIGNMENT_SURPLUS_CAT_LABELS[input.category];

  return {
    minThb,
    recommendedThb,
    maxThb,
    factors: [
      `อ้างอิงราคาของใหม่ ฿${(Number(safeOriginal) || 0).toLocaleString('th-TH')}`,
      `เกณฑ์สภาพ "${condLabel}" (${Math.round(baseRatio * 100)}% ของราคาใหม่)`,
      `หมวด${catLabel} (${catAdjust > 0 ? '+4% เครื่องมือวัดคงมูลค่าดี' : catAdjust < 0 ? '-4% อุปกรณ์อิเล็กทรอนิกส์มือสอง' : 'มาตรฐานตลาด'})`,
    ],
  };
}

export const CONSIGNMENT_STATUS_LABELS: Record<ConsignmentStatus, string> = {
  PENDING_REVIEW: 'รอตรวจสภาพ / อนุมัติ',
  APPROVED_LISTED: 'ขึ้นขายหน้าร้านแล้ว',
  SOLD_PENDING_PAYOUT: 'ขายแล้ว (รอโอนคืนเจ้าของ)',
  PAID_OUT: 'โอนเงินคืนเจ้าของครบแล้ว',
  REJECTED: 'ไม่ผ่านเกณฑ์ / ยกเลิก',
};

export const CONSIGNMENT_TYPE_LABELS: Record<ConsignmentType, string> = {
  MOTORCYCLE: 'ฝากขายรถมอเตอร์ไซค์',
  SURPLUS_ITEM: 'ฝากขายอะไหล่ / อุปกรณ์ช่าง',
};

export const DEFAULT_CONSIGNMENT_MOTO_IMAGE =
  '/src/assets/images/moto_pcx_160_white_1796385843318.jpg';
export const DEFAULT_CONSIGNMENT_SURPLUS_IMAGE =
  '/src/assets/images/gear_clamp_meter_1796403723658.jpg';

export function sanitizeConsignmentRates(
  raw?: Partial<ConsignmentRatesConfig> | null
): ConsignmentRatesConfig {
  const clampPct = (val: unknown, fallback: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.min(50, Math.max(0, n)) * 10) / 10;
  };
  const clampFee = (val: unknown, fallback: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.round(Math.min(100000, Math.max(0, n)));
  };
  return {
    motoCommissionPct: clampPct(
      raw?.motoCommissionPct,
      DEFAULT_CONSIGNMENT_RATES.motoCommissionPct
    ),
    motoMinFeeThb: clampFee(raw?.motoMinFeeThb, DEFAULT_CONSIGNMENT_RATES.motoMinFeeThb),
    surplusCommissionPct: clampPct(
      raw?.surplusCommissionPct,
      DEFAULT_CONSIGNMENT_RATES.surplusCommissionPct
    ),
    surplusMinFeeThb: clampFee(
      raw?.surplusMinFeeThb,
      DEFAULT_CONSIGNMENT_RATES.surplusMinFeeThb
    ),
  };
}

export function calculateConsignmentBreakdown(
  rawAskingPriceThb: number,
  type: ConsignmentType,
  rates: ConsignmentRatesConfig = DEFAULT_CONSIGNMENT_RATES,
  overrideRatePct?: number
): ConsignmentBreakdown {
  const safeRates = sanitizeConsignmentRates(rates);
  const askingPriceThb = Math.max(0, Math.round(Number(rawAskingPriceThb) || 0));
  const defaultRate =
    type === 'MOTORCYCLE' ? safeRates.motoCommissionPct : safeRates.surplusCommissionPct;
  const appliedRatePct =
    overrideRatePct !== undefined && Number.isFinite(overrideRatePct)
      ? Math.round(Math.min(50, Math.max(0, overrideRatePct)) * 10) / 10
      : defaultRate;

  // Straightforward exact % calculation (no confusing minimum-fee jump)
  if (askingPriceThb <= 0) {
    return {
      askingPriceThb: 0,
      appliedRatePct,
      calculatedPctFeeThb: 0,
      minFeeThb: 0,
      minFeeApplied: false,
      commissionFeeThb: 0,
      netPayoutThb: 0,
      formulaText: `฿0 × ${appliedRatePct}% = ฿0`,
    };
  }

  const commissionFeeThb = Math.round((askingPriceThb * appliedRatePct) / 100);
  const netPayoutThb = Math.max(0, askingPriceThb - commissionFeeThb);

  return {
    askingPriceThb,
    appliedRatePct,
    calculatedPctFeeThb: commissionFeeThb,
    minFeeThb: 0,
    minFeeApplied: false,
    commissionFeeThb,
    netPayoutThb,
    formulaText: `฿${(Number(askingPriceThb) || 0).toLocaleString('th-TH')} × ${appliedRatePct}% = ฿${(Number(commissionFeeThb) || 0).toLocaleString('th-TH')}`,
  };
}

export const INITIAL_CONSIGNMENT_SUBMISSIONS: ConsignmentSubmission[] = [
  {
    id: 'csg-demo-01',
    code: 'CSG-2601',
    type: 'MOTORCYCLE',
    title: 'Honda Lead 125 สีขาว (รถบ้านมือเดียว)',
    categoryLabel: 'รถออโตเมติก',
    brand: 'Honda',
    year: 2023,
    mileageKm: 8400,
    engineCc: 125,
    color: 'ขาวมุก',
    motoCategory: 'AUTOMATIC',
    hasGreenBook: true,
    askingPriceThb: 45000,
    commissionRatePct: 5,
    commissionFeeThb: 2250,
    netPayoutThb: 42750,
    locationArea: 'ลาดพร้าว / จตุจักร กรุงเทพฯ',
    description:
      'รถบ้านใช้งานน้อย เข้าศูนย์เช็กระยะครบ ภาษีไม่ขาด เล่มเขียวพร้อมโอน กุญแจรีโมต 2 ดอก ยางหน้า-หลังดอกเต็ม',
    imageUrl: '/src/assets/images/moto_pcx_160_white_1796385843318.jpg',
    sellerName: 'คุณกิตติพงษ์ (ตัวอย่างคำขอฝากขาย)',
    sellerPhone: '086-512-9044',
    sellerLineId: 'kittipong_demo',
    status: 'PENDING_REVIEW',
    createdAt: '2026-12-04',
    updatedAt: '2026-12-04',
  },
];

export function sanitizeConsignmentList(raw: unknown): ConsignmentSubmission[] {
  if (!Array.isArray(raw)) return INITIAL_CONSIGNMENT_SUBMISSIONS;
  return raw
    .filter(
      (item): item is ConsignmentSubmission =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as ConsignmentSubmission).id === 'string' &&
        typeof (item as ConsignmentSubmission).title === 'string'
    )
    .map((item) => {
      const type: ConsignmentType =
        item.type === 'MOTORCYCLE' ? 'MOTORCYCLE' : 'SURPLUS_ITEM';
      const fallbackImg =
        type === 'MOTORCYCLE'
          ? DEFAULT_CONSIGNMENT_MOTO_IMAGE
          : DEFAULT_CONSIGNMENT_SURPLUS_IMAGE;
      return {
        ...item,
        type,
        askingPriceThb: Math.max(0, Math.round(Number(item.askingPriceThb) || 0)),
        commissionRatePct: Math.min(50, Math.max(0, Number(item.commissionRatePct) || 0)),
        commissionFeeThb: Math.max(0, Math.round(Number(item.commissionFeeThb) || 0)),
        netPayoutThb: Math.max(0, Math.round(Number(item.netPayoutThb) || 0)),
        imageUrl:
          item.imageUrl && isSafeMediaUrl(item.imageUrl) ? item.imageUrl : fallbackImg,
        imageDriveUrl:
          item.imageDriveUrl && isSafeConsignmentDriveUrl(item.imageDriveUrl)
            ? item.imageDriveUrl.trim()
            : undefined,
      };
    });
}

export function createConsignmentSubmission(
  existing: ConsignmentSubmission[],
  draft: ConsignmentDraft,
  rates: ConsignmentRatesConfig
): { ok: boolean; value?: ConsignmentSubmission; error?: string } {
  const title = draft.title.trim();
  const locationArea = draft.locationArea.trim();
  const description = draft.description.trim();
  const sellerName = draft.sellerName.trim();
  const sellerPhone = draft.sellerPhone.trim();
  const sellerLineId = draft.sellerLineId?.trim() || undefined;
  const askingPriceThb = Math.round(Number(draft.askingPriceThb) || 0);

  if (title.length < 3) {
    return {
      ok: false,
      error:
        draft.type === 'MOTORCYCLE'
          ? 'กรุณาระบุยี่ห้อและรุ่นรถมอเตอร์ไซค์ (อย่างน้อย 3 ตัวอักษร)'
          : 'กรุณาระบุชื่อสินค้า/อะไหล่ที่ต้องการฝากขาย (อย่างน้อย 3 ตัวอักษร)',
    };
  }
  if (title.length > 140) {
    return { ok: false, error: 'ชื่อรายการยาวเกิน 140 ตัวอักษร' };
  }

  const minAsking = draft.type === 'MOTORCYCLE' ? 5000 : 150;
  if (askingPriceThb < minAsking || askingPriceThb > 5000000) {
    return {
      ok: false,
      error:
        draft.type === 'MOTORCYCLE'
          ? 'กรุณาระบุราคาตั้งขายรถที่เหมาะสม (ตั้งแต่ 5,000 บาทขึ้นไป)'
          : 'กรุณาระบุราคาตั้งขายสินค้าที่เหมาะสม (ตั้งแต่ 150 บาทขึ้นไป)',
    };
  }

  if (locationArea.length < 2) {
    return { ok: false, error: 'กรุณาระบุพื้นที่/จังหวัดสำหรับนัดตรวจสภาพหรือส่งของ' };
  }
  if (description.length < 8) {
    return { ok: false, error: 'กรุณาระบุรายละเอียดสภาพสินค้า/ตำหนิเพิ่มเติมอย่างน้อย 8 ตัวอักษร' };
  }
  if (sellerName.length < 2) {
    return { ok: false, error: 'กรุณากรอกชื่อผู้ฝากขาย' };
  }
  if (normalizePhoneDigitsLocal(sellerPhone).length < 9) {
    return { ok: false, error: 'กรุณากรอกเบอร์โทรศัพท์ที่ติดต่อได้ (9–10 หลัก)' };
  }

  let imageUrl =
    draft.type === 'MOTORCYCLE'
      ? DEFAULT_CONSIGNMENT_MOTO_IMAGE
      : DEFAULT_CONSIGNMENT_SURPLUS_IMAGE;
  if (draft.imageUrl && draft.imageUrl.trim()) {
    if (!isSafeMediaUrl(draft.imageUrl.trim())) {
      return { ok: false, error: 'รูปภาพหรือลิงก์รูปภาพไม่ถูกต้อง (รองรับไฟล์รูปหรือลิงก์ HTTPS)' };
    }
    imageUrl = draft.imageUrl.trim();
  }

  let imageDriveUrl: string | undefined;
  if (draft.imageDriveUrl && draft.imageDriveUrl.trim()) {
    if (!isSafeConsignmentDriveUrl(draft.imageDriveUrl)) {
      return { ok: false, error: 'ลิงก์รูปภาพ Google Drive ต้องขึ้นต้นด้วย https://' };
    }
    imageDriveUrl = draft.imageDriveUrl.trim();
  }

  const overrideRatePct =
    draft.commissionRatePct !== undefined && Number.isFinite(Number(draft.commissionRatePct))
      ? Number(draft.commissionRatePct)
      : undefined;
  const breakdown = calculateConsignmentBreakdown(
    askingPriceThb,
    draft.type,
    rates,
    overrideRatePct
  );
  const today = getTodayIsoDateLocal();
  const seq = String(existing.length + 1).padStart(2, '0');
  const code = `CSG-${new Date().getFullYear().toString().slice(-2)}${String(
    new Date().getMonth() + 1
  ).padStart(2, '0')}-${seq}`;

  const motoCategory: MotorcycleCategory =
    draft.motoCategory === 'CLASSIC_GEAR' ? 'CLASSIC_GEAR' : 'AUTOMATIC';
  const surplusCategory: SurplusCategory =
    draft.surplusCategory === 'MOTO_PARTS' || draft.surplusCategory === 'ELECTRONICS'
      ? draft.surplusCategory
      : 'TOOLS';
  const condition: SurplusCondition =
    draft.condition === 'NEW_OLD_STOCK' || draft.condition === 'BENCH_TESTED'
      ? draft.condition
      : 'USED_GOOD';

  const derivedCategoryLabel =
    draft.type === 'MOTORCYCLE'
      ? motoCategory === 'AUTOMATIC'
        ? 'รถออโตเมติก'
        : 'รถคลาสสิก/เกียร์'
      : CONSIGNMENT_SURPLUS_CAT_LABELS[surplusCategory];
  const categoryLabel = draft.categoryLabel?.trim()
    ? draft.categoryLabel.trim().slice(0, 80)
    : derivedCategoryLabel;
  const ownerNote = draft.ownerNote?.trim() ? draft.ownerNote.trim().slice(0, 500) : undefined;

  const submission: ConsignmentSubmission = {
    id: `csg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    code,
    type: draft.type,
    title,
    categoryLabel,
    brand:
      draft.type === 'MOTORCYCLE'
        ? draft.brand?.trim() || title.split(/\s+/)[0] || 'Honda'
        : undefined,
    year:
      draft.type === 'MOTORCYCLE'
        ? Math.min(2030, Math.max(1980, Math.round(Number(draft.year) || new Date().getFullYear())))
        : undefined,
    mileageKm:
      draft.type === 'MOTORCYCLE'
        ? Math.max(0, Math.round(Number(draft.mileageKm) || 0))
        : undefined,
    engineCc:
      draft.type === 'MOTORCYCLE'
        ? Math.min(2500, Math.max(50, Math.round(Number(draft.engineCc) || 125)))
        : undefined,
    color: draft.type === 'MOTORCYCLE' ? draft.color?.trim() || 'ตามรูป' : undefined,
    motoCategory: draft.type === 'MOTORCYCLE' ? motoCategory : undefined,
    hasGreenBook: draft.type === 'MOTORCYCLE' ? draft.hasGreenBook !== false : undefined,
    surplusCategory: draft.type === 'SURPLUS_ITEM' ? surplusCategory : undefined,
    condition: draft.type === 'SURPLUS_ITEM' ? condition : undefined,
    shippingFeeThb: draft.type === 'SURPLUS_ITEM' ? 60 : undefined,
    askingPriceThb: breakdown.askingPriceThb,
    commissionRatePct: breakdown.appliedRatePct,
    commissionFeeThb: breakdown.commissionFeeThb,
    netPayoutThb: breakdown.netPayoutThb,
    locationArea: locationArea.slice(0, 120),
    description: description.slice(0, 1000),
    imageUrl,
    imageDriveUrl,
    sellerName: sellerName.slice(0, 100),
    sellerPhone: sellerPhone.slice(0, 30),
    sellerLineId: sellerLineId ? sellerLineId.slice(0, 80) : undefined,
    ownerNote,
    status: 'PENDING_REVIEW',
    createdAt: today,
    updatedAt: today,
  };

  return { ok: true, value: submission };
}

/**
 * Transitions a published consignment from APPROVED_LISTED to SOLD_PENDING_PAYOUT
 * automatically when its corresponding storefront motorcycle or surplus product is sold.
 */
export function syncConsignmentSoldByPublishedId(
  consignments: ConsignmentSubmission[],
  publishedItemId?: string,
  soldDate?: string
): ConsignmentSubmission[] {
  if (!publishedItemId) return consignments;
  const today = soldDate || getTodayIsoDateLocal();
  let changed = false;
  const next = consignments.map((c) => {
    if (c.publishedItemId === publishedItemId && c.status === 'APPROVED_LISTED') {
      changed = true;
      return {
        ...c,
        status: 'SOLD_PENDING_PAYOUT' as const,
        soldAt: c.soldAt || today,
        updatedAt: today,
      };
    }
    return c;
  });
  return changed ? next : consignments;
}

/**
 * Converts an approved motorcycle consignment into a public Showroom item.
 * SECURITY / BUSINESS RULE: Seller personal phone & LINE ID are NEVER copied to public listing.
 */
export function buildMotorcycleFromConsignment(
  item: ConsignmentSubmission,
  finalAskingPriceThb?: number
): MotorcycleItem {
  const cashPriceThb = Math.max(
    5000,
    Math.round(finalAskingPriceThb ?? item.askingPriceThb)
  );
  const minDownPaymentThb = Math.max(2000, Math.round((cashPriceThb * 0.15) / 500) * 500);
  const today = getTodayIsoDateLocal();
  return {
    id: `moto-csg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    model: item.title,
    brand: item.brand || item.title.split(/\s+/)[0] || 'Honda',
    year: item.year || new Date().getFullYear(),
    category: item.motoCategory || 'AUTOMATIC',
    status: 'AVAILABLE',
    mileageKm: item.mileageKm ?? 0,
    cashPriceThb,
    minDownPaymentThb,
    monthlyInterestRatePct: 1.5,
    color: item.color || 'ตามภาพจริง',
    engineCc: item.engineCc || 125,
    mainImageUrl: item.imageUrl || DEFAULT_CONSIGNMENT_MOTO_IMAGE,
    galleryUrls: [item.imageUrl || DEFAULT_CONSIGNMENT_MOTO_IMAGE],
    inspectionSummary: `รถฝากขายผ่านช่าง (ตรวจเช็กสภาพจริงแล้ว · ${
      item.hasGreenBook !== false ? 'เล่มทะเบียนพร้อมโอน' : 'สอบถามเอกสารกับช่าง'
    })`,
    inspectionChecklist: [
      { label: 'ตรวจเช็กเครื่องยนต์และเสียงเดินเบาโดยช่าง', passed: true },
      { label: 'ตรวจเช็กระบบไฟส่องสว่าง ชาร์จไฟ และแบตเตอรี่', passed: true },
      { label: 'ตรวจเช็กเบรก ยาง และช่วงล่างเบื้องต้น', passed: true },
      {
        label:
          item.hasGreenBook !== false
            ? 'ตรวจสอบเล่มทะเบียนเขียว & เอกสารโอนตรงรุ่น'
            : 'รอตรวจสอบเอกสารประกอบการโอนกับเจ้าของ',
        passed: item.hasGreenBook !== false,
      },
    ],
    notes: `${item.description}\nพื้นที่นัดดูรถ: ${item.locationArea}`,
    isConsignment: true,
    updatedAt: today,
  };
}

/**
 * Converts an approved surplus consignment into a public Store item.
 * SECURITY / BUSINESS RULE: Seller personal phone & LINE ID are NEVER copied to public listing.
 */
export function buildSurplusProductFromConsignment(
  item: ConsignmentSubmission,
  finalAskingPriceThb?: number
): SurplusProduct {
  const priceThb = Math.max(100, Math.round(finalAskingPriceThb ?? item.askingPriceThb));
  const condition = item.condition || 'USED_GOOD';
  const today = getTodayIsoDateLocal();
  return {
    id: `prod-csg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    title: item.title,
    category: item.surplusCategory || 'TOOLS',
    condition,
    conditionLabel: `${CONSIGNMENT_SURPLUS_COND_LABELS[condition]} · ฝากขายผ่านช่าง`,
    priceThb,
    shippingFeeThb: item.shippingFeeThb ?? 60,
    quantity: 1,
    status: 'AVAILABLE',
    imageUrl: item.imageUrl || DEFAULT_CONSIGNMENT_SURPLUS_IMAGE,
    description: `${item.description} (ฝากขายผ่านช่าง ตรวจเช็กสภาพก่อนส่งมอบ ประกันใจ 7 วัน)`,
    secretSerialMark: `CSG-REF:${item.code}`,
    isConsignment: true,
    updatedAt: today,
  };
}

export async function submitConsignmentRemote(
  apiUrl: string,
  submission: ConsignmentSubmission
): Promise<{ ok: boolean; code?: string; imageDriveUrl?: string; error?: string }> {
  const valid = validateMotoApiUrl(apiUrl);
  if (!valid.ok || !valid.value) return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL' };
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), DEFAULT_HTTP_TIMEOUT_MS);
  try {
    const res = await fetchWithTimeout(valid.value, {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      body: JSON.stringify({
        action: 'submitConsignment',
        id: submission.id,
        code: submission.code,
        type: submission.type,
        title: submission.title,
        categoryLabel: submission.categoryLabel,
        askingPriceThb: submission.askingPriceThb,
        commissionRatePct: submission.commissionRatePct,
        commissionFeeThb: submission.commissionFeeThb,
        netPayoutThb: submission.netPayoutThb,
        locationArea: submission.locationArea,
        description: submission.description,
        imageDataUrl: submission.imageUrl.startsWith('data:image/') ? submission.imageUrl : '',
        imageUrl: submission.imageUrl.startsWith('data:image/') ? '' : submission.imageUrl,
        sellerName: submission.sellerName,
        sellerPhone: submission.sellerPhone,
        sellerLineId: submission.sellerLineId || '',
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, error: 'ส่งคำขอฝากขายไม่สำเร็จ' };
    const json = (await res.json()) as {
      ok?: boolean;
      code?: string;
      imageDriveUrl?: string;
      error?: string;
    };
    if (!json?.ok) return { ok: false, error: json?.error || 'ส่งคำขอฝากขายไม่สำเร็จ' };
    return { ok: true, code: json.code, imageDriveUrl: json.imageDriveUrl };
  } catch {
    return { ok: false, error: 'เชื่อมต่อระบบหลังบ้านไม่สำเร็จ' };
  } finally {
    window.clearTimeout(timer);
  }
}

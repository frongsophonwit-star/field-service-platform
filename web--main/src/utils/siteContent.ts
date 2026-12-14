import {
  containsCorruptedEncoding,
  safeJsonParse,
  safeStorageGetString,
  safeStorageSet,
} from './safeStorage';

export interface SiteContent {
  shopName: string;
  heroTitle: string;
  heroSubtitle: string;
  storeCta: string;
  repairCta: string;
  trustItems: [string, string, string];
  announcementEnabled: boolean;
  announcementText: string;
  showCategories: {
    store: boolean;
    repair: boolean;
    showroom: boolean;
    software: boolean;
    profile: boolean;
  };
  repairShopAddress: string;
  repairSteps: [string, string, string, string];
  repairPrices: Array<{ label: string; price: string }>;
  profile: {
    ownerName: string;
    phone: string;
    line: string;
    resumeUrl: string;
    promptPay: string;
  };
  domains: {
    web: string;
    obd2: string;
    fieldDiag: string;
    staff: string;
  };
  products: unknown[];
  motorcycles: unknown[];
  services: unknown[];
  affiliateItems: AffiliateShowcaseItem[];
  vehicleAffiliatePartners: VehicleAffiliatePartner[];
  vehicleStorefrontUrl: string;
}

export type AffiliatePlatform = 'SHOPEE' | 'LAZADA';
export type AffiliateStatus = 'PENDING_LINK' | 'ACTIVE';

export interface AffiliateShowcaseItem {
  id: string;
  title: string;
  shopName: string;
  platform: AffiliatePlatform;
  category: string;
  specNote: string;
  priceHint: string;
  imageUrl: string;
  affiliateUrl: string;
  status: AffiliateStatus;
  isVisible: boolean;
}

export type VehicleAffiliateCategory =
  | 'มอเตอร์ไซค์'
  | 'รถยนต์'
  | 'รถกระบะ/ตู้';

export interface VehicleAffiliatePartner {
  id: string;
  title: string;
  yearCondition: string;
  platform: string;
  category: VehicleAffiliateCategory;
  priceRange: string;
  specNote: string;
  affiliateUrl: string;
  imageUrl: string;
  isActive: boolean;
}

const LEGACY_SERVICE_IDS = new Set(['svc-pos-billing', 'svc-setup-ma']);

export const DEFAULT_REPAIR_SHOP_ADDRESS =
  'โสภณวิชญ์ สุขสวัสดิ์ — 149 Galaxy Place ถนนนนทรี แขวงช่องนนทรี เขตยานนาวา กทม. 10120 โทร. 080-384-8064';

function replaceLegacyDemoDomains(raw: string): string {
  return raw
    .replace(
      /https?:\/\/motodiag-ecu[.]pages[.]dev/gi,
      'https://obd2-staging.pages.dev'
    )
    .replace(
      /https?:\/\/galaxy-staff[.]pages[.]dev/gi,
      'https://field-service-staging-production.up.railway.app'
    )
    .replace(
      /https?:\/\/(?:web-main-hub|web-staging-del)[.]pages[.]dev/gi,
      'https://web-staging-del-7ke.pages.dev'
    );
}

function sanitizeLegacyContent(value: unknown): unknown {
  if (typeof value === 'string') return replaceLegacyDemoDomains(value);
  if (Array.isArray(value)) {
    return value
      .filter((item) => {
        if (!item || typeof item !== 'object') return true;
        const id = (item as { id?: unknown }).id;
        return typeof id !== 'string' || !LEGACY_SERVICE_IDS.has(id);
      })
      .map(sanitizeLegacyContent);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        sanitizeLegacyContent(item),
      ])
    );
  }
  return value;
}

export const SITE_CONTENT_STORAGE_KEY = 'field_service_site_content_v1';

export const DEFAULT_AFFILIATE_ITEMS: AffiliateShowcaseItem[] = [
  {
    id: 'affiliate-true-rms-multimeter',
    title: 'มัลติมิเตอร์ดิจิทัล True-RMS',
    shopName: 'ร้านเครื่องมือช่าง Official',
    platform: 'SHOPEE',
    category: 'เครื่องมือวัด & หัวแร้ง',
    specNote: 'True-RMS, วัดกระแส AC/DC และตรวจสอบความต่อเนื่องได้แม่นยำ เหมาะกับงานซ่อมบอร์ด',
    priceHint: '฿290 – ฿450',
    imageUrl: '',
    affiliateUrl: '',
    status: 'PENDING_LINK',
    isVisible: true,
  },
  {
    id: 'affiliate-digital-soldering-60w',
    title: 'หัวแร้งดิจิทัลปรับอุณหภูมิ 60W',
    shopName: 'ศูนย์อะไหล่อิเล็กทรอนิกส์',
    platform: 'LAZADA',
    category: 'เครื่องมือวัด & หัวแร้ง',
    specNote: 'ปรับอุณหภูมิ 200–480°C พร้อมจอแสดงผล ควบคุมความร้อนสม่ำเสมอสำหรับงานบัดกรี',
    priceHint: '฿390 – ฿690',
    imageUrl: '',
    affiliateUrl: '',
    status: 'PENDING_LINK',
    isVisible: true,
  },
  {
    id: 'affiliate-obd2-elm327-v15',
    title: 'หัวสแกน OBD2 ELM327 V1.5 ชิป PIC18F25K80',
    shopName: 'ร้านเครื่องมือวินิจฉัยรถ',
    platform: 'SHOPEE',
    category: 'อุปกรณ์สแกน OBD2',
    specNote: 'ชิป PIC18F25K80 รองรับ CAN และอ่านโค้ดรถยุคใหม่ เหมาะกับงานวินิจฉัยเบื้องต้น',
    priceHint: '฿220 – ฿380',
    imageUrl: '',
    affiliateUrl: '',
    status: 'PENDING_LINK',
    isVisible: true,
  },
  {
    id: 'affiliate-capacitor-kit-105c',
    title: 'ชุดคาปาซิเตอร์เกรด 105°C',
    shopName: 'ร้านอะไหล่บอร์ดอิเล็กทรอนิกส์',
    platform: 'LAZADA',
    category: 'อะไหล่อิเล็กทรอนิกส์',
    specNote: 'คาปาซิเตอร์เกรด 105°C ครอบคลุมค่าที่ใช้บ่อยสำหรับบอร์ดแอร์และเพาเวอร์ซัพพลาย',
    priceHint: '฿120 – ฿260',
    imageUrl: '',
    affiliateUrl: '',
    status: 'PENDING_LINK',
    isVisible: true,
  },
];

export const DEFAULT_SITE_CONTENT: SiteContent = {
  shopName: 'โสภณวิชญ์ เซอร์วิส · ช่างเจ้าของลงมือซ่อมเอง',
  heroTitle: 'ซ่อมแผงวงจรอินเวอร์เตอร์ สแกน OBD2 และเครื่องใช้ไฟฟ้า — ช่างเจ้าของลงมือซ่อมเองทุกเคส',
  heroSubtitle:
    'คุยตรงกับคนซ่อมจริง ไม่ผ่านนายหน้า · (1) ซ่อมแผงวงจร/บอร์ดอินเวอร์เตอร์ส่งพัสดุทั่วประเทศ (ตรวจเช็กฟรี) · (2) สแกนไฟโชว์รถ OBD2 + ออกใบรายงาน PDF โซนพระราม 3–ยานนาวา–สาทร · (3) ซ่อมเครื่องใช้ไฟฟ้าทั่วไป',
  storeCta: 'ดูคลังอะไหล่พร้อมส่ง',
  repairCta: 'แจ้งซ่อมบอร์ดส่งพัสดุ (ตรวจเช็กฟรี)',
  trustItems: [
    'ช่างเจ้าของลงมือตรวจเช็กและซ่อมเองทุกเคส คุยตรงกับคนซ่อมจริง',
    'ตรวจเช็กฟรี ส่งคลิปเทสต์โหลดจริงก่อนโอนเงิน',
    'เช็กสถานะด้วยเบอร์โทร 10 หลัก 24 ชม.',
  ],
  announcementEnabled: false,
  announcementText: '',
  showCategories: {
    store: true,
    repair: true,
    showroom: true,
    software: true,
    profile: true,
  },
  repairShopAddress: DEFAULT_REPAIR_SHOP_ADDRESS,
  repairSteps: [
    'ลงทะเบียนอาการเสียรับรหัส REP-XXXX',
    'แพ็กส่งพัสดุมาที่ร้าน (ตรวจเช็กฟรี)',
    'ช่างเจ้าของซ่อมเองและส่งคลิปเทสต์ให้ดูก่อนโอน',
    'สแกนจ่าย QR PromptPay และรอรับของกลับ',
  ],
  repairPrices: [
    { label: 'ซ่อมแผงวงจร/บอร์ดอินเวอร์เตอร์ (แอร์/เครื่องซักผ้า/ตู้เย็น) ส่งพัสดุทั่วประเทศ', price: 'ตรวจเช็กฟรี · เริ่มต้น ฿450–฿1,500' },
    { label: 'สแกนไฟโชว์รถ OBD2 + ออกใบรายงาน PDF (โซนพระราม 3–ยานนาวา–สาทร)', price: 'เริ่มต้น ฿350–฿600' },
    { label: 'ซ่อมเครื่องใช้ไฟฟ้าทั่วไป / เพาเวอร์ซัพพลาย / บอร์ดควบคุม', price: 'ตรวจเช็กฟรี · แจ้งราคาก่อนซ่อม' },
  ],
  profile: {
    ownerName: 'โสภณวิชญ์ สุขสวัสดิ์',
    phone: '080-384-8064',
    line: '0803848064',
    resumeUrl: '',
    promptPay: '0803848064',
  },
  domains: {
    web: 'https://web-staging-del-7ke.pages.dev',
    obd2: 'https://obd2-staging.pages.dev',
    fieldDiag: 'https://field-diag-staging.pages.dev',
    staff: 'https://field-service-staging-production.up.railway.app',
  },
  products: [],
  motorcycles: [],
  services: [],
  affiliateItems: DEFAULT_AFFILIATE_ITEMS,
  vehicleAffiliatePartners: [],
  vehicleStorefrontUrl: '',
};

function normalizeAffiliateItem(
  raw: unknown,
  fallback?: AffiliateShowcaseItem
): AffiliateShowcaseItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<AffiliateShowcaseItem>;
  const id = typeof value.id === 'string' ? value.id.trim() : '';
  if (!id) return null;
  const platform =
    value.platform === 'SHOPEE' || value.platform === 'LAZADA'
      ? value.platform
      : fallback?.platform || 'SHOPEE';
  const rawAffiliateUrl =
    typeof value.affiliateUrl === 'string'
      ? value.affiliateUrl.trim()
      : fallback?.affiliateUrl || '';
  let affiliateUrl = '';
  if (rawAffiliateUrl) {
    try {
      const parsedUrl = new URL(rawAffiliateUrl);
      if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
        affiliateUrl = parsedUrl.toString();
      }
    } catch {
      affiliateUrl = '';
    }
  }
  return {
    id,
    title:
      typeof value.title === 'string' ? value.title : fallback?.title || '',
    shopName:
      typeof value.shopName === 'string'
        ? value.shopName
        : fallback?.shopName || '',
    platform,
    category:
      typeof value.category === 'string'
        ? value.category
        : fallback?.category || '',
    specNote:
      typeof value.specNote === 'string'
        ? value.specNote
        : fallback?.specNote || '',
    priceHint:
      typeof value.priceHint === 'string'
        ? value.priceHint
        : fallback?.priceHint || '',
    imageUrl:
      typeof value.imageUrl === 'string'
        ? value.imageUrl
        : fallback?.imageUrl || '',
    affiliateUrl,
    status: affiliateUrl ? 'ACTIVE' : 'PENDING_LINK',
    isVisible:
      typeof value.isVisible === 'boolean'
        ? value.isVisible
        : fallback?.isVisible ?? true,
  };
}

function mergeAffiliateItems(raw: unknown): AffiliateShowcaseItem[] {
  if (!Array.isArray(raw)) {
    return structuredClone(DEFAULT_AFFILIATE_ITEMS);
  }
  const merged = new Map<string, AffiliateShowcaseItem>();
  raw.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const id = (item as { id?: unknown }).id;
    if (typeof id !== 'string') return;
    const fallback = DEFAULT_AFFILIATE_ITEMS.find((entry) => entry.id === id);
    const normalized = normalizeAffiliateItem(item, fallback);
    if (normalized) merged.set(normalized.id, normalized);
  });
  return Array.from(merged.values());
}

export function parseSiteContent(raw: string | null): SiteContent {
  if (!raw || containsCorruptedEncoding(raw)) {
    return structuredClone(DEFAULT_SITE_CONTENT);
  }
  const rawObj = safeJsonParse<unknown>(raw, null);
  if (!rawObj || typeof rawObj !== 'object') return structuredClone(DEFAULT_SITE_CONTENT);
  try {
    const parsed = sanitizeLegacyContent(rawObj) as Partial<SiteContent>;
    const savedAddress =
      typeof parsed.repairShopAddress === 'string' ? parsed.repairShopAddress.trim() : '';
    const resolvedRepairAddress =
      !savedAddress || savedAddress.includes('02-000-TECH')
        ? DEFAULT_REPAIR_SHOP_ADDRESS
        : savedAddress;
    const mergedProfile = { ...DEFAULT_SITE_CONTENT.profile, ...(parsed.profile || {}) };
    if (!mergedProfile.phone || mergedProfile.phone.includes('02-000-TECH')) {
      mergedProfile.phone = DEFAULT_SITE_CONTENT.profile.phone;
    }
    return {
      ...structuredClone(DEFAULT_SITE_CONTENT),
      ...parsed,
      repairShopAddress: resolvedRepairAddress,
      trustItems: parsed.trustItems?.length === 3
        ? parsed.trustItems
        : DEFAULT_SITE_CONTENT.trustItems,
      repairSteps: parsed.repairSteps?.length === 4
        ? parsed.repairSteps
        : DEFAULT_SITE_CONTENT.repairSteps,
      showCategories: {
        ...DEFAULT_SITE_CONTENT.showCategories,
        ...(parsed.showCategories || {}),
      },
      profile: mergedProfile,
      domains: { ...DEFAULT_SITE_CONTENT.domains, ...(parsed.domains || {}) },
      repairPrices: Array.isArray(parsed.repairPrices)
        ? parsed.repairPrices
        : DEFAULT_SITE_CONTENT.repairPrices,
      products: Array.isArray(parsed.products) ? parsed.products : [],
      motorcycles: Array.isArray(parsed.motorcycles) ? parsed.motorcycles : [],
      services: Array.isArray(parsed.services) ? parsed.services : [],
      affiliateItems: mergeAffiliateItems(parsed.affiliateItems),
      vehicleAffiliatePartners: Array.isArray(parsed.vehicleAffiliatePartners)
        ? parsed.vehicleAffiliatePartners
        : [],
      vehicleStorefrontUrl:
        typeof parsed.vehicleStorefrontUrl === 'string'
          ? parsed.vehicleStorefrontUrl
          : '',
    };
  } catch {
    return structuredClone(DEFAULT_SITE_CONTENT);
  }
}

export function loadSiteContent(): SiteContent {
  const raw = safeStorageGetString(SITE_CONTENT_STORAGE_KEY, '');
  const content = parseSiteContent(raw || null);
  saveSiteContent(content);
  return content;
}

export function saveSiteContent(content: SiteContent): void {
  safeStorageSet(SITE_CONTENT_STORAGE_KEY, content);
}


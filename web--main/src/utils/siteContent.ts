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
  | 'เธกเธญเน€เธ•เธญเธฃเนเนเธเธเน'
  | 'เธฃเธ–เธขเธเธ•เน'
  | 'เธฃเธ–เธเธฃเธฐเธเธฐ/เธ•เธนเน'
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
  'เนเธชเธ เธ“เธงเธดเธเธเน เธชเธธเธเธชเธงเธฑเธชเธ”เธดเน (149. Galaxy place เธ–เธเธเธเธเธ—เธฃเธต เน€เธเธ•เธขเธฒเธเธเธฒเธงเธฒ เนเธเธงเธเธเนเธญเธเธเธเธ—เธฃเธต 10120 เธเธ—เธก. )\nเนเธ—เธฃ. 02-000-TECH (ฝ่ายปฏิบัติการกลาง) ยท เธเธฃเธธเธ“เธฒเน€เธเธตเธขเธเธฃเธซเธฑเธชเนเธเธเนเธญเธก (REP-XXXX) เนเธฅเธฐเน€เธเธญเธฃเนเนเธ—เธฃเนเธเธเนเธงเนเนเธเธเธฅเนเธญเธเธเธฑเธชเธ”เธธ';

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
    title: 'เธกเธฑเธฅเธ•เธดเธกเธดเน€เธ•เธญเธฃเนเธ”เธดเธเธดเธ—เธฑเธฅ True-RMS',
    shopName: 'เธฃเนเธฒเธเน€เธเธฃเธทเนเธญเธเธกเธทเธญเธเนเธฒเธ Official',
    platform: 'SHOPEE',
    category: 'เน€เธเธฃเธทเนเธญเธเธกเธทเธญเธงเธฑเธ” & เธซเธฑเธงเนเธฃเนเธ',
    specNote: 'True-RMS, เธงเธฑเธ”เธเธฃเธฐเนเธช AC/DC เนเธฅเธฐเธ•เธฃเธงเธเธชเธญเธเธเธงเธฒเธกเธ•เนเธญเน€เธเธทเนเธญเธเนเธ”เนเนเธกเนเธเธขเธณ เน€เธซเธกเธฒเธฐเธเธฑเธเธเธฒเธเธเนเธญเธกเธเธญเธฃเนเธ”',
    priceHint: 'เธฟ290 โ€“ เธฟ450',
    imageUrl: '',
    affiliateUrl: '',
    status: 'PENDING_LINK',
    isVisible: true,
  },
  {
    id: 'affiliate-digital-soldering-60w',
    title: 'เธซเธฑเธงเนเธฃเนเธเธ”เธดเธเธดเธ—เธฑเธฅเธเธฃเธฑเธเธญเธธเธ“เธซเธ เธนเธกเธด 60W',
    shopName: 'เธจเธนเธเธขเนเธญเธฐเนเธซเธฅเนเธญเธดเน€เธฅเนเธเธ—เธฃเธญเธเธดเธเธชเน',
    platform: 'LAZADA',
    category: 'เน€เธเธฃเธทเนเธญเธเธกเธทเธญเธงเธฑเธ” & เธซเธฑเธงเนเธฃเนเธ',
    specNote: 'เธเธฃเธฑเธเธญเธธเธ“เธซเธ เธนเธกเธด 200โ€“480ยฐC เธเธฃเนเธญเธกเธเธญเนเธชเธ”เธเธเธฅ เธเธงเธเธเธธเธกเธเธงเธฒเธกเธฃเนเธญเธเธชเธกเนเธณเน€เธชเธกเธญเธชเธณเธซเธฃเธฑเธเธเธฒเธเธเธฑเธ”เธเธฃเธต',
    priceHint: 'เธฟ390 โ€“ เธฟ690',
    imageUrl: '',
    affiliateUrl: '',
    status: 'PENDING_LINK',
    isVisible: true,
  },
  {
    id: 'affiliate-obd2-elm327-v15',
    title: 'เธซเธฑเธงเธชเนเธเธ OBD2 ELM327 V1.5 เธเธดเธ PIC18F25K80',
    shopName: 'เธฃเนเธฒเธเน€เธเธฃเธทเนเธญเธเธกเธทเธญเธงเธดเธเธดเธเธเธฑเธขเธฃเธ–',
    platform: 'SHOPEE',
    category: 'เธญเธธเธเธเธฃเธ“เนเธชเนเธเธ OBD2',
    specNote: 'เธเธดเธ PIC18F25K80 เธฃเธญเธเธฃเธฑเธ CAN เนเธฅเธฐเธญเนเธฒเธเนเธเนเธ”เธฃเธ–เธขเธธเธเนเธซเธกเน เน€เธซเธกเธฒเธฐเธเธฑเธเธเธฒเธเธงเธดเธเธดเธเธเธฑเธขเน€เธเธทเนเธญเธเธ•เนเธ',
    priceHint: 'เธฟ220 โ€“ เธฟ380',
    imageUrl: '',
    affiliateUrl: '',
    status: 'PENDING_LINK',
    isVisible: true,
  },
  {
    id: 'affiliate-capacitor-kit-105c',
    title: 'เธเธธเธ”เธเธฒเธเธฒเธเธดเน€เธ•เธญเธฃเนเน€เธเธฃเธ” 105ยฐC',
    shopName: 'เธฃเนเธฒเธเธญเธฐเนเธซเธฅเนเธเธญเธฃเนเธ”เธญเธดเน€เธฅเนเธเธ—เธฃเธญเธเธดเธเธชเน',
    platform: 'LAZADA',
    category: 'เธญเธฐเนเธซเธฅเนเธญเธดเน€เธฅเนเธเธ—เธฃเธญเธเธดเธเธชเน',
    specNote: 'เธเธฒเธเธฒเธเธดเน€เธ•เธญเธฃเนเน€เธเธฃเธ” 105ยฐC เธเธฃเธญเธเธเธฅเธธเธกเธเนเธฒเธ—เธตเนเนเธเนเธเนเธญเธขเธชเธณเธซเธฃเธฑเธเธเธญเธฃเนเธ”เนเธญเธฃเนเนเธฅเธฐเน€เธเธฒเน€เธงเธญเธฃเนเธเธฑเธเธเธฅเธฒเธข',
    priceHint: 'เธฟ120 โ€“ เธฟ260',
    imageUrl: '',
    affiliateUrl: '',
    status: 'PENDING_LINK',
    isVisible: true,
  },
];

export const DEFAULT_SITE_CONTENT: SiteContent = {
  shopName: 'Field Service Platform',
  heroTitle: 'เธเธฅเธฑเธเธญเธฐเนเธซเธฅเนเธเธฑเธ”เธชเธ เธฒเธเธเธฃเนเธญเธกเธชเนเธ & เธจเธนเธเธขเนเธฃเธฑเธเธเนเธญเธกเธเธญเธฃเนเธ”เธญเธดเน€เธฅเนเธเธ—เธฃเธญเธเธดเธเธชเน',
  heroSubtitle:
    'เน€เธฅเธทเธญเธเธเธทเนเธญเธญเธฐเนเธซเธฅเนเนเธฅเธฐเน€เธเธฃเธทเนเธญเธเธกเธทเธญเธเนเธฒเธเธ—เธตเนเธ—เธ”เธชเธญเธเธเธฃเธดเธเธเธเนเธ•เนเธฐเธเนเธฒเธ เธซเธฃเธทเธญเธชเนเธเธเธญเธฃเนเธ”เนเธญเธฃเน เน€เธเธฃเธทเนเธญเธเนเธเนเนเธเธเนเธฒ เนเธฅเธฐเธเธญเธฃเนเธ”เธเธงเธเธเธธเธกเนเธซเนเธเนเธฒเธเธ•เธฃเธงเธเธเนเธญเธกเธฃเธฐเธ”เธฑเธเธงเธเธเธฃเธ—เธฒเธเธเธฑเธชเธ”เธธ',
  storeCta: 'เน€เธฅเธทเธญเธเธเธทเนเธญเธญเธฐเนเธซเธฅเนเธเธฃเนเธญเธกเธชเนเธ',
  repairCta: 'เธชเนเธเธเนเธญเธกเธเธญเธฃเนเธ”เธ—เธฒเธเธเธฑเธชเธ”เธธ',
  trustItems: [
    'เน€เธ—เธชเธ•เนเธเธฃเธดเธเธเธเนเธ•เนเธฐเธเนเธฒเธ',
    'เธฃเธฑเธเธเธฃเธฐเธเธฑเธเนเธ 7 เธงเธฑเธ',
    'เน€เธเนเธเธชเธ–เธฒเธเธฐเธ”เนเธงเธขเน€เธเธญเธฃเนเนเธ—เธฃ 24 เธเธก.',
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
    'เธฅเธเธ—เธฐเน€เธเธตเธขเธเธญเธฒเธเธฒเธฃเน€เธชเธตเธขเธฃเธฑเธเธฃเธซเธฑเธช REP-XXXX',
    'เนเธเนเธเธชเนเธเธเธฑเธชเธ”เธธเธกเธฒเธ—เธตเนเธฃเนเธฒเธ',
    'เธเนเธฒเธเธเนเธญเธกเนเธฅเธฐเธชเนเธเธเธฅเธดเธเน€เธ—เธชเธ•เนเนเธซเนเธ”เธนเธเนเธญเธเนเธญเธ',
    'เธชเนเธเธเธเนเธฒเธข QR PromptPay เนเธฅเธฐเธฃเธญเธฃเธฑเธเธเธญเธเธเธฅเธฑเธ',
  ],
  repairPrices: [
    { label: 'เธเธญเธฃเนเธ”เนเธญเธฃเน/เน€เธเธฃเธทเนเธญเธเธเธฑเธเธเนเธฒ/เธ•เธนเนเน€เธขเนเธเธญเธดเธเน€เธงเธญเธฃเนเน€เธ•เธญเธฃเน', price: 'เธฟ450โ€“เธฟ1,500' },
    { label: 'เน€เธเธฃเธทเนเธญเธเธกเธทเธญเธเนเธฒเธ/เน€เธเธฒเน€เธงเธญเธฃเนเธเธฑเธเธเธฅเธฒเธข/เธเธญเธฃเนเธ”เธเธงเธเธเธธเธก', price: 'เธฟ350โ€“เธฟ950' },
    { label: 'เธเธญเธฃเนเธ”เธญเธดเน€เธฅเนเธเธ—เธฃเธญเธเธดเธเธชเนเธ—เธฑเนเธงเนเธ', price: 'เนเธเนเธเธฃเธฒเธเธฒเธเนเธญเธเธเนเธญเธก' },
  ],
  profile: {
    ownerName: 'เนเธชเธ เธ“เธงเธดเธเธเน เธชเธธเธเธชเธงเธฑเธชเธ”เธดเน',
    phone: '02-000-TECH (ฝ่ายปฏิบัติการกลาง)',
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
  const affiliateUrl =
    typeof value.affiliateUrl === 'string'
      ? value.affiliateUrl.trim()
      : fallback?.affiliateUrl || '';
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
  const parsedItems = Array.isArray(raw) ? raw : [];
  const merged = new Map<string, AffiliateShowcaseItem>();
  parsedItems.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const id = (item as { id?: unknown }).id;
    if (typeof id !== 'string') return;
    const fallback = DEFAULT_AFFILIATE_ITEMS.find((entry) => entry.id === id);
    const normalized = normalizeAffiliateItem(item, fallback);
    if (normalized) merged.set(normalized.id, normalized);
  });
  DEFAULT_AFFILIATE_ITEMS.forEach((item) => {
    if (!merged.has(item.id)) merged.set(item.id, structuredClone(item));
  });
  return Array.from(merged.values());
}

export function parseSiteContent(raw: string | null): SiteContent {
  if (!raw) return structuredClone(DEFAULT_SITE_CONTENT);
  try {
    const parsed = sanitizeLegacyContent(JSON.parse(raw)) as Partial<SiteContent>;
    return {
      ...structuredClone(DEFAULT_SITE_CONTENT),
      ...parsed,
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
      profile: { ...DEFAULT_SITE_CONTENT.profile, ...(parsed.profile || {}) },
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
  const content = parseSiteContent(
    window.localStorage.getItem(SITE_CONTENT_STORAGE_KEY)
  );
  saveSiteContent(content);
  return content;
}

export function saveSiteContent(content: SiteContent): void {
  window.localStorage.setItem(SITE_CONTENT_STORAGE_KEY, JSON.stringify(content));
}


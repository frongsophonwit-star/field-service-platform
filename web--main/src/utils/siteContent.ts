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
}

const LEGACY_SERVICE_IDS = new Set(['svc-pos-billing', 'svc-setup-ma']);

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

export const DEFAULT_SITE_CONTENT: SiteContent = {
  shopName: 'Field Service Platform',
  heroTitle: 'คลังอะไหล่คัดสภาพพร้อมส่ง & ศูนย์รับซ่อมบอร์ดอิเล็กทรอนิกส์',
  heroSubtitle:
    'เลือกซื้ออะไหล่และเครื่องมือช่างที่ทดสอบจริงบนโต๊ะช่าง หรือส่งบอร์ดแอร์ เครื่องใช้ไฟฟ้า และบอร์ดควบคุมให้ช่างตรวจซ่อมระดับวงจรทางพัสดุ',
  storeCta: 'เลือกซื้ออะไหล่พร้อมส่ง',
  repairCta: 'ส่งซ่อมบอร์ดทางพัสดุ',
  trustItems: [
    'เทสต์จริงบนโต๊ะช่าง',
    'รับประกันใจ 7 วัน',
    'เช็กสถานะด้วยเบอร์โทร 24 ชม.',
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
  repairShopAddress:
    'โสภณวิชญ์ สุขสวัสดิ์ (แผนกรับซ่อมบอร์ดอิเล็กทรอนิกส์)\nโทร. 080-384-8064 · กรุณาเขียนรหัสใบซ่อม (REP-XXXX) และเบอร์โทรแนบไว้ในกล่องพัสดุ',
  repairSteps: [
    'ลงทะเบียนอาการเสียรับรหัส REP-XXXX',
    'แพ็กส่งพัสดุมาที่ร้าน',
    'ช่างซ่อมและส่งคลิปเทสต์ให้ดูก่อนโอน',
    'สแกนจ่าย QR PromptPay และรอรับของกลับ',
  ],
  repairPrices: [
    { label: 'บอร์ดแอร์/เครื่องซักผ้า/ตู้เย็นอินเวอร์เตอร์', price: '฿450–฿1,500' },
    { label: 'เครื่องมือช่าง/เพาเวอร์ซัพพลาย/บอร์ดควบคุม', price: '฿350–฿950' },
    { label: 'บอร์ดอิเล็กทรอนิกส์ทั่วไป', price: 'แจ้งราคาก่อนซ่อม' },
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
};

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

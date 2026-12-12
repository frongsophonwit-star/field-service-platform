export interface DemoDomainItem {
  id: string;
  badge: string;
  title: string;
  description: string;
  domainUrl: string;
  visibility: 'PUBLIC' | 'OWNER_ONLY';
  mode: 'IFRAME_PREVIEW' | 'BUILT_IN_METER_OCR' | 'EXTERNAL_LINK';
  accentColor: 'amber' | 'emerald' | 'sky' | 'violet';
  enabled: boolean;
}

export interface NoCodeSiteConfig {
  brandName: string;
  tagline: string;
  announcementBar: string;
  phone: string;
  lineUrl: string;
  heroTitle: string;
  heroSubtitle: string;
  googleSheetUrl: string;
  appsScriptWebhookUrl: string;
  ocrApiEndpoint: string;
  demoDomains: DemoDomainItem[];
  updatedAt: string;
}

export const NO_CODE_CMS_STORAGE_KEY = 'galaxy_nocode_site_config_v1';

export const DEFAULT_NO_CODE_CONFIG: NoCodeSiteConfig = {
  brandName: 'Tech Flow Co., Ltd.',
  tagline: 'อะไหล่คัดเกรด • รับซ่อมบอร์ด • ระบบงานช่าง & AI หน้างาน',
  announcementBar: 'เปิดรับซ่อมบอร์ดทางพัสดุและทดลองใช้งานระบบช่างออนไลน์ฟรี',
  phone: '02-000-TECH (ฝ่ายปฏิบัติการกลาง)',
  lineUrl: 'https://line.me/ti/p/~@techflow.official',
  heroTitle: 'ศูนย์รวมระบบช่าง อะไหล่คัดเกรด และเครื่องมือวิเคราะห์หน้างาน',
  heroSubtitle: 'ทดลองเล่นระบบจริงทุกโดเมนได้ทันทีจากหน้าหลัก และจัดการเนื้อหาทุกจุดได้ด้วยตัวเอง',
  googleSheetUrl: '',
  appsScriptWebhookUrl: '',
  ocrApiEndpoint: 'https://meter-ocr-worker.frongsophonwit.workers.dev',
  demoDomains: [
    {
      id: 'demo-meter-ocr',
      badge: 'AI & Code • Utility OCR',
      title: 'Smart Utility Meter OCR',
      description: 'สแกนเลขมิเตอร์น้ำ-ไฟคอนโดด้วยกล้องมือถือ แปลงเป็นตัวเลข ตรวจจุดผิดปกติ และสรุปยอดเข้าชีตอัตโนมัติ',
      domainUrl: 'https://meter-ocr-preview.pages.dev',
      visibility: 'PUBLIC',
      mode: 'BUILT_IN_METER_OCR',
      accentColor: 'amber',
      enabled: true,
    },
    {
      id: 'demo-field-diag',
      badge: 'Field Engineering',
      title: 'EngHelper Field Diagnostic',
      description: 'เครื่องมือช่วยช่างไล่เช็กจุดเสียเครื่องจักร ระบบไฟฟ้า-เครื่องกล และสรุปอะไหล่เข้าใบงานอัตโนมัติ',
      domainUrl: 'https://field-diag-staging.pages.dev/?demo=1',
      visibility: 'PUBLIC',
      mode: 'IFRAME_PREVIEW',
      accentColor: 'sky',
      enabled: true,
    },
    {
      id: 'demo-obd2',
      badge: 'Automotive ECU',
      title: 'MotoDiag OBD2 Scanner',
      description: 'สแกนโค้ดไฟ MIL / DTC และอ่านค่าเซนเซอร์สด (Live PIDs) แบบ Offline-First สำหรับอู่ซ่อมรถ',
      domainUrl: 'https://obd2-staging.pages.dev/?demo=1',
      visibility: 'PUBLIC',
      mode: 'IFRAME_PREVIEW',
      accentColor: 'emerald',
      enabled: true,
    },
  ],
  updatedAt: new Date().toISOString(),
};

export function loadNoCodeConfig(): NoCodeSiteConfig {
  try {
    const raw = localStorage.getItem(NO_CODE_CMS_STORAGE_KEY);
    if (!raw) return DEFAULT_NO_CODE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<NoCodeSiteConfig>;
    const merged = {
      ...DEFAULT_NO_CODE_CONFIG,
      ...parsed,
      demoDomains:
        Array.isArray(parsed.demoDomains) && parsed.demoDomains.length > 0
          ? parsed.demoDomains
          : DEFAULT_NO_CODE_CONFIG.demoDomains,
    };
    if (
      merged.ocrApiEndpoint.includes('meter-ocr-worker.sophonwit.workers.dev')
    ) {
      merged.ocrApiEndpoint = DEFAULT_NO_CODE_CONFIG.ocrApiEndpoint;
    }
    return merged;
  } catch {
    return DEFAULT_NO_CODE_CONFIG;
  }
}

export function saveNoCodeConfig(config: NoCodeSiteConfig): NoCodeSiteConfig {
  const next: NoCodeSiteConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(NO_CODE_CMS_STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent('nocode-config-updated', { detail: next }));
  return next;
}

export function resetNoCodeConfig(): NoCodeSiteConfig {
  localStorage.removeItem(NO_CODE_CMS_STORAGE_KEY);
  const fresh = { ...DEFAULT_NO_CODE_CONFIG, updatedAt: new Date().toISOString() };
  window.dispatchEvent(new CustomEvent('nocode-config-updated', { detail: fresh }));
  return fresh;
}


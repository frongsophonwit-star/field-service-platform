export type AppRegistryCategory = 'ระบบองค์กร' | 'เครื่องมือช่าง' | 'AI & Code' | 'อื่นๆ';
export type AppRegistryPricingModel = 'ฟรี' | 'ซื้อขาด' | 'เช่ารายเดือน-รายปี';
export type AppRegistryVisibility = 'สาธารณะ' | 'เฉพาะ Owner Mode';

export interface AppRegistryItem {
  App_ID: string;
  Title: string;
  Category: AppRegistryCategory;
  Description: string;
  Live_URL: string;
  Pricing_Model: AppRegistryPricingModel;
  Monthly_Price: number;
  Yearly_Price: number;
  Buyout_Price: number;
  Visibility: AppRegistryVisibility;
  Badge_Text: string;
  Updated_At: string;
}

export interface AppRegistryDraft {
  App_ID?: string;
  Title: string;
  Category: AppRegistryCategory;
  Description: string;
  Live_URL: string;
  Pricing_Model: AppRegistryPricingModel;
  Monthly_Price: number;
  Yearly_Price: number;
  Buyout_Price: number;
  Visibility: AppRegistryVisibility;
  Badge_Text: string;
}

export const APPS_REGISTRY_STORAGE_KEY = 'webmain_apps_registry_v1';

export const APP_REGISTRY_CATEGORIES: AppRegistryCategory[] = [
  'ระบบองค์กร',
  'เครื่องมือช่าง',
  'AI & Code',
  'อื่นๆ',
];

export const APP_REGISTRY_PRICING_MODELS: AppRegistryPricingModel[] = [
  'ฟรี',
  'ซื้อขาด',
  'เช่ารายเดือน-รายปี',
];

export const INITIAL_APPS_REGISTRY: AppRegistryItem[] = [
  {
    App_ID: 'APP-GALAXY-PM',
    Title: 'Galaxy STAFF Service — ระบบแจ้งซ่อมอาคาร & แผน PM',
    Category: 'ระบบองค์กร',
    Description:
      'เว็บแอปจัดการใบแจ้งซ่อมอาคาร แผน PM รายเดือน คลังอะไหล่ตัดสต็อก และแจ้งเตือนงานด่วนผ่าน LINE OA พร้อมใช้งานบนมือถือและคอมพิวเตอร์',
    Live_URL: 'https://galaxy-staff.pages.dev',
    Pricing_Model: 'เช่ารายเดือน-รายปี',
    Monthly_Price: 1500,
    Yearly_Price: 14900,
    Buyout_Price: 18500,
    Visibility: 'สาธารณะ',
    Badge_Text: 'พร้อมใช้งาน',
    Updated_At: '2026-12-01',
  },
  {
    App_ID: 'APP-MOTODIAG-ECU',
    Title: 'MotoDiag ECU & Garage Suite — ระบบอู่ซ่อม & วิเคราะห์โค้ด',
    Category: 'เครื่องมือช่าง',
    Description:
      'คู่มือวิเคราะห์โค้ดไฟ MIL / OBD2 รถจักรยานยนต์ บันทึกประวัติซ่อมตามทะเบียน และออกใบเสร็จพร้อม QR พร้อมเพย์แบบออฟไลน์ได้',
    Live_URL: 'https://motodiag-ecu.pages.dev',
    Pricing_Model: 'เช่ารายเดือน-รายปี',
    Monthly_Price: 890,
    Yearly_Price: 8900,
    Buyout_Price: 14900,
    Visibility: 'สาธารณะ',
    Badge_Text: 'พร้อมใช้งาน',
    Updated_At: '2026-12-01',
  },
  {
    App_ID: 'APP-SHEET-SYNC-KIT',
    Title: 'Web--Main 8-Sheet Starter Kit & Code.gs Engine',
    Category: 'AI & Code',
    Description:
      'ชุดต้นแบบเว็บขายของ + โชว์รูม + รับฝากขาย + พอร์ทัลลูกค้า พร้อมสคริปต์ Google Apps Script 8 ชีตไร้ค่าเซิร์ฟเวอร์',
    Live_URL: 'https://web-main-hub.pages.dev',
    Pricing_Model: 'ซื้อขาด',
    Monthly_Price: 1200,
    Yearly_Price: 11900,
    Buyout_Price: 12900,
    Visibility: 'สาธารณะ',
    Badge_Text: 'พร้อมใช้งาน',
    Updated_At: '2026-12-05',
  },
  {
    App_ID: 'APP-METER-OCR-LAB',
    Title: 'Smart Utility Meter OCR (โปรเจกต์ทดลองภายใน)',
    Category: 'AI & Code',
    Description:
      'เครื่องมือสแกนเลขมิเตอร์น้ำ-ไฟคอนโดด้วยกล้องมือถือและสรุปยอดเข้าชีตอัตโนมัติ (กำลังทดสอบความแม่นยำ)',
    Live_URL: 'https://meter-ocr-preview.pages.dev',
    Pricing_Model: 'ฟรี',
    Monthly_Price: 0,
    Yearly_Price: 0,
    Buyout_Price: 0,
    Visibility: 'เฉพาะ Owner Mode',
    Badge_Text: 'In Progress',
    Updated_At: '2026-12-06',
  },
];

export function isValidHttpsAppUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isAppVisibleToPublic(item: AppRegistryItem): boolean {
  if (item.Visibility !== 'สาธารณะ') return false;
  if (item.Badge_Text.trim().toLowerCase() === 'in progress') return false;
  return true;
}

export function filterVisibleRegistryApps(
  items: AppRegistryItem[],
  isOwnerMode: boolean,
  category: 'ALL' | AppRegistryCategory = 'ALL'
): AppRegistryItem[] {
  return items.filter((item) => {
    if (!isOwnerMode && !isAppVisibleToPublic(item)) return false;
    if (category !== 'ALL' && item.Category !== category) return false;
    return true;
  });
}

export function validateAppRegistryDraft(
  draft: AppRegistryDraft
): { ok: boolean; value?: AppRegistryItem; error?: string } {
  const title = draft.Title.trim();
  const description = draft.Description.trim();
  const liveUrl = draft.Live_URL.trim();

  if (title.length < 3) {
    return { ok: false, error: 'กรุณาระบุชื่อแอปอย่างน้อย 3 ตัวอักษร' };
  }
  if (description.length < 5) {
    return { ok: false, error: 'กรุณาระบุคำอธิบายสั้นๆ ของแอป' };
  }
  if (!isValidHttpsAppUrl(liveUrl)) {
    return { ok: false, error: 'กรุณาระบุ Live_URL ที่ขึ้นต้นด้วย https:// (เช่น https://my-app.pages.dev)' };
  }

  const monthly = Math.max(0, Math.round(Number(draft.Monthly_Price) || 0));
  const yearly = Math.max(0, Math.round(Number(draft.Yearly_Price) || 0));
  const buyout = Math.max(0, Math.round(Number(draft.Buyout_Price) || 0));

  const idRaw = (draft.App_ID || '').trim();
  const slugBase = title
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 14);
  const appId = idRaw || `APP-${slugBase || 'CUSTOM'}-${Date.now().toString().slice(-4)}`;

  const today = new Date().toISOString().slice(0, 10);

  return {
    ok: true,
    value: {
      App_ID: appId,
      Title: title,
      Category: APP_REGISTRY_CATEGORIES.includes(draft.Category) ? draft.Category : 'อื่นๆ',
      Description: description,
      Live_URL: liveUrl,
      Pricing_Model: APP_REGISTRY_PRICING_MODELS.includes(draft.Pricing_Model)
        ? draft.Pricing_Model
        : 'เช่ารายเดือน-รายปี',
      Monthly_Price: monthly,
      Yearly_Price: yearly,
      Buyout_Price: buyout,
      Visibility: draft.Visibility === 'เฉพาะ Owner Mode' ? 'เฉพาะ Owner Mode' : 'สาธารณะ',
      Badge_Text: draft.Badge_Text.trim() || 'พร้อมใช้งาน',
      Updated_At: today,
    },
  };
}

export function upsertAppRegistryItem(
  list: AppRegistryItem[],
  draft: AppRegistryDraft,
  editingAppId?: string | null
): { ok: boolean; items: AppRegistryItem[]; saved?: AppRegistryItem; error?: string } {
  const validated = validateAppRegistryDraft({
    ...draft,
    App_ID: editingAppId || draft.App_ID,
  });
  if (!validated.ok || !validated.value) {
    return { ok: false, items: list, error: validated.error };
  }
  const saved = validated.value;
  const exists = list.some((item) => item.App_ID === (editingAppId || saved.App_ID));
  const next = exists
    ? list.map((item) => (item.App_ID === (editingAppId || saved.App_ID) ? saved : item))
    : [saved, ...list];
  return { ok: true, items: next, saved };
}

export function deleteAppRegistryItem(
  list: AppRegistryItem[],
  appId: string
): AppRegistryItem[] {
  return list.filter((item) => item.App_ID !== appId);
}

export function parseStoredAppsRegistry(raw: string | null): AppRegistryItem[] {
  if (!raw) return INITIAL_APPS_REGISTRY;
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return INITIAL_APPS_REGISTRY;
    const valid = parsed.filter(
      (x): x is AppRegistryItem =>
        Boolean(x && typeof x.App_ID === 'string' && typeof x.Title === 'string')
    );
    return valid.length > 0 ? valid : INITIAL_APPS_REGISTRY;
  } catch {
    return INITIAL_APPS_REGISTRY;
  }
}

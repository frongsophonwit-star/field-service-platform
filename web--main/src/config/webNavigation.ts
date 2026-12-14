import type { LucideIcon } from 'lucide-react';
import {
  Bike,
  ClipboardList,
  Database,
  Home,
  Layers,
  PackageSearch,
  ShoppingBag,
  Sparkles,
  Tag,
  Wrench,
} from 'lucide-react';

export type WebNavGroup = 'storefront' | 'owner';

export type StorefrontNavId =
  | 'home'
  | 'store'
  | 'repair'
  | 'showcase'
  | 'tracking'
  | 'software'
  | 'showroom';

export type OwnerNavId =
  | 'owner_sales'
  | 'owner_repairs'
  | 'owner_affiliate'
  | 'owner_showroom'
  | 'owner_backup';

export type WebNavId = StorefrontNavId | OwnerNavId;

export interface WebNavItem {
  id: WebNavId;
  label: string;
  icon: LucideIcon;
  group: WebNavGroup;
  badge?: string | number;
  hidden?: boolean;
  description?: string;
}

/**
 * Single Source of Truth สำหรับเมนูทั้งหมดในเว็บ TechFlow
 * - ต้องการเพิ่มเมนูใหม่: เพิ่ม object ใน array นี้ (เลือก group: 'storefront' | 'owner')
 * - ต้องการย้ายลำดับ: สลับตำแหน่งใน array นี้ได้ทันที
 * - ต้องการซ่อนเมนูชั่วคราว: ตั้งค่า hidden: true
 */
export const WEB_NAVIGATION_ITEMS: WebNavItem[] = [
  // ================= กลุ่มเมนูหน้าร้าน (Storefront) =================
  {
    id: 'home',
    label: 'หน้าหลัก',
    icon: Home,
    group: 'storefront',
    description: 'ภาพรวมบริการหลัก 3 ด้าน พร้อมปุ่มลัดแจ้งซ่อมและดูอะไหล่',
  },
  {
    id: 'store',
    label: 'คลังอะไหล่ & ร้านแนะนำ',
    icon: ShoppingBag,
    group: 'storefront',
    description: 'อะไหล่ช่างพร้อมส่งและร้านพาร์ทเนอร์ Shopee / Lazada',
  },
  {
    id: 'repair',
    label: 'ส่งซ่อมบอร์ด & แจ้งซ่อม',
    icon: Wrench,
    group: 'storefront',
    description: 'ฟอร์มแจ้งซ่อม REP-XXXX เชื่อม staff-main และราคาประเมิน',
  },
  {
    id: 'showcase',
    label: 'ผลงานการซ่อมจริง',
    icon: Sparkles,
    group: 'storefront',
    description: 'เคสซ่อมจริงที่ผ่านการคัดกรอง PDPA (ซ่อนอัตโนมัติถ้ายังไม่มีเคส)',
  },
  {
    id: 'tracking',
    label: 'เช็กสถานะงานซ่อม / พัสดุ',
    icon: PackageSearch,
    group: 'storefront',
    description: 'ตรวจสอบสถานะใบงานและเลขพัสดุด้วยเบอร์โทร 10 หลัก',
  },
  {
    id: 'software',
    label: 'ระบบ & แอปพร้อมใช้',
    icon: Layers,
    group: 'storefront',
    description: 'ระบบบริหารงานช่าง แอปหน้างาน และช่องทางติดต่อ',
  },
  {
    id: 'showroom',
    label: 'โชว์รูมรถคัดสภาพ',
    icon: Bike,
    group: 'storefront',
    hidden: true,
    description: 'แสดงอัตโนมัติเฉพาะเมื่อเปิดใช้งานหมวดโชว์รูมและมีรายการรถ',
  },

  // ================= กลุ่มเมนูจัดการร้าน (Owner Only) =================
  {
    id: 'owner_sales',
    label: '1. ขาย & ออเดอร์',
    icon: ShoppingBag,
    group: 'owner',
    description: 'ตรวจสลิป อัปเดตเลขพัสดุ คลังอะไหล่ และงานฝากขาย',
  },
  {
    id: 'owner_repairs',
    label: '2. งานซ่อมพัสดุ',
    icon: ClipboardList,
    group: 'owner',
    description: 'ใบงานซ่อมบอร์ด REP-XXXX ประเมินราคา และซิงก์สถานะ',
  },
  {
    id: 'owner_affiliate',
    label: '3. ร้านแนะนำ Affiliate',
    icon: Tag,
    group: 'owner',
    description: 'จัดการสินค้าและร้านพาร์ทเนอร์ Shopee / Lazada และนำเข้า CSV/Bulk Paste',
  },
  {
    id: 'owner_showroom',
    label: '4. โชว์รูม/ซอฟต์แวร์',
    icon: Layers,
    group: 'owner',
    description: 'โชว์รูมรถมือ 2 สัญญาผ่อน เช่าโค้ด โปรเจกต์ลูกค้า และออกบิล',
  },
  {
    id: 'owner_backup',
    label: '5. สำรองข้อมูล & Code.gs',
    icon: Database,
    group: 'owner',
    description: 'สำรอง/กู้คืน .json เชื่อม Google Sheets Code.gs ตั้งค่าหน้าร้าน และ PIN',
  },
];

export interface ResolveWebNavOptions {
  isOwnerMode: boolean;
  showcaseCount: number;
  pendingRepairsCount?: number;
  pendingOrdersCount?: number;
  showStore?: boolean;
  showMep?: boolean;
  showSoftware?: boolean;
  showShowroom?: boolean;
}

export function isOwnerNavId(id: WebNavId): id is OwnerNavId {
  return id.startsWith('owner_');
}

export function resolveVisibleWebNavItems(options: ResolveWebNavOptions): {
  storefront: WebNavItem[];
  owner: WebNavItem[];
  all: WebNavItem[];
} {
  const {
    isOwnerMode,
    showcaseCount,
    pendingRepairsCount = 0,
    pendingOrdersCount = 0,
    showStore = true,
    showMep = true,
    showSoftware = true,
    showShowroom = false,
  } = options;

  const storefront: WebNavItem[] = [];
  const owner: WebNavItem[] = [];

  for (const rawItem of WEB_NAVIGATION_ITEMS) {
    if (rawItem.group === 'owner') {
      if (!isOwnerMode || rawItem.hidden) continue;
      let badge: string | number | undefined = rawItem.badge;
      if (rawItem.id === 'owner_repairs' && pendingRepairsCount > 0) {
        badge = pendingRepairsCount > 99 ? '99+' : pendingRepairsCount;
      } else if (rawItem.id === 'owner_sales' && pendingOrdersCount > 0) {
        badge = pendingOrdersCount > 99 ? '99+' : pendingOrdersCount;
      }
      owner.push({ ...rawItem, badge });
      continue;
    }

    // Storefront visibility rules
    if (rawItem.id === 'showroom') {
      if (!showShowroom) continue;
      storefront.push({ ...rawItem, hidden: false });
      continue;
    }

    if (rawItem.hidden) continue;
    if (rawItem.id === 'store' && !showStore) continue;
    if (rawItem.id === 'repair' && !showMep) continue;
    if (rawItem.id === 'software' && !showSoftware) continue;
    if (rawItem.id === 'showcase' && showcaseCount <= 0) continue;

    let badge: string | number | undefined = rawItem.badge;
    if (rawItem.id === 'showcase' && showcaseCount > 0) {
      badge = showcaseCount > 99 ? '99+' : showcaseCount;
    }

    storefront.push({ ...rawItem, badge });
  }

  return {
    storefront,
    owner,
    all: [...storefront, ...owner],
  };
}

export function getWebNavItemById(id: WebNavId): WebNavItem {
  return (
    WEB_NAVIGATION_ITEMS.find((item) => item.id === id) ??
    WEB_NAVIGATION_ITEMS[0]
  );
}

/**
 * รองรับ URL Query และ Hash เดิม (?tab=..., ?view=..., ?track=..., #contact)
 * เพื่อให้ลิงก์เก่าที่ลูกค้าหรือแอดมินเคยแชร์ไว้ยังเปิดได้ตรงหน้าเดิม 100%
 */
export function parseInitialWebNavFromLocation(
  search: string,
  hash: string,
  hasSubscriptionUpgradeIntent = false
): WebNavId {
  if (hasSubscriptionUpgradeIntent) return 'software';

  const params = new URLSearchParams(search);
  if (params.get('track') !== null) return 'tracking';

  const tab = (params.get('tab') || params.get('view') || '').trim().toLowerCase();
  const cleanHash = (hash || '').replace(/^#/, '').trim().toLowerCase();

  if (tab === 'home' || tab === 'landing') return 'home';
  if (tab === 'store' || tab === 'surplus' || tab === 'parts') return 'store';
  if (tab === 'mep' || tab === 'repair' || tab === 'board') return 'repair';
  if (tab === 'showcase' || tab === 'cases') return 'showcase';
  if (tab === 'tracking' || tab === 'status' || tab === 'track') return 'tracking';
  if (tab === 'showroom' || tab === 'moto' || tab === 'bikes' || tab === 'motorcycles') {
    return 'showroom';
  }
  if (
    tab === 'services' ||
    tab === 'software' ||
    tab === 'code' ||
    tab === 'pricing' ||
    tab === 'profile' ||
    tab === 'overview' ||
    tab === 'domains' ||
    tab === 'resume' ||
    cleanHash === 'profile' ||
    cleanHash === 'domains' ||
    cleanHash === 'contact' ||
    cleanHash === 'code' ||
    cleanHash === 'software' ||
    cleanHash === 'pricing'
  ) {
    return 'software';
  }

  return 'home';
}

export const MOBILE_BOTTOM_NAV_ITEMS: Array<{
  id: StorefrontNavId;
  label: string;
  icon: LucideIcon;
}> = [
  { id: 'home', label: 'หน้าหลัก', icon: Home },
  { id: 'store', label: 'คลังอะไหล่', icon: ShoppingBag },
  { id: 'repair', label: 'แจ้งซ่อม', icon: Wrench },
  { id: 'tracking', label: 'เช็กสถานะ', icon: PackageSearch },
];

export const STAFF_BACKEND_URL = 'https://main.staff-os-prod.pages.dev/#view=staff';

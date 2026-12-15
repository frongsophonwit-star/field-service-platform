import type { LucideIcon } from 'lucide-react';
import {
  Bike,
  Building2,
  ClipboardList,
  Database,
  Home,
  Layers,
  LayoutDashboard,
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
  | 'tracking'
  | 'showcase'
  | 'software'
  | 'showroom';

export type OwnerNavId =
  | 'owner_dashboard'
  | 'owner_sales'
  | 'owner_repairs'
  | 'owner_affiliate'
  | 'owner_showroom'
  | 'owner_client_portal'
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
 * Single Source of Truth สำหรับเมนูทั้งหมด 13 โมดูลใน TechFlow Center
 * - กลุ่มหน้าร้านสาธารณะ (Storefront): หน้าหลัก, คลังอะไหล่, แจ้งซ่อม, เช็กสถานะ, ผลงานจริง, ระบบพร้อมใช้ (+ โชว์รูมเมื่อ Owner เปิดแสดง)
 * - กลุ่มโหมด Owner (7 โมดูลจัดการ): Dashboard, ร้าน & ออเดอร์, งานซ่อมพัสดุ, Affiliate, โชว์รูม/ซอฟต์แวร์, Client Portal, สำรองข้อมูล & LINE
 */
export const WEB_NAVIGATION_ITEMS: WebNavItem[] = [
  // ================= กลุ่มเมนูหน้าร้านสาธารณะ (Storefront) =================
  {
    id: 'home',
    label: 'หน้าหลัก & ภาพรวมบริการ',
    icon: Home,
    group: 'storefront',
    description: 'ภาพรวมบริการหลัก พร้อมสรุปสถิติจริงทันทีเมื่อเข้าโหมด Owner',
  },
  {
    id: 'store',
    label: 'คลังอะไหล่ & ร้านแนะนำ',
    icon: ShoppingBag,
    group: 'storefront',
    description: 'อะไหล่พร้อมส่ง ระบบสั่งซื้อ QR PromptPay และร้านพาร์ทเนอร์ Shopee / Lazada',
  },
  {
    id: 'repair',
    label: 'ส่งซ่อมบอร์ด & แจ้งซ่อม',
    icon: Wrench,
    group: 'storefront',
    description: 'ฟอร์มแจ้งซ่อม REP-XXXX เชื่อม staff-main และแจ้งเตือน LINE อัตโนมัติ',
  },
  {
    id: 'tracking',
    label: 'เช็กสถานะงานซ่อม & พัสดุ',
    icon: PackageSearch,
    group: 'storefront',
    description: 'ค้นหาด้วยเบอร์โทร 10 หลัก พร้อมแสดง Timeline สถานะจริงและเลขพัสดุ',
  },
  {
    id: 'showcase',
    label: 'ผลงานการซ่อมจริง',
    icon: Sparkles,
    group: 'storefront',
    description: 'เคสซ่อมจริงแบบ Opt-in PDPA-Safe (ซ่อนอัตโนมัติถ้ายังไม่มีเคส)',
  },
  {
    id: 'software',
    label: 'ระบบ & แอปพร้อมใช้',
    icon: Layers,
    group: 'storefront',
    description: 'ระบบบริหารงานช่าง แอปหน้างาน แพ็กเกจซอฟต์แวร์ และช่องทางติดต่อ',
  },
  {
    id: 'showroom',
    label: 'โชว์รูมรถคัดสภาพ',
    icon: Bike,
    group: 'storefront',
    hidden: true,
    description: 'แสดงเฉพาะเมื่อ Owner เปิดใช้งานหมวดโชว์รูมบนหน้าร้าน',
  },

  // ================= กลุ่มเมนูโหมด Owner (7 โมดูลจัดการธุรกิจ) =================
  {
    id: 'owner_dashboard',
    label: 'Dashboard ภาพรวมธุรกิจ',
    icon: LayoutDashboard,
    group: 'owner',
    description: 'ยอดขายจริง ออเดอร์รอตรวจสลิป และงานซ่อมค้าง ดึงจากข้อมูลจริงเท่านั้น',
  },
  {
    id: 'owner_sales',
    label: 'จัดการร้าน & ออเดอร์',
    icon: ShoppingBag,
    group: 'owner',
    description: 'ตรวจสลิป PromptPay อัปเดตเลขพัสดุ คลังอะไหล่ และงานฝากขาย',
  },
  {
    id: 'owner_repairs',
    label: 'จัดการงานซ่อมพัสดุ',
    icon: ClipboardList,
    group: 'owner',
    description: 'ใบงานซ่อมบอร์ด REP-XXXX ประเมินราคา และซิงก์สถานะงานซ่อม',
  },
  {
    id: 'owner_affiliate',
    label: 'ร้านแนะนำ Affiliate',
    icon: Tag,
    group: 'owner',
    description: 'จัดการสินค้าพาร์ทเนอร์ Shopee / Lazada พร้อม Bulk Paste & CSV Accordion',
  },
  {
    id: 'owner_showroom',
    label: 'โชว์รูมรถ & ซอฟต์แวร์',
    icon: Layers,
    group: 'owner',
    description: 'จัดการโชว์รูมรถมือ 2 สัญญาผ่อน แค็ตตาล็อกซอฟต์แวร์ และออกบิล',
  },
  {
    id: 'owner_client_portal',
    label: 'พอร์ทัลลูกค้าองค์กร',
    icon: Building2,
    group: 'owner',
    description: 'Client Portal เปิด Ticket และเซ็นรับมอบงานสำหรับลูกค้าองค์กร',
  },
  {
    id: 'owner_backup',
    label: 'สำรองข้อมูล, Code.gs & LINE',
    icon: Database,
    group: 'owner',
    description: 'สำรอง/กู้คืน .json เชื่อม Google Sheets Code.gs ทดสอบแจ้งเตือน LINE และ PIN',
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

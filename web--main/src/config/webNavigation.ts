import type { LucideIcon } from 'lucide-react';
import {
  ClipboardList,
  Database,
  Home,
  LayoutDashboard,
  PackageSearch,
  ShoppingBag,
  Sparkles,
  Wrench,
} from 'lucide-react';

export type WebNavGroup = 'storefront' | 'owner';

export type StorefrontNavId =
  | 'home'
  | 'store'
  | 'repair'
  | 'showcase'
  | 'tracking';

export type OwnerNavId =
  | 'owner_overview'
  | 'owner_commerce'
  | 'owner_repairs'
  | 'owner_settings';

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
 * Single Source of Truth สำหรับเมนู TechFlow Core Platform
 * - ชั้นหน้าบ้าน (Public Storefront): 5 เมนูหลัก
 * - ชั้นหลังบ้าน (Company Management OS — ปลดล็อกด้วย PIN 6 หลัก): 4 เมนูหลัก
 */
export const WEB_NAVIGATION_ITEMS: WebNavItem[] = [
  // ================= ชั้นหน้าบ้าน (Public Storefront: 5 เมนูหลัก) =================
  {
    id: 'home',
    label: 'หน้าหลัก',
    icon: Home,
    group: 'storefront',
    description: 'ศูนย์ซ่อม Power Supply 12V/24V บอร์ดอิเล็กทรอนิกส์ และคลังอะไหล่คัดเกรด',
  },
  {
    id: 'store',
    label: 'คลังอะไหล่ & สินค้าแนะนำ',
    icon: ShoppingBag,
    group: 'storefront',
    description: 'สินค้าพร้อมส่งชำระผ่าน QR PromptPay และสินค้าแนะนำผ่านลิงก์ Affiliate',
  },
  {
    id: 'repair',
    label: 'แจ้งซ่อม & ส่งซ่อมบอร์ด',
    icon: Wrench,
    group: 'storefront',
    description: 'ลงทะเบียนส่งซ่อมรับรหัส REP-XXXX พร้อมที่อยู่จัดส่งพัสดุและแจ้งเตือน LINE ทันที',
  },
  {
    id: 'showcase',
    label: 'ผลงานการซ่อมจริง',
    icon: Sparkles,
    group: 'storefront',
    description: 'เคสซ่อมจริงแบบ Opt-in PDPA-Safe (ซ่อนอัตโนมัติหากยังไม่มีเคสที่เปิดแสดง)',
  },
  {
    id: 'tracking',
    label: 'เช็กสถานะงานซ่อม & พัสดุ',
    icon: PackageSearch,
    group: 'storefront',
    description: 'กรอกเบอร์โทร 10 หลักดูความคืบหน้าใบงาน ยอดชำระ และเลขพัสดุในหน้าเดียว',
  },

  // ================= ชั้นหลังบ้าน (Company Management OS: 4 เมนูหลัก) =================
  {
    id: 'owner_overview',
    label: '1. ภาพรวม & บัญชีบริษัท',
    icon: LayoutDashboard,
    group: 'owner',
    description: 'รายรับรวม รายจ่าย/ต้นทุนอะไหล่ กำไรสุทธิ และฟอร์มบันทึกรายรับ-รายจ่ายบริษัท',
  },
  {
    id: 'owner_commerce',
    label: '2. จัดการออเดอร์ & คลังสินค้า',
    icon: ShoppingBag,
    group: 'owner',
    description: 'ตรวจสลิป ใส่เลขพัสดุ จัดการสินค้าพร้อมส่ง และลิงก์ Affiliate (รองรับ CSV/Excel)',
  },
  {
    id: 'owner_repairs',
    label: '3. จัดการใบงานซ่อม (REP-XXXX)',
    icon: ClipboardList,
    group: 'owner',
    description: 'เปลี่ยนสถานะ ใส่ค่าซ่อม คลิปเทสต์ เลขพัสดุ และสวิตช์โชว์ผลงานหน้าเว็บ (Opt-in)',
  },
  {
    id: 'owner_settings',
    label: '4. ทีมงาน & ตั้งค่าฐานข้อมูล (PROD/DEV)',
    icon: Database,
    group: 'owner',
    description: 'จัดการทีมงาน ตั้งค่า Google Apps Script (PROD/DEV) ทดสอบ LINE และสำรอง/กู้คืน .json',
  },
];

export interface ResolveWebNavOptions {
  isOwnerMode: boolean;
  showcaseCount: number;
  pendingRepairsCount?: number;
  pendingOrdersCount?: number;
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
  } = options;

  const storefront: WebNavItem[] = [];
  const owner: WebNavItem[] = [];

  for (const rawItem of WEB_NAVIGATION_ITEMS) {
    if (rawItem.group === 'owner') {
      if (!isOwnerMode || rawItem.hidden) continue;
      let badge: string | number | undefined = rawItem.badge;
      if (rawItem.id === 'owner_repairs' && pendingRepairsCount > 0) {
        badge = pendingRepairsCount > 99 ? '99+' : pendingRepairsCount;
      } else if (rawItem.id === 'owner_commerce' && pendingOrdersCount > 0) {
        badge = pendingOrdersCount > 99 ? '99+' : pendingOrdersCount;
      }
      owner.push({ ...rawItem, badge });
      continue;
    }

    if (rawItem.hidden) continue;
    // ซ่อนเมนูผลงานการซ่อมจริงอัตโนมัติหากยังไม่มีเคสที่เปิดแสดง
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

export function parseInitialWebNavFromLocation(
  search: string,
  hash: string
): WebNavId {
  const params = new URLSearchParams(search);
  if (params.get('track') !== null) return 'tracking';

  const tab = (params.get('tab') || params.get('view') || '').trim().toLowerCase();
  const cleanHash = (hash || '').replace(/^#/, '').trim().toLowerCase();

  if (tab === 'home' || tab === 'landing') return 'home';
  if (tab === 'store' || tab === 'surplus' || tab === 'parts') return 'store';
  if (tab === 'mep' || tab === 'repair' || tab === 'board') return 'repair';
  if (tab === 'showcase' || tab === 'cases') return 'showcase';
  if (
    tab === 'tracking' ||
    tab === 'status' ||
    tab === 'track' ||
    cleanHash === 'tracking'
  ) {
    return 'tracking';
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

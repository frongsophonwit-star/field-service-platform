import { normalizePhoneDigitsHub } from './commerceHubLogic';
import { DEFAULT_HTTP_TIMEOUT_MS, fetchWithTimeout } from './safeHttp';
import { safeJsonParse } from './safeStorage';
import type {
  SubscriptionAddOnDefinition,
  SubscriptionAddOnId,
  SubscriptionPaymentMethod,
  SubscriptionPlanDefinition,
  SubscriptionPlanId,
  SubscriptionUpgradeIntent,
} from '../types/commerceHub';

export const SUBSCRIPTIONS_STORAGE_KEY = 'sophonwit_code_subscriptions_v1';

export type SubscriptionBillingCycle = 'MONTHLY' | 'YEARLY';
export type SubscriptionStatus = 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'SUSPENDED';

export interface CodeRentalProduct {
  id: string;
  name: string;
  shortName: string;
  category: string;
  tagline: string;
  monthlyPriceThb: number;
  yearlyPriceThb: number;
  features: string[];
  badge?: string;
  planId?: SubscriptionPlanId;
  quota?: {
    activeSeats: number;
    aiCallsPerMonth: number;
    obd2Enabled: boolean;
    storageGb: number;
  };
}

export interface CodeSubscriptionItem {
  id: string;
  subNo: string;
  productId: string;
  productName: string;
  billingCycle: SubscriptionBillingCycle;
  durationDays: number;
  priceThb: number;
  customerName: string;
  customerPhone: string;
  customerOrgOrDomain: string;
  note?: string;
  slipDataUrl?: string;
  slipFileName?: string;
  status: SubscriptionStatus;
  tenantId?: string;
  planId?: SubscriptionPlanId;
  addOnIds?: SubscriptionAddOnId[];
  paymentMethod?: SubscriptionPaymentMethod;
  startDate?: string;
  expiryDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CodeSubscriptionDraft {
  productId: string;
  productName: string;
  billingCycle: SubscriptionBillingCycle;
  priceThb: number;
  customerName: string;
  customerPhone: string;
  customerOrgOrDomain: string;
  note?: string;
  slipDataUrl: string;
  slipFileName?: string;
  tenantId?: string;
  planId?: SubscriptionPlanId;
  addOnIds?: SubscriptionAddOnId[];
  paymentMethod?: SubscriptionPaymentMethod;
}

export interface ManualCodeSubscriptionDraft {
  productId: string;
  productName: string;
  billingCycle: SubscriptionBillingCycle;
  priceThb: number;
  customerName: string;
  customerPhone: string;
  customerOrgOrDomain: string;
  note?: string;
}

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  PENDING: 'รอตรวจสอบสลิป',
  ACTIVE: 'ใช้งานอยู่ (ACTIVE)',
  EXPIRED: 'หมดอายุแล้ว',
  SUSPENDED: 'ระงับสิทธิ์ชั่วคราว',
};

export const BILLING_CYCLE_LABELS: Record<SubscriptionBillingCycle, string> = {
  MONTHLY: 'รายเดือน (30 วัน)',
  YEARLY: 'รายปี (365 วัน)',
};

export const CODE_RENTAL_CATALOG: CodeRentalProduct[] = [
  {
    id: 'rental-galaxy-staff',
    name: 'Galaxy STAFF Service — ระบบแจ้งซ่อมอาคาร & แผน PM',
    shortName: 'Galaxy STAFF Service',
    category: 'ระบบอาคาร & งานช่าง PM',
    tagline: 'ระบบรับแจ้งซ่อม วางแผน PM ตัดสต็อกอะไหล่ และรายงานผลผ่านมือถือ',
    monthlyPriceThb: 1490,
    yearlyPriceThb: 14900,
    badge: 'ยอดนิยม',
    features: [
      'แจ้งซ่อมผ่านมือถือ + อัปเดตสถานะเรียลไทม์',
      'แผนบำรุงรักษา PM รายเดือน/รายไตรมาส',
      'เชื่อมต่อ Google Sheets แยกบัญชีลูกค้า',
      'ดูแลแก้บั๊กและอัปเดตเวอร์ชันตลอดอายุเช่า',
    ],
  },
  {
    id: 'rental-motodiag-ecu',
    name: 'MotoDiag ECU & Garage Suite — ระบบศูนย์ซ่อมรถ & สต็อกอะไหล่',
    shortName: 'MotoDiag ECU Suite',
    category: 'ระบบอู่ซ่อม & มอเตอร์ไซค์',
    tagline: 'คลังข้อมูลรหัสโค้ด ECU บันทึกงานซ่อมรถ ประวัติลูกค้า และออกใบเสร็จ',
    monthlyPriceThb: 990,
    yearlyPriceThb: 9900,
    features: [
      'ค้นหารหัสโค้ด DTC และแนวทางตรวจเช็กหน้างาน',
      'บันทึกประวัติซ่อมรถตามทะเบียนและเบอร์โทร',
      'พิมพ์ใบรับงาน / ใบเสร็จ PDF จากมือถือได้ทันที',
      'สำรองข้อมูลอัตโนมัติ + ดูแลระบบตลอดสัญญา',
    ],
  },
  {
    id: 'rental-commerce-hub',
    name: 'All-in-One Technical & Commerce Hub — ระบบร้านค้า + แจ้งซ่อม + ผ่อนรถ',
    shortName: 'Commerce & Service Hub',
    category: 'ระบบธุรกิจครบวงจร',
    tagline: 'เว็บขายของล็อกสต็อก PromptPay QR + รับซ่อมพัสดุ + โชว์รูมรถมือ 2 พร้อมหลังบ้าน',
    monthlyPriceThb: 1990,
    yearlyPriceThb: 19900,
    badge: 'คุ้มค่าที่สุด',
    features: [
      'หน้าร้าน PromptPay QR + ระบบแนบสลิปและล็อกสต็อก',
      'พอร์ทัลลูกค้าเช็กพัสดุ / สถานะซ่อม / วันหมดอายุด้วยเบอร์โทร',
      'เชื่อม Google Sheets 6 ชีตอัตโนมัติ (Code.gs พร้อมใช้)',
      'ปรับแต่งโลโก้ สีธีม และชื่อร้านให้พร้อมใช้งานจริง',
    ],
  },
];

export const SUBSCRIPTION_PLAN_CATALOG: SubscriptionPlanDefinition[] = [
  {
    id: 'starter',
    name: 'Starter',
    shortName: 'Starter',
    category: 'Core staff-main',
    tagline: 'ระบบหลักสำหรับทีมช่างขนาดเล็ก',
    monthly: {
      priceThb: 990,
      quota: { activeSeats: 3, aiCallsPerMonth: 100, obd2Enabled: false, storageGb: 5 },
    },
    yearly: {
      priceThb: 9900,
      quota: { activeSeats: 3, aiCallsPerMonth: 100, obd2Enabled: false, storageGb: 5 },
    },
    features: ['ระบบหลัก staff-main', 'โควตาช่าง 3 คน', 'วิเคราะห์หน้างาน 100 ครั้ง/เดือน'],
  },
  {
    id: 'pro',
    name: 'Pro',
    shortName: 'Pro',
    category: 'Core + Field Diagnostic',
    tagline: 'เพิ่มโควตาทีมและการวิเคราะห์หน้างาน',
    monthly: {
      priceThb: 2490,
      quota: { activeSeats: 10, aiCallsPerMonth: 1000, obd2Enabled: false, storageGb: 50 },
    },
    yearly: {
      priceThb: 24900,
      quota: { activeSeats: 10, aiCallsPerMonth: 1000, obd2Enabled: false, storageGb: 50 },
    },
    features: ['ระบบหลัก staff-main', 'โควตาช่าง 10 คน', 'วิเคราะห์หน้างาน 1,000 ครั้ง/เดือน'],
    badge: 'ยอดนิยม',
  },
  {
    id: 'enterprise',
    name: 'Field & Auto / Enterprise',
    shortName: 'Field & Auto',
    category: 'Core + Field + OBD2',
    tagline: 'สำหรับศูนย์บริการและองค์กรหลายสาขา',
    monthly: {
      priceThb: 6990,
      quota: { activeSeats: 50, aiCallsPerMonth: 5000, obd2Enabled: true, storageGb: 500 },
    },
    yearly: {
      priceThb: 69900,
      quota: { activeSeats: 50, aiCallsPerMonth: 5000, obd2Enabled: true, storageGb: 500 },
    },
    features: ['ระบบหลัก staff-main', 'โควตาช่าง 50 คน', 'วิเคราะห์หน้างาน 5,000 ครั้ง/เดือน', 'OBD2'],
    badge: 'คุ้มค่าที่สุด',
  },
];

export const SUBSCRIPTION_PLAN_DEFINITIONS: Record<
  SubscriptionPlanId,
  SubscriptionPlanDefinition
> = {
  starter: SUBSCRIPTION_PLAN_CATALOG[0],
  pro: SUBSCRIPTION_PLAN_CATALOG[1],
  enterprise: SUBSCRIPTION_PLAN_CATALOG[2],
};

export const SUBSCRIPTION_ADDON_CATALOG: SubscriptionAddOnDefinition[] = [
  {
    id: 'extra-seats',
    name: 'เพิ่มจำนวนช่าง',
    description: 'เพิ่มโควตาช่าง 1 คนต่อหน่วย',
    unitLabel: '+1 ช่าง',
    quotaKind: 'activeSeats',
    quotaAmount: 1,
    monthlyPriceThb: 290,
    yearlyPriceThb: 2900,
  },
  {
    id: 'ai-credits',
    name: 'โควตาวิเคราะห์หน้างาน',
    description: 'เพิ่มโควตาวิเคราะห์หน้างาน 100 ครั้งต่อเดือน',
    unitLabel: '+100 ครั้ง/เดือน',
    quotaKind: 'aiCallsPerMonth',
    quotaAmount: 100,
    monthlyPriceThb: 490,
    yearlyPriceThb: 4900,
  },
];

export const SUBSCRIPTION_ADDON_DEFINITIONS: Record<
  SubscriptionAddOnId,
  SubscriptionAddOnDefinition
> = {
  'extra-seats': SUBSCRIPTION_ADDON_CATALOG[0],
  'ai-credits': SUBSCRIPTION_ADDON_CATALOG[1],
};

export function parseSubscriptionUpgradeIntent(
  search: string
): SubscriptionUpgradeIntent | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawPlan = params.get('upgrade');
  const rawAddon = params.get('addon');
  const rawTenant = params.get('tenant_id');

  const hasUpgradeParam = rawPlan !== null;
  if (
    hasUpgradeParam &&
    rawPlan !== 'pro' &&
    rawPlan !== 'enterprise'
  ) {
    return null;
  }
  const planId =
    rawPlan === 'pro' || rawPlan === 'enterprise'
      ? rawPlan
      : !hasUpgradeParam && rawAddon
        ? 'starter'
        : undefined;
  const addOnId =
    rawAddon === 'extra-seats' || rawAddon === 'ai-credits'
      ? rawAddon
      : undefined;
  const tenantId =
    rawTenant && /^[A-Za-z0-9_-]{1,80}$/.test(rawTenant) ? rawTenant : undefined;

  if (!planId && !addOnId) return null;
  return { planId, addOnId, tenantId };
}

export function getTodayIsoDateSub(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getSubscriptionDurationDays(cycle: SubscriptionBillingCycle): number {
  return cycle === 'YEARLY' ? 365 : 30;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const parts = String(isoDate || '').split('-').map(Number);
  const base =
    parts.length === 3 && !parts.some((n) => Number.isNaN(n))
      ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
      : new Date();
  base.setUTCDate(base.getUTCDate() + Math.max(0, Math.round(days)));
  return base.toISOString().slice(0, 10);
}

export function computeSubscriptionRemainingDays(
  expiryDate?: string,
  todayIso: string = getTodayIsoDateSub()
): number | null {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return null;
  const [ey, em, ed] = expiryDate.split('-').map(Number);
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const expMs = Date.UTC(ey, em - 1, ed);
  const todayMs = Date.UTC(ty, tm - 1, td);
  return Math.ceil((expMs - todayMs) / (1000 * 60 * 60 * 24));
}

export function resolveEffectiveSubscriptionStatus(
  item: CodeSubscriptionItem,
  todayIso: string = getTodayIsoDateSub()
): SubscriptionStatus {
  if (item.status === 'PENDING' || item.status === 'SUSPENDED') {
    return item.status;
  }
  const rem = computeSubscriptionRemainingDays(item.expiryDate, todayIso);
  if (rem !== null && rem < 0) {
    return 'EXPIRED';
  }
  return item.status;
}

export function computeYearlySavings(product: CodeRentalProduct): {
  savingsThb: number;
  savingsPercent: number;
} {
  const twelveMonths = product.monthlyPriceThb * 12;
  const savingsThb = Math.max(0, twelveMonths - product.yearlyPriceThb);
  const savingsPercent =
    twelveMonths > 0 ? Math.round((savingsThb / twelveMonths) * 100) : 0;
  return { savingsThb, savingsPercent };
}

export const INITIAL_CODE_SUBSCRIPTIONS: CodeSubscriptionItem[] = [
  {
    id: 'sub-demo-01',
    subNo: 'SUB-1001',
    productId: 'rental-galaxy-staff',
    productName: 'Galaxy STAFF Service — ระบบแจ้งซ่อมอาคาร & แผน PM',
    billingCycle: 'YEARLY',
    durationDays: 365,
    priceThb: 14900,
    customerName: 'คุณวิชัย นิติบุคคลเดอะพาร์ค',
    customerPhone: '089-456-7890',
    customerOrgOrDomain: 'thepark-facility.web.app',
    note: 'ใช้งานทีมช่าง 6 คน พร้อมเชื่อม Google Sheets',
    status: 'ACTIVE',
    startDate: addDaysToIsoDate(getTodayIsoDateSub(), -25),
    expiryDate: addDaysToIsoDate(getTodayIsoDateSub(), 340),
    createdAt: addDaysToIsoDate(getTodayIsoDateSub(), -25),
    updatedAt: addDaysToIsoDate(getTodayIsoDateSub(), -25),
  },
  {
    id: 'sub-demo-02',
    subNo: 'SUB-1002',
    productId: 'rental-motodiag-ecu',
    productName: 'MotoDiag ECU & Garage Suite — ระบบศูนย์ซ่อมรถ & สต็อกอะไหล่',
    billingCycle: 'MONTHLY',
    durationDays: 30,
    priceThb: 990,
    customerName: 'ช่างต้น เซอร์วิสไบค์',
    customerPhone: '081-234-5678',
    customerOrgOrDomain: 'ton-servicebike.web.app',
    note: 'สมัครเช่ารายเดือนเริ่มต้น รอตรวจสลิปเปิดสิทธิ์',
    status: 'PENDING',
    createdAt: getTodayIsoDateSub(),
    updatedAt: getTodayIsoDateSub(),
  },
];

export function sanitizeCodeSubscriptions(raw: unknown): CodeSubscriptionItem[] {
  if (!Array.isArray(raw)) return INITIAL_CODE_SUBSCRIPTIONS;
  const validCycles: SubscriptionBillingCycle[] = ['MONTHLY', 'YEARLY'];
  const validStatuses: SubscriptionStatus[] = ['PENDING', 'ACTIVE', 'EXPIRED', 'SUSPENDED'];
  const list: CodeSubscriptionItem[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CodeSubscriptionItem>;
    const id = String(obj.id || '').trim();
    const productName = String(obj.productName || '').trim();
    const customerName = String(obj.customerName || '').trim();
    const customerPhone = String(obj.customerPhone || '').trim();
    if (!id || !productName || !customerName || !customerPhone) continue;

    const billingCycle: SubscriptionBillingCycle = validCycles.includes(
      obj.billingCycle as SubscriptionBillingCycle
    )
      ? (obj.billingCycle as SubscriptionBillingCycle)
      : 'MONTHLY';
    const status: SubscriptionStatus = validStatuses.includes(
      obj.status as SubscriptionStatus
    )
      ? (obj.status as SubscriptionStatus)
      : 'PENDING';

    list.push({
      id,
      subNo: String(obj.subNo || `SUB-${id.slice(-4).toUpperCase()}`).trim(),
      productId: String(obj.productId || 'custom-code').trim(),
      productName,
      billingCycle,
      durationDays:
        typeof obj.durationDays === 'number' && obj.durationDays > 0
          ? Math.round(obj.durationDays)
          : getSubscriptionDurationDays(billingCycle),
      priceThb: Math.max(0, Math.round(Number(obj.priceThb) || 0)),
      customerName,
      customerPhone,
      customerOrgOrDomain: String(obj.customerOrgOrDomain || '').trim(),
      note: obj.note ? String(obj.note).trim() : undefined,
      slipDataUrl:
        typeof obj.slipDataUrl === 'string' && obj.slipDataUrl.startsWith('data:image/')
          ? obj.slipDataUrl
          : undefined,
      slipFileName: obj.slipFileName ? String(obj.slipFileName).trim() : undefined,
      status,
      tenantId: obj.tenantId ? String(obj.tenantId).trim() : undefined,
      planId:
        obj.planId === 'starter' || obj.planId === 'pro' || obj.planId === 'enterprise'
          ? obj.planId
          : undefined,
      addOnIds: Array.isArray(obj.addOnIds)
        ? obj.addOnIds.filter(
            (id): id is SubscriptionAddOnId =>
              id === 'extra-seats' || id === 'ai-credits'
          )
        : undefined,
      paymentMethod:
        obj.paymentMethod === 'CREDIT_CARD' ? 'CREDIT_CARD' : 'PROMPTPAY_QR',
      startDate: obj.startDate ? String(obj.startDate).trim() : undefined,
      expiryDate: obj.expiryDate ? String(obj.expiryDate).trim() : undefined,
      createdAt: String(obj.createdAt || getTodayIsoDateSub()).trim(),
      updatedAt: String(obj.updatedAt || getTodayIsoDateSub()).trim(),
    });
  }

  return list;
}

export function parseStoredSubscriptions(raw: string | null): CodeSubscriptionItem[] {
  if (!raw) return INITIAL_CODE_SUBSCRIPTIONS;
  const parsed = safeJsonParse<unknown>(raw, null);
  if (parsed === null) return INITIAL_CODE_SUBSCRIPTIONS;
  return sanitizeCodeSubscriptions(parsed);
}

function generateNextSubNo(existing: CodeSubscriptionItem[]): string {
  let maxNum = 1000;
  for (const item of existing) {
    const match = /^SUB-(\d+)$/i.exec(item.subNo || '');
    if (match) {
      const n = Number(match[1]);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `SUB-${maxNum + 1}`;
}

export function createCodeSubscriptionRequest(
  existing: CodeSubscriptionItem[],
  draft: CodeSubscriptionDraft,
  todayIso: string = getTodayIsoDateSub()
): {
  ok: boolean;
  error?: string;
  value?: CodeSubscriptionItem[];
  created?: CodeSubscriptionItem;
} {
  const customerName = draft.customerName.trim();
  const customerPhone = draft.customerPhone.trim();
  const productName = draft.productName.trim();
  const customerOrgOrDomain = draft.customerOrgOrDomain.trim();
  const paymentMethod: SubscriptionPaymentMethod =
    draft.paymentMethod === 'CREDIT_CARD' ? 'CREDIT_CARD' : 'PROMPTPAY_QR';

  if (customerName.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อ-นามสกุล หรือชื่อผู้ติดต่อ' };
  }
  if (normalizePhoneDigitsHub(customerPhone).length < 9) {
    return { ok: false, error: 'กรุณาระบุเบอร์โทรศัพท์ที่ถูกต้อง (9–10 หลัก)' };
  }
  if (!productName) {
    return { ok: false, error: 'กรุณาเลือกระบบที่ต้องการเช่าใช้งาน' };
  }
  if (
    paymentMethod === 'PROMPTPAY_QR' &&
    (!draft.slipDataUrl || !draft.slipDataUrl.startsWith('data:image/'))
  ) {
    return { ok: false, error: 'กรุณาแนบรูปสลิปโอนเงิน PromptPay ก่อนกดยืนยันสมัครเช่า' };
  }

  const billingCycle: SubscriptionBillingCycle =
    draft.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
  const durationDays = getSubscriptionDurationDays(billingCycle);
  const subNo = generateNextSubNo(existing);
  const created: CodeSubscriptionItem = {
    id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    subNo,
    productId: draft.productId || 'custom-code',
    productName,
    billingCycle,
    durationDays,
    priceThb: Math.max(0, Math.round(Number(draft.priceThb) || 0)),
    customerName,
    customerPhone,
    customerOrgOrDomain: customerOrgOrDomain || 'รอตั้งค่าโดเมน',
    note: draft.note?.trim() || undefined,
    slipDataUrl: draft.slipDataUrl,
    slipFileName: draft.slipFileName?.trim() || undefined,
    status: 'PENDING',
    tenantId: draft.tenantId?.trim() || undefined,
    planId:
      draft.planId === 'starter' || draft.planId === 'pro' || draft.planId === 'enterprise'
        ? draft.planId
        : undefined,
    addOnIds: draft.addOnIds?.filter(
      (id): id is SubscriptionAddOnId =>
        id === 'extra-seats' || id === 'ai-credits'
    ),
    paymentMethod,
    createdAt: todayIso,
    updatedAt: todayIso,
  };

  return {
    ok: true,
    created,
    value: [created, ...existing],
  };
}

export function addManualCodeSubscription(
  existing: CodeSubscriptionItem[],
  draft: ManualCodeSubscriptionDraft,
  todayIso: string = getTodayIsoDateSub()
): {
  ok: boolean;
  error?: string;
  value?: CodeSubscriptionItem[];
  created?: CodeSubscriptionItem;
} {
  const customerName = draft.customerName.trim();
  const customerPhone = draft.customerPhone.trim();
  const productName = draft.productName.trim();
  if (customerName.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อลูกค้า' };
  }
  if (normalizePhoneDigitsHub(customerPhone).length < 9) {
    return { ok: false, error: 'กรุณาระบุเบอร์โทรลูกค้า (9–10 หลัก)' };
  }
  if (!productName) {
    return { ok: false, error: 'กรุณาระบุชื่อระบบ' };
  }
  const billingCycle: SubscriptionBillingCycle =
    draft.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
  const durationDays = getSubscriptionDurationDays(billingCycle);
  const created: CodeSubscriptionItem = {
    id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    subNo: generateNextSubNo(existing),
    productId: draft.productId || 'custom-code',
    productName,
    billingCycle,
    durationDays,
    priceThb: Math.max(0, Math.round(Number(draft.priceThb) || 0)),
    customerName,
    customerPhone,
    customerOrgOrDomain: draft.customerOrgOrDomain.trim() || 'ยังไม่ระบุโดเมน',
    note: draft.note?.trim() || undefined,
    status: 'ACTIVE',
    startDate: todayIso,
    expiryDate: addDaysToIsoDate(todayIso, durationDays),
    createdAt: todayIso,
    updatedAt: todayIso,
  };
  return { ok: true, created, value: [created, ...existing] };
}

export function approveSubscriptionAndExtend(
  list: CodeSubscriptionItem[],
  id: string,
  todayIso: string = getTodayIsoDateSub()
): CodeSubscriptionItem[] {
  return list.map((item) => {
    if (item.id !== id) return item;
    const durationDays = getSubscriptionDurationDays(item.billingCycle);
    const hasFutureExpiry =
      item.expiryDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.expiryDate) &&
      item.expiryDate > todayIso;
    const baseDate = hasFutureExpiry ? item.expiryDate! : todayIso;
    return {
      ...item,
      status: 'ACTIVE',
      durationDays,
      startDate: item.startDate || todayIso,
      expiryDate: addDaysToIsoDate(baseDate, durationDays),
      updatedAt: todayIso,
    };
  });
}

export function extendSubscriptionDays(
  list: CodeSubscriptionItem[],
  id: string,
  extraDays: number,
  todayIso: string = getTodayIsoDateSub()
): CodeSubscriptionItem[] {
  const safeDays = Math.max(1, Math.round(extraDays));
  return list.map((item) => {
    if (item.id !== id) return item;
    const hasFutureExpiry =
      item.expiryDate &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.expiryDate) &&
      item.expiryDate > todayIso;
    const baseDate = hasFutureExpiry ? item.expiryDate! : todayIso;
    return {
      ...item,
      status: 'ACTIVE',
      startDate: item.startDate || todayIso,
      expiryDate: addDaysToIsoDate(baseDate, safeDays),
      updatedAt: todayIso,
    };
  });
}

export function switchSubscriptionBillingCycle(
  list: CodeSubscriptionItem[],
  id: string,
  nextCycle: SubscriptionBillingCycle,
  todayIso: string = getTodayIsoDateSub()
): CodeSubscriptionItem[] {
  return list.map((item) => {
    if (item.id !== id) return item;
    const catalogMatch = CODE_RENTAL_CATALOG.find((p) => p.id === item.productId);
    const nextPrice = catalogMatch
      ? nextCycle === 'YEARLY'
        ? catalogMatch.yearlyPriceThb
        : catalogMatch.monthlyPriceThb
      : nextCycle === 'YEARLY'
        ? Math.round(item.priceThb * 10)
        : Math.max(100, Math.round(item.priceThb / 10));
    return {
      ...item,
      billingCycle: nextCycle,
      durationDays: getSubscriptionDurationDays(nextCycle),
      priceThb: nextPrice,
      updatedAt: todayIso,
    };
  });
}

export function toggleSubscriptionSuspend(
  list: CodeSubscriptionItem[],
  id: string,
  todayIso: string = getTodayIsoDateSub()
): CodeSubscriptionItem[] {
  return list.map((item) => {
    if (item.id !== id) return item;
    const nextStatus: SubscriptionStatus =
      item.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
    return {
      ...item,
      status: nextStatus,
      updatedAt: todayIso,
    };
  });
}

export function deleteCodeSubscription(
  list: CodeSubscriptionItem[],
  id: string
): CodeSubscriptionItem[] {
  return list.filter((item) => item.id !== id);
}

export function lookupSubscriptionsByPhone(
  list: CodeSubscriptionItem[],
  rawPhone: string
): Array<Omit<CodeSubscriptionItem, 'slipDataUrl'>> {
  const digits = normalizePhoneDigitsHub(rawPhone);
  if (digits.length < 9) return [];
  return list
    .filter((item) => normalizePhoneDigitsHub(item.customerPhone) === digits)
    .map(({ slipDataUrl: _hiddenSlip, ...safe }) => safe);
}

export function countPendingSubscriptions(list: CodeSubscriptionItem[]): number {
  return list.filter((item) => item.status === 'PENDING').length;
}

export async function submitSubscriptionRemote(
  apiUrl: string,
  item: CodeSubscriptionItem
): Promise<{ ok: boolean; error?: string }> {
  if (!apiUrl || !/^https:\/\/script\.google\.com\//i.test(apiUrl.trim())) {
    return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL' };
  }
  try {
    const res = await fetchWithTimeout(apiUrl.trim(), {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      body: JSON.stringify({
        action: 'submitSubscription',
        data: {
          subId: item.subNo,
          productId: item.productId,
          productName: item.productName,
          billingCycle: item.billingCycle,
          durationDays: item.durationDays,
          priceThb: item.priceThb,
          customerName: item.customerName,
          phone: item.customerPhone,
          orgOrDomain: item.customerOrgOrDomain,
          note: item.note || '',
          slipFileName: item.slipFileName || '',
          tenant_id: item.tenantId || '',
          planId: item.planId || '',
          addOnIds: item.addOnIds || [],
          paymentMethod: item.paymentMethod || 'PROMPTPAY_QR',
        },
      }),
    });
    if (!res.ok) return { ok: false, error: 'เชื่อมต่อระบบหลังบ้านไม่สำเร็จ' };
    const json = (await res.json()) as { success?: boolean; ok?: boolean; error?: string };
    return { ok: Boolean(json.success || json.ok), error: json.error };
  } catch {
    return { ok: false, error: 'เชื่อมต่อระบบหลังบ้านไม่สำเร็จ' };
  }
}

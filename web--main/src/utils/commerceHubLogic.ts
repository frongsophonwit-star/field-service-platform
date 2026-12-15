import {
  isSafeMediaUrl,
  sanitizeGoogleSheetUrl,
  sanitizeSheetDisplayName,
  validateMotoApiUrl,
} from './motorcycleLogic';
import {
  ConsignmentRatesConfig,
  ConsignmentSubmission,
  DEFAULT_CONSIGNMENT_RATES,
  INITIAL_CONSIGNMENT_SUBMISSIONS,
  sanitizeConsignmentList,
  sanitizeConsignmentRates,
} from './consignmentLogic';
import {
  compressImageFile,
  compressImageWithStorageGuard,
  MAX_ITEM_IMAGES,
} from './imageCompressor';
import {
  generateNextOrderNo,
  generateNextRepairNo,
  normalizeOrderChannel,
  normalizeRepairSourceChannel,
  OrderChannel,
  RepairSourceChannel,
} from './documentNumberEngine';
import { replaceLegacyDemoDomains } from './hubLogic';
import { DEFAULT_HTTP_TIMEOUT_MS, safeFetchJson } from './safeHttp';
import { safeJsonParse } from './safeStorage';

export type SurplusCategory = 'TOOLS' | 'MOTO_PARTS' | 'ELECTRONICS' | 'APPLIANCES';
export type SurplusCondition = 'NEW_OLD_STOCK' | 'USED_GOOD' | 'BENCH_TESTED';
export type SurplusProductStatus = 'AVAILABLE' | 'PENDING_VERIFY' | 'SOLD';
export type SurplusFilter = 'ALL' | SurplusCategory | SurplusProductStatus;

export type SurplusOrderStatus = 'PENDING_SLIP' | 'PACKING' | 'SHIPPED' | 'CANCELLED';

export type RepairJobStatus =
  | 'WAITING_PARCEL'
  | 'PENDING_QUOTE'
  | 'QUOTED_WAIT_SHIP'
  | 'RECEIVED_REPAIRING'
  | 'REPAIRED_UNPAID'
  | 'SHIPPED_BACK'
  | 'CANCELLED';

export type RepairQuoteDecision = 'PENDING' | 'ACCEPTED' | 'CANCELLED';

export const MIN_REPAIR_FAULT_PHOTOS = 1;
export const MAX_REPAIR_FAULT_PHOTOS = 10;

export const REPAIR_PROGRESS_STEPS: RepairJobStatus[] = [
  'WAITING_PARCEL',
  'RECEIVED_REPAIRING',
  'REPAIRED_UNPAID',
  'SHIPPED_BACK',
];

export interface SurplusProduct {
  id: string;
  title: string;
  category: SurplusCategory;
  condition: SurplusCondition;
  conditionLabel: string;
  priceThb: number;
  shippingFeeThb: number;
  quantity: number;
  status: SurplusProductStatus;
  imageUrl: string;
  /** Up to 10 product photos (images[0] is the cover photo matching imageUrl) */
  images?: string[];
  description: string;
  /** Owner-only hidden identification mark / serial number (never exposed to public/customers) */
  secretSerialMark?: string;
  isConsignment?: boolean;
  updatedAt: string;
}

export interface SurplusProductDraft {
  title: string;
  category: SurplusCategory;
  condition: SurplusCondition;
  priceThb: number;
  shippingFeeThb: number;
  quantity: number;
  status: SurplusProductStatus;
  imageUrl: string;
  images?: string[];
  description: string;
  secretSerialMark?: string;
}

export interface SurplusOrder {
  id: string;
  orderNo: string;
  channel?: OrderChannel;
  externalOrderRef?: string;
  productId: string;
  productTitle: string;
  quantity: number;
  itemPriceThb: number;
  shippingFeeThb: number;
  totalThb: number;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  slipDataUrl?: string;
  slipDriveUrl?: string;
  slipFileName?: string;
  status: SurplusOrderStatus;
  trackingNo?: string;
  carrierName?: string;
  createdAt: string;
  updatedAt: string;
  notes?: string;
}

export interface SurplusOrderDraft {
  productId: string;
  channel?: OrderChannel;
  externalOrderRef?: string;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  slipDataUrl: string;
  slipDriveUrl?: string;
  slipFileName?: string;
  notes?: string;
}

export interface ChannelOrderDraft {
  channel: OrderChannel;
  externalOrderRef?: string;
  productId?: string;
  productTitle: string;
  quantity?: number;
  itemPriceThb: number;
  shippingFeeThb?: number;
  customerName: string;
  customerPhone?: string;
  shippingAddress?: string;
  status?: SurplusOrderStatus;
  carrierName?: string;
  trackingNo?: string;
  notes?: string;
}

export interface RepairJob {
  id: string;
  jobNo: string;
  sourceChannel?: RepairSourceChannel;
  externalOrderRef?: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  deviceName: string;
  faultDescription: string;
  /** Customer-uploaded fault/PCB photos (1–7 compressed images) */
  faultPhotos?: string[];
  quoteNote?: string;
  customerQuoteDecision?: RepairQuoteDecision;
  inboundCarrierName?: string;
  inboundTrackingNo?: string;
  inboundSubmittedAt?: string;
  repairDetail?: string;
  repairFeeThb: number;
  returnShippingFeeThb: number;
  status: RepairJobStatus;
  testMediaUrl?: string;
  slipDataUrl?: string;
  slipDriveUrl?: string;
  slipFileName?: string;
  paymentSubmittedAt?: string;
  isPaid: boolean;
  trackingNo?: string;
  carrierName?: string;
  allowPublicShowcase?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RepairJobDraft {
  sourceChannel?: RepairSourceChannel;
  externalOrderRef?: string;
  customerName: string;
  customerPhone: string;
  customerAddress?: string;
  deviceName: string;
  faultDescription: string;
  faultPhotos?: string[];
  quoteNote?: string;
  repairDetail?: string;
  repairFeeThb: number;
  returnShippingFeeThb: number;
  status?: RepairJobStatus;
  testMediaUrl?: string;
  trackingNo?: string;
  carrierName?: string;
  allowPublicShowcase?: boolean;
}

export interface CustomerRepairRequestDraft {
  sourceChannel?: RepairSourceChannel;
  externalOrderRef?: string;
  customerName: string;
  customerPhone: string;
  deviceName: string;
  faultDescription: string;
  faultPhotos: string[];
}

export interface StoredCommerceHubState {
  products: SurplusProduct[];
  orders: SurplusOrder[];
  repairJobs: RepairJob[];
  consignments: ConsignmentSubmission[];
  consignmentRates: ConsignmentRatesConfig;
  commerceApiUrl?: string;
  commerceSheetUrl?: string;
  commerceSheetName?: string;
}

export interface CommerceValidationResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

export const COMMERCE_HUB_STORAGE_KEY = 'sophonwit_commerce_hub_v1';

export const SURPLUS_CATEGORY_LABELS: Record<SurplusCategory, string> = {
  TOOLS: 'เครื่องมือช่าง',
  MOTO_PARTS: 'อะไหล่มอเตอร์ไซค์',
  ELECTRONICS: 'อุปกรณ์ไฟฟ้า/อิเล็กทรอนิกส์',
  APPLIANCES: 'เครื่องใช้ไฟฟ้า',
};

export const SURPLUS_CONDITION_LABELS: Record<SurplusCondition, string> = {
  NEW_OLD_STOCK: 'ของใหม่ค้างสต็อก',
  USED_GOOD: 'มือสองสภาพดี',
  BENCH_TESTED: 'ตรวจเช็กวงจรโดยช่างแล้ว',
};

export const SURPLUS_STATUS_LABELS: Record<SurplusProductStatus, string> = {
  AVAILABLE: 'พร้อมส่ง',
  PENDING_VERIFY: 'รอตรวจสอบยอด',
  SOLD: 'ขายแล้ว',
};

export const ORDER_STATUS_LABELS: Record<SurplusOrderStatus, string> = {
  PENDING_SLIP: 'รอตรวจสอบสลิป',
  PACKING: 'กำลังแพ็กของ',
  SHIPPED: 'จัดส่งแล้ว',
  CANCELLED: 'ยกเลิก / คืนสต็อก',
};

export const REPAIR_STATUS_LABELS: Record<RepairJobStatus, string> = {
  WAITING_PARCEL: 'รอรับพัสดุ',
  PENDING_QUOTE: 'รอประเมินราคา',
  QUOTED_WAIT_SHIP: 'แจ้งราคาแล้ว / รอรับพัสดุ',
  RECEIVED_REPAIRING: 'กำลังซ่อม/เทสต์',
  REPAIRED_UNPAID: 'รอชำระเงิน',
  SHIPPED_BACK: 'ส่งกลับแล้ว',
  CANCELLED: 'ยกเลิกแล้ว',
};

export function normalizeRepairJobStatus(raw?: string): RepairJobStatus {
  switch (String(raw || '').trim()) {
    case 'WAITING_PARCEL':
      return 'WAITING_PARCEL';
    case 'PENDING_QUOTE':
      return 'WAITING_PARCEL';
    case 'QUOTED_WAIT_SHIP':
    case 'INSPECTING_QUOTED':
      return 'WAITING_PARCEL';
    case 'RECEIVED_REPAIRING':
    case 'RECEIVED':
      return 'RECEIVED_REPAIRING';
    case 'REPAIRED_UNPAID':
      return 'REPAIRED_UNPAID';
    case 'SHIPPED_BACK':
      return 'SHIPPED_BACK';
    case 'CANCELLED':
      return 'CANCELLED';
    default:
      return 'WAITING_PARCEL';
  }
}

export function countPendingRepairNotifications(jobs: RepairJob[]): number {
  return jobs.filter(
    (j) =>
      (j.status === 'WAITING_PARCEL' && j.repairFeeThb === 0) ||
      (Boolean(j.paymentSubmittedAt) && !j.isPaid)
  ).length;
}

export const SEVEN_DAY_WARRANTY_TERMS = {
  title: 'เงื่อนไขการรับประกันใจ 7 วัน (โดยช่างเจ้าของร้าน)',
  bullets: [
    'ทดสอบการทำงานจริงบนโต๊ะช่างก่อนแพ็กส่งทุกชิ้น',
    'รับประกันการใช้งาน 7 วัน นับจากวันที่ลูกค้าเซ็นรับพัสดุ',
    'กรุณาถ่ายคลิปวิดีโอต่อเนื่องตอนแกะกล่องพัสดุเพื่อใช้เป็นหลักฐานเคลม',
    'ห้ามแกะดัดแปลงวงจร ตัดต่อสาย หรือต่อไฟผิดขั้ว (กรณีเสียหายจากการใช้งานผิดประเภทไม่อยู่ในเงื่อนไข)',
    'หากพบปัญหาภายใน 7 วัน ส่งกลับมาให้ช่างซ่อมดูแลฟรี หรือคืนเงินตามเงื่อนไข — พ้น 7 วันแล้วสามารถส่งซ่อมราคาพิเศษสำหรับลูกค้าเก่าได้ตลอด',
  ],
};

export function getTodayIsoDateHub(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function normalizePhoneDigitsHub(raw: string): string {
  return String(raw || '').replace(/[^\d]/g, '');
}

export function maskAddressForCustomer(address?: string): string {
  const clean = String(address || '').trim();
  if (!clean) return '—';
  if (clean.length <= 16) return `${clean.slice(0, 6)}***`;
  return `${clean.slice(0, 8)} ••• ${clean.slice(-12)}`;
}

export function formatOrderShippingLabel(order: SurplusOrder): string {
  return [
    `ผู้รับ: ${order.customerName}`,
    `โทร: ${order.customerPhone}`,
    `ที่อยู่จัดส่ง: ${order.shippingAddress}`,
    `สินค้า: ${order.productTitle} (x${order.quantity}) · ออเดอร์ ${order.orderNo}`,
  ].join('\n');
}

export const INITIAL_SURPLUS_PRODUCTS: SurplusProduct[] = [
  {
    id: 'prod-clamp-meter-01',
    title: 'ดิจิทัลแคลมป์มิเตอร์ True-RMS วัดไฟ AC/DC + กระแส',
    category: 'TOOLS',
    condition: 'BENCH_TESTED',
    conditionLabel: SURPLUS_CONDITION_LABELS.BENCH_TESTED,
    priceThb: 1450,
    shippingFeeThb: 60,
    quantity: 1,
    status: 'AVAILABLE',
    imageUrl: '/src/assets/images/gear_clamp_meter_1796403723658.jpg',
    description:
      'แคลมป์มิเตอร์งานช่างไฟฟ้าอาคาร วัดโวลต์/แอมป์ True-RMS แม่นยำ พร้อมสายวัดแท้และถ่านใหม่ คาลิเบรตเทียบมิเตอร์มาตรฐานก่อนส่ง',
    secretSerialMark: 'SN-CLAMP-2601-MARK-R',
    updatedAt: '2026-12-01',
  },
  {
    id: 'prod-moto-ecu-02',
    title: 'กล่องไฟ ECU + ชุดคอยล์หัวเทียนแท้ (Wave / PCX / NMAX)',
    category: 'MOTO_PARTS',
    condition: 'NEW_OLD_STOCK',
    conditionLabel: SURPLUS_CONDITION_LABELS.NEW_OLD_STOCK,
    priceThb: 1890,
    shippingFeeThb: 50,
    quantity: 2,
    status: 'AVAILABLE',
    imageUrl: '/src/assets/images/moto_ecu_coil_kit_1796403725166.jpg',
    description:
      'อะไหล่แท้คัดเก็บงานสต็อก ช่างเช็กค่าความต้านทานคอยล์และขาปลั๊กครบทุกพิน ไม่แตกร้าว พร้อมใช้งานทันที',
    secretSerialMark: 'SN-ECU-9941-UV-DOT',
    updatedAt: '2026-12-01',
  },
  {
    id: 'prod-inverter-pcb-03',
    title: 'บอร์ดควบคุมแอร์อินเวอร์เตอร์ (Inverter PCB) พร้อมฮีตซิงก์ทองแดง',
    category: 'ELECTRONICS',
    condition: 'BENCH_TESTED',
    conditionLabel: SURPLUS_CONDITION_LABELS.BENCH_TESTED,
    priceThb: 1250,
    shippingFeeThb: 60,
    quantity: 1,
    status: 'AVAILABLE',
    imageUrl: '/src/assets/images/elec_inverter_pcb_1796403725662.jpg',
    description:
      'บอร์ดควบคุมแอร์อินเวอร์เตอร์ ผ่านการเปลี่ยนคาปาซิเตอร์เกรด 105°C ใหม่ และทดสอบจ่ายไฟโหลดจริง 24 ชม. บนโต๊ะช่าง',
    secretSerialMark: 'SN-PCB-7732-SEAL-B',
    updatedAt: '2026-12-02',
  },
  {
    id: 'prod-solder-station-04',
    title: 'ชุดหัวแร้งดิจิทัลปรับอุณหภูมิ 200–480°C พร้อมแท่นวางและลวดบัดกรี',
    category: 'TOOLS',
    condition: 'USED_GOOD',
    conditionLabel: SURPLUS_CONDITION_LABELS.USED_GOOD,
    priceThb: 980,
    shippingFeeThb: 60,
    quantity: 1,
    status: 'AVAILABLE',
    imageUrl: '/src/assets/images/gear_soldering_station_1796403726696.jpg',
    description:
      'เครื่องหัวแร้งดิจิทัลทำความร้อนไว คุมอุณหภูมินิ่ง ตรวจเช็กสายกราวด์และเปลี่ยนปลายหัวแร้งใหม่พร้อมใช้งานซ่อมบอร์ด',
    secretSerialMark: 'SN-SLDR-4410-TAG',
    updatedAt: '2026-12-02',
  },
];

export const INITIAL_SURPLUS_ORDERS: SurplusOrder[] = [
  {
    id: 'ord-2026-001',
    orderNo: 'ORD-2601',
    productId: 'prod-moto-ecu-02',
    productTitle: 'กล่องไฟ ECU + ชุดคอยล์หัวเทียนแท้ (Wave / PCX / NMAX)',
    quantity: 1,
    itemPriceThb: 1890,
    shippingFeeThb: 50,
    totalThb: 1940,
    customerName: 'คุณธนกร ศรีสุข',
    customerPhone: '089-412-5580',
    shippingAddress: '88/14 ถ.ลาดพร้าว แขวงจอมพล เขตจตุจักร กรุงเทพฯ 10900',
    status: 'SHIPPED',
    trackingNo: 'TH0126894412A',
    carrierName: 'Flash Express',
    createdAt: '2026-11-28',
    updatedAt: '2026-11-29',
    notes: 'ทดสอบคอยล์และแพ็กกันกระแทก 2 ชั้นเรียบร้อย',
  },
];

export const INITIAL_REPAIR_JOBS: RepairJob[] = [
  {
    id: 'rep-2026-001',
    jobNo: 'REP-2601',
    customerName: 'คุณธนกร ศรีสุข',
    customerPhone: '089-412-5580',
    customerAddress: '88/14 ถ.ลาดพร้าว แขวงจอมพล เขตจตุจักร กรุงเทพฯ 10900',
    deviceName: 'บอร์ดคอยล์ร้อนแอร์ Inverter Daikin 18,000 BTU',
    faultDescription: 'เปิดไม่ติด ไฟสถานะไม่กระพริบ คาดว่าภาคจ่ายไฟสวิตชิ่งช็อตจากไฟตก',
    repairDetail:
      'เปลี่ยนไอซีสวิตชิ่ง + คาปาซิเตอร์ฟิลเตอร์ 450V + เช็กฟิวส์และไดโอดบริดจ์ พร้อมรันทดสอบโหลดจริงผ่านเรียบร้อย',
    repairFeeThb: 850,
    returnShippingFeeThb: 60,
    status: 'REPAIRED_UNPAID',
    testMediaUrl: '/src/assets/images/elec_inverter_pcb_1796403725662.jpg',
    isPaid: false,
    createdAt: '2026-12-01',
    updatedAt: '2026-12-04',
  },
  {
    id: 'rep-2026-002',
    jobNo: 'REP-2602',
    customerName: 'คุณปิยะพงษ์ วัฒนา',
    customerPhone: '092-670-1143',
    customerAddress: '45/7 ต.บางกระสอ อ.เมือง จ.นนทบุรี 11000',
    deviceName: 'บอร์ดควบคุมเครื่องซักผ้าฝาหน้า LG Direct Drive',
    faultDescription: 'ขึ้นโค้ด Error ไฟไม่จ่ายเข้าปั๊มน้ำทิ้ง',
    repairDetail: 'เปลี่ยนไตรแอกคุมปั๊มน้ำ + ย้ำตะกั่วจุดหลวมและเคลือบน้ำยากันชื้น PCB',
    repairFeeThb: 750,
    returnShippingFeeThb: 60,
    status: 'SHIPPED_BACK',
    testMediaUrl: '/src/assets/images/elec_inverter_pcb_1796403725662.jpg',
    isPaid: true,
    trackingNo: 'EF882104559TH',
    carrierName: 'ไปรษณีย์ไทย EMS',
    createdAt: '2026-11-24',
    updatedAt: '2026-11-27',
  },
];

export function getDefaultCommerceHubState(): StoredCommerceHubState {
  return {
    products: INITIAL_SURPLUS_PRODUCTS,
    orders: INITIAL_SURPLUS_ORDERS,
    repairJobs: INITIAL_REPAIR_JOBS,
    consignments: INITIAL_CONSIGNMENT_SUBMISSIONS,
    consignmentRates: DEFAULT_CONSIGNMENT_RATES,
    commerceApiUrl: undefined,
    commerceSheetUrl: undefined,
    commerceSheetName: undefined,
  };
}

export function parseStoredCommerceHubState(raw: string | null): StoredCommerceHubState {
  const fallback = getDefaultCommerceHubState();
  if (!raw) return fallback;
  const parsed = safeJsonParse<Partial<StoredCommerceHubState> | null>(raw, null);
  if (!parsed || typeof parsed !== 'object') return fallback;
  try {
    const merged = { ...fallback, ...parsed };
    const products =
      Array.isArray(merged.products)
        ? merged.products
            .filter((p) => p && typeof p.id === 'string' && typeof p.title === 'string')
            .map((p) => {
              const safeMain = isSafeMediaUrl(p.imageUrl)
                ? p.imageUrl
                : fallback.products[0].imageUrl;
              const safeImages = Array.isArray(p.images)
                ? p.images
                    .filter((u): u is string => typeof u === 'string' && isSafeMediaUrl(u))
                    .slice(0, MAX_ITEM_IMAGES)
                : undefined;
              return {
                ...p,
                imageUrl: safeImages && safeImages.length > 0 ? safeImages[0] : safeMain,
                images: safeImages && safeImages.length > 0 ? safeImages : undefined,
                conditionLabel:
                  p.conditionLabel ||
                  SURPLUS_CONDITION_LABELS[p.condition] ||
                  SURPLUS_CONDITION_LABELS.BENCH_TESTED,
              };
            })
        : fallback.products;

    const orders =     Array.isArray(merged.orders)
      ? merged.orders
          .filter((o) => o && typeof o.id === 'string' && typeof o.orderNo === 'string')
          .map((o) => ({
            ...o,
            channel: normalizeOrderChannel(o.channel),
            externalOrderRef: o.externalOrderRef?.trim() || undefined,
            slipDataUrl:
              o.slipDataUrl && isSafeMediaUrl(o.slipDataUrl) ? o.slipDataUrl : undefined,
            slipDriveUrl:
              o.slipDriveUrl && validateMotoApiUrl(o.slipDriveUrl).ok
                ? o.slipDriveUrl
                : undefined,
          }))
      : fallback.orders;

    const repairJobs =     Array.isArray(merged.repairJobs)
      ? merged.repairJobs
          .filter((r) => r && typeof r.id === 'string' && typeof r.jobNo === 'string')
          .map((r) => ({
            ...r,
            sourceChannel: normalizeRepairSourceChannel(r.sourceChannel),
            externalOrderRef: r.externalOrderRef?.trim() || undefined,
            status: normalizeRepairJobStatus(r.status),
            faultPhotos: Array.isArray(r.faultPhotos)
              ? r.faultPhotos
                  .filter((u): u is string => typeof u === 'string' && isSafeMediaUrl(u))
                  .slice(0, MAX_REPAIR_FAULT_PHOTOS)
              : undefined,
            testMediaUrl:
              r.testMediaUrl && isSafeMediaUrl(r.testMediaUrl, true)
                ? r.testMediaUrl
                : undefined,
            slipDataUrl:
              r.slipDataUrl && isSafeMediaUrl(r.slipDataUrl) ? r.slipDataUrl : undefined,
            slipDriveUrl:
              r.slipDriveUrl && validateMotoApiUrl(r.slipDriveUrl).ok
                ? r.slipDriveUrl
                : undefined,
            allowPublicShowcase: Boolean(r.allowPublicShowcase),
          }))
      : fallback.repairJobs;

    const repairedApiUrl =
      typeof merged.commerceApiUrl === 'string'
        ? replaceLegacyDemoDomains(merged.commerceApiUrl)
        : undefined;
    const validUrl =
      repairedApiUrl && validateMotoApiUrl(repairedApiUrl).ok
        ? validateMotoApiUrl(repairedApiUrl).value || undefined
        : undefined;

    return {
      products,
      orders,
      repairJobs,
      consignments: sanitizeConsignmentList(merged.consignments),
      consignmentRates: sanitizeConsignmentRates(merged.consignmentRates),
      commerceApiUrl: validUrl,
      commerceSheetUrl: sanitizeGoogleSheetUrl(merged.commerceSheetUrl),
      commerceSheetName: sanitizeSheetDisplayName(merged.commerceSheetName),
    };
  } catch {
    return fallback;
  }
}

export function filterSurplusProducts(
  products: SurplusProduct[],
  filter: SurplusFilter
): SurplusProduct[] {
  if (filter === 'ALL') return products;
  if (filter === 'TOOLS' || filter === 'MOTO_PARTS' || filter === 'ELECTRONICS' || filter === 'APPLIANCES') {
    return products.filter((p) => p.category === filter);
  }
  return products.filter((p) => p.status === filter);
}

export function validateSurplusProductDraft(
  draft: SurplusProductDraft
): CommerceValidationResult<Omit<SurplusProduct, 'id'>> {
  const title = draft.title.trim();
  const priceThb = Math.round(Number(draft.priceThb));
  const shippingFeeThb = Math.round(Number(draft.shippingFeeThb));
  const quantity = Math.round(Number(draft.quantity));
  const sanitizedImages = Array.isArray(draft.images)
    ? draft.images
        .map((u) => (typeof u === 'string' ? u.trim() : ''))
        .filter((u) => u.length > 0 && isSafeMediaUrl(u))
        .slice(0, MAX_ITEM_IMAGES)
    : [];
  const imageUrl =
    sanitizedImages.length > 0 ? sanitizedImages[0] : draft.imageUrl.trim();
  const finalImages =
    sanitizedImages.length > 0
      ? sanitizedImages
      : imageUrl && isSafeMediaUrl(imageUrl)
        ? [imageUrl]
        : [];

  if (title.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อสินค้า' };
  }
  if (!Number.isFinite(priceThb) || priceThb <= 0) {
    return { ok: false, error: 'ราคาสินค้าต้องมากกว่า 0 บาท' };
  }
  if (!Number.isFinite(shippingFeeThb) || shippingFeeThb < 0) {
    return { ok: false, error: 'ค่าจัดส่งต้องตั้งแต่ 0 บาทขึ้นไป' };
  }
  if (!Number.isFinite(quantity) || quantity < 0) {
    return { ok: false, error: 'จำนวนชิ้นต้องตั้งแต่ 0 ขึ้นไป' };
  }
  if (!isSafeMediaUrl(imageUrl)) {
    return { ok: false, error: 'รูปสินค้าต้องเป็นรูปอัปโหลด หรือลิงก์ https:// ที่ปลอดภัย' };
  }

  return {
    ok: true,
    value: {
      title,
      category: draft.category,
      condition: draft.condition,
      conditionLabel:
        SURPLUS_CONDITION_LABELS[draft.condition] || SURPLUS_CONDITION_LABELS.BENCH_TESTED,
      priceThb,
      shippingFeeThb,
      quantity,
      status: quantity === 0 ? 'SOLD' : draft.status,
      imageUrl,
      images: finalImages.length > 0 ? finalImages : undefined,
      description:
        draft.description.trim() ||
        'ตรวจเช็กและทดสอบการใช้งานจริงบนโต๊ะช่างก่อนส่งทุกชิ้น รับประกันใจ 7 วัน',
      secretSerialMark: draft.secretSerialMark?.trim() || undefined,
      updatedAt: getTodayIsoDateHub(),
    },
  };
}

export function addSurplusProduct(
  products: SurplusProduct[],
  draft: SurplusProductDraft,
  idGen: () => string = () => `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): CommerceValidationResult<SurplusProduct[]> {
  const valid = validateSurplusProductDraft(draft);
  if (!valid.ok || !valid.value) return { ok: false, error: valid.error };
  return {
    ok: true,
    value: [{ id: idGen(), ...valid.value }, ...products],
  };
}

export function updateSurplusProduct(
  products: SurplusProduct[],
  id: string,
  draft: SurplusProductDraft
): CommerceValidationResult<SurplusProduct[]> {
  const valid = validateSurplusProductDraft(draft);
  if (!valid.ok || !valid.value) return { ok: false, error: valid.error };
  if (!products.some((p) => p.id === id)) {
    return { ok: false, error: 'ไม่พบสินค้าที่ต้องการแก้ไข' };
  }
  return {
    ok: true,
    value: products.map((p) => (p.id === id ? { ...p, ...valid.value! } : p)),
  };
}

export function deleteSurplusProduct(
  products: SurplusProduct[],
  id: string
): SurplusProduct[] {
  return products.filter((p) => p.id !== id);
}

/**
 * Anti-Fraud Stock Lock:
 * Creates a PENDING_SLIP order and immediately locks the product to PENDING_VERIFY
 * so no second buyer can double-order, without marking it permanently SOLD until owner verifies money.
 */
export function createSurplusOrderWithStockLock(
  products: SurplusProduct[],
  orders: SurplusOrder[],
  draft: SurplusOrderDraft
): CommerceValidationResult<{
  products: SurplusProduct[];
  orders: SurplusOrder[];
  createdOrder: SurplusOrder;
}> {
  const product = products.find((p) => p.id === draft.productId);
  if (!product) {
    return { ok: false, error: 'ไม่พบรายการสินค้าที่ต้องการสั่งซื้อ' };
  }
  if (product.status !== 'AVAILABLE' || product.quantity <= 0) {
    return {
      ok: false,
      error:
        product.status === 'PENDING_VERIFY'
          ? 'สินค้านี้กำลังรอตรวจสอบยอดโอนจากลูกค้ารายก่อนหน้า'
          : 'ขออภัย สินค้านี้ขายแล้ว',
    };
  }

  const customerName = draft.customerName.trim();
  const customerPhone = draft.customerPhone.trim();
  const phoneDigits = normalizePhoneDigitsHub(customerPhone);
  const shippingAddress = draft.shippingAddress.trim();

  if (customerName.length < 2) {
    return { ok: false, error: 'กรุณากรอกชื่อ-นามสกุลผู้รับ' };
  }
  if (phoneDigits.length < 9) {
    return { ok: false, error: 'กรุณากรอกเบอร์โทรศัพท์ที่ติดต่อได้ (9–10 หลัก)' };
  }
  if (shippingAddress.length < 8) {
    return { ok: false, error: 'กรุณากรอกที่อยู่จัดส่งให้ครบถ้วน' };
  }
  if (!draft.slipDataUrl || !isSafeMediaUrl(draft.slipDataUrl)) {
    return { ok: false, error: 'กรุณาแนบรูปสลิปโอนเงินเพื่อล็อกสินค้าและส่งตรวจสอบยอด' };
  }

  const today = getTodayIsoDateHub();
  const channel = normalizeOrderChannel(draft.channel);
  const orderNo = generateNextOrderNo(
    orders.map((o) => o.orderNo),
    channel
  );
  const createdOrder: SurplusOrder = {
    id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    orderNo,
    channel,
    externalOrderRef: draft.externalOrderRef?.trim() || undefined,
    productId: product.id,
    productTitle: product.title,
    quantity: 1,
    itemPriceThb: product.priceThb,
    shippingFeeThb: product.shippingFeeThb,
    totalThb: product.priceThb + product.shippingFeeThb,
    customerName,
    customerPhone,
    shippingAddress,
    slipDataUrl: draft.slipDataUrl,
    slipDriveUrl:
      draft.slipDriveUrl && validateMotoApiUrl(draft.slipDriveUrl).ok
        ? draft.slipDriveUrl
        : undefined,
    slipFileName: draft.slipFileName?.trim() || undefined,
    status: 'PENDING_SLIP',
    createdAt: today,
    updatedAt: today,
    notes: draft.notes?.trim() || undefined,
  };

  const nextProducts = products.map((p) =>
    p.id === product.id
      ? {
          ...p,
          status: 'PENDING_VERIFY' as const,
          updatedAt: today,
        }
      : p
  );

  return {
    ok: true,
    value: {
      products: nextProducts,
      orders: [createdOrder, ...orders],
      createdOrder,
    },
  };
}

/**
 * Multi-channel Order Creator for Web Store, Car/Vehicle Sales, Shopee, Lazada & LINE/Walk-in.
 * Auto-runs gap-safe sequential order numbers per channel (ORD/CAR/SHP/LZD/POS)
 * and optionally deducts linked inventory stock automatically.
 */
export function createChannelOrder(
  products: SurplusProduct[],
  orders: SurplusOrder[],
  draft: ChannelOrderDraft
): CommerceValidationResult<{
  products: SurplusProduct[];
  orders: SurplusOrder[];
  createdOrder: SurplusOrder;
}> {
  const channel = normalizeOrderChannel(draft.channel);
  const linkedProduct = draft.productId
    ? products.find((p) => p.id === draft.productId) ?? null
    : null;

  const productTitle = (draft.productTitle || linkedProduct?.title || '').trim();
  const customerName = draft.customerName.trim();
  const customerPhone = (draft.customerPhone || '').trim();
  const externalOrderRef = (draft.externalOrderRef || '').trim();
  const quantity = Math.max(1, Math.floor(Number(draft.quantity) || 1));
  const itemPriceThb = Math.max(
    0,
    Math.round(Number(draft.itemPriceThb ?? linkedProduct?.priceThb ?? 0))
  );
  const shippingFeeThb = Math.max(
    0,
    Math.round(Number(draft.shippingFeeThb ?? linkedProduct?.shippingFeeThb ?? 0))
  );

  if (productTitle.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อสินค้าหรือรุ่นรถ' };
  }
  if (customerName.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อลูกค้า' };
  }
  if (itemPriceThb <= 0) {
    return { ok: false, error: 'กรุณาระบุราคาขายมากกว่า 0 บาท' };
  }
  const isMarketplace = channel === 'SHOPEE' || channel === 'LAZADA';
  if (!isMarketplace && normalizePhoneDigitsHub(customerPhone).length < 9 && !externalOrderRef) {
    return { ok: false, error: 'กรุณากรอกเบอร์โทรศัพท์ลูกค้าหรือเลขอ้างอิงคำสั่งซื้อ' };
  }
  if (linkedProduct && linkedProduct.quantity < quantity) {
    return {
      ok: false,
      error: `สต็อกสินค้าคงเหลือไม่เพียงพอ (เหลือ ${linkedProduct.quantity} ชิ้น)`,
    };
  }

  const today = getTodayIsoDateHub();
  const orderNo = generateNextOrderNo(
    orders.map((o) => o.orderNo),
    channel
  );
  const trackingNo = (draft.trackingNo || '').trim() || undefined;
  const resolvedStatus: SurplusOrderStatus =
    draft.status ??
    (trackingNo ? 'SHIPPED' : isMarketplace ? 'PACKING' : 'PENDING_SLIP');

  const createdOrder: SurplusOrder = {
    id: `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    orderNo,
    channel,
    externalOrderRef: externalOrderRef || undefined,
    productId: linkedProduct?.id ?? `ext-${channel.toLowerCase()}`,
    productTitle,
    quantity,
    itemPriceThb,
    shippingFeeThb,
    totalThb: itemPriceThb * quantity + shippingFeeThb,
    customerName,
    customerPhone: customerPhone || (externalOrderRef ? `REF:${externalOrderRef}` : '-'),
    shippingAddress:
      draft.shippingAddress?.trim() ||
      (isMarketplace ? `จัดส่งตามใบปะหน้า ${channel}` : 'รับหน้าร้าน / นัดส่งมอบ'),
    status: resolvedStatus,
    carrierName: draft.carrierName?.trim() || undefined,
    trackingNo,
    createdAt: today,
    updatedAt: today,
    notes: draft.notes?.trim() || undefined,
  };

  let nextProducts = products;
  if (linkedProduct) {
    const deductNow = resolvedStatus === 'PACKING' || resolvedStatus === 'SHIPPED';
    nextProducts = products.map((p) => {
      if (p.id !== linkedProduct.id) return p;
      if (deductNow) {
        const nextQty = Math.max(0, p.quantity - quantity);
        return {
          ...p,
          quantity: nextQty,
          status: nextQty <= 0 ? ('SOLD' as const) : ('AVAILABLE' as const),
          updatedAt: today,
        };
      }
      return {
        ...p,
        status: 'PENDING_VERIFY' as const,
        updatedAt: today,
      };
    });
  }

  return {
    ok: true,
    value: {
      products: nextProducts,
      orders: [createdOrder, ...orders],
      createdOrder,
    },
  };
}

/**
 * Owner verifies real bank deposit -> confirms order (PACKING) & decrements stock.
 * Marks product SOLD if quantity reaches 0, otherwise returns it to AVAILABLE for remaining units.
 */
export function confirmSurplusOrderPayment(
  products: SurplusProduct[],
  orders: SurplusOrder[],
  orderId: string
): { products: SurplusProduct[]; orders: SurplusOrder[] } {
  const order = orders.find((o) => o.id === orderId);
  if (!order || order.status !== 'PENDING_SLIP') {
    return { products, orders };
  }
  const today = getTodayIsoDateHub();
  const nextOrders = orders.map((o) =>
    o.id === orderId ? { ...o, status: 'PACKING' as const, updatedAt: today } : o
  );
  const nextProducts = products.map((p) => {
    if (p.id !== order.productId) return p;
    const nextQty = Math.max(0, p.quantity - order.quantity);
    return {
      ...p,
      quantity: nextQty,
      status: nextQty <= 0 ? ('SOLD' as const) : ('AVAILABLE' as const),
      updatedAt: today,
    };
  });
  return { products: nextProducts, orders: nextOrders };
}

/**
 * Owner rejects fake/unpaid slip -> marks order CANCELLED and restores product status to AVAILABLE.
 */
export function cancelSurplusOrderAndRestoreStock(
  products: SurplusProduct[],
  orders: SurplusOrder[],
  orderId: string,
  reason = 'ยกเลิกออเดอร์ / ไม่พบยอดโอนและคืนสต็อกแล้ว'
): { products: SurplusProduct[]; orders: SurplusOrder[] } {
  const order = orders.find((o) => o.id === orderId);
  if (!order || order.status === 'CANCELLED') {
    return { products, orders };
  }
  const today = getTodayIsoDateHub();
  const wasDeducted = order.status === 'PACKING' || order.status === 'SHIPPED';

  const nextOrders = orders.map((o) =>
    o.id === orderId
      ? {
          ...o,
          status: 'CANCELLED' as const,
          notes: reason,
          updatedAt: today,
        }
      : o
  );

  const nextProducts = products.map((p) => {
    if (p.id !== order.productId) return p;
    const restoredQty = wasDeducted ? p.quantity + order.quantity : Math.max(1, p.quantity);
    return {
      ...p,
      quantity: restoredQty,
      status: 'AVAILABLE' as const,
      updatedAt: today,
    };
  });

  return { products: nextProducts, orders: nextOrders };
}

export function updateSurplusOrderTracking(
  orders: SurplusOrder[],
  orderId: string,
  trackingNo: string,
  carrierName?: string
): SurplusOrder[] {
  const cleanTrack = trackingNo.trim();
  const today = getTodayIsoDateHub();
  return orders.map((o) =>
    o.id === orderId
      ? {
          ...o,
          trackingNo: cleanTrack || undefined,
          carrierName: carrierName?.trim() || o.carrierName || 'ขนส่งพัสดุ',
          status: cleanTrack && o.status !== 'CANCELLED' ? ('SHIPPED' as const) : o.status,
          updatedAt: today,
        }
      : o
  );
}

export function addRepairJob(
  jobs: RepairJob[],
  draft: RepairJobDraft,
  idGen: () => string = () => `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): CommerceValidationResult<RepairJob[]> {
  const customerName = draft.customerName.trim();
  const customerPhone = draft.customerPhone.trim();
  const deviceName = draft.deviceName.trim();
  const faultDescription = draft.faultDescription.trim();
  const repairFeeThb = Math.max(0, Math.round(Number(draft.repairFeeThb) || 0));
  const returnShippingFeeThb = Math.max(
    0,
    Math.round(Number(draft.returnShippingFeeThb) || 0)
  );

  if (customerName.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อลูกค้า' };
  }
  if (normalizePhoneDigitsHub(customerPhone).length < 9) {
    return { ok: false, error: 'กรุณาระบุเบอร์โทรศัพท์ลูกค้าให้ถูกต้อง' };
  }
  if (deviceName.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่ออุปกรณ์ / บอร์ดที่ส่งซ่อม' };
  }
  if (faultDescription.length < 2) {
    return { ok: false, error: 'กรุณาระบุอาการเสียเบื้องต้น' };
  }

  const testMediaUrl = draft.testMediaUrl?.trim();
  if (testMediaUrl && !isSafeMediaUrl(testMediaUrl, true)) {
    return { ok: false, error: 'ลิงก์คลิป/รูปทดสอบต้องเป็น https:// หรือรูปอัปโหลดที่ปลอดภัย' };
  }

  const safeFaultPhotos = Array.isArray(draft.faultPhotos)
    ? draft.faultPhotos
        .filter((u) => typeof u === 'string' && isSafeMediaUrl(u))
        .slice(0, MAX_REPAIR_FAULT_PHOTOS)
    : undefined;

  const today = getTodayIsoDateHub();
  const jobNo = generateNextRepairNo(jobs.map((j) => j.jobNo));
  const created: RepairJob = {
    id: idGen(),
    jobNo,
    sourceChannel: normalizeRepairSourceChannel(draft.sourceChannel),
    externalOrderRef: draft.externalOrderRef?.trim() || undefined,
    customerName,
    customerPhone,
    customerAddress: draft.customerAddress?.trim() || undefined,
    deviceName,
    faultDescription,
    faultPhotos: safeFaultPhotos && safeFaultPhotos.length > 0 ? safeFaultPhotos : undefined,
    quoteNote: draft.quoteNote?.trim() || undefined,
    customerQuoteDecision: 'PENDING',
    repairDetail: draft.repairDetail?.trim() || undefined,
    repairFeeThb,
    returnShippingFeeThb,
    status: draft.status ? normalizeRepairJobStatus(draft.status) : 'RECEIVED_REPAIRING',
    testMediaUrl: testMediaUrl || undefined,
    isPaid: false,
    trackingNo: draft.trackingNo?.trim() || undefined,
    carrierName: draft.carrierName?.trim() || undefined,
    createdAt: today,
    updatedAt: today,
  };

  return { ok: true, value: [created, ...jobs] };
}

export function createCustomerRepairRequest(
  jobs: RepairJob[],
  draft: CustomerRepairRequestDraft,
  idGen: () => string = () => `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
): { ok: boolean; value?: RepairJob[]; created?: RepairJob; error?: string } {
  const customerName = draft.customerName.trim();
  const customerPhone = draft.customerPhone.trim();
  const deviceName = draft.deviceName.trim();
  const faultDescription = draft.faultDescription.trim();
  const safePhotos = (draft.faultPhotos || []).filter(
    (url) => typeof url === 'string' && isSafeMediaUrl(url)
  );

  if (customerName.length < 2) {
    return { ok: false, error: 'กรุณาระบุชื่อ-นามสกุล' };
  }
  if (normalizePhoneDigitsHub(customerPhone).length < 9) {
    return { ok: false, error: 'กรุณาระบุเบอร์โทรศัพท์ 9–10 หลักเพื่อใช้ติดตามสถานะ' };
  }
  if (deviceName.length < 2) {
    return { ok: false, error: 'กรุณาระบุรุ่นเครื่องใช้ไฟฟ้าหรือชนิดบอร์ดอิเล็กทรอนิกส์' };
  }
  if (faultDescription.length < 4) {
    return { ok: false, error: 'กรุณาอธิบายอาการเสียเบื้องต้น' };
  }
  if (safePhotos.length < MIN_REPAIR_FAULT_PHOTOS) {
    return {
      ok: false,
      error: `กรุณาแนบรูปภาพจุดเสียหรือบอร์ดอย่างน้อย ${MIN_REPAIR_FAULT_PHOTOS} รูป (แนะนำ 5–7 รูป สูงสุด ${MAX_REPAIR_FAULT_PHOTOS} รูป)`,
    };
  }
  if (safePhotos.length > MAX_REPAIR_FAULT_PHOTOS) {
    return {
      ok: false,
      error: `แนบรูปภาพได้สูงสุดไม่เกิน ${MAX_REPAIR_FAULT_PHOTOS} รูปครับ`,
    };
  }

  const today = getTodayIsoDateHub();
  const jobNo = generateNextRepairNo(jobs.map((j) => j.jobNo));
  const created: RepairJob = {
    id: idGen(),
    jobNo,
    sourceChannel: normalizeRepairSourceChannel(draft.sourceChannel),
    externalOrderRef: draft.externalOrderRef?.trim() || undefined,
    customerName,
    customerPhone,
    deviceName,
    faultDescription,
    faultPhotos: safePhotos.slice(0, MAX_REPAIR_FAULT_PHOTOS),
    customerQuoteDecision: 'PENDING',
    repairFeeThb: 0,
    returnShippingFeeThb: 60,
    status: 'WAITING_PARCEL',
    isPaid: false,
    createdAt: today,
    updatedAt: today,
  };

  return { ok: true, value: [created, ...jobs], created };
}

export function submitRepairInboundTrackingLocal(
  jobs: RepairJob[],
  jobId: string,
  phone: string,
  input: { inboundTrackingNo: string; inboundCarrierName?: string }
): CommerceValidationResult<RepairJob[]> {
  const cleanTrack = input.inboundTrackingNo.trim();
  if (cleanTrack.length < 4) {
    return { ok: false, error: 'กรุณากรอกเลขพัสดุขาเข้าอย่างน้อย 4 ตัวอักษร' };
  }
  const phoneDigits = normalizePhoneDigitsHub(phone);
  const target = jobs.find(
    (j) => j.id === jobId && normalizePhoneDigitsHub(j.customerPhone) === phoneDigits
  );
  if (!target) {
    return { ok: false, error: 'ไม่พบใบงานซ่อมที่ตรงกับเบอร์โทรศัพท์นี้' };
  }
  if (target.status === 'CANCELLED') {
    return { ok: false, error: 'ใบงานนี้ถูกยกเลิกแล้ว ไม่สามารถส่งเลขพัสดุได้' };
  }
  const today = getTodayIsoDateHub();
  return {
    ok: true,
    value: jobs.map((j) =>
      j.id === jobId
        ? {
            ...j,
            customerQuoteDecision: 'ACCEPTED',
            inboundTrackingNo: cleanTrack.slice(0, 60),
            inboundCarrierName: input.inboundCarrierName?.trim().slice(0, 60) || 'ขนส่งพัสดุ',
            inboundSubmittedAt: today,
            updatedAt: today,
          }
        : j
    ),
  };
}

export function cancelRepairByCustomerLocal(
  jobs: RepairJob[],
  jobId: string,
  phone: string
): CommerceValidationResult<RepairJob[]> {
  const phoneDigits = normalizePhoneDigitsHub(phone);
  const target = jobs.find(
    (j) => j.id === jobId && normalizePhoneDigitsHub(j.customerPhone) === phoneDigits
  );
  if (!target) {
    return { ok: false, error: 'ไม่พบใบงานซ่อมที่ตรงกับเบอร์โทรศัพท์นี้' };
  }
  if (target.status === 'REPAIRED_UNPAID' || target.status === 'SHIPPED_BACK') {
    return { ok: false, error: 'ไม่สามารถยกเลิกใบซ่อมที่ซ่อมเสร็จหรือจัดส่งกลับแล้วได้' };
  }
  const today = getTodayIsoDateHub();
  return {
    ok: true,
    value: jobs.map((j) =>
      j.id === jobId
        ? {
            ...j,
            customerQuoteDecision: 'CANCELLED',
            status: 'CANCELLED',
            updatedAt: today,
          }
        : j
    ),
  };
}

export function updateRepairJob(
  jobs: RepairJob[],
  jobId: string,
  patch: Partial<
    Pick<
      RepairJob,
      | 'status'
      | 'quoteNote'
      | 'repairDetail'
      | 'repairFeeThb'
      | 'returnShippingFeeThb'
      | 'testMediaUrl'
      | 'isPaid'
      | 'trackingNo'
      | 'carrierName'
      | 'allowPublicShowcase'
    >
  >
): RepairJob[] {
  const today = getTodayIsoDateHub();
  return jobs.map((j) => {
    if (j.id !== jobId) return j;
    const safeMedia =
      patch.testMediaUrl !== undefined
        ? patch.testMediaUrl && isSafeMediaUrl(patch.testMediaUrl, true)
          ? patch.testMediaUrl.trim()
          : undefined
        : j.testMediaUrl;
    const nextTracking =
      patch.trackingNo !== undefined ? patch.trackingNo.trim() || undefined : j.trackingNo;
    return {
      ...j,
      ...patch,
      testMediaUrl: safeMedia,
      trackingNo: nextTracking,
      status:
        patch.status
          ? normalizeRepairJobStatus(patch.status)
          : nextTracking && j.status === 'REPAIRED_UNPAID'
            ? 'SHIPPED_BACK'
            : j.status,
      updatedAt: today,
    };
  });
}

export function submitRepairPaymentSlipLocal(
  jobs: RepairJob[],
  jobId: string,
  input: { slipDataUrl: string; slipDriveUrl?: string; slipFileName?: string }
): CommerceValidationResult<RepairJob[]> {
  if (!input.slipDataUrl || !isSafeMediaUrl(input.slipDataUrl)) {
    return { ok: false, error: 'กรุณาแนบรูปสลิปโอนเงินที่ถูกต้อง' };
  }
  const today = getTodayIsoDateHub();
  return {
    ok: true,
    value: jobs.map((j) =>
      j.id === jobId
        ? {
            ...j,
            slipDataUrl: input.slipDataUrl,
            slipDriveUrl:
              input.slipDriveUrl && validateMotoApiUrl(input.slipDriveUrl).ok
                ? input.slipDriveUrl
                : j.slipDriveUrl,
            slipFileName: input.slipFileName?.trim() || undefined,
            paymentSubmittedAt: today,
            updatedAt: today,
          }
        : j
    ),
  };
}

export function deleteRepairJob(jobs: RepairJob[], jobId: string): RepairJob[] {
  return jobs.filter((j) => j.id !== jobId);
}

/**
 * Customer Tracking Portal Lookup by Phone Number (Sanitized — zero leak of other customers or secret serial marks)
 */
export function lookupCustomerTrackingByPhone(
  orders: SurplusOrder[],
  repairJobs: RepairJob[],
  phoneInput: string
): {
  orders: Array<Omit<SurplusOrder, 'shippingAddress'> & { maskedAddress: string }>;
  repairJobs: Array<Omit<RepairJob, 'customerAddress'>>;
} {
  const digits = normalizePhoneDigitsHub(phoneInput);
  if (digits.length < 9) {
    return { orders: [], repairJobs: [] };
  }

  const safeOrders = Array.isArray(orders) ? orders : [];
  const safeRepairs = Array.isArray(repairJobs) ? repairJobs : [];

  const matchedOrders = safeOrders
    .filter((o) => o && normalizePhoneDigitsHub(o.customerPhone || '') === digits)
    .map(({ shippingAddress, ...rest }) => ({
      ...rest,
      maskedAddress: maskAddressForCustomer(shippingAddress || ''),
    }));

  const matchedRepairs = safeRepairs
    .filter((r) => r && normalizePhoneDigitsHub(r.customerPhone || '') === digits)
    .map(({ customerAddress: _hiddenAddr, ...rest }) => rest);

  return { orders: matchedOrders, repairJobs: matchedRepairs };
}

/**
 * Compresses an uploaded image file cleanly on the client via HTML5 Canvas (`imageCompressor.ts`)
 * maxWidth 1280px, JPEG quality 0.78 (target ~300-450KB) so mobile uploads stay fast & lightweight.
 */
export async function compressImageFileToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.72
): Promise<{
  ok: boolean;
  dataUrl?: string;
  originalBytes?: number;
  compressedBytes?: number;
  savedPercent?: number;
  summaryText?: string;
  usedStrictFallback?: boolean;
  error?: string;
}> {
  const res =
    maxDimension === 960 && quality === 0.72
      ? await compressImageWithStorageGuard(file)
      : await compressImageFile(file, {
          maxWidth: maxDimension,
          maxHeight: maxDimension,
          quality,
          maxTargetBytes: 280 * 1024,
        });
  if (!res.ok || !res.dataUrl || !isSafeMediaUrl(res.dataUrl)) {
    return { ok: false, error: res.error || 'ไฟล์รูปภาพไม่ถูกต้อง' };
  }
  return {
    ok: true,
    dataUrl: res.dataUrl,
    originalBytes: res.originalBytes,
    compressedBytes: res.compressedBytes,
    savedPercent: res.savedPercent,
    summaryText: res.summaryText,
    usedStrictFallback: Boolean(
      'usedStrictFallback' in res && res.usedStrictFallback
    ),
  };
}

/**
 * Generates a complete, production-ready Google Apps Script (Code.gs) for the Commerce & Mail-in Repair Hub:
 * - Auto-creates 3 styled sheets: `Products`, `Orders`, `Repair_Jobs`
 * - Enforces OWNER_SECRET_KEY verification via Script Properties with constant-time comparison
 * - Public doGet(action=catalog) strictly hides `secretSerialMark`
 * - Customer tracking (action=customerTrack) returns only records matching normalized phone with masked address
 * - Anti-Fraud Stock Lock on `createOrder` -> sets product to PENDING_VERIFY, saves slip to Drive, ready for Owner Workspace review
 */
export function generateCommerceBackendCodeGs(): string {
  return `/**
 * ============================================================================
 * ALL-IN-ONE TECHNICAL & COMMERCE HUB BACKEND (Google Apps Script — Code.gs)
 * รองรับฐานข้อมูล 4 ชีตอัตโนมัติ: Products | Orders | Repair_Jobs | Consignments
 * + ล็อกสต็อกกันสลิปปลอม (PENDING_VERIFY) + เก็บสลิปลง Google Drive
 * + หน้าเช็กพัสดุและสถานะงานซ่อมด้วยเบอร์โทร (ซ่อนข้อมูลลับและที่อยู่เต็ม)
 * + ตรวจสอบและอนุมัติทั้งหมดจบภายในระบบหลังบ้าน (Owner Workspace) บนหน้าเว็บ
 * ============================================================================
 * วิธีติดตั้ง (3 ขั้นตอน):
 * 1) เปิด Google Sheets ใหม่ -> ส่วนขยาย (Extensions) -> Apps Script -> วางโค้ดนี้ทับทั้งหมด -> กดบันทึก (Save)
 * 2) เลือกฟังก์ชัน setupCommerceSheets แล้วกด Run 1 ครั้ง
 *    -> ระบบจะสร้าง 4 ชีตหลัก + สร้างรหัส OWNER_SECRET_KEY ลงใน Script Properties ให้อัตโนมัติทันที!
 *    -> ดูรหัส OWNER_SECRET_KEY ได้ที่ช่อง Execution Log ด้านล่าง (หรือที่ Project Settings -> Script Properties)
 *    -> (ไม่บังคับ: สามารถเพิ่ม SLIP_DRIVE_FOLDER_ID ใน Script Properties หรือปล่อยให้ระบบสร้างโฟลเดอร์ Payment_Slips เอง)
 * 3) กด Deploy -> New deployment -> Web app (Execute as: Me / Who has access: Anyone)
 *    แล้วนำ Web App URL + รหัส OWNER_SECRET_KEY ไปวางในหน้าตั้งค่าหลังบ้าน (เปลี่ยนรหัสภายหลังจากหน้าเว็บได้เลย)
 * ============================================================================
 */

var SHEET_PRODUCTS = 'Products';
var SHEET_ORDERS = 'Orders';
var SHEET_REPAIRS = 'Repair_Jobs';
var SHEET_CONSIGNMENTS = 'Consignments';

var PRODUCT_HEADERS = [
  'id', 'title', 'category', 'condition', 'conditionLabel',
  'priceThb', 'shippingFeeThb', 'quantity', 'status',
  'imageUrl', 'description', 'secretSerialMark', 'isConsignment', 'updatedAt'
];

var ORDER_HEADERS = [
  'id', 'orderNo', 'channel', 'externalOrderRef', 'productId', 'productTitle', 'quantity',
  'itemPriceThb', 'shippingFeeThb', 'totalThb',
  'customerName', 'customerPhone', 'shippingAddress',
  'slipDriveUrl', 'slipFileName', 'status',
  'trackingNo', 'carrierName', 'createdAt', 'updatedAt', 'notes'
];

var REPAIR_HEADERS = [
  'id', 'jobNo', 'sourceChannel', 'externalOrderRef', 'customerName', 'customerPhone', 'customerAddress',
  'deviceName', 'faultDescription', 'faultPhotosJson', 'quoteNote',
  'customerQuoteDecision', 'inboundCarrierName', 'inboundTrackingNo', 'inboundSubmittedAt',
  'repairDetail', 'repairFeeThb', 'returnShippingFeeThb', 'status',
  'testMediaUrl', 'slipDriveUrl', 'slipFileName',
  'paymentSubmittedAt', 'isPaid', 'trackingNo', 'carrierName',
  'createdAt', 'updatedAt'
];

function orderPrefixByChannel_(channel) {
  var c = String(channel || 'WEB_STORE').trim().toUpperCase();
  if (c === 'WEB_AUTO' || c === 'CAR' || c === 'MOTO') return 'CAR';
  if (c === 'SHOPEE' || c === 'SHOPPY' || c === 'SHP') return 'SHP';
  if (c === 'LAZADA' || c === 'LZD') return 'LZD';
  if (c === 'LINE_WALKIN' || c === 'POS') return 'POS';
  return 'ORD';
}

function nextRunningDocNo_(rows, fieldName, exactPrefix, padLen) {
  var maxSeq = 0;
  var upperPrefix = String(exactPrefix || '').toUpperCase();
  for (var i = 0; i < rows.length; i++) {
    var code = String(rows[i][fieldName] || '').trim().toUpperCase();
    if (code.indexOf(upperPrefix) !== 0) continue;
    var suffix = code.slice(upperPrefix.length);
    if (!/^[0-9]+$/.test(suffix)) continue;
    var num = parseInt(suffix, 10);
    if (!isNaN(num) && num > maxSeq) maxSeq = num;
  }
  return upperPrefix + String(maxSeq + 1).padStart(padLen || 3, '0');
}

var CONSIGNMENT_HEADERS = [
  'id', 'code', 'type', 'title', 'categoryLabel',
  'askingPriceThb', 'commissionRatePct', 'commissionFeeThb', 'netPayoutThb',
  'locationArea', 'description', 'imageDriveUrl',
  'sellerName', 'sellerPhone', 'sellerLineId',
  'status', 'publishedItemId', 'ownerNote', 'createdAt', 'updatedAt'
];

function ensureOwnerSecretKey_() {
  var props = PropertiesService.getScriptProperties();
  var existing = String(props.getProperty('OWNER_SECRET_KEY') || '').trim();
  if (existing) {
    return { key: existing, created: false };
  }
  var generated = (Utilities.getUuid() + Utilities.getUuid())
    .replace(/-/g, '')
    .slice(0, 20)
    .toUpperCase();
  props.setProperty('OWNER_SECRET_KEY', generated);
  return { key: generated, created: true };
}

/**
 * รันฟังก์ชันนี้เมื่อต้องการสร้างหรือขอดู OWNER_SECRET_KEY ใน Script Properties
 */
function showOrCreateOwnerSecretKey() {
  var res = ensureOwnerSecretKey_();
  Logger.log(
    res.created
      ? '✅ สร้าง OWNER_SECRET_KEY ใหม่ลงใน Script Properties เรียบร้อยแล้ว'
      : '🔑 พบ OWNER_SECRET_KEY เดิมใน Script Properties'
  );
  Logger.log('OWNER_SECRET_KEY = ' + res.key);
  Logger.log('👉 นำรหัสนี้ไปวางที่หน้าตั้งค่าหลังบ้าน (หรือเข้าไปแก้เองได้ที่ Project Settings > Script Properties)');
  return res.key;
}

/**
 * รัน 1 ครั้งเพื่อสร้าง 3 ชีตหลัก (Products, Orders, Repair_Jobs) และสร้าง OWNER_SECRET_KEY อัตโนมัติ
 */
function setupCommerceSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensureSheetWithHeaders_(ss, SHEET_PRODUCTS, PRODUCT_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_ORDERS, ORDER_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_REPAIRS, REPAIR_HEADERS);
  ensureSheetWithHeaders_(ss, SHEET_CONSIGNMENTS, CONSIGNMENT_HEADERS);
  var keyInfo = ensureOwnerSecretKey_();
  Logger.log('✅ สร้างชีต Products, Orders, Repair_Jobs และ Consignments เรียบร้อยแล้ว');
  Logger.log(
    (keyInfo.created ? '🆕 สร้าง OWNER_SECRET_KEY อัตโนมัติใน Script Properties แล้ว: ' : '🔑 OWNER_SECRET_KEY ปัจจุบัน: ') +
    keyInfo.key
  );
  Logger.log('👉 คัดลอกรหัสนี้ไปวางในหน้าตั้งค่าเว็บได้เลย (ดู/แก้ได้ตลอดที่ Project Settings > Script Properties)');
}

function ensureSheets_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return {
    productSheet: ensureSheetWithHeaders_(ss, SHEET_PRODUCTS, PRODUCT_HEADERS),
    orderSheet: ensureSheetWithHeaders_(ss, SHEET_ORDERS, ORDER_HEADERS),
    repairSheet: ensureSheetWithHeaders_(ss, SHEET_REPAIRS, REPAIR_HEADERS),
    consignmentSheet: ensureSheetWithHeaders_(ss, SHEET_CONSIGNMENTS, CONSIGNMENT_HEADERS)
  };
}

function ensureSheetWithHeaders_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#0f172a')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function constantTimeEquals_(a, b) {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') return false;
  var diff = a.length ^ b.length;
  var len = Math.max(a.length, b.length);
  for (var i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i % a.length) ^ b.charCodeAt(i % b.length));
  }
  return diff === 0;
}

function verifyOwnerSecret_(providedKey) {
  var stored = PropertiesService.getScriptProperties().getProperty('OWNER_SECRET_KEY');
  return constantTimeEquals_(String(stored || ''), String(providedKey || ''));
}

function normalizeDigits_(val) {
  return String(val || '').replace(/[^\\d]/g, '');
}

function maskAddress_(addr) {
  var s = String(addr || '').trim();
  if (!s) return '—';
  if (s.length <= 16) return s.slice(0, 6) + '***';
  return s.slice(0, 8) + ' ••• ' + s.slice(-12);
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function saveSlipToDrive_(dataUrl, fileName) {
  if (!dataUrl || typeof dataUrl !== 'string') return '';
  var match = dataUrl.match(/^data:(image\\/(png|jpeg|jpg|webp));base64,([A-Za-z0-9+\\/=\\s]+)$/i);
  if (!match) return '';
  var mime = match[1];
  var ext = match[2].toLowerCase() === 'jpeg' ? 'jpg' : match[2].toLowerCase();
  var bytes = Utilities.base64Decode(match[3].replace(/\\s+/g, ''));
  if (bytes.length > 4 * 1024 * 1024) {
    throw new Error('ไฟล์สลิปใหญ่เกิน 4 MB');
  }
  var safeName = String(fileName || ('slip-' + Date.now() + '.' + ext)).replace(/[^A-Za-z0-9._-]/g, '_');
  var folderId = PropertiesService.getScriptProperties().getProperty('SLIP_DRIVE_FOLDER_ID');
  var folder;
  if (folderId) {
    folder = DriveApp.getFolderById(folderId);
  } else {
    var iter = DriveApp.getFoldersByName('Payment_Slips');
    folder = iter.hasNext() ? iter.next() : DriveApp.createFolder('Payment_Slips');
  }
  return folder.createFile(Utilities.newBlob(bytes, mime, safeName)).getUrl();
}

function readRowsAsObjects_(sheet, headers) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    if (!row[0]) continue;
    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      obj[headers[j]] = row[j];
    }
    out.push(obj);
  }
  return out;
}

function writeObjectsToSheet_(sheet, headers, items) {
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).clearContent();
  }
  if (!items || items.length === 0) return;
  var rows = [];
  for (var i = 0; i < items.length; i++) {
    var item = items[i];
    var r = [];
    for (var j = 0; j < headers.length; j++) {
      var val = item[headers[j]];
      r.push(val === undefined || val === null ? '' : val);
    }
    rows.push(r);
  }
  sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
}

/**
 * Public GET: ส่งรายการสินค้าคลังอะไหล่แบบสาธารณะ (ซ่อน secretSerialMark เสมอ)
 */
function doGet(e) {
  try {
    var sheets = ensureSheets_();
    var action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'catalog';
    if (action === 'catalog') {
      var products = readRowsAsObjects_(sheets.productSheet, PRODUCT_HEADERS).map(function(p) {
        return {
          id: String(p.id),
          title: String(p.title),
          category: String(p.category || 'TOOLS'),
          condition: String(p.condition || 'BENCH_TESTED'),
          conditionLabel: String(p.conditionLabel || 'ตรวจเช็กวงจรโดยช่างแล้ว'),
          priceThb: Number(p.priceThb) || 0,
          shippingFeeThb: Number(p.shippingFeeThb) || 0,
          quantity: Number(p.quantity) || 0,
          status: String(p.status || 'AVAILABLE'),
          imageUrl: String(p.imageUrl || ''),
          description: String(p.description || ''),
          updatedAt: String(p.updatedAt || '')
        };
      });
      return jsonOut_({ ok: true, products: products });
    }
    return jsonOut_({ ok: false, error: 'Unsupported action' });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

/**
 * POST API:
 * - ลูกค้า: customerTrack (เช็กพัสดุ/งานซ่อมด้วยเบอร์โทร), createOrder (สั่งซื้อ + ล็อกสต็อก), submitRepairSlip, submitConsignment
 * - เจ้าของร้าน (ต้องมี OWNER_SECRET_KEY): ping, pullAll, syncAll, rotateOwnerSecret
 */
function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    var action = String(body.action || '');
    var sheets = ensureSheets_();
    var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Bangkok', 'yyyy-MM-dd');

    // === 1. CUSTOMER TRACKING (Phone Lookup — Sanitized, Zero Secret Leak) ===
    if (action === 'customerTrack') {
      var phoneDigits = normalizeDigits_(body.phone);
      if (phoneDigits.length < 9) {
        return jsonOut_({ ok: false, error: 'กรุณากรอกเบอร์โทรศัพท์ 9-10 หลัก' });
      }
      var allOrders = readRowsAsObjects_(sheets.orderSheet, ORDER_HEADERS);
      var myOrders = [];
      for (var i = 0; i < allOrders.length; i++) {
        var o = allOrders[i];
        if (normalizeDigits_(o.customerPhone) === phoneDigits) {
          myOrders.push({
            id: String(o.id),
            orderNo: String(o.orderNo),
            productId: String(o.productId),
            productTitle: String(o.productTitle),
            quantity: Number(o.quantity) || 1,
            itemPriceThb: Number(o.itemPriceThb) || 0,
            shippingFeeThb: Number(o.shippingFeeThb) || 0,
            totalThb: Number(o.totalThb) || 0,
            customerName: String(o.customerName),
            customerPhone: String(o.customerPhone),
            maskedAddress: maskAddress_(o.shippingAddress),
            status: String(o.status || 'PENDING_SLIP'),
            trackingNo: String(o.trackingNo || ''),
            carrierName: String(o.carrierName || ''),
            createdAt: String(o.createdAt || ''),
            updatedAt: String(o.updatedAt || '')
          });
        }
      }
      var allRepairs = readRowsAsObjects_(sheets.repairSheet, REPAIR_HEADERS);
      var myRepairs = [];
      for (var r = 0; r < allRepairs.length; r++) {
        var rep = allRepairs[r];
        if (normalizeDigits_(rep.customerPhone) === phoneDigits) {
          myRepairs.push({
            id: String(rep.id),
            jobNo: String(rep.jobNo),
            customerName: String(rep.customerName),
            customerPhone: String(rep.customerPhone),
            deviceName: String(rep.deviceName),
            faultDescription: String(rep.faultDescription),
            repairDetail: String(rep.repairDetail || ''),
            repairFeeThb: Number(rep.repairFeeThb) || 0,
            returnShippingFeeThb: Number(rep.returnShippingFeeThb) || 0,
            status: String(rep.status || 'RECEIVED'),
            testMediaUrl: String(rep.testMediaUrl || ''),
            paymentSubmittedAt: String(rep.paymentSubmittedAt || ''),
            isPaid: String(rep.isPaid) === 'true' || rep.isPaid === true,
            trackingNo: String(rep.trackingNo || ''),
            carrierName: String(rep.carrierName || ''),
            createdAt: String(rep.createdAt || ''),
            updatedAt: String(rep.updatedAt || '')
          });
        }
      }
      return jsonOut_({ ok: true, orders: myOrders, repairJobs: myRepairs });
    }

    // === 2. CUSTOMER ORDER + ANTI-FRAUD STOCK LOCK (Atomic ScriptLock) ===
    if (action === 'createOrder') {
      var buyerName = String(body.customerName || '').trim().slice(0, 100);
      var buyerPhone = String(body.customerPhone || '').trim().slice(0, 30);
      var buyerAddr = String(body.shippingAddress || '').trim().slice(0, 400);
      if (buyerName.length < 2 || normalizeDigits_(buyerPhone).length < 9 || buyerAddr.length < 8) {
        return jsonOut_({ ok: false, error: 'กรุณากรอกชื่อ เบอร์โทรศัพท์ (9-10 หลัก) และที่อยู่จัดส่งให้ครบถ้วน' });
      }
      if (!body.slipDataUrl || typeof body.slipDataUrl !== 'string') {
        return jsonOut_({ ok: false, error: 'กรุณาแนบรูปสลิปโอนเงินก่อนยืนยันคำสั่งซื้อ' });
      }
      var orderLock = LockService.getScriptLock();
      if (!orderLock.tryLock(10000)) {
        return jsonOut_({ ok: false, error: 'ระบบกำลังประมวลผลออเดอร์อื่นอยู่ กรุณากดยืนยันอีกครั้งใน 3 วินาที' });
      }
      try {
        var products = readRowsAsObjects_(sheets.productSheet, PRODUCT_HEADERS);
        var target = null;
        for (var pIdx = 0; pIdx < products.length; pIdx++) {
          if (String(products[pIdx].id) === String(body.productId)) {
            target = products[pIdx];
            break;
          }
        }
        if (!target || String(target.status) !== 'AVAILABLE' || Number(target.quantity) <= 0) {
          return jsonOut_({ ok: false, error: 'ขออภัย สินค้านี้เพิ่งถูกจองหรือขายไปแล้วโดยลูกค้ารายอื่น' });
        }
        var slipUrl = saveSlipToDrive_(body.slipDataUrl, body.slipFileName);
        var orders = readRowsAsObjects_(sheets.orderSheet, ORDER_HEADERS);
        var orderChannel = String(body.channel || 'WEB_STORE').trim().toUpperCase();
        var orderPrefix = orderPrefixByChannel_(orderChannel) + '-' + today.slice(2, 4);
        var orderNo = nextRunningDocNo_(orders, 'orderNo', orderPrefix, 3);
        // Authoritative price strictly from Products sheet (never trust client-sent total)
        var itemPrice = Math.max(0, Math.round(Number(target.priceThb) || 0));
        var shipFee = Math.max(0, Math.round(Number(target.shippingFeeThb) || 0));
        var total = itemPrice + shipFee;

        target.status = 'PENDING_VERIFY';
        target.updatedAt = today;
        writeObjectsToSheet_(sheets.productSheet, PRODUCT_HEADERS, products);

        var newOrder = {
          id: 'ord-' + Date.now(),
          orderNo: orderNo,
          channel: orderChannel,
          externalOrderRef: String(body.externalOrderRef || '').slice(0, 80),
          productId: String(target.id),
          productTitle: String(target.title),
          quantity: 1,
          itemPriceThb: itemPrice,
          shippingFeeThb: shipFee,
          totalThb: total,
          customerName: buyerName,
          customerPhone: buyerPhone,
          shippingAddress: buyerAddr,
          slipDriveUrl: slipUrl,
          slipFileName: String(body.slipFileName || '').slice(0, 120),
          status: 'PENDING_SLIP',
          trackingNo: '',
          carrierName: '',
          createdAt: today,
          updatedAt: today,
          notes: String(body.notes || '').slice(0, 300)
        };
        orders.unshift(newOrder);
        writeObjectsToSheet_(sheets.orderSheet, ORDER_HEADERS, orders);

        return jsonOut_({ ok: true, orderNo: orderNo, slipDriveUrl: slipUrl });
      } finally {
        orderLock.releaseLock();
      }
    }

    // === 3. CUSTOMER SUBMIT REPAIR SLIP ===
    if (action === 'submitRepairSlip') {
      var repairs = readRowsAsObjects_(sheets.repairSheet, REPAIR_HEADERS);
      var job = null;
      for (var jIdx = 0; jIdx < repairs.length; jIdx++) {
        if (String(repairs[jIdx].id) === String(body.jobId) &&
            normalizeDigits_(repairs[jIdx].customerPhone) === normalizeDigits_(body.phone)) {
          job = repairs[jIdx];
          break;
        }
      }
      if (!job) return jsonOut_({ ok: false, error: 'ไม่พบใบงานซ่อมที่ตรงกับเบอร์โทร' });
      var repSlipUrl = saveSlipToDrive_(body.slipDataUrl, body.slipFileName);
      job.slipDriveUrl = repSlipUrl;
      job.slipFileName = String(body.slipFileName || '');
      job.paymentSubmittedAt = today;
      job.updatedAt = today;
      writeObjectsToSheet_(sheets.repairSheet, REPAIR_HEADERS, repairs);

      return jsonOut_({ ok: true, slipDriveUrl: repSlipUrl });
    }

    // === 3.1 CUSTOMER SUBMIT NEW MAIL-IN REPAIR REQUEST (1-7 PHOTOS) ===
    if (action === 'submitRepairRequest') {
      var reqName = String(body.customerName || '').trim().slice(0, 100);
      var reqPhone = String(body.customerPhone || '').trim().slice(0, 30);
      var reqDevice = String(body.deviceName || '').trim().slice(0, 140);
      var reqFault = String(body.faultDescription || '').trim().slice(0, 1000);
      if (reqName.length < 2 || normalizeDigits_(reqPhone).length < 9 || reqDevice.length < 2 || reqFault.length < 4) {
        return jsonOut_({ ok: false, error: 'ข้อมูลใบแจ้งซ่อมไม่ครบถ้วน' });
      }
      var repLock = LockService.getScriptLock();
      if (!repLock.tryLock(10000)) {
        return jsonOut_({ ok: false, error: 'ระบบกำลังออกเลขแจ้งซ่อมอื่นอยู่ กรุณาลองอีกครั้งใน 2 วินาที' });
      }
      try {
        var rawPhotos = Array.isArray(body.faultPhotos) ? body.faultPhotos.slice(0, 7) : [];
        var savedPhotoUrls = [];
        for (var phIdx = 0; phIdx < rawPhotos.length; phIdx++) {
          var photoUrl = saveSlipToDrive_(rawPhotos[phIdx], 'repair-' + Date.now() + '-' + (phIdx + 1) + '.jpg');
          if (photoUrl) savedPhotoUrls.push(photoUrl);
        }
        var repRows = readRowsAsObjects_(sheets.repairSheet, REPAIR_HEADERS);
        var newJobNo = nextRunningDocNo_(repRows, 'jobNo', 'REP-' + today.slice(2, 4), 2);
        var newRep = {
          id: String(body.id || ('rep-' + Date.now())),
          jobNo: newJobNo,
          sourceChannel: String(body.sourceChannel || 'WEB_REPAIR').trim().toUpperCase(),
          externalOrderRef: String(body.externalOrderRef || '').slice(0, 80),
          customerName: reqName,
          customerPhone: reqPhone,
          customerAddress: '',
          deviceName: reqDevice,
          faultDescription: reqFault,
          faultPhotosJson: JSON.stringify(savedPhotoUrls),
          quoteNote: '',
          customerQuoteDecision: 'PENDING',
          inboundCarrierName: '',
          inboundTrackingNo: '',
          inboundSubmittedAt: '',
          repairDetail: '',
          repairFeeThb: 0,
          returnShippingFeeThb: 60,
          status: 'WAITING_PARCEL',
          testMediaUrl: '',
          slipDriveUrl: '',
          slipFileName: '',
          paymentSubmittedAt: '',
          isPaid: false,
          trackingNo: '',
          carrierName: '',
          createdAt: today,
          updatedAt: today
        };
        repRows.unshift(newRep);
        writeObjectsToSheet_(sheets.repairSheet, REPAIR_HEADERS, repRows);
        return jsonOut_({ ok: true, jobNo: newJobNo });
      } finally {
        repLock.releaseLock();
      }
    }

    // === 3.2 CUSTOMER RESPOND QUOTE / SUBMIT INBOUND TRACKING ===
    if (action === 'submitRepairInbound' || action === 'cancelRepairByCustomer') {
      var repList = readRowsAsObjects_(sheets.repairSheet, REPAIR_HEADERS);
      var matchedJob = null;
      for (var rIdx = 0; rIdx < repList.length; rIdx++) {
        if (String(repList[rIdx].id) === String(body.jobId) &&
            normalizeDigits_(repList[rIdx].customerPhone) === normalizeDigits_(body.phone)) {
          matchedJob = repList[rIdx];
          break;
        }
      }
      if (!matchedJob) return jsonOut_({ ok: false, error: 'ไม่พบใบงานซ่อมที่ตรงกับเบอร์โทร' });
      if (action === 'cancelRepairByCustomer') {
        matchedJob.customerQuoteDecision = 'CANCELLED';
        matchedJob.status = 'CANCELLED';
      } else {
        matchedJob.customerQuoteDecision = 'ACCEPTED';
        matchedJob.inboundCarrierName = String(body.inboundCarrierName || 'ขนส่งพัสดุ').slice(0, 60);
        matchedJob.inboundTrackingNo = String(body.inboundTrackingNo || '').trim().slice(0, 60);
        matchedJob.inboundSubmittedAt = today;
      }
      matchedJob.updatedAt = today;
      writeObjectsToSheet_(sheets.repairSheet, REPAIR_HEADERS, repList);
      return jsonOut_({ ok: true });
    }

    // === 3.5 CUSTOMER CONSIGNMENT SUBMISSION (Atomic Lock + Server-Recalculated Exact %) ===
    if (action === 'submitConsignment') {
      var cTitle = String(body.title || '').trim().slice(0, 140);
      var cSellerName = String(body.sellerName || '').trim().slice(0, 100);
      var cSellerPhone = String(body.sellerPhone || '').trim().slice(0, 30);
      var cType = String(body.type) === 'MOTORCYCLE' ? 'MOTORCYCLE' : 'SURPLUS_ITEM';
      var cAsking = Math.max(0, Math.round(Number(body.askingPriceThb) || 0));
      var defaultPct = cType === 'MOTORCYCLE' ? 5 : 10;
      var requestedRate = Number(body.commissionRatePct);
      var cRate = (isFinite(requestedRate) && requestedRate > 0 && requestedRate <= 50)
        ? Math.round(requestedRate * 10) / 10
        : defaultPct;
      // Always recalculate exact % server-side (never trust tampered fee/net fields)
      var cFee = Math.round((cAsking * cRate) / 100);
      var cNet = Math.max(0, cAsking - cFee);
      if (cTitle.length < 3 || cSellerName.length < 2 || normalizeDigits_(cSellerPhone).length < 9 || cAsking <= 0) {
        return jsonOut_({ ok: false, error: 'ข้อมูลคำขอฝากขายไม่ครบถ้วน' });
      }
      var csgLock = LockService.getScriptLock();
      if (!csgLock.tryLock(10000)) {
        return jsonOut_({ ok: false, error: 'ระบบกำลังบันทึกคำขออื่นอยู่ กรุณาลองใหม่อีกครั้ง' });
      }
      try {
        var cImageUrl = '';
        if (body.imageDataUrl) {
          cImageUrl = saveSlipToDrive_(body.imageDataUrl, 'consignment-' + Date.now() + '.jpg');
        } else if (body.imageUrl && /^https?:\\/\\//i.test(String(body.imageUrl))) {
          cImageUrl = String(body.imageUrl).trim().slice(0, 500);
        }
        var cCode = String(body.code || ('CSG-' + Date.now().toString().slice(-6))).slice(0, 32);
        var newCsg = {
          id: String(body.id || ('csg-' + Date.now())),
          code: cCode,
          type: cType,
          title: cTitle,
          categoryLabel: String(body.categoryLabel || '').slice(0, 80),
          askingPriceThb: cAsking,
          commissionRatePct: cRate,
          commissionFeeThb: cFee,
          netPayoutThb: cNet,
          locationArea: String(body.locationArea || '').trim().slice(0, 120),
          description: String(body.description || '').trim().slice(0, 1000),
          imageDriveUrl: cImageUrl,
          sellerName: cSellerName,
          sellerPhone: cSellerPhone,
          sellerLineId: String(body.sellerLineId || '').trim().slice(0, 80),
          status: 'PENDING_REVIEW',
          publishedItemId: '',
          ownerNote: '',
          createdAt: today,
          updatedAt: today
        };
        var existingCsg = readRowsAsObjects_(sheets.consignmentSheet, CONSIGNMENT_HEADERS);
        existingCsg.unshift(newCsg);
        writeObjectsToSheet_(sheets.consignmentSheet, CONSIGNMENT_HEADERS, existingCsg);

        return jsonOut_({ ok: true, code: cCode, imageDriveUrl: cImageUrl });
      } finally {
        csgLock.releaseLock();
      }
    }

    // === 4. OWNER-ONLY ACTIONS (Require OWNER_SECRET_KEY) ===
    var storedOwnerKey = String(
      PropertiesService.getScriptProperties().getProperty('OWNER_SECRET_KEY') || ''
    ).trim();
    if (!storedOwnerKey) {
      return jsonOut_({
        ok: false,
        error: 'ยังไม่มี OWNER_SECRET_KEY ใน Apps Script — กดเลือกฟังก์ชัน setupCommerceSheets (หรือ showOrCreateOwnerSecretKey) แล้วกด Run 1 ครั้ง ระบบจะสร้างรหัสลง Script Properties ให้อัตโนมัติ'
      });
    }
    if (!verifyOwnerSecret_(body.secretKey)) {
      return jsonOut_({
        ok: false,
        error: 'รหัสลับ OWNER_SECRET_KEY ไม่ถูกต้อง (ดูรหัสได้ที่ Project Settings > Script Properties หรือรัน showOrCreateOwnerSecretKey)'
      });
    }

    var activeSs = SpreadsheetApp.getActiveSpreadsheet();
    var metaSheetName = activeSs ? activeSs.getName() : '';
    var metaSheetUrl = activeSs ? activeSs.getUrl() : '';

    if (action === 'ping') {
      return jsonOut_({
        ok: true,
        sheetName: metaSheetName,
        sheetUrl: metaSheetUrl,
        productsCount: Math.max(0, sheets.productSheet.getLastRow() - 1),
        ordersCount: Math.max(0, sheets.orderSheet.getLastRow() - 1),
        repairsCount: Math.max(0, sheets.repairSheet.getLastRow() - 1),
        consignmentsCount: Math.max(0, sheets.consignmentSheet.getLastRow() - 1)
      });
    }

    if (action === 'rotateOwnerSecret') {
      var nextKey = String(body.newSecretKey || '').trim();
      if (nextKey.length < 12 || nextKey.length > 128 || /\\s/.test(nextKey)) {
        return jsonOut_({
          ok: false,
          error: 'OWNER_SECRET_KEY ใหม่ต้องยาว 12–128 ตัวอักษร และห้ามมีช่องว่าง'
        });
      }
      PropertiesService.getScriptProperties().setProperty('OWNER_SECRET_KEY', nextKey);
      return jsonOut_({
        ok: true,
        sheetName: metaSheetName,
        sheetUrl: metaSheetUrl,
        message: 'เปลี่ยน OWNER_SECRET_KEY ใน Script Properties ของชีต "' + metaSheetName + '" เรียบร้อยแล้ว'
      });
    }

    if (action === 'pullAll' || action === 'getOwnerData') {
      return jsonOut_({
        ok: true,
        sheetName: metaSheetName,
        sheetUrl: metaSheetUrl,
        products: readRowsAsObjects_(sheets.productSheet, PRODUCT_HEADERS),
        orders: readRowsAsObjects_(sheets.orderSheet, ORDER_HEADERS),
        repairJobs: readRowsAsObjects_(sheets.repairSheet, REPAIR_HEADERS),
        consignments: readRowsAsObjects_(sheets.consignmentSheet, CONSIGNMENT_HEADERS)
      });
    }

    if (action === 'syncAll') {
      if (Array.isArray(body.products)) {
        writeObjectsToSheet_(sheets.productSheet, PRODUCT_HEADERS, body.products);
      }
      if (Array.isArray(body.orders)) {
        writeObjectsToSheet_(sheets.orderSheet, ORDER_HEADERS, body.orders);
      }
      if (Array.isArray(body.repairJobs)) {
        writeObjectsToSheet_(sheets.repairSheet, REPAIR_HEADERS, body.repairJobs);
      }
      if (Array.isArray(body.consignments)) {
        writeObjectsToSheet_(sheets.consignmentSheet, CONSIGNMENT_HEADERS, body.consignments);
      }
      return jsonOut_({
        ok: true,
        sheetName: metaSheetName,
        sheetUrl: metaSheetUrl,
        message: 'ซิงก์ข้อมูลทั้ง 4 ชีต (รวมฝากขาย Consignments) เรียบร้อยแล้ว'
      });
    }

    return jsonOut_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}
`;
}

export function validateOwnerSecretKeyInput(
  rawKey: string
): { ok: boolean; value?: string; error?: string } {
  const cleaned = rawKey.trim();
  if (cleaned.length < 12 || cleaned.length > 128) {
    return { ok: false, error: 'OWNER_SECRET_KEY ต้องมีความยาว 12–128 ตัวอักษร' };
  }
  if (/\s/.test(cleaned)) {
    return { ok: false, error: 'OWNER_SECRET_KEY ห้ามมีช่องว่าง' };
  }
  return { ok: true, value: cleaned };
}

export function generateStrongOwnerSecretKey(length = 18): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}



export async function lookupCustomerTrackingRemote(
  apiUrl: string,
  phone: string
): Promise<{
  ok: boolean;
  orders?: Array<Omit<SurplusOrder, 'shippingAddress'> & { maskedAddress: string }>;
  repairJobs?: Array<Omit<RepairJob, 'customerAddress'>>;
  error?: string;
}> {
  const valid = validateMotoApiUrl(apiUrl);
  if (!valid.ok || !valid.value) return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL' };
  const res = await safeFetchJson<{
    ok?: boolean;
    orders?: Array<Omit<SurplusOrder, 'shippingAddress'> & { maskedAddress: string }>;
    repairJobs?: Array<Omit<RepairJob, 'customerAddress'>>;
    error?: string;
  }>(valid.value, {
    method: 'POST',
    mode: 'cors',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'customerTrack',
      phone: normalizePhoneDigitsHub(phone),
    }),
    timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
    allowTextJson: true,
  });
  if (!res.ok || !res.data?.ok) {
    return { ok: false, error: res.data?.error || res.error || 'เชื่อมต่อฐานข้อมูลไม่สำเร็จ' };
  }
  return { ok: true, orders: res.data.orders || [], repairJobs: res.data.repairJobs || [] };
}

export async function submitSurplusOrderRemote(
  apiUrl: string,
  draft: SurplusOrderDraft
): Promise<{
  ok: boolean;
  orderNo?: string;
  slipDriveUrl?: string;
  error?: string;
  shouldFallbackLocal?: boolean;
}> {
  const valid = validateMotoApiUrl(apiUrl);
  if (!valid.ok || !valid.value) {
    return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL', shouldFallbackLocal: true };
  }
  const res = await safeFetchJson<{
    ok?: boolean;
    orderNo?: string;
    slipDriveUrl?: string;
    error?: string;
  }>(valid.value, {
    method: 'POST',
    mode: 'cors',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'createOrder',
      productId: draft.productId,
      customerName: draft.customerName,
      customerPhone: draft.customerPhone,
      shippingAddress: draft.shippingAddress,
      slipDataUrl: draft.slipDataUrl,
      slipFileName: draft.slipFileName || '',
      notes: draft.notes || '',
    }),
    timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
    allowTextJson: true,
  });
  if (!res.ok || !res.data?.ok) {
    return {
      ok: false,
      error: res.data?.error || res.error || 'ส่งออเดอร์ไม่สำเร็จ',
      shouldFallbackLocal: res.shouldFallbackLocal || res.timedOut || res.isNetworkError,
    };
  }
  return { ok: true, orderNo: res.data.orderNo, slipDriveUrl: res.data.slipDriveUrl };
}

export const DEFAULT_STAFF_PROD_GAS_URL =
  'https://script.google.com/macros/s/AKfycbyOASAu9uxiIWYXculDrdzh8gfrtJ59U0Z6dh5C-TOjUg-4LW_2YqRIznECITRQEW9eIg/exec';

export const STAFF_BRIDGE_TIMEOUT_MS = 18_000;

function formatThaiTimestampForStaffSheet(date = new Date()): string {
  try {
    return date.toLocaleString('th-TH', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return date.toISOString();
  }
}

export const STAFF_OS_PROD_BASE_URL = 'https://main.staff-os-prod.pages.dev';

export function buildStaffRepairDeepLink(workOrderCode: string): string {
  const code = String(workOrderCode || '').trim().toUpperCase();
  return `${STAFF_OS_PROD_BASE_URL}/#view=staff&ticket=${encodeURIComponent(code)}`;
}

export function buildRepairIdempotencyKey(job: Pick<RepairJob, 'id' | 'jobNo' | 'createdAt'>): string {
  const code = /^REP-/i.test(job.jobNo) ? job.jobNo.toUpperCase() : `REP-${job.jobNo}`.toUpperCase();
  return `web-rep-${code}-${job.id || job.createdAt || Date.now()}`;
}

export async function submitRepairToStaffMainBridge(
  job: RepairJob,
  staffGasUrl: string = DEFAULT_STAFF_PROD_GAS_URL,
  explicitIdempotencyKey?: string
): Promise<{
  ok: boolean;
  rowIndex?: number;
  ticketId?: string;
  idempotencyKey?: string;
  deepLinkUrl?: string;
  error?: string;
}> {
  const valid = validateMotoApiUrl(staffGasUrl);
  if (!valid.ok || !valid.value) {
    return { ok: false, error: 'URL ระบบหลังบ้าน (staff-main) ไม่ถูกต้อง' };
  }
  const ticketId = /^REP-/i.test(job.jobNo) ? job.jobNo.toUpperCase() : `REP-${job.jobNo}`.toUpperCase();
  const idempotencyKey = explicitIdempotencyKey || buildRepairIdempotencyKey(job);
  const deepLinkUrl = buildStaffRepairDeepLink(ticketId);
  const timestamp = formatThaiTimestampForStaffSheet();
  const firstPhoto =
    Array.isArray(job.faultPhotos) && typeof job.faultPhotos[0] === 'string'
      ? job.faultPhotos[0]
      : '';
  // Guard Google Sheets single-cell character limit (~50,000 chars)
  const compressedPhotoForSheet = firstPhoto.length <= 45_000 ? firstPhoto : '';

  const payload = {
    action: 'append_repair',
    workOrderCode: ticketId,
    ticketId,
    source: 'web--main' as const,
    status: 'OPEN' as const,
    idempotencyKey,
    deepLinkUrl,
    priority: 'ปกติ',
    row: [
      timestamp,
      `[${ticketId}] ${job.deviceName} — ${job.faultDescription}`,
      compressedPhotoForSheet,
      `${job.customerName} (${job.customerPhone})`,
      'แจ้งซ่อมผ่านหน้าเว็บ (web--main)',
      'ซ่อมบอร์ดอิเล็กทรอนิกส์ / เครื่องใช้ไฟฟ้า',
      'รอดำเนินการ',
      '',
      `รหัสใบงาน: ${ticketId} | source: web--main | โทร: ${job.customerPhone} | แนบรูป ${(job.faultPhotos || []).length} รูป`,
      '',
      compressedPhotoForSheet,
    ],
  };

  const res = await safeFetchJson<{ ok?: boolean; rowIndex?: number; error?: string }>(
    valid.value,
    {
      method: 'POST',
      mode: 'cors',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      timeoutMs: STAFF_BRIDGE_TIMEOUT_MS,
      allowTextJson: true,
    }
  );

  if (!res.ok || !res.data?.ok) {
    return {
      ok: false,
      idempotencyKey,
      deepLinkUrl,
      error: res.data?.error || res.error || 'เชื่อมต่อคิวใบแจ้งซ่อม staff-main ไม่สำเร็จ',
    };
  }
  return { ok: true, rowIndex: res.data.rowIndex, ticketId, idempotencyKey, deepLinkUrl };
}

export async function submitRepairRequestRemote(
  apiUrl: string,
  job: RepairJob
): Promise<{ ok: boolean; jobNo?: string; error?: string }> {
  const valid = validateMotoApiUrl(apiUrl);
  if (!valid.ok || !valid.value) return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL' };
  const res = await safeFetchJson<{ ok?: boolean; jobNo?: string; error?: string }>(valid.value, {
    method: 'POST',
    mode: 'cors',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'submitRepairRequest',
      id: job.id,
      jobNo: job.jobNo,
      customerName: job.customerName,
      customerPhone: job.customerPhone,
      deviceName: job.deviceName,
      faultDescription: job.faultDescription,
      faultPhotos: job.faultPhotos || [],
    }),
    timeoutMs: STAFF_BRIDGE_TIMEOUT_MS,
    allowTextJson: true,
  });
  if (!res.ok || !res.data?.ok) {
    return { ok: false, error: res.data?.error || res.error || 'ส่งใบแจ้งซ่อมไม่สำเร็จ' };
  }
  return { ok: true, jobNo: res.data.jobNo };
}

export async function submitRepairInboundRemote(
  apiUrl: string,
  payload: {
    action: 'submitRepairInbound' | 'cancelRepairByCustomer';
    jobId: string;
    phone: string;
    inboundTrackingNo?: string;
    inboundCarrierName?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  const valid = validateMotoApiUrl(apiUrl);
  if (!valid.ok || !valid.value) return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL' };
  const res = await safeFetchJson<{ ok?: boolean; error?: string }>(valid.value, {
    method: 'POST',
    mode: 'cors',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      ...payload,
      phone: normalizePhoneDigitsHub(payload.phone),
    }),
    timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
    allowTextJson: true,
  });
  if (!res.ok || !res.data?.ok) {
    return { ok: false, error: res.data?.error || res.error || 'อัปเดตสถานะไม่สำเร็จ' };
  }
  return { ok: true };
}

export async function submitRepairSlipRemote(
  apiUrl: string,
  payload: {
    jobId: string;
    phone: string;
    slipDataUrl: string;
    slipFileName?: string;
  }
): Promise<{ ok: boolean; slipDriveUrl?: string; error?: string }> {
  const valid = validateMotoApiUrl(apiUrl);
  if (!valid.ok || !valid.value) return { ok: false, error: 'ยังไม่ได้ตั้งค่า Web App URL' };
  const res = await safeFetchJson<{ ok?: boolean; slipDriveUrl?: string; error?: string }>(
    valid.value,
    {
      method: 'POST',
      mode: 'cors',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'submitRepairSlip',
        jobId: payload.jobId,
        phone: normalizePhoneDigitsHub(payload.phone),
        slipDataUrl: payload.slipDataUrl,
        slipFileName: payload.slipFileName || '',
      }),
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
      allowTextJson: true,
    }
  );
  if (!res.ok || !res.data?.ok) {
    return { ok: false, error: res.data?.error || res.error || 'ส่งสลิปไม่สำเร็จ' };
  }
  return { ok: true, slipDriveUrl: res.data.slipDriveUrl };
}

export async function callCommerceOwnerApi<T = Record<string, unknown>>(
  apiUrl: string,
  secretKey: string,
  action: string,
  payload: Record<string, unknown> = {}
): Promise<{ ok: boolean; data?: T; error?: string }> {
  const valid = validateMotoApiUrl(apiUrl);
  if (!valid.ok || !valid.value) {
    return { ok: false, error: valid.error || 'กรุณาระบุ Web App URL ที่ถูกต้อง' };
  }
  if (!secretKey.trim()) {
    return { ok: false, error: 'กรุณากรอก OWNER_SECRET_KEY ก่อนเชื่อมต่อ' };
  }
  const res = await safeFetchJson<{ ok?: boolean; error?: string } & T>(valid.value, {
    method: 'POST',
    mode: 'cors',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action,
      secretKey: secretKey.trim(),
      ...payload,
    }),
    timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
    allowTextJson: true,
  });
  if (!res.ok || !res.data?.ok) {
    return { ok: false, error: res.data?.error || res.error || 'ไม่สามารถเชื่อมต่อ Web App URL ได้' };
  }
  return { ok: true, data: res.data };
}

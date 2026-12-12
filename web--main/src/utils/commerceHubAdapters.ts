import { PublicCategoryId } from '../components/CategoryShortcutCards';
import {
  CustomerOrderRecord,
  GearProductItem,
  HubCategoryTab,
  InstallmentPlanResult,
  MotorcycleItem as HubMotorcycleItem,
  MotoStatus,
  StockItemStatus,
} from '../types/commerceHub';
import {
  normalizePhoneDigitsHub,
  RepairJob,
  SurplusOrder,
  SurplusProduct,
} from './commerceHubLogic';
import {
  InstallmentCalculationResult,
  MotorcycleBookingItem,
  MotorcycleItem as ShowroomMotorcycleItem,
} from './motorcycleLogic';

export function toHubCategoryTab(category: PublicCategoryId): HubCategoryTab {
  switch (category) {
    case 'profile':
      return 'profile';
    case 'mep':
      return 'mep_repair';
    case 'software':
      return 'software_plans';
    case 'showroom':
    case 'store':
      return 'showroom_gear';
  }
}

export function fromHubCategoryTab(
  tab: HubCategoryTab,
  preferShowroom = true
): PublicCategoryId {
  switch (tab) {
    case 'profile':
      return 'profile';
    case 'mep_repair':
      return 'mep';
    case 'software_plans':
      return 'software';
    case 'showroom_gear':
      return preferShowroom ? 'showroom' : 'store';
  }
}

export function toMotoStatusLabel(status: ShowroomMotorcycleItem['status']): MotoStatus {
  if (status === 'AVAILABLE') return 'พร้อมขาย';
  if (status === 'SOLD') return 'ขายแล้ว';
  return 'ติดจอง';
}

export function toStockItemStatusLabel(status: SurplusProduct['status']): StockItemStatus {
  if (status === 'AVAILABLE') return 'พร้อมส่ง';
  if (status === 'PENDING_VERIFY') return 'รอตรวจสอบยอด';
  return 'ขายแล้ว';
}

export function toInstallmentPlanResult(
  calc: InstallmentCalculationResult
): InstallmentPlanResult {
  return {
    cashPrice: calc.cashPriceThb,
    downPayment: calc.downPaymentThb,
    financePrincipal: calc.financedAmountThb,
    months: calc.termMonths,
    monthlyRatePercent: calc.monthlyInterestRatePct,
    totalInterest: calc.totalInterestThb,
    totalPayable: calc.totalFinancedPayableThb,
    monthlyPayment: calc.monthlyInstallmentThb,
  };
}

/**
 * Converts internal motorcycle inventory record to the public Hub schema,
 * strictly omitting sensitive owner-only fields such as `costPrice`.
 */
export function toPublicMotorcycleItem(
  bike: ShowroomMotorcycleItem
): Omit<HubMotorcycleItem, 'costPrice'> {
  return {
    id: bike.id,
    brandModel: bike.model,
    year: bike.year,
    category: bike.category === 'AUTOMATIC' ? 'Auto' : 'Classic/Gear',
    mileageKm: bike.mileageKm,
    plateNo: bike.plateNumber,
    cashPrice: bike.cashPriceThb,
    defaultDownPayment: bike.minDownPaymentThb,
    monthlyInterestRate: bike.monthlyInterestRatePct,
    status: toMotoStatusLabel(bike.status),
    verifiedBadge: bike.inspectionSummary,
    imageUrl: bike.mainImageUrl,
    galleryUrls: bike.galleryUrls,
    engineVideoUrl: bike.engineSoundUrl,
    inspectionChecklist: bike.inspectionChecklist.map((item) =>
      item.note ? `${item.label} (${item.note})` : item.label
    ),
  };
}

/**
 * Converts internal surplus product record to the public Hub schema,
 * strictly omitting anti-fraud `secretMarkOrSerial` so it stays owner-only.
 */
export function toPublicGearProductItem(
  product: SurplusProduct
): Omit<GearProductItem, 'secretMarkOrSerial'> {
  const categoryMap: Record<SurplusProduct['category'], GearProductItem['category']> = {
    TOOLS: 'เครื่องมือช่าง',
    MOTO_PARTS: 'อะไหล่มอเตอร์ไซค์',
    ELECTRONICS: 'อุปกรณ์ไฟฟ้า/อิเล็กทรอนิกส์',
    APPLIANCES: 'เครื่องใช้ไฟฟ้า',
  };
  const conditionMap: Record<SurplusProduct['condition'], string> = {
    NEW_OLD_STOCK: 'ของใหม่ค้างสต็อก · สภาพพร้อมใช้งาน',
    USED_GOOD: 'มือสองสภาพดี · ตรวจเช็กโดยช่างแล้ว',
    BENCH_TESTED: 'ตรวจเช็กวงจรและทดสอบจริงโดยช่างแล้ว',
  };

  return {
    id: product.id,
    name: product.title,
    category: categoryMap[product.category],
    conditionLabel: product.conditionLabel || conditionMap[product.condition],
    price: product.priceThb,
    shippingFee: product.shippingFeeThb,
    stockQty: product.quantity,
    status: toStockItemStatusLabel(product.status),
    warrantyNote: product.description || 'ตรวจเช็กสภาพโดยช่างก่อนจัดส่ง · รับประกันสินค้าตรงปกตามที่แจ้ง',
    imageUrl: product.imageUrl,
  };
}

export function motoBookingToCustomerOrderRecord(
  booking: MotorcycleBookingItem,
  includeSlip = false
): CustomerOrderRecord {
  const statusMap: Record<MotorcycleBookingItem['status'], CustomerOrderRecord['status']> = {
    PENDING_VERIFY: 'รอตรวจสอบยอด',
    APPROVED_RESERVED: 'ยืนยันยอดแล้ว',
    CONVERTED_TO_CONTRACT: 'เสร็จสิ้น',
    CANCELLED: 'ยกเลิก/คืนสต็อก',
  };

  const paymentPlanSummary =
    booking.paymentType === 'CASH'
      ? `ซื้อเงินสด ฿${(Number(booking.cashPriceThb) || 0).toLocaleString('th-TH')} (มัดจำจอง ฿${(Number(booking.depositAmountThb) || 0).toLocaleString('th-TH')})`
      : `ซื้อเงินผ่อน · ดาวน์ ฿${(Number(booking.downPaymentThb) || 0).toLocaleString('th-TH')} · ${booking.termMonths} งวด (฿${(Number(booking.monthlyInstallmentThb) || 0).toLocaleString('th-TH')}/ด.) · มัดจำ ฿${(Number(booking.depositAmountThb) || 0).toLocaleString('th-TH')}`;

  return {
    orderId: booking.bookingNo,
    type: 'MOTO_BOOKING',
    itemTitle: booking.motorcycleLabel,
    customerName: booking.customerName,
    phone: booking.customerPhone,
    shippingOrNotes:
      booking.notes ||
      (booking.convertedContractNo
        ? `ออกสัญญาเช่าซื้อเลขที่ ${booking.convertedContractNo} แล้ว`
        : 'นัดตรวจรถ / รับรถที่โชว์รูม'),
    paymentPlanSummary,
    totalAmount: booking.depositAmountThb,
    slipDataUrl: includeSlip ? booking.slipDataUrl : undefined,
    status: statusMap[booking.status],
    createdAt: booking.createdAt,
  };
}

export function surplusOrderToCustomerOrderRecord(
  order: SurplusOrder,
  includePrivate = false
): CustomerOrderRecord {
  const statusMap: Record<SurplusOrder['status'], CustomerOrderRecord['status']> = {
    PENDING_SLIP: 'รอตรวจสอบยอด',
    PACKING: 'ยืนยันยอดแล้ว',
    SHIPPED: 'เสร็จสิ้น',
    CANCELLED: 'ยกเลิก/คืนสต็อก',
  };

  return {
    orderId: order.orderNo,
    type: 'GEAR_ORDER',
    itemTitle: order.productTitle,
    customerName: order.customerName,
    phone: order.customerPhone,
    shippingOrNotes: includePrivate ? order.shippingAddress : 'จัดส่งตามที่อยู่ที่ลูกค้าแจ้งไว้',
    totalAmount: order.totalThb,
    slipDataUrl: includePrivate ? order.slipDataUrl : undefined,
    trackingNo: order.trackingNo,
    status: statusMap[order.status],
    createdAt: order.createdAt,
  };
}

export function repairJobToCustomerOrderRecord(
  job: RepairJob,
  includePrivate = false
): CustomerOrderRecord {
  const statusMap: Record<RepairJob['status'], CustomerOrderRecord['status']> = {
    WAITING_PARCEL: 'รอตรวจสอบยอด',
    PENDING_QUOTE: 'รอตรวจสอบยอด',
    QUOTED_WAIT_SHIP: 'ยืนยันยอดแล้ว',
    RECEIVED_REPAIRING: 'กำลังจัดส่ง/ซ่อม',
    REPAIRED_UNPAID: job.paymentSubmittedAt && !job.isPaid ? 'รอตรวจสอบยอด' : 'กำลังจัดส่ง/ซ่อม',
    SHIPPED_BACK: 'เสร็จสิ้น',
    CANCELLED: 'ยกเลิก/คืนสต็อก',
  };

  return {
    orderId: job.jobNo,
    type: 'MAIL_REPAIR',
    itemTitle: job.deviceName,
    customerName: job.customerName,
    phone: job.customerPhone,
    shippingOrNotes: job.repairDetail || job.faultDescription,
    totalAmount: job.repairFeeThb + job.returnShippingFeeThb,
    slipDataUrl: includePrivate ? job.slipDataUrl : undefined,
    trackingNo: job.trackingNo,
    status: statusMap[job.status],
    createdAt: job.createdAt,
  };
}

export function buildUnifiedCustomerOrderRecords(params: {
  bookings: MotorcycleBookingItem[];
  orders: SurplusOrder[];
  repairJobs: RepairJob[];
  includePrivate?: boolean;
}): CustomerOrderRecord[] {
  const includePrivate = Boolean(params.includePrivate);
  const all: CustomerOrderRecord[] = [
    ...params.bookings.map((b) => motoBookingToCustomerOrderRecord(b, includePrivate)),
    ...params.orders.map((o) => surplusOrderToCustomerOrderRecord(o, includePrivate)),
    ...params.repairJobs.map((r) => repairJobToCustomerOrderRecord(r, includePrivate)),
  ];
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function lookupUnifiedCustomerOrdersByPhone(
  params: {
    bookings: MotorcycleBookingItem[];
    orders: SurplusOrder[];
    repairJobs: RepairJob[];
  },
  rawPhone: string
): CustomerOrderRecord[] {
  const digits = normalizePhoneDigitsHub(rawPhone);
  if (digits.length < 9) return [];

  const matchedBookings = params.bookings.filter(
    (b) => normalizePhoneDigitsHub(b.customerPhone) === digits
  );
  const matchedOrders = params.orders.filter(
    (o) => normalizePhoneDigitsHub(o.customerPhone) === digits
  );
  const matchedRepairs = params.repairJobs.filter(
    (r) => normalizePhoneDigitsHub(r.customerPhone) === digits
  );

  return buildUnifiedCustomerOrderRecords({
    bookings: matchedBookings,
    orders: matchedOrders,
    repairJobs: matchedRepairs,
    includePrivate: false,
  });
}

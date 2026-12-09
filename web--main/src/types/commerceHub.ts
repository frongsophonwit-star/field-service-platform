// src/types/commerceHub.ts
export type HubCategoryTab = 'profile' | 'mep_repair' | 'software_plans' | 'showroom_gear';

export type StockItemStatus = 'พร้อมส่ง' | 'รอตรวจสอบยอด' | 'ขายแล้ว';
export type MotoStatus = 'พร้อมขาย' | 'ติดจอง' | 'ขายแล้ว';

export interface InstallmentPlanResult {
  cashPrice: number;
  downPayment: number;
  financePrincipal: number;
  months: number;
  monthlyRatePercent: number;
  totalInterest: number;
  totalPayable: number;
  monthlyPayment: number;
}

export interface MotorcycleItem {
  id: string;
  brandModel: string;
  year: number;
  category: 'Auto' | 'Classic/Gear';
  mileageKm: number;
  plateNo?: string;
  costPrice?: number; // ซ่อนจากหน้าสาธารณะ
  cashPrice: number;
  defaultDownPayment: number;
  monthlyInterestRate: number; // เช่น 1.25 ต่อเดือน
  status: MotoStatus;
  verifiedBadge: string;
  imageUrl: string;
  galleryUrls: string[];
  engineVideoUrl?: string;
  inspectionChecklist: string[];
}

export interface GearProductItem {
  id: string;
  name: string;
  category: 'เครื่องมือช่าง' | 'อะไหล่มอเตอร์ไซค์' | 'อุปกรณ์ไฟฟ้า/อิเล็กทรอนิกส์';
  conditionLabel: string; // เช่น "ตรวจเช็กวงจรโดยช่างแล้ว"
  price: number;
  shippingFee: number;
  stockQty: number;
  status: StockItemStatus;
  secretMarkOrSerial?: string; // เก็บฝั่งหลังบ้าน/บันทึก
  warrantyNote: string;
  imageUrl: string;
}

export interface CustomerOrderRecord {
  orderId: string;
  type: 'MOTO_BOOKING' | 'GEAR_ORDER' | 'MAIL_REPAIR';
  itemTitle: string;
  customerName: string;
  phone: string;
  shippingOrNotes: string;
  paymentPlanSummary?: string;
  totalAmount: number;
  slipDataUrl?: string;
  trackingNo?: string;
  status:
    | 'รอตรวจสอบยอด'
    | 'ยืนยันยอดแล้ว'
    | 'กำลังจัดส่ง/ซ่อม'
    | 'เสร็จสิ้น'
    | 'ยกเลิก/คืนสต็อก';
  createdAt: string;
}

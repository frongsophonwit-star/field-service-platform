import * as XLSX from 'xlsx';
import type { GearProductItem } from '../types/commerceHub';
import type { MotorcycleItem } from './motorcycleLogic';

export type SpreadsheetImportTarget =
  | 'gear'
  | 'motorcycle'
  | 'software'
  | 'affiliate'
  | 'vehicleAffiliate'
  | 'diagnostic';

export interface SoftwareCatalogItem {
  id: string;
  title: string;
  category: string;
  licenseType: string;
  price: number;
  monthlyRent: number;
  demoUrl: string;
  featuresSummary: string;
  status: string;
}

export interface AffiliatePartnerItem {
  id: string;
  productName: string;
  shopName: string;
  platform: string;
  category: string;
  priceRange: string;
  specNote: string;
  affiliateUrl: string;
  isActive: boolean;
}

export interface VehicleAffiliatePartnerItem {
  id: string;
  vehicleTitle: string;
  platform: string;
  category: string;
  priceRange: string;
  specNote: string;
  affiliateUrl: string;
  isActive: boolean;
}

export interface DiagnosticKnowledgeItem {
  id: string;
  sourceType: string;
  industryPack: string;
  makeModelYear: string;
  dtcOrSymptom: string;
  measuredValuesJson: string;
  rootCause: string;
  verifiedFixSteps: string;
  replacedPartsJson: string;
}

export interface SpreadsheetImportAnalysis {
  target: SpreadsheetImportTarget | null;
  gearItems: GearProductItem[];
  motorcycleItems: MotorcycleItem[];
  softwareItems: SoftwareCatalogItem[];
  affiliateItems: AffiliatePartnerItem[];
  vehicleAffiliateItems: VehicleAffiliatePartnerItem[];
  diagnosticItems: DiagnosticKnowledgeItem[];
  categoryCounts: Record<SpreadsheetImportTarget, number>;
  errors: string[];
}

type RawRow = Record<string, unknown>;

const TARGET_HEADERS: Record<SpreadsheetImportTarget, string[]> = {
  gear: [
    'ID',
    'Name',
    'Category',
    'Condition_Label',
    'Price',
    'Shipping_Fee',
    'Stock_Qty',
    'Status',
    'Secret_Mark',
  ],
  motorcycle: [
    'ID',
    'Brand_Model',
    'Year',
    'Category',
    'Mileage_Km',
    'Plate_No',
    'Cost_Price',
    'Cash_Price',
    'Default_Down',
    'Interest_Rate',
    'Status',
  ],
  software: [
    'ID',
    'Title',
    'Category',
    'License_Type',
    'Price',
    'Monthly_Rent',
    'Demo_Url',
    'Features_Summary',
    'Status',
  ],
  affiliate: [
    'ID',
    'Product_Name',
    'Shop_Name',
    'Platform',
    'Category',
    'Price_Range',
    'Spec_Note',
    'Affiliate_Url',
    'Is_Active',
  ],
  vehicleAffiliate: [
    'ID',
    'Vehicle_Title',
    'Platform',
    'Category',
    'Price_Range',
    'Spec_Note',
    'Affiliate_Url',
    'Is_Active',
  ],
  diagnostic: [
    'id',
    'source_type',
    'industry_pack',
    'make_model_year',
    'dtc_or_symptom',
    'measured_values_json',
    'root_cause',
    'verified_fix_steps',
    'replaced_parts_json',
  ],
};

const TARGET_SIGNATURES: Record<SpreadsheetImportTarget, string[]> = {
  gear: ['name', 'condition_label', 'shipping_fee', 'stock_qty', 'secret_mark'],
  motorcycle: [
    'brand_model',
    'mileage_km',
    'plate_no',
    'cost_price',
    'cash_price',
    'default_down',
    'interest_rate',
  ],
  software: [
    'title',
    'license_type',
    'monthly_rent',
    'demo_url',
    'features_summary',
  ],
  affiliate: [
    'product_name',
    'shop_name',
    'platform',
    'price_range',
    'spec_note',
    'affiliate_url',
    'is_active',
    'รหัสสินค้า',
    'ชื่อสินค้า',
    'ชื่อร้านค้า',
    'ลิงก์ข้อเสนอ',
    'ลิงก์ข้อเสนอสินค้า',
    'ลิงก์สินค้า',
    'อัตราค่าคอมมิชชัน',
    'คอมมิชชัน',
  ],
  vehicleAffiliate: [
    'vehicle_title',
    'platform',
    'category',
    'price_range',
    'spec_note',
    'affiliate_url',
    'is_active',
  ],
  diagnostic: [
    'source_type',
    'industry_pack',
    'make_model_year',
    'dtc_or_symptom',
    'measured_values_json',
    'verified_fix_steps',
    'replaced_parts_json',
  ],
};

const GEAR_ALIASES = {
  id: ['id', 'รหัส', 'รหัสสินค้า', 'sku'],
  name: ['name', 'title', 'product_name', 'item_name', 'ชื่อ', 'ชื่อสินค้า', 'รายการ', 'รายการสินค้า', 'สินค้า'],
  category: ['category', 'cat', 'type', 'group', 'หมวดหมู่', 'หมวด', 'ประเภท', 'ประเภทสินค้า', 'กลุ่มสินค้า'],
  conditionLabel: ['condition_label', 'condition', 'สภาพ'],
  price: ['price', 'price_thb', 'sale_price', 'amount', 'ราคา', 'ราคาขาย', 'ราคาปกติ', 'ราคาเริ่มต้น', 'ราคา (บาท)'],
  shippingFee: ['shipping_fee', 'shipping', 'ค่าจัดส่ง', 'ค่าขนส่ง'],
  stockQty: ['stock_qty', 'quantity', 'จำนวน', 'สต็อก'],
  status: ['status', 'สถานะ'],
  secretMark: ['secret_mark', 'secret_mark_or_serial', 'serial', 'รหัสลับ'],
  imageUrl: ['image_url', 'image', 'รูป', 'รูปสินค้า'],
  payloadJson: ['payload_json', 'payload'],
};

const MOTORCYCLE_ALIASES = {
  id: ['id', 'รหัส', 'รหัสรถ', 'sku'],
  brandModel: ['brand_model', 'model', 'รุ่น', 'รุ่นรถ', 'ชื่อรุ่น'],
  brand: ['brand', 'ยี่ห้อ', 'ยี่ห้อรถ'],
  year: ['year', 'ปี', 'ปีรถ'],
  category: ['category', 'หมวดหมู่', 'ประเภท'],
  mileageKm: ['mileage_km', 'mileage', 'เลขไมล์', 'ระยะทาง'],
  plateNo: ['plate_no', 'plate_number', 'plate', 'ทะเบียน'],
  costPrice: ['cost_price', 'cost', 'ต้นทุน'],
  cashPrice: ['cash_price', 'cash_price_thb', 'price', 'ราคา'],
  defaultDown: ['default_down', 'min_down_payment', 'down_payment', 'เงินดาวน์'],
  interestRate: [
    'interest_rate',
    'monthly_interest_rate',
    'ดอกเบี้ย',
    'ดอกเบี้ยต่อเดือน',
  ],
  status: ['status', 'สถานะ'],
  payloadJson: ['payload_json', 'payload'],
};

function normalizeHeader(value: string): string {
  return value
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[()]/g, '');
}

function readRowValue(row: RawRow, aliases: string[]): unknown {
  const normalized = new Map(
    Object.keys(row).map((key) => [normalizeHeader(key), row[key]])
  );
  for (const alias of aliases) {
    const value = normalized.get(normalizeHeader(alias));
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }
  return undefined;
}

function toText(value: unknown, fallback = ''): string {
  return value === undefined || value === null ? fallback : String(value).trim();
}

export function parseThaiCompactPrice(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  const cleaned = String(value ?? '')
    .replace(/[฿,\s]/g, '')
    .replace(/บาท/g, '')
    .trim();
  if (!cleaned) return null;

  const unitMatch = cleaned.match(/^(\d+(?:\.\d+)?)(พัน|หมื่น|แสน|ล้าน|k|m)$/i);
  if (unitMatch) {
    const base = Number(unitMatch[1]);
    if (!Number.isFinite(base)) return null;
    const unit = unitMatch[2].toLowerCase();
    const multiplier =
      unit === 'พัน' || unit === 'k'
        ? 1_000
        : unit === 'หมื่น'
          ? 10_000
          : unit === 'แสน'
            ? 100_000
            : 1_000_000;
    return Math.round(base * multiplier);
  }

  const direct = Number(cleaned);
  return Number.isFinite(direct) && direct >= 0 ? direct : null;
}

export function formatAffiliatePriceRange(value: unknown): string {
  const raw = toText(value);
  if (!raw) return '';

  const rangeParts = raw.split(/\s*[-–~]\s*/).filter(Boolean);
  if (rangeParts.length === 2) {
    const low = parseThaiCompactPrice(rangeParts[0]);
    const high = parseThaiCompactPrice(rangeParts[1]);
    if (low !== null && high !== null) {
      return `฿${(Number(low) || 0).toLocaleString('th-TH')} - ฿${(Number(high) || 0).toLocaleString('th-TH')}`;
    }
  }

  const single = parseThaiCompactPrice(raw);
  if (single !== null) {
    return `฿${(Number(single) || 0).toLocaleString('th-TH')}`;
  }

  return raw;
}

export function parseAffiliateNumericPrice(priceRange: unknown): number {
  const raw = toText(priceRange);
  if (!raw) return 0;
  const firstPart = raw.split(/\s*[-–~]\s*/)[0] || raw;
  return parseThaiCompactPrice(firstPart) ?? 0;
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const compact = parseThaiCompactPrice(value);
  if (compact !== null) return compact;
  const parsed = Number(String(value ?? '').replace(/[,฿]/g, '').trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  const text = toText(value).toLowerCase();
  return ['true', '1', 'yes', 'active', 'เปิด', 'ใช้งาน'].includes(text);
}

function parseJson(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null) {
    return value as Record<string, unknown>;
  }
  if (typeof value !== 'string' || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeGearCategory(value: unknown): GearProductItem['category'] {
  const text = toText(value);
  if (text === 'APPLIANCES' || text.includes('เครื่องใช้ไฟฟ้า')) {
    return 'เครื่องใช้ไฟฟ้า';
  }
  if (text === 'MOTO_PARTS' || text.includes('อะไหล')) return 'อะไหล่มอเตอร์ไซค์';
  if (text === 'ELECTRONICS' || text.includes('ไฟฟ้า') || text.includes('อิเล็ก')) {
    return 'อุปกรณ์ไฟฟ้า/อิเล็กทรอนิกส์';
  }
  return 'เครื่องมือช่าง';
}

function inferAffiliateCategory(explicitCategory: unknown, productName: string): string {
  const explicit = toText(explicitCategory);
  if (explicit) return explicit;
  if (
    /แอร์|พัดลม|ดูดฝุ่น|ปลั๊ก|สวิตช์|หลอดไฟ|โคมไฟ|ลำโพง|หูฟัง|แบต|สายไฟ|ตู้เย็น|เครื่องซักผ้า|ไมโครเวฟ|เตารีด|หม้อ|กาต้มน้ำ|ทีวี|เครื่องทำน้ำอุ่น|ฟอกอากาศ/i.test(
      productName
    )
  ) {
    return 'เครื่องใช้ไฟฟ้า';
  }
  if (
    /ไขควง|บล็อกชุด|ประแจ|ต๊าป|เครื่องมือ|ขัดสี|วัดแรงดัน|สว่าน|เจียร|มัลติมิเตอร์|แคลมป์มิเตอร์|หัวแร้ง|คีม|เลื่อย|ตลับเมตร|เครื่องเชื่อม/i.test(
      productName
    )
  ) {
    return 'เครื่องมือช่าง';
  }
  if (
    /มอเตอร์ไซค์|จักรยานยนต์|โช๊ค|ยางใน|วาล์วยาง|รถยนต์|โซ่|สเตอร์|ผ้าเบรก|ผ้าเบรค|หมวกกันน็อค|น้ำมันเครื่อง|หัวเทียน/i.test(
      productName
    )
  ) {
    return 'อะไหล่มอเตอร์ไซค์';
  }
  return 'สินค้าแนะนำ';
}

export function convertAffiliateToGearProduct(
  item: AffiliatePartnerItem
): GearProductItem {
  const noteParts = [
    item.shopName ? `ร้าน: ${item.shopName}` : '',
    item.specNote || '',
    item.affiliateUrl ? `ลิงก์ข้อเสนอ: ${item.affiliateUrl}` : '',
  ].filter(Boolean);

  return {
    id: item.id || makeId('AFF'),
    name: item.productName || 'สินค้าพาร์ทเนอร์',
    category: normalizeGearCategory(item.category),
    conditionLabel: `${item.platform || 'Shopee'} Affiliate · ของใหม่จากร้านพาร์ทเนอร์`,
    price: parseAffiliateNumericPrice(item.priceRange),
    shippingFee: 0,
    stockQty: 1,
    status: item.isActive === false ? 'รอตรวจสอบยอด' : 'พร้อมส่ง',
    warrantyNote: noteParts.join(' · ') || 'สินค้าพาร์ทเนอร์จาก Shopee Affiliate',
    imageUrl: '',
  };
}

function normalizeGearStatus(value: unknown): GearProductItem['status'] {
  const text = toText(value).toUpperCase();
  if (text === 'SOLD' || text.includes('ขายแล้ว')) return 'ขายแล้ว';
  if (text === 'PENDING_VERIFY' || text.includes('รอตรวจ')) {
    return 'รอตรวจสอบยอด';
  }
  return 'พร้อมส่ง';
}

function mapGearRow(row: RawRow): GearProductItem {
  const payload = parseJson(readRowValue(row, GEAR_ALIASES.payloadJson));
  const id = toText(readRowValue(row, GEAR_ALIASES.id) ?? payload.id);
  return {
    id: id || makeId('GEAR'),
    name: toText(readRowValue(row, GEAR_ALIASES.name) ?? payload.name),
    category: normalizeGearCategory(
      readRowValue(row, GEAR_ALIASES.category) ?? payload.category
    ),
    conditionLabel: toText(
      readRowValue(row, GEAR_ALIASES.conditionLabel) ?? payload.conditionLabel,
      'ตรวจเช็กโดยช่างแล้ว'
    ),
    price: toNumber(readRowValue(row, GEAR_ALIASES.price) ?? payload.price),
    shippingFee: toNumber(
      readRowValue(row, GEAR_ALIASES.shippingFee) ?? payload.shippingFee
    ),
    stockQty: toNumber(
      readRowValue(row, GEAR_ALIASES.stockQty) ?? payload.stockQty,
      1
    ),
    status: normalizeGearStatus(
      readRowValue(row, GEAR_ALIASES.status) ?? payload.status
    ),
    secretMarkOrSerial:
      toText(
        readRowValue(row, GEAR_ALIASES.secretMark) ?? payload.secretMarkOrSerial
      ) || undefined,
    warrantyNote: toText(payload.warrantyNote),
    imageUrl: toText(
      readRowValue(row, GEAR_ALIASES.imageUrl) ?? payload.imageUrl
    ),
  };
}

function mapMotorcycleRow(row: RawRow): MotorcycleItem {
  const payload = parseJson(readRowValue(row, MOTORCYCLE_ALIASES.payloadJson));
  const id = toText(readRowValue(row, MOTORCYCLE_ALIASES.id) ?? payload.id);
  const brandModel = toText(
    readRowValue(row, MOTORCYCLE_ALIASES.brandModel) ?? payload.brandModel
  );
  const brand = toText(
    readRowValue(row, MOTORCYCLE_ALIASES.brand) ?? payload.brand
  );
  const model =
    toText(readRowValue(row, ['Model', 'model']) ?? payload.model) ||
    (brand && brandModel.startsWith(`${brand} `)
      ? brandModel.slice(brand.length).trim()
      : brandModel);
  return {
    id: id || makeId('MOTO'),
    model: model || brandModel,
    brand: brand || brandModel.split(' ')[0],
    year: toNumber(readRowValue(row, MOTORCYCLE_ALIASES.year) ?? payload.year, 2024),
    category:
      toText(readRowValue(row, MOTORCYCLE_ALIASES.category) ?? payload.category)
        .toUpperCase()
        .includes('CLASSIC')
        ? 'CLASSIC_GEAR'
        : 'AUTOMATIC',
    mileageKm: toNumber(
      readRowValue(row, MOTORCYCLE_ALIASES.mileageKm) ?? payload.mileageKm
    ),
    cashPriceThb: toNumber(
      readRowValue(row, MOTORCYCLE_ALIASES.cashPrice) ?? payload.cashPrice
    ),
    minDownPaymentThb: toNumber(
      readRowValue(row, MOTORCYCLE_ALIASES.defaultDown) ??
        payload.defaultDownPayment
    ),
    monthlyInterestRatePct: toNumber(
      readRowValue(row, MOTORCYCLE_ALIASES.interestRate) ??
        payload.monthlyInterestRate,
      1.59
    ),
    status: (() => {
      const status = toText(
        readRowValue(row, MOTORCYCLE_ALIASES.status) ?? payload.status
      ).toUpperCase();
      if (status.includes('SOLD') || status.includes('ขายแล้ว')) return 'SOLD';
      if (status.includes('RESERVED') || status.includes('จอง')) {
        return 'RESERVED';
      }
      if (status.includes('PENDING') || status.includes('รอ')) {
        return 'PENDING_BOOKING';
      }
      return 'AVAILABLE';
    })(),
    color: toText(payload.color),
    engineCc: toNumber(payload.engineCc, 125),
    plateNumber:
      toText(readRowValue(row, MOTORCYCLE_ALIASES.plateNo) ?? payload.plateNo) ||
      undefined,
    mainImageUrl: toText(payload.mainImageUrl),
    galleryUrls: [],
    engineSoundUrl: toText(payload.engineSoundUrl) || undefined,
    inspectionSummary: toText(
      payload.inspectionSummary,
      'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว'
    ),
    inspectionChecklist: [],
    serviceHistory: [],
    notes: toText(payload.notes) || undefined,
    updatedAt: toText(payload.updatedAt),
  };
}

function mapSoftwareRow(row: RawRow): SoftwareCatalogItem {
  return {
    id: toText(readRowValue(row, ['ID', 'id', 'รหัสสินค้า'])) || makeId('SOFT'),
    title: toText(readRowValue(row, ['Title', 'title'])),
    category: (() => { const c = toText(readRowValue(row, ['Category', 'category', 'หมวดหมู่', 'ประเภท'])); if (c) return c; const n = toText(readRowValue(row, ['Product_Name', 'product_name', 'ชื่อสินค้า'])); if (/แอร์|พัดลม|ดูดฝุ่น|ปลั๊ก|สวิตช์|หลอดไฟ|ลำโพง|หูฟัง|แบต|สายไฟ/i.test(n)) return 'เครื่องใช้ไฟฟ้า'; if (/ไขควง|บล็อกชุด|ประแจ|ต๊าป|เครื่องมือ|ขัดสี|วัดแรงดัน/i.test(n)) return 'เครื่องมือช่าง'; if (/มอเตอร์ไซค์|จักรยานยนต์|โช๊ค|ยางใน|วาล์วยาง|รถยนต์/i.test(n)) return 'อะไหล่มอเตอร์ไซค์'; return 'สินค้าแนะนำ'; })(),
    licenseType: toText(readRowValue(row, ['License_Type', 'license_type'])),
    price: toNumber(readRowValue(row, ['Price', 'price'])),
    monthlyRent: toNumber(readRowValue(row, ['Monthly_Rent', 'monthly_rent'])),
    demoUrl: toText(readRowValue(row, ['Demo_Url', 'demo_url'])),
    featuresSummary: toText(
      readRowValue(row, ['Features_Summary', 'features_summary'])
    ),
    status: toText(readRowValue(row, ['Status', 'status'])),
  };
}

function mapAffiliateRow(row: RawRow): AffiliatePartnerItem {
  const productName = toText(
    readRowValue(row, ['Product_Name', 'product_name', 'ชื่อสินค้า', 'ชื่อ', 'รายการ'])
  );
  const affiliateUrl = toText(
    readRowValue(row, [
      'Affiliate_Url',
      'affiliate_url',
      'ลิงก์ข้อเสนอ',
      'ลิงก์ข้อเสนอสินค้า',
      'ลิงก์สินค้า',
      'ลิงก์',
    ])
  );
  const explicitSpecNote = toText(
    readRowValue(row, ['Spec_Note', 'spec_note', 'หมายเหตุ'])
  );
  const commissionRate = toText(
    readRowValue(row, ['อัตราค่าคอมมิชชัน', 'คอมมิชชัน', 'commission_rate', 'commission'])
  );
  const salesText = toText(
    readRowValue(row, ['ยอดขาย', 'ยอดขายต่อเดือน', 'ขายแล้ว', 'sales'])
  );
  const synthesizedNote = [
    commissionRate ? `ค่าคอม ${commissionRate}` : '',
    salesText ? `ยอดขาย ${salesText}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const rawActive = readRowValue(row, ['Is_Active', 'is_active', 'สถานะ']);

  return {
    id:
      toText(readRowValue(row, ['ID', 'id', 'รหัสสินค้า', 'item_id'])) ||
      makeId('AFF'),
    productName,
    shopName:
      toText(readRowValue(row, ['Shop_Name', 'shop_name', 'ชื่อร้านค้า', 'ร้านค้า'])) ||
      'Shopee Partner',
    platform:
      toText(readRowValue(row, ['Platform', 'platform', 'แพลตฟอร์ม'])) ||
      (/lazada/i.test(affiliateUrl) ? 'Lazada' : 'Shopee'),
    category: inferAffiliateCategory(
      readRowValue(row, ['Category', 'category', 'หมวดหมู่', 'หมวดหมู่สินค้า', 'ประเภท']),
      productName
    ),
    priceRange: formatAffiliatePriceRange(
      readRowValue(row, [
        'Price_Range',
        'price_range',
        'ราคา',
        'ราคา (฿)',
        'ราคา (บาท)',
        'ราคาขาย',
        'ราคาปกติ',
        'price',
      ])
    ),
    specNote: explicitSpecNote || synthesizedNote,
    affiliateUrl,
    isActive: rawActive === undefined ? true : toBoolean(rawActive),
  };
}

function mapVehicleAffiliateRow(row: RawRow): VehicleAffiliatePartnerItem {
  return {
    id: toText(readRowValue(row, ['ID', 'id', 'รหัสสินค้า'])) || makeId('VEH'),
    vehicleTitle: toText(
      readRowValue(row, ['Vehicle_Title', 'vehicle_title', 'Title', 'title'])
    ),
    platform: toText(readRowValue(row, ['Platform', 'platform', 'แพลตฟอร์ม'])) || (/lazada/i.test(toText(readRowValue(row, ['Affiliate_Url', 'affiliate_url', 'ลิงก์ข้อเสนอ', 'ลิงก์สินค้า']))) ? 'Lazada' : 'Shopee'),
    category: (() => { const c = toText(readRowValue(row, ['Category', 'category', 'หมวดหมู่', 'ประเภท'])); if (c) return c; const n = toText(readRowValue(row, ['Product_Name', 'product_name', 'ชื่อสินค้า'])); if (/แอร์|พัดลม|ดูดฝุ่น|ปลั๊ก|สวิตช์|หลอดไฟ|ลำโพง|หูฟัง|แบต|สายไฟ/i.test(n)) return 'เครื่องใช้ไฟฟ้า'; if (/ไขควง|บล็อกชุด|ประแจ|ต๊าป|เครื่องมือ|ขัดสี|วัดแรงดัน/i.test(n)) return 'เครื่องมือช่าง'; if (/มอเตอร์ไซค์|จักรยานยนต์|โช๊ค|ยางใน|วาล์วยาง|รถยนต์/i.test(n)) return 'อะไหล่มอเตอร์ไซค์'; return 'สินค้าแนะนำ'; })(),
    priceRange: toText(
      readRowValue(row, ['Price_Range', 'price_range'])
    ),
    specNote: toText(readRowValue(row, ['Spec_Note', 'spec_note'])),
    affiliateUrl: toText(
      readRowValue(row, ['Affiliate_Url', 'affiliate_url'])
    ),
    isActive: toBoolean(readRowValue(row, ['Is_Active', 'is_active'])),
  };
}

function mapDiagnosticRow(row: RawRow): DiagnosticKnowledgeItem {
  return {
    id: toText(readRowValue(row, ['id', 'ID'])) || makeId('DIAG'),
    sourceType: toText(readRowValue(row, ['source_type', 'Source_Type'])),
    industryPack: toText(readRowValue(row, ['industry_pack', 'Industry_Pack'])),
    makeModelYear: toText(
      readRowValue(row, ['make_model_year', 'Make_Model_Year'])
    ),
    dtcOrSymptom: toText(
      readRowValue(row, ['dtc_or_symptom', 'DTC_or_Symptom'])
    ),
    measuredValuesJson: toText(
      readRowValue(row, ['measured_values_json', 'Measured_Values_JSON'])
    ),
    rootCause: toText(readRowValue(row, ['root_cause', 'Root_Cause'])),
    verifiedFixSteps: toText(
      readRowValue(row, ['verified_fix_steps', 'Verified_Fix_Steps'])
    ),
    replacedPartsJson: toText(
      readRowValue(row, ['replaced_parts_json', 'Replaced_Parts_JSON'])
    ),
  };
}

function scoreTarget(rows: RawRow[]): SpreadsheetImportTarget | null {
  const keys = new Set(
    rows.flatMap((row) => Object.keys(row).map(normalizeHeader))
  );
  const scores = Object.fromEntries(
    (Object.keys(TARGET_SIGNATURES) as SpreadsheetImportTarget[]).map(
      (target) => [
        target,
        TARGET_SIGNATURES[target].filter((header) => keys.has(header)).length,
      ]
    )
  ) as Record<SpreadsheetImportTarget, number>;
  const [target, score] = (
    Object.entries(scores) as Array<[SpreadsheetImportTarget, number]>
  ).sort((a, b) => b[1] - a[1])[0] || [null, 0];
  return score > 0 ? target : null;
}

function emptyAnalysis(): SpreadsheetImportAnalysis {
  return {
    target: null,
    gearItems: [],
    motorcycleItems: [],
    softwareItems: [],
    affiliateItems: [],
    vehicleAffiliateItems: [],
    diagnosticItems: [],
    categoryCounts: {
      gear: 0,
      motorcycle: 0,
      software: 0,
      affiliate: 0,
      vehicleAffiliate: 0,
      diagnostic: 0,
    },
    errors: [],
  };
}

export function parseSpreadsheetRows(
  rows: RawRow[],
  requestedTarget: SpreadsheetImportTarget
): SpreadsheetImportAnalysis {
  const analysis = emptyAnalysis();
  const target = scoreTarget(rows);
  analysis.target = target;
  const validRows = rows.filter((row) =>
    Object.values(row).some(
      (value) =>
        value !== undefined &&
        value !== null &&
        String(value).trim()
    )
  );
  if (!validRows.length) analysis.errors.push('ไม่พบรายการในไฟล์');
  const isCompatibleAffiliateForGear =
    requestedTarget === 'gear' && target === 'affiliate';
  if (target && target !== requestedTarget && !isCompatibleAffiliateForGear) {
    analysis.errors.push(
      `ไฟล์นี้เป็นข้อมูลหมวด ${target} แต่กำลังนำเข้าหมวด ${requestedTarget}`
    );
  }
  if (target === 'gear') {
    analysis.gearItems = validRows.map(mapGearRow);
  } else if (target === 'motorcycle') {
    analysis.motorcycleItems = validRows.map(mapMotorcycleRow);
  } else if (target === 'software') {
    analysis.softwareItems = validRows.map(mapSoftwareRow);
  } else if (target === 'affiliate') {
    analysis.affiliateItems = validRows.map(mapAffiliateRow);
  } else if (target === 'vehicleAffiliate') {
    analysis.vehicleAffiliateItems = validRows.map(mapVehicleAffiliateRow);
  } else if (target === 'diagnostic') {
    analysis.diagnosticItems = validRows.map(mapDiagnosticRow);
  }
  if (target) analysis.categoryCounts[target] = validRows.length;
  return analysis;
}

function rowsFromWorkbook(workbook: XLSX.WorkBook): RawRow[] {
  const rows: RawRow[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    rows.push(...(XLSX.utils.sheet_to_json(sheet, { defval: '' }) as RawRow[]));
  }
  return rows;
}

export async function parseSpreadsheetFile(
  file: File,
  requestedTarget: SpreadsheetImportTarget
): Promise<SpreadsheetImportAnalysis> {
  const lowerName = (file.name || '').toLowerCase();
  const isTextTable =
    lowerName.endsWith('.csv') ||
    lowerName.endsWith('.tsv') ||
    lowerName.endsWith('.txt') ||
    file.type === 'text/csv' ||
    file.type === 'text/tab-separated-values';
  const workbook = isTextTable
    ? XLSX.read((await file.text()).replace(/^\uFEFF/, ''), {
        type: 'string',
        raw: false,
      })
    : XLSX.read(await file.arrayBuffer(), {
        type: 'array',
        cellDates: false,
      });
  return parseSpreadsheetRows(rowsFromWorkbook(workbook), requestedTarget);
}

export async function parseSpreadsheetFiles(
  files: File[],
  requestedTarget: SpreadsheetImportTarget
): Promise<SpreadsheetImportAnalysis> {
  const merged = emptyAnalysis();
  for (const file of files) {
    const analysis = await parseSpreadsheetFile(file, requestedTarget);
    merged.gearItems.push(...analysis.gearItems);
    merged.motorcycleItems.push(...analysis.motorcycleItems);
    merged.softwareItems.push(...analysis.softwareItems);
    merged.affiliateItems.push(...analysis.affiliateItems);
    merged.vehicleAffiliateItems.push(...analysis.vehicleAffiliateItems);
    merged.diagnosticItems.push(...analysis.diagnosticItems);
    for (const target of Object.keys(merged.categoryCounts) as SpreadsheetImportTarget[]) {
      merged.categoryCounts[target] += analysis.categoryCounts[target];
    }
    merged.errors.push(...analysis.errors.map((error) => `${file.name}: ${error}`));
  }
  const top = (
    Object.entries(merged.categoryCounts) as Array<
      [SpreadsheetImportTarget, number]
    >
  ).sort((a, b) => b[1] - a[1])[0];
  merged.target = top && top[1] > 0 ? top[0] : null;
  return merged;
}

export function parseSpreadsheetCsv(
  csvText: string,
  requestedTarget: SpreadsheetImportTarget
): SpreadsheetImportAnalysis {
  const workbook = XLSX.read(csvText, { type: 'string', raw: false });
  return parseSpreadsheetRows(rowsFromWorkbook(workbook), requestedTarget);
}

export function buildGoogleSheetsCsvUrl(sourceUrl: string): string {
  const url = sourceUrl.trim();
  const match = url.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!match) return url;
  const gidMatch = url.match(/[?#&]gid=([0-9]+)/);
  const gidQuery = gidMatch ? `&gid=${gidMatch[1]}` : '';
  return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=csv${gidQuery}`;
}

export async function fetchGoogleSheetsCsv(sourceUrl: string): Promise<string> {
  const response = await fetch(buildGoogleSheetsCsvUrl(sourceUrl), {
    method: 'GET',
    redirect: 'follow',
  });
  if (!response.ok) {
    throw new Error(`ดึง Google Sheets ไม่สำเร็จ (${response.status})`);
  }
  return response.text();
}

export function downloadCsvTemplate(target: SpreadsheetImportTarget): void {
  const headers = TARGET_HEADERS[target];
  const example: Record<SpreadsheetImportTarget, string[]> = {
    gear: [
      'GEAR-001',
      'เครื่องวัดกำลัง',
      'TOOLS',
      'ตรวจเช็กแล้ว',
      '1950',
      '60',
      '2',
      'AVAILABLE',
      'SN-001',
    ],
    motorcycle: [
      'MOTO-001',
      'Honda PCX 160',
      '2024',
      'AUTOMATIC',
      '5000',
      '1กข-1234',
      '150000',
      '179000',
      '18000',
      '1.59',
      'AVAILABLE',
    ],
    software: [
      'SOFT-001',
      'Field Diagnostic Pro',
      'Diagnostic',
      'MONTHLY',
      '2500',
      '2500',
      'https://example.com/demo',
      'อ่าน DTC, รายงาน PDF',
      'ACTIVE',
    ],
    affiliate: [
      'AFF-001',
      'มัลติมิเตอร์ดิจิทัล',
      'ร้านเครื่องมือช่าง',
      'SHOPEE',
      'เครื่องมือวัด',
      '฿290-฿450',
      'True-RMS',
      'https://example.com/affiliate',
      'TRUE',
    ],
    vehicleAffiliate: [
      'VEH-001',
      'Honda PCX 160 2024',
      'One2car',
      'มอเตอร์ไซค์',
      '฿45,000-฿65,000',
      'มือสอง สภาพดี',
      'https://www.one2car.com/',
      'TRUE',
    ],
    diagnostic: [
      'DIAG-001',
      'OEM_SERVICE',
      'HVAC',
      'Inverter AC 2024',
      'PFC high current',
      '{"dc_bus_v":320,"current_a":12}',
      'PFC transistor failed',
      'ตรวจ PFC, เปลี่ยน transistor, ทดสอบโหลด',
      '[{"part":"PFC transistor","qty":1}]',
    ],
  };
  const csv = [headers, example[target]]
    .map((row) =>
      row
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(',')
    )
    .join('\r\n');
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${target}-import-template.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadCsvTemplatesAll(): void {
  (Object.keys(TARGET_HEADERS) as SpreadsheetImportTarget[]).forEach(
    (target) => downloadCsvTemplate(target)
  );
}

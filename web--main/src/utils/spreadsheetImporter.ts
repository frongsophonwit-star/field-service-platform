import * as XLSX from 'xlsx';
import type { GearProductItem } from '../types/commerceHub';
import type { MotorcycleItem } from './motorcycleLogic';

export type SpreadsheetImportTarget = 'gear' | 'motorcycle';

export interface SpreadsheetImportAnalysis {
  target: SpreadsheetImportTarget | null;
  gearItems: GearProductItem[];
  motorcycleItems: MotorcycleItem[];
  errors: string[];
}

type RawRow = Record<string, unknown>;

const GEAR_HEADER_ALIASES: Record<string, string[]> = {
  id: ['id', 'รหัส', 'รหัสสินค้า', 'sku'],
  name: ['name', 'title', 'ชื่อ', 'ชื่อสินค้า', 'สินค้า'],
  category: ['category', 'หมวดหมู่', 'ประเภท'],
  price: ['price', 'price_thb', 'ราคา', 'ราคาขาย'],
  shippingFee: ['shipping_fee', 'shipping', 'ค่าจัดส่ง', 'ค่าขนส่ง'],
  stockQty: ['stock_qty', 'quantity', 'จำนวน', 'สต็อก', 'จำนวนสต็อก'],
  status: ['status', 'สถานะ'],
  payloadJson: ['payload_json', 'payload', 'ข้อมูลเพิ่มเติม'],
  conditionLabel: ['condition_label', 'condition', 'สภาพ', 'เงื่อนไข'],
  warrantyNote: ['warranty_note', 'warranty', 'รายละเอียด', 'หมายเหตุ'],
  secretMarkOrSerial: ['secret_mark_or_serial', 'serial', 'รหัสลับ', 'serial_number'],
  imageUrl: ['image_url', 'image', 'รูป', 'รูปสินค้า', 'ลิงก์รูป'],
};

const MOTORCYCLE_HEADER_ALIASES: Record<string, string[]> = {
  id: ['id', 'รหัส', 'รหัสรถ', 'sku'],
  model: ['model', 'รุ่น', 'รุ่นรถ', 'ชื่อรุ่น'],
  brand: ['brand', 'ยี่ห้อ', 'ยี่ห้อรถ'],
  year: ['year', 'ปี', 'ปีรถ'],
  category: ['category', 'หมวดหมู่', 'ประเภท'],
  status: ['status', 'สถานะ'],
  mileageKm: ['mileage_km', 'mileage', 'เลขไมล์', 'ระยะทาง'],
  cashPriceThb: ['cash_price', 'cash_price_thb', 'price', 'ราคา', 'ราคาขาย'],
  minDownPaymentThb: ['min_down_payment', 'down_payment', 'เงินดาวน์', 'ดาวน์ขั้นต่ำ'],
  monthlyInterestRatePct: ['monthly_interest_rate', 'interest_rate', 'ดอกเบี้ย', 'ดอกเบี้ยต่อเดือน'],
  color: ['color', 'สี'],
  engineCc: ['engine_cc', 'cc', 'ความจุเครื่อง'],
  plateNumber: ['plate_number', 'plate', 'ทะเบียน'],
  mainImageUrl: ['main_image_url', 'main_image', 'image_url', 'รูป', 'รูปหลัก'],
  galleryUrls: ['gallery_urls', 'gallery', 'รูปเพิ่มเติม'],
  engineSoundUrl: ['engine_sound_url', 'engine_sound', 'เสียงเครื่อง'],
  inspectionSummary: ['inspection_summary', 'inspection', 'ผลตรวจเช็ก'],
  inspectionChecklist: ['inspection_checklist', 'checklist', 'รายการตรวจเช็ก'],
  notes: ['notes', 'note', 'หมายเหตุ'],
  updatedAt: ['updated_at', 'updated', 'อัปเดต'],
  serviceHistory: ['service_history', 'history', 'ประวัติซ่อม'],
  payloadJson: ['payload_json', 'payload', 'ข้อมูลเพิ่มเติม'],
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

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const parsed = Number(String(value ?? '').replace(/[,฿]/g, '').trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toText(value: unknown, fallback = ''): string {
  return value === undefined || value === null ? fallback : String(value).trim();
}

function parseJson(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null) {
    return value as Record<string, unknown>;
  }
  if (typeof value !== 'string' || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function parseStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
  } catch {
    // Fall back to newline/comma-separated values.
  }
  return value
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseObjectArray(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is Record<string, unknown> =>
        item !== null && typeof item === 'object'
    );
  }
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is Record<string, unknown> =>
          item !== null && typeof item === 'object'
      );
    }
  } catch {
    return [];
  }
  return [];
}

function normalizeGearCategory(value: unknown): GearProductItem['category'] {
  const text = toText(value);
  if (text === 'TOOLS' || text.includes('เครื่องมือ')) return 'เครื่องมือช่าง';
  if (text === 'MOTO_PARTS' || text.includes('อะไหล')) return 'อะไหล่มอเตอร์ไซค์';
  if (text === 'ELECTRONICS' || text.includes('ไฟฟ้า') || text.includes('อิเล็ก')) {
    return 'อุปกรณ์ไฟฟ้า/อิเล็กทรอนิกส์';
  }
  return 'เครื่องมือช่าง';
}

function normalizeGearStatus(value: unknown): GearProductItem['status'] {
  const text = toText(value).toUpperCase();
  if (text === 'SOLD' || text.includes('ขายแล้ว')) return 'ขายแล้ว';
  if (text === 'PENDING_VERIFY' || text.includes('รอตรวจ')) return 'รอตรวจสอบยอด';
  return 'พร้อมส่ง';
}

function normalizeMotoCategory(value: unknown): MotorcycleItem['category'] {
  const text = toText(value).toUpperCase();
  return text === 'CLASSIC_GEAR' || text.includes('เกียร์') || text.includes('คลาสสิก')
    ? 'CLASSIC_GEAR'
    : 'AUTOMATIC';
}

function normalizeMotoStatus(value: unknown): MotorcycleItem['status'] {
  const text = toText(value).toUpperCase();
  if (text === 'SOLD' || text.includes('ขายแล้ว')) return 'SOLD';
  if (text === 'RESERVED' || text.includes('จอง')) return 'RESERVED';
  if (text === 'PENDING_BOOKING' || text.includes('รอ')) return 'PENDING_BOOKING';
  return 'AVAILABLE';
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function mapGearRow(row: RawRow, index: number): GearProductItem {
  const payload = parseJson(readRowValue(row, GEAR_HEADER_ALIASES.payloadJson));
  const id = toText(readRowValue(row, GEAR_HEADER_ALIASES.id) ?? payload.id);
  return {
    id: id || makeId('GEAR'),
    name: toText(readRowValue(row, GEAR_HEADER_ALIASES.name) ?? payload.name),
    category: normalizeGearCategory(
      readRowValue(row, GEAR_HEADER_ALIASES.category) ?? payload.category
    ),
    conditionLabel: toText(
      readRowValue(row, GEAR_HEADER_ALIASES.conditionLabel) ?? payload.conditionLabel,
      'ตรวจเช็กโดยช่างแล้ว'
    ),
    price: toNumber(readRowValue(row, GEAR_HEADER_ALIASES.price) ?? payload.price),
    shippingFee: toNumber(
      readRowValue(row, GEAR_HEADER_ALIASES.shippingFee) ?? payload.shippingFee
    ),
    stockQty: toNumber(
      readRowValue(row, GEAR_HEADER_ALIASES.stockQty) ?? payload.stockQty,
      1
    ),
    status: normalizeGearStatus(
      readRowValue(row, GEAR_HEADER_ALIASES.status) ?? payload.status
    ),
    secretMarkOrSerial: toText(
      readRowValue(row, GEAR_HEADER_ALIASES.secretMarkOrSerial) ??
        payload.secretMarkOrSerial
    ) || undefined,
    warrantyNote: toText(
      readRowValue(row, GEAR_HEADER_ALIASES.warrantyNote) ?? payload.warrantyNote
    ),
    imageUrl: toText(
      readRowValue(row, GEAR_HEADER_ALIASES.imageUrl) ?? payload.imageUrl
    ),
  };
}

function mapMotorcycleRow(row: RawRow): MotorcycleItem {
  const payload = parseJson(readRowValue(row, MOTORCYCLE_HEADER_ALIASES.payloadJson));
  const id = toText(readRowValue(row, MOTORCYCLE_HEADER_ALIASES.id) ?? payload.id);
  const inspectionChecklist = parseObjectArray(
    readRowValue(row, MOTORCYCLE_HEADER_ALIASES.inspectionChecklist) ??
      payload.inspectionChecklist
  ) as unknown as MotorcycleItem['inspectionChecklist'];
  const serviceHistory = parseObjectArray(
    readRowValue(row, MOTORCYCLE_HEADER_ALIASES.serviceHistory) ??
      payload.serviceHistory
  ) as unknown as MotorcycleItem['serviceHistory'];
  return {
    id: id || makeId('MOTO'),
    model: toText(readRowValue(row, MOTORCYCLE_HEADER_ALIASES.model) ?? payload.model),
    brand: toText(readRowValue(row, MOTORCYCLE_HEADER_ALIASES.brand) ?? payload.brand),
    year: toNumber(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.year) ?? payload.year,
      2024
    ),
    category: normalizeMotoCategory(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.category) ?? payload.category
    ),
    status: normalizeMotoStatus(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.status) ?? payload.status
    ),
    mileageKm: toNumber(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.mileageKm) ?? payload.mileageKm
    ),
    cashPriceThb: toNumber(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.cashPriceThb) ?? payload.cashPriceThb
    ),
    minDownPaymentThb: toNumber(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.minDownPaymentThb) ??
        payload.minDownPaymentThb
    ),
    monthlyInterestRatePct: toNumber(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.monthlyInterestRatePct) ??
        payload.monthlyInterestRatePct,
      1.59
    ),
    color: toText(readRowValue(row, MOTORCYCLE_HEADER_ALIASES.color) ?? payload.color),
    engineCc: toNumber(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.engineCc) ?? payload.engineCc,
      125
    ),
    plateNumber: toText(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.plateNumber) ?? payload.plateNumber
    ) || undefined,
    mainImageUrl: toText(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.mainImageUrl) ??
        payload.mainImageUrl
    ),
    galleryUrls: parseStringArray(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.galleryUrls) ?? payload.galleryUrls
    ),
    engineSoundUrl: toText(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.engineSoundUrl) ??
        payload.engineSoundUrl
    ) || undefined,
    inspectionSummary: toText(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.inspectionSummary) ??
        payload.inspectionSummary,
      'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว'
    ),
    inspectionChecklist,
    serviceHistory,
    notes: toText(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.notes) ?? payload.notes
    ) || undefined,
    updatedAt: toText(
      readRowValue(row, MOTORCYCLE_HEADER_ALIASES.updatedAt) ?? payload.updatedAt
    ),
  };
}

function scoreTarget(rows: RawRow[]): SpreadsheetImportTarget | null {
  let gearScore = 0;
  let motoScore = 0;
  for (const row of rows) {
    const keys = Object.keys(row).map(normalizeHeader);
    for (const alias of [
      ...GEAR_HEADER_ALIASES.name,
      ...GEAR_HEADER_ALIASES.shippingFee,
      ...GEAR_HEADER_ALIASES.stockQty,
    ]) {
      if (keys.includes(normalizeHeader(alias))) gearScore += 2;
    }
    for (const alias of [
      ...MOTORCYCLE_HEADER_ALIASES.model,
      ...MOTORCYCLE_HEADER_ALIASES.brand,
      ...MOTORCYCLE_HEADER_ALIASES.mileageKm,
      ...MOTORCYCLE_HEADER_ALIASES.cashPriceThb,
    ]) {
      if (keys.includes(normalizeHeader(alias))) motoScore += 2;
    }
  }
  if (gearScore === 0 && motoScore === 0) return null;
  return gearScore >= motoScore ? 'gear' : 'motorcycle';
}

export function parseSpreadsheetRows(
  rows: RawRow[],
  requestedTarget: SpreadsheetImportTarget
): SpreadsheetImportAnalysis {
  const target = scoreTarget(rows);
  const errors: string[] = [];
  const validRows = rows.filter((row) =>
    Object.values(row).some((value) => value !== undefined && value !== null && String(value).trim())
  );
  if (!validRows.length) errors.push('ไม่พบรายการในไฟล์');
  if (target && target !== requestedTarget) {
    errors.push(
      target === 'gear'
        ? 'ไฟล์นี้เป็นรายการคลังอะไหล่ แต่กำลังนำเข้าแท็บโชว์รูมรถ'
        : 'ไฟล์นี้เป็นรายการโชว์รูมรถ แต่กำลังนำเข้าแท็บคลังอะไหล่'
    );
  }
  const gearItems =
    target === 'gear'
      ? validRows.map((row, index) => mapGearRow(row, index))
      : [];
  const motorcycleItems =
    target === 'motorcycle'
      ? validRows.map((row) => mapMotorcycleRow(row))
      : [];
  return { target, gearItems, motorcycleItems, errors };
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
  const workbook = XLSX.read(await file.arrayBuffer(), {
    type: 'array',
    cellDates: false,
  });
  return parseSpreadsheetRows(rowsFromWorkbook(workbook), requestedTarget);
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
  const gid = gidMatch?.[1] || '0';
  return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=csv&gid=${gid}`;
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
  const headers =
    target === 'gear'
      ? [
          'ID',
          'Name',
          'Category',
          'Price',
          'Shipping_Fee',
          'Stock_Qty',
          'Status',
          'Payload_JSON',
        ]
      : [
          'ID',
          'Model',
          'Brand',
          'Year',
          'Category',
          'Status',
          'Mileage_Km',
          'Cash_Price',
          'Min_Down_Payment',
          'Interest_Rate',
          'Color',
          'Engine_Cc',
          'Plate_Number',
          'Main_Image_URL',
          'Gallery_URLs',
          'Inspection_Summary',
          'Payload_JSON',
        ];
  const example =
    target === 'gear'
      ? [
          'GEAR-001',
          'เครื่องวัดกำลัง',
          'TOOLS',
          '1950',
          '60',
          '2',
          'AVAILABLE',
          '{"conditionLabel":"ตรวจเช็กแล้ว","warrantyNote":"รับประกัน 30 วัน"}',
        ]
      : [
          'MOTO-001',
          'PCX 160',
          'Honda',
          '2024',
          'AUTOMATIC',
          'AVAILABLE',
          '5000',
          '179000',
          '18000',
          '1.59',
          'ขาว-ดำ',
          '160',
          '1กข-1234',
          '',
          '',
          'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว',
          '{}',
        ];
  const csv = [headers, example]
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
  link.download =
    target === 'gear' ? 'gear-import-template.csv' : 'motorcycle-import-template.csv';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

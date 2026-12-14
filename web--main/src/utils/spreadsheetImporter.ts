/**
 * Unified Spreadsheet Ingestion Engine — web--main
 * Shared contract with staff-main/src/utils/spreadsheetImporter.ts
 *
 * Capabilities:
 * - Multi-source: .csv, .tsv, .xlsx (multi-sheet), .xls (multi-sheet), Google Sheets URL
 * - Google Sheets URL Guard: extracts spreadsheetId & optional gid (NEVER forces &gid=0),
 *   detects CORS / 401 / 403 / login redirects with clear Thai guidance
 * - Data Safety: UTF-8 BOM stripping, leading-zero string preservation, formula injection neutralization
 *   (=, +, -, @), 5MB / 5,000-row hard guards, chunked async processing (non-blocking UI)
 * - Auto-Categorize (Thai/English headers) + mismatch warning + Import Preview counts
 * - Upsert by ID + idempotency_key deduplication + CSV Template download + Append-Only Audit Log
 */
import * as XLSX from 'xlsx';
import type { GearProductItem } from '../types/commerceHub';
import type { MotorcycleItem } from './motorcycleLogic';
import { DEFAULT_HTTP_TIMEOUT_MS, safeFetchText } from './safeHttp';
import { safeJsonParse, safeStorageGet, safeStorageSet } from './safeStorage';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 5_000;
export const IMPORT_CHUNK_SIZE = 250;

export const GOOGLE_SHEETS_ACCESS_ERROR_TH =
  'ชีตยังไม่ได้เปิดแชร์สาธารณะ (Anyone with the link: Viewer) หรือกรุณาดาวน์โหลดเป็น .csv แล้วอัปโหลดตรง';

export const WEB_IMPORT_AUDIT_STORAGE_KEY = 'web_unified_import_audit_log_v1';
export const WEB_IMPORT_IDEMPOTENCY_STORAGE_KEY = 'web_unified_import_idempotency_v1';

export type SpreadsheetImportTarget =
  | 'gear'
  | 'motorcycle'
  | 'software'
  | 'affiliate'
  | 'vehicleAffiliate'
  | 'diagnostic';

export type UnifiedImportCategory =
  | SpreadsheetImportTarget
  | 'shift_roster'
  | 'pm_schedule'
  | 'stock_products'
  | 'employees'
  | 'attendance';

export interface ParsedGoogleSheetsUrlInfo {
  isGoogleSheets: boolean;
  spreadsheetId: string | null;
  gid: string | null;
  isPublishedCsv: boolean;
  csvUrl: string;
}

export interface AutoCategorizeResult {
  category: SpreadsheetImportTarget | null;
  confidence: number;
  matchedHeaders: string[];
  scores: Record<SpreadsheetImportTarget, number>;
}

export interface UpsertByIdOptions<T> {
  getId: (item: T) => string;
  getIdempotencyKey?: (item: T) => string;
  existingIdempotencyKeys?: ReadonlySet<string>;
}

export interface UpsertByIdResult<T> {
  merged: T[];
  insertedCount: number;
  updatedCount: number;
  deduplicatedCount: number;
  appliedIdempotencyKeys: string[];
}

export interface WebImportAuditEntry {
  id: string;
  timestamp: string;
  target: SpreadsheetImportTarget;
  sourceName: string;
  totalRows: number;
  validCount: number;
  errorCount: number;
  insertedCount: number;
  updatedCount: number;
  deduplicatedCount: number;
  syncMode: 'SERVER_SYNCED' | 'LOCAL_DEVICE_ONLY';
  idempotencyBatchKey: string;
}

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
  imageUrl?: string;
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
  imageUrl?: string;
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
  warnings?: string[];
  validCount?: number;
  errorCount?: number;
  sheetCount?: number;
  truncated?: boolean;
  totalRowsBeforeLimit?: number;
  idempotencyBatchKey?: string;
}

type RawRow = Record<string, unknown>;

// ============================================================================
// Data Safety & Sanitization Helpers (Shared Unified Contract)
// ============================================================================

const FORMULA_INJECTION_RE = /^[\s]*[=+\-@\t\r]/;

export function stripUtf8Bom(text: string): string {
  return String(text ?? '').replace(/^\uFEFF/, '');
}

export function sanitizeFormulaCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const cleaned = stripUtf8Bom(String(value))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  if (!cleaned) return '';
  if (FORMULA_INJECTION_RE.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

export function preserveLeadingZeroString(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = stripUtf8Bom(String(value)).trim();
  if (!raw) return '';
  if (raw.startsWith("'") && raw.length > 1 && !FORMULA_INJECTION_RE.test(raw.slice(1))) {
    return raw.slice(1).trim();
  }
  return sanitizeFormulaCell(raw);
}

export function assertImportByteSize(byteLength: number, label = 'ไฟล์'): void {
  if (byteLength > MAX_IMPORT_BYTES) {
    const mb = (byteLength / (1024 * 1024)).toFixed(2);
    throw new Error(
      `${label}มีขนาดใหญ่เกินกำหนด (${mb} MB) — รองรับสูงสุดไม่เกิน 5 MB กรุณาแบ่งไฟล์แล้วนำเข้าใหม่`
    );
  }
}

export async function processInChunks<T, R>(
  items: readonly T[],
  processor: (item: T, index: number) => R,
  options?: {
    chunkSize?: number;
    onProgress?: (processed: number, total: number) => void;
  }
): Promise<R[]> {
  const chunkSize = Math.max(1, Math.min(1000, options?.chunkSize || IMPORT_CHUNK_SIZE));
  const total = items.length;
  const output: R[] = new Array(total);
  for (let start = 0; start < total; start += chunkSize) {
    const end = Math.min(total, start + chunkSize);
    for (let i = start; i < end; i++) {
      output[i] = processor(items[i], i);
    }
    options?.onProgress?.(end, total);
    if (end < total) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }
  return output;
}

// ============================================================================
// RFC 4180 Delimited Parser (Leading-Zero Safe, BOM Safe, Formula Safe)
// ============================================================================

export function parseDelimitedText(
  text: string,
  options?: { maxRows?: number; sanitizeFormulas?: boolean }
): string[][] {
  const maxRows = options?.maxRows ?? MAX_IMPORT_ROWS + 1;
  const sanitizeFormulas = options?.sanitizeFormulas !== false;
  const cleaned = stripUtf8Bom(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstLine = cleaned.split('\n')[0] || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const delimiter =
    tabCount > commaCount && tabCount >= semiCount
      ? '\t'
      : semiCount > commaCount && commaCount === 0
        ? ';'
        : ',';

  const formatCell = (raw: string): string =>
    sanitizeFormulas ? sanitizeFormulaCell(raw) : raw.trim();

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(formatCell(cell));
      cell = '';
    } else if (ch === '\n') {
      row.push(formatCell(cell));
      if (row.some((c) => c !== '')) {
        rows.push(row);
        if (rows.length >= maxRows) return rows;
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(formatCell(cell));
  if (row.some((c) => c !== '') && rows.length < maxRows) {
    rows.push(row);
  }
  return rows;
}

function matrixToRawRows(matrix: string[][]): {
  rows: RawRow[];
  truncated: boolean;
  totalRowsBeforeLimit: number;
} {
  if (matrix.length <= 1) {
    return { rows: [], truncated: false, totalRowsBeforeLimit: 0 };
  }
  const headers = matrix[0].map((h, idx) => stripUtf8Bom(String(h || '')).trim() || `col_${idx + 1}`);
  const bodyRows = matrix.slice(1).filter((r) => r.some((cell) => String(cell || '').trim() !== ''));
  const totalRowsBeforeLimit = bodyRows.length;
  const truncated = totalRowsBeforeLimit > MAX_IMPORT_ROWS;
  const sliced = truncated ? bodyRows.slice(0, MAX_IMPORT_ROWS) : bodyRows;

  const rows: RawRow[] = sliced.map((r) => {
    const obj: RawRow = {};
    headers.forEach((h, idx) => {
      obj[h] = r[idx] !== undefined ? r[idx] : '';
    });
    return obj;
  });

  return { rows, truncated, totalRowsBeforeLimit };
}

// ============================================================================
// Upsert by ID + idempotency_key Deduplication (Shared Unified Contract)
// ============================================================================

export function buildIdempotencyKey(
  namespace: string,
  ...parts: Array<string | number | undefined>
): string {
  const cleaned = parts
    .map((p) => preserveLeadingZeroString(p ?? '').toLowerCase().replace(/\s+/g, '_'))
    .filter(Boolean)
    .join(':');
  return `${namespace}:${cleaned || 'empty'}`;
}

export function upsertRecordsById<T>(
  existing: readonly T[],
  incoming: readonly T[],
  options: UpsertByIdOptions<T>
): UpsertByIdResult<T> {
  const merged = [...existing];
  const indexById = new Map<string, number>();
  merged.forEach((item, idx) => {
    const id = preserveLeadingZeroString(options.getId(item)).toLowerCase();
    if (id) indexById.set(id, idx);
  });

  const seenIdempotencyKeys = new Set<string>(options.existingIdempotencyKeys || []);
  const appliedIdempotencyKeys: string[] = [];
  let insertedCount = 0;
  let updatedCount = 0;
  let deduplicatedCount = 0;

  for (const item of incoming) {
    const key = options.getIdempotencyKey ? options.getIdempotencyKey(item).trim() : '';
    if (key && seenIdempotencyKeys.has(key)) {
      deduplicatedCount++;
      continue;
    }

    const normalizedId = preserveLeadingZeroString(options.getId(item)).toLowerCase();
    if (normalizedId && indexById.has(normalizedId)) {
      const existingIdx = indexById.get(normalizedId)!;
      merged[existingIdx] = item;
      updatedCount++;
    } else {
      merged.push(item);
      if (normalizedId) indexById.set(normalizedId, merged.length - 1);
      insertedCount++;
    }

    if (key) {
      seenIdempotencyKeys.add(key);
      appliedIdempotencyKeys.push(key);
    }
  }

  return {
    merged,
    insertedCount,
    updatedCount,
    deduplicatedCount,
    appliedIdempotencyKeys,
  };
}

// ============================================================================
// Append-Only Local Audit Log + Idempotency Registry (web--main)
// ============================================================================

export function readWebImportAuditLogs(): WebImportAuditEntry[] {
  const logs = safeStorageGet<WebImportAuditEntry[]>(WEB_IMPORT_AUDIT_STORAGE_KEY, []);
  return Array.isArray(logs) ? logs : [];
}

export function appendWebImportAuditLog(
  entry: Omit<WebImportAuditEntry, 'id' | 'timestamp'>
): WebImportAuditEntry {
  const record: WebImportAuditEntry = {
    id: `IMP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  const existing = readWebImportAuditLogs();
  const next = [...existing, record].slice(-250); // Append-only bounded retention
  safeStorageSet(WEB_IMPORT_AUDIT_STORAGE_KEY, next);
  return record;
}

export function getWebImportIdempotencyKeys(): Set<string> {
  const list = safeStorageGet<string[]>(WEB_IMPORT_IDEMPOTENCY_STORAGE_KEY, []);
  return new Set(Array.isArray(list) ? list : []);
}

export function recordWebImportIdempotencyKeys(keys: readonly string[]): void {
  if (!keys.length) return;
  const existing = safeStorageGet<string[]>(WEB_IMPORT_IDEMPOTENCY_STORAGE_KEY, []);
  const merged = Array.from(new Set([...(Array.isArray(existing) ? existing : []), ...keys])).slice(-2000);
  safeStorageSet(WEB_IMPORT_IDEMPOTENCY_STORAGE_KEY, merged);
}

// ============================================================================
// Target Headers, Aliases & Domain Mappers
// ============================================================================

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
    'Image_Url',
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
  gear: ['name', 'condition_label', 'shipping_fee', 'stock_qty', 'secret_mark', 'ชื่ออะไหล่', 'สต็อก'],
  motorcycle: [
    'brand_model',
    'mileage_km',
    'plate_no',
    'cost_price',
    'cash_price',
    'default_down',
    'interest_rate',
    'รุ่นรถ',
    'เลขไมล์',
    'เงินดาวน์',
  ],
  software: ['title', 'license_type', 'monthly_rent', 'demo_url', 'features_summary'],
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
  imageUrl: [
    'image',
    'imageurl',
    'image_url',
    'Image URL',
    'Product Image',
    'product_image',
    'product_image_url',
    'thumbnail',
    'thumbnail_url',
    'thumb',
    'รูปภาพ',
    'ลิงก์รูป',
    'ลิงก์รูปภาพ',
    'รูปสินค้า',
    'รูป',
  ],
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
  interestRate: ['interest_rate', 'monthly_interest_rate', 'ดอกเบี้ย', 'ดอกเบี้ยต่อเดือน'],
  status: ['status', 'สถานะ'],
  payloadJson: ['payload_json', 'payload'],
};

function normalizeHeader(value: string): string {
  return stripUtf8Bom(String(value ?? ''))
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[()]/g, '');
}

function readRowValue(row: RawRow, aliases: string[]): unknown {
  const normalized = new Map(Object.keys(row).map((key) => [normalizeHeader(key), row[key]]));
  for (const alias of aliases) {
    const value = normalized.get(normalizeHeader(alias));
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }
  return undefined;
}

function toText(value: unknown, fallback = ''): string {
  if (value === undefined || value === null) return fallback;
  const sanitized = sanitizeFormulaCell(value);
  return sanitized || fallback;
}

const AFFILIATE_IMAGE_ALIASES = [
  'image',
  'imageurl',
  'image_url',
  'Image_Url',
  'Image URL',
  'Product Image',
  'product_image',
  'product_image_url',
  'item_image',
  'item_image_url',
  'thumbnail',
  'thumbnail_url',
  'thumb',
  'thumb_url',
  'img',
  'img_url',
  'photo',
  'photo_url',
  'picture',
  'picture_url',
  'รูปภาพ',
  'ลิงก์รูป',
  'ลิงก์รูปภาพ',
  'ลิงก์รูปสินค้า',
  'รูปสินค้า',
  'รูป',
];

function toSafeImageUrl(value: unknown): string {
  const raw = toText(value).trim();
  if (!raw) return '';
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(raw)) return raw;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function toSafeId(value: unknown, fallback = ''): string {
  if (value === undefined || value === null) return fallback;
  const preserved = preserveLeadingZeroString(value);
  return preserved || fallback;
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
  return safeJsonParse<Record<string, unknown>>(value, {});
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

export function convertAffiliateToGearProduct(item: AffiliatePartnerItem): GearProductItem {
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
    imageUrl: item.imageUrl || '',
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
  const id = toSafeId(readRowValue(row, GEAR_ALIASES.id) ?? payload.id);
  return {
    id: id || makeId('GEAR'),
    name: toText(readRowValue(row, GEAR_ALIASES.name) ?? payload.name),
    category: normalizeGearCategory(readRowValue(row, GEAR_ALIASES.category) ?? payload.category),
    conditionLabel: toText(
      readRowValue(row, GEAR_ALIASES.conditionLabel) ?? payload.conditionLabel,
      'ตรวจเช็กโดยช่างแล้ว'
    ),
    price: toNumber(readRowValue(row, GEAR_ALIASES.price) ?? payload.price),
    shippingFee: toNumber(readRowValue(row, GEAR_ALIASES.shippingFee) ?? payload.shippingFee),
    stockQty: toNumber(readRowValue(row, GEAR_ALIASES.stockQty) ?? payload.stockQty, 1),
    status: normalizeGearStatus(readRowValue(row, GEAR_ALIASES.status) ?? payload.status),
    secretMarkOrSerial:
      toSafeId(readRowValue(row, GEAR_ALIASES.secretMark) ?? payload.secretMarkOrSerial) ||
      undefined,
    warrantyNote: toText(payload.warrantyNote),
    imageUrl: toText(readRowValue(row, GEAR_ALIASES.imageUrl) ?? payload.imageUrl),
  };
}

function mapMotorcycleRow(row: RawRow): MotorcycleItem {
  const payload = parseJson(readRowValue(row, MOTORCYCLE_ALIASES.payloadJson));
  const id = toSafeId(readRowValue(row, MOTORCYCLE_ALIASES.id) ?? payload.id);
  const brandModel = toText(readRowValue(row, MOTORCYCLE_ALIASES.brandModel) ?? payload.brandModel);
  const brand = toText(readRowValue(row, MOTORCYCLE_ALIASES.brand) ?? payload.brand);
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
    category: toText(readRowValue(row, MOTORCYCLE_ALIASES.category) ?? payload.category)
      .toUpperCase()
      .includes('CLASSIC')
      ? 'CLASSIC_GEAR'
      : 'AUTOMATIC',
    mileageKm: toNumber(readRowValue(row, MOTORCYCLE_ALIASES.mileageKm) ?? payload.mileageKm),
    cashPriceThb: toNumber(readRowValue(row, MOTORCYCLE_ALIASES.cashPrice) ?? payload.cashPrice),
    minDownPaymentThb: toNumber(
      readRowValue(row, MOTORCYCLE_ALIASES.defaultDown) ?? payload.defaultDownPayment
    ),
    monthlyInterestRatePct: toNumber(
      readRowValue(row, MOTORCYCLE_ALIASES.interestRate) ?? payload.monthlyInterestRate,
      1.59
    ),
    status: (() => {
      const status = toText(
        readRowValue(row, MOTORCYCLE_ALIASES.status) ?? payload.status
      ).toUpperCase();
      if (status.includes('SOLD') || status.includes('ขายแล้ว')) return 'SOLD';
      if (status.includes('RESERVED') || status.includes('จอง')) return 'RESERVED';
      if (status.includes('PENDING') || status.includes('รอ')) return 'PENDING_BOOKING';
      return 'AVAILABLE';
    })(),
    color: toText(payload.color),
    engineCc: toNumber(payload.engineCc, 125),
    plateNumber:
      toSafeId(readRowValue(row, MOTORCYCLE_ALIASES.plateNo) ?? payload.plateNo) || undefined,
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
    id: toSafeId(readRowValue(row, ['ID', 'id', 'รหัสสินค้า'])) || makeId('SOFT'),
    title: toText(readRowValue(row, ['Title', 'title'])),
    category: inferAffiliateCategory(
      readRowValue(row, ['Category', 'category', 'หมวดหมู่', 'ประเภท']),
      toText(readRowValue(row, ['Product_Name', 'product_name', 'ชื่อสินค้า', 'Title', 'title']))
    ),
    licenseType: toText(readRowValue(row, ['License_Type', 'license_type'])),
    price: toNumber(readRowValue(row, ['Price', 'price'])),
    monthlyRent: toNumber(readRowValue(row, ['Monthly_Rent', 'monthly_rent'])),
    demoUrl: toText(readRowValue(row, ['Demo_Url', 'demo_url'])),
    featuresSummary: toText(readRowValue(row, ['Features_Summary', 'features_summary'])),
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
  const explicitSpecNote = toText(readRowValue(row, ['Spec_Note', 'spec_note', 'หมายเหตุ']));
  const commissionRate = toText(
    readRowValue(row, ['อัตราค่าคอมมิชชัน', 'คอมมิชชัน', 'commission_rate', 'commission'])
  );
  const salesText = toText(readRowValue(row, ['ยอดขาย', 'ยอดขายต่อเดือน', 'ขายแล้ว', 'sales']));
  const synthesizedNote = [
    commissionRate ? `ค่าคอม ${commissionRate}` : '',
    salesText ? `ยอดขาย ${salesText}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const rawActive = readRowValue(row, ['Is_Active', 'is_active', 'สถานะ']);

  return {
    id: toSafeId(readRowValue(row, ['ID', 'id', 'รหัสสินค้า', 'item_id'])) || makeId('AFF'),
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
    imageUrl: toSafeImageUrl(readRowValue(row, AFFILIATE_IMAGE_ALIASES)),
    isActive: rawActive === undefined ? true : toBoolean(rawActive),
  };
}

function mapVehicleAffiliateRow(row: RawRow): VehicleAffiliatePartnerItem {
  const url = toText(
    readRowValue(row, ['Affiliate_Url', 'affiliate_url', 'ลิงก์ข้อเสนอ', 'ลิงก์สินค้า'])
  );
  return {
    id: toSafeId(readRowValue(row, ['ID', 'id', 'รหัสสินค้า'])) || makeId('VEH'),
    vehicleTitle: toText(readRowValue(row, ['Vehicle_Title', 'vehicle_title', 'Title', 'title'])),
    platform:
      toText(readRowValue(row, ['Platform', 'platform', 'แพลตฟอร์ม'])) ||
      (/lazada/i.test(url) ? 'Lazada' : 'Shopee'),
    category: inferAffiliateCategory(
      readRowValue(row, ['Category', 'category', 'หมวดหมู่', 'ประเภท']),
      toText(readRowValue(row, ['Vehicle_Title', 'vehicle_title', 'Product_Name', 'ชื่อสินค้า']))
    ),
    priceRange: toText(readRowValue(row, ['Price_Range', 'price_range'])),
    specNote: toText(readRowValue(row, ['Spec_Note', 'spec_note'])),
    affiliateUrl: url,
    imageUrl: toSafeImageUrl(readRowValue(row, AFFILIATE_IMAGE_ALIASES)),
    isActive: toBoolean(readRowValue(row, ['Is_Active', 'is_active'])),
  };
}

function mapDiagnosticRow(row: RawRow): DiagnosticKnowledgeItem {
  return {
    id: toSafeId(readRowValue(row, ['id', 'ID'])) || makeId('DIAG'),
    sourceType: toText(readRowValue(row, ['source_type', 'Source_Type'])),
    industryPack: toText(readRowValue(row, ['industry_pack', 'Industry_Pack'])),
    makeModelYear: toText(readRowValue(row, ['make_model_year', 'Make_Model_Year'])),
    dtcOrSymptom: toText(readRowValue(row, ['dtc_or_symptom', 'DTC_or_Symptom'])),
    measuredValuesJson: toText(
      readRowValue(row, ['measured_values_json', 'Measured_Values_JSON'])
    ),
    rootCause: toText(readRowValue(row, ['root_cause', 'Root_Cause'])),
    verifiedFixSteps: toText(readRowValue(row, ['verified_fix_steps', 'Verified_Fix_Steps'])),
    replacedPartsJson: toText(readRowValue(row, ['replaced_parts_json', 'Replaced_Parts_JSON'])),
  };
}

export function autoCategorizeHeaders(headers: readonly string[]): AutoCategorizeResult {
  const keys = new Set(headers.map(normalizeHeader));
  const scores = Object.fromEntries(
    (Object.keys(TARGET_SIGNATURES) as SpreadsheetImportTarget[]).map((target) => [
      target,
      TARGET_SIGNATURES[target].filter((header) => keys.has(normalizeHeader(header))).length,
    ])
  ) as Record<SpreadsheetImportTarget, number>;
  const ranked = (Object.entries(scores) as Array<[SpreadsheetImportTarget, number]>).sort(
    (a, b) => b[1] - a[1]
  );
  const [bestTarget, bestScore] = ranked[0] || [null, 0];
  return {
    category: bestScore > 0 ? bestTarget : null,
    confidence: bestScore > 0 ? Math.min(1, bestScore / Math.max(2, Math.min(keys.size, 5))) : 0,
    matchedHeaders: bestTarget
      ? TARGET_SIGNATURES[bestTarget].filter((h) => keys.has(normalizeHeader(h)))
      : [],
    scores,
  };
}

function scoreTarget(rows: RawRow[]): SpreadsheetImportTarget | null {
  const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  return autoCategorizeHeaders(headers).category;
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
    warnings: [],
    validCount: 0,
    errorCount: 0,
    sheetCount: 1,
    truncated: false,
    totalRowsBeforeLimit: 0,
  };
}

export function parseSpreadsheetRows(
  rows: RawRow[],
  requestedTarget: SpreadsheetImportTarget,
  meta?: { sheetCount?: number; truncated?: boolean; totalRowsBeforeLimit?: number; sourceName?: string }
): SpreadsheetImportAnalysis {
  const analysis = emptyAnalysis();
  analysis.sheetCount = meta?.sheetCount ?? 1;
  analysis.truncated = Boolean(meta?.truncated);
  analysis.totalRowsBeforeLimit = meta?.totalRowsBeforeLimit ?? rows.length;

  const limitedRows = rows.length > MAX_IMPORT_ROWS ? rows.slice(0, MAX_IMPORT_ROWS) : rows;
  if (rows.length > MAX_IMPORT_ROWS) {
    analysis.truncated = true;
    analysis.totalRowsBeforeLimit = rows.length;
  }

  const target = scoreTarget(limitedRows);
  analysis.target = target;
  const nonEmptyRows = limitedRows.filter((row) =>
    Object.values(row).some(
      (value) => value !== undefined && value !== null && String(value).trim() !== ''
    )
  );
  if (!nonEmptyRows.length) analysis.errors.push('ไม่พบรายการในไฟล์');
  if (analysis.truncated) {
    analysis.warnings?.push(
      `ไฟล์มีทั้งหมด ${(Number(analysis.totalRowsBeforeLimit) || 0).toLocaleString('th-TH')} แถว ระบบจำกัดนำเข้าปลอดภัยสูงสุด ${(Number(MAX_IMPORT_ROWS) || 5000).toLocaleString('th-TH')} แถว`
    );
  }

  const isCompatibleAffiliateForGear = requestedTarget === 'gear' && target === 'affiliate';
  if (target && target !== requestedTarget && !isCompatibleAffiliateForGear) {
    analysis.errors.push(`ไฟล์นี้เป็นข้อมูลหมวด ${target} แต่กำลังนำเข้าหมวด ${requestedTarget}`);
  }

  let validCount = 0;
  let errorCount = 0;

  if (target === 'gear') {
    analysis.gearItems = nonEmptyRows.map(mapGearRow);
    validCount = analysis.gearItems.filter((i) => Boolean(i.name)).length;
    errorCount = analysis.gearItems.length - validCount;
  } else if (target === 'motorcycle') {
    analysis.motorcycleItems = nonEmptyRows.map(mapMotorcycleRow);
    validCount = analysis.motorcycleItems.filter((i) => Boolean(i.model || i.brand)).length;
    errorCount = analysis.motorcycleItems.length - validCount;
  } else if (target === 'software') {
    analysis.softwareItems = nonEmptyRows.map(mapSoftwareRow);
    validCount = analysis.softwareItems.filter((i) => Boolean(i.title)).length;
    errorCount = analysis.softwareItems.length - validCount;
  } else if (target === 'affiliate') {
    analysis.affiliateItems = nonEmptyRows.map(mapAffiliateRow);
    validCount = analysis.affiliateItems.filter((i) => Boolean(i.productName)).length;
    errorCount = analysis.affiliateItems.length - validCount;
  } else if (target === 'vehicleAffiliate') {
    analysis.vehicleAffiliateItems = nonEmptyRows.map(mapVehicleAffiliateRow);
    validCount = analysis.vehicleAffiliateItems.filter((i) => Boolean(i.vehicleTitle)).length;
    errorCount = analysis.vehicleAffiliateItems.length - validCount;
  } else if (target === 'diagnostic') {
    analysis.diagnosticItems = nonEmptyRows.map(mapDiagnosticRow);
    validCount = analysis.diagnosticItems.filter((i) => Boolean(i.dtcOrSymptom || i.rootCause)).length;
    errorCount = analysis.diagnosticItems.length - validCount;
  }

  if (target) analysis.categoryCounts[target] = nonEmptyRows.length;
  analysis.validCount = validCount;
  analysis.errorCount = errorCount;
  analysis.idempotencyBatchKey = buildIdempotencyKey(
    'web_import',
    requestedTarget,
    meta?.sourceName || 'sheet',
    nonEmptyRows.length,
    validCount
  );
  return analysis;
}

function rowsFromWorkbook(workbook: XLSX.WorkBook): {
  rows: RawRow[];
  sheetCount: number;
  truncated: boolean;
  totalRowsBeforeLimit: number;
} {
  const rows: RawRow[] = [];
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    // raw: false preserves formatted text strings (including leading zeros in text cells)
    const sheetRows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false }) as RawRow[];
    for (const r of sheetRows) {
      const sanitized: RawRow = {};
      for (const [k, v] of Object.entries(r)) {
        sanitized[stripUtf8Bom(k).trim()] = sanitizeFormulaCell(v);
      }
      rows.push(sanitized);
    }
  }
  const totalRowsBeforeLimit = rows.length;
  const truncated = totalRowsBeforeLimit > MAX_IMPORT_ROWS;
  return {
    rows: truncated ? rows.slice(0, MAX_IMPORT_ROWS) : rows,
    sheetCount: Math.max(1, workbook.SheetNames.length),
    truncated,
    totalRowsBeforeLimit,
  };
}

export async function parseSpreadsheetFile(
  file: File,
  requestedTarget: SpreadsheetImportTarget
): Promise<SpreadsheetImportAnalysis> {
  assertImportByteSize(file.size, `ไฟล์ "${file.name}"`);
  const lowerName = (file.name || '').toLowerCase();
  const isTextTable =
    lowerName.endsWith('.csv') ||
    lowerName.endsWith('.tsv') ||
    lowerName.endsWith('.txt') ||
    file.type === 'text/csv' ||
    file.type === 'text/tab-separated-values';

  if (isTextTable) {
    const text = stripUtf8Bom(await file.text());
    const matrix = parseDelimitedText(text, { maxRows: MAX_IMPORT_ROWS + 2 });
    const converted = matrixToRawRows(matrix);
    // Process through chunked identity pass to keep UI responsive on large files
    const chunkedRows = await processInChunks(converted.rows, (r) => r);
    return parseSpreadsheetRows(chunkedRows, requestedTarget, {
      sheetCount: 1,
      truncated: converted.truncated,
      totalRowsBeforeLimit: converted.totalRowsBeforeLimit,
      sourceName: file.name,
    });
  }

  const workbook = XLSX.read(await file.arrayBuffer(), {
    type: 'array',
    cellDates: false,
  });
  const extracted = rowsFromWorkbook(workbook);
  const chunkedRows = await processInChunks(extracted.rows, (r) => r);
  return parseSpreadsheetRows(chunkedRows, requestedTarget, {
    sheetCount: extracted.sheetCount,
    truncated: extracted.truncated,
    totalRowsBeforeLimit: extracted.totalRowsBeforeLimit,
    sourceName: file.name,
  });
}

export async function parseSpreadsheetFiles(
  files: File[],
  requestedTarget: SpreadsheetImportTarget
): Promise<SpreadsheetImportAnalysis> {
  const merged = emptyAnalysis();
  merged.sheetCount = 0;
  for (const file of files) {
    const analysis = await parseSpreadsheetFile(file, requestedTarget);
    merged.gearItems.push(...analysis.gearItems);
    merged.motorcycleItems.push(...analysis.motorcycleItems);
    merged.softwareItems.push(...analysis.softwareItems);
    merged.affiliateItems.push(...analysis.affiliateItems);
    merged.vehicleAffiliateItems.push(...analysis.vehicleAffiliateItems);
    merged.diagnosticItems.push(...analysis.diagnosticItems);
    merged.validCount = (merged.validCount || 0) + (analysis.validCount || 0);
    merged.errorCount = (merged.errorCount || 0) + (analysis.errorCount || 0);
    merged.sheetCount = (merged.sheetCount || 0) + (analysis.sheetCount || 1);
    merged.truncated = Boolean(merged.truncated || analysis.truncated);
    merged.totalRowsBeforeLimit =
      (merged.totalRowsBeforeLimit || 0) + (analysis.totalRowsBeforeLimit || 0);
    for (const target of Object.keys(merged.categoryCounts) as SpreadsheetImportTarget[]) {
      merged.categoryCounts[target] += analysis.categoryCounts[target];
    }
    merged.errors.push(...analysis.errors.map((error) => `${file.name}: ${error}`));
    if (analysis.warnings?.length) {
      merged.warnings?.push(...analysis.warnings.map((w) => `${file.name}: ${w}`));
    }
  }
  const top = (
    Object.entries(merged.categoryCounts) as Array<[SpreadsheetImportTarget, number]>
  ).sort((a, b) => b[1] - a[1])[0];
  merged.target = top && top[1] > 0 ? top[0] : null;
  merged.idempotencyBatchKey = buildIdempotencyKey(
    'web_import_multi',
    requestedTarget,
    files.map((f) => f.name).join('_'),
    merged.validCount || 0
  );
  return merged;
}

export function parseSpreadsheetCsv(
  csvText: string,
  requestedTarget: SpreadsheetImportTarget
): SpreadsheetImportAnalysis {
  const cleaned = stripUtf8Bom(csvText);
  if (looksLikeGoogleLoginOrHtmlError(cleaned, '', '')) {
    const analysis = emptyAnalysis();
    analysis.errors.push(GOOGLE_SHEETS_ACCESS_ERROR_TH);
    return analysis;
  }
  const matrix = parseDelimitedText(cleaned, { maxRows: MAX_IMPORT_ROWS + 2 });
  const converted = matrixToRawRows(matrix);
  return parseSpreadsheetRows(converted.rows, requestedTarget, {
    sheetCount: 1,
    truncated: converted.truncated,
    totalRowsBeforeLimit: converted.totalRowsBeforeLimit,
    sourceName: 'csv',
  });
}

// ============================================================================
// Google Sheets URL Guard (Shared Unified Contract — NEVER forces &gid=0)
// ============================================================================

export function parseGoogleSheetsUrl(sourceUrl: string): ParsedGoogleSheetsUrlInfo {
  const trimmed = stripUtf8Bom(String(sourceUrl || '')).trim();
  if (!trimmed) {
    return {
      isGoogleSheets: false,
      spreadsheetId: null,
      gid: null,
      isPublishedCsv: false,
      csvUrl: '',
    };
  }

  const isPublishedUrl =
    /docs\.google\.com\/spreadsheets\/d\/e\/[a-zA-Z0-9-_]+\/pub/i.test(trimmed) ||
    (/[?&]output=csv(?:&|$)/i.test(trimmed) && /docs\.google\.com\/spreadsheets/i.test(trimmed));

  if (isPublishedUrl) {
    const gidMatch = trimmed.match(/[?#&]gid=([0-9]+)/i);
    let csvUrl = trimmed;
    if (!/[?&]output=csv(?:&|$)/i.test(csvUrl)) {
      csvUrl += (csvUrl.includes('?') ? '&' : '?') + 'output=csv';
    }
    return {
      isGoogleSheets: true,
      spreadsheetId: null,
      gid: gidMatch ? gidMatch[1] : null,
      isPublishedCsv: true,
      csvUrl,
    };
  }

  const idMatch = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/i);
  if (!idMatch) {
    return {
      isGoogleSheets: false,
      spreadsheetId: null,
      gid: null,
      isPublishedCsv: /[?&]output=csv(?:&|$)|\.csv(?:[?#]|$)/i.test(trimmed),
      csvUrl: trimmed,
    };
  }

  const spreadsheetId = idMatch[1];
  const gidMatch = trimmed.match(/[?#&]gid=([0-9]+)/i);
  const gid = gidMatch ? gidMatch[1] : null;
  // NEVER force &gid=0 when no gid is in URL (prevents HTTP 400 when tab 0 was removed)
  const csvUrl = gid
    ? `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`
    : `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv`;

  return {
    isGoogleSheets: true,
    spreadsheetId,
    gid,
    isPublishedCsv: false,
    csvUrl,
  };
}

export function buildGoogleSheetsCsvUrl(sourceUrl: string): string {
  return parseGoogleSheetsUrl(sourceUrl).csvUrl;
}

function looksLikeGoogleLoginOrHtmlError(
  text: string,
  finalUrl: string,
  contentType: string
): boolean {
  const lowerUrl = (finalUrl || '').toLowerCase();
  if (
    lowerUrl.includes('accounts.google.com') ||
    lowerUrl.includes('servicelogin') ||
    lowerUrl.includes('/signin')
  ) {
    return true;
  }
  const head = stripUtf8Bom(text).trimStart().slice(0, 500).toLowerCase();
  if (contentType.includes('text/html') && (head.startsWith('<!doctype html') || head.startsWith('<html'))) {
    return true;
  }
  if (
    head.startsWith('<!doctype html') ||
    head.startsWith('<html') ||
    head.includes('accounts.google.com') ||
    head.includes('servicelogin')
  ) {
    return true;
  }
  return false;
}

export async function fetchGoogleSheetsCsv(
  sourceUrl: string,
  options?: { timeoutMs?: number; fetchImpl?: typeof fetch }
): Promise<string> {
  const parsed = parseGoogleSheetsUrl(sourceUrl);
  if (!parsed.csvUrl) {
    throw new Error('กรุณาวางลิงก์ Google Sheets หรือลิงก์ไฟล์ .csv ให้ถูกต้อง');
  }
  if (!/^https?:\/\//i.test(parsed.csvUrl)) {
    throw new Error('ลิงก์ต้องขึ้นต้นด้วย https:// หรือ http:// เท่านั้น');
  }

  const timeoutMs = options?.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
  const res = await safeFetchText(parsed.csvUrl, {
    method: 'GET',
    redirect: 'follow',
    timeoutMs,
    fetchImpl: options?.fetchImpl,
  });

  if (res.timedOut) {
    throw new Error(
      `หมดเวลาเชื่อมต่อ Google Sheets (${Math.round(timeoutMs / 1000)} วินาที) กรุณาลองใหม่หรือดาวน์โหลดเป็น .csv แล้วอัปโหลดตรง`
    );
  }

  if (
    res.isNetworkError ||
    res.status === 401 ||
    res.status === 403 ||
    looksLikeGoogleLoginOrHtmlError(res.text, res.finalUrl, res.contentType)
  ) {
    throw new Error(GOOGLE_SHEETS_ACCESS_ERROR_TH);
  }

  if (!res.ok) {
    throw new Error(
      `ดึงข้อมูลจาก Google Sheets ไม่สำเร็จ (HTTP ${res.status}) — ${GOOGLE_SHEETS_ACCESS_ERROR_TH}`
    );
  }

  const cleaned = stripUtf8Bom(res.text);
  assertImportByteSize(new TextEncoder().encode(cleaned).byteLength, 'ข้อมูล Google Sheets');
  return cleaned;
}

export function downloadCsvTemplate(target: SpreadsheetImportTarget): void {
  const headers = TARGET_HEADERS[target];
  const example: Record<SpreadsheetImportTarget, string[]> = {
    gear: [
      '00101',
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
      'https://example.com/product.jpg',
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
    .map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(','))
    .join('\r\n');
  const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = `${target}-import-template.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function downloadCsvTemplatesAll(): void {
  (Object.keys(TARGET_HEADERS) as SpreadsheetImportTarget[]).forEach((target) =>
    downloadCsvTemplate(target)
  );
}

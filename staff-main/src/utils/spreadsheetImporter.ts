/**
 * Unified Spreadsheet Ingestion Engine — staff-main
 * Shared contract with web--main/src/utils/spreadsheetImporter.ts
 *
 * Capabilities:
 * - Multi-source: .csv, .tsv, .xlsx (multi-sheet OOXML), .xls (HTML/XML/ZIP), Google Sheets URL
 * - Google Sheets URL Guard: extracts spreadsheetId & optional gid (NEVER forces &gid=0),
 *   detects CORS / 401 / 403 / login redirects with clear Thai guidance
 * - Data Safety: UTF-8 BOM stripping, leading-zero string preservation, formula injection neutralization
 *   (=, +, -, @), 5MB / 5,000-row hard guards, chunked async processing (non-blocking UI)
 * - Auto-Categorize (Thai/English headers) + mismatch warning + Import Preview counts
 * - Upsert by ID + idempotency_key deduplication + CSV Template download
 * - Append-Only Audit Log integration via coreDataAdapter.ts
 */
import { DEFAULT_HTTP_TIMEOUT_MS, safeFetchJson, safeFetchText } from './safeHttp';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 5_000;
export const IMPORT_CHUNK_SIZE = 250;

export const GOOGLE_SHEETS_ACCESS_ERROR_TH =
  'ชีตยังไม่ได้เปิดแชร์สาธารณะ (Anyone with the link: Viewer) หรือกรุณาดาวน์โหลดเป็น .csv แล้วอัปโหลดตรง';

export type UnifiedImportCategory =
  | 'shift_roster'
  | 'pm_schedule'
  | 'stock_products'
  | 'employees'
  | 'attendance'
  | 'gear'
  | 'motorcycle'
  | 'software'
  | 'affiliate'
  | 'vehicleAffiliate'
  | 'diagnostic';

export interface ParsedSheetTab {
  sheetName: string;
  headers: string[];
  rows: string[][];
}

export interface ParsedSheetMatrix {
  headers: string[];
  rows: string[][];
  sourceName: string;
  detectedFormat: 'xlsx' | 'xls' | 'csv' | 'google_sheets';
  sheets?: ParsedSheetTab[];
  truncated?: boolean;
  totalRowsBeforeLimit?: number;
}

export interface ParsedGoogleSheetsUrlInfo {
  isGoogleSheets: boolean;
  spreadsheetId: string | null;
  gid: string | null;
  isPublishedCsv: boolean;
  csvUrl: string;
}

export interface AutoCategorizeResult {
  category: UnifiedImportCategory | null;
  confidence: number;
  matchedHeaders: string[];
  scores: Partial<Record<UnifiedImportCategory, number>>;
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

export interface UnifiedImportPreviewSummary<T> {
  sourceName: string;
  detectedFormat: ParsedSheetMatrix['detectedFormat'];
  sheetCount: number;
  totalRows: number;
  validCount: number;
  errorCount: number;
  warningCount: number;
  truncated: boolean;
  detectedCategory: UnifiedImportCategory | null;
  expectedCategory?: UnifiedImportCategory;
  isCategoryMismatch: boolean;
  mismatchMessage?: string;
  items: T[];
  errors: string[];
  warnings: string[];
  idempotencyBatchKey: string;
}

export interface ImportedShiftRosterItem {
  employeeId: string;
  employeeName: string;
  department: string;
  branch?: string;
  workDate: string; // YYYY-MM-DD
  shiftCode: string;
  idempotencyKey?: string;
  valid: boolean;
  warning?: string;
}

export interface ImportedPmScheduleItem {
  id?: string;
  title: string;
  department: string;
  branch?: string;
  issueGroup: string;
  frequencyDays: number;
  nextDueDate: string; // YYYY-MM-DD
  assignedTechnician?: string;
  checklistNote?: string;
  assetId?: string;
  scheduledDaysOfMonth?: number[];
  idempotencyKey?: string;
  valid: boolean;
  warning?: string;
}

export interface ImportedStockProductItem {
  sku: string;
  name: string;
  category: string;
  unit: string;
  branch: string;
  cost: number;
  price: number;
  qty: number;
  min: number;
  reorderQty: number;
  locationNote?: string;
  idempotencyKey: string;
  valid: boolean;
  warning?: string;
}

export interface ImportedEmployeeItem {
  id: string;
  code: string;
  name: string;
  department: string;
  branch?: string;
  role: string;
  phone: string;
  pin?: string;
  idempotencyKey: string;
  valid: boolean;
  warning?: string;
}

export type ShiftRosterImportRow = ImportedShiftRosterItem;
export type PmImportRow = ImportedPmScheduleItem;

// ============================================================================
// Data Safety & Sanitization Helpers (Shared Unified Contract)
// ============================================================================

const FORMULA_INJECTION_RE = /^[\s]*[=+\-@\t\r]/;

export function stripUtf8Bom(text: string): string {
  return String(text ?? '').replace(/^\uFEFF/, '');
}

/**
 * Neutralizes spreadsheet Formula Injection (=, +, -, @, leading tab/CR)
 * while preserving leading-zero strings safely.
 */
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

/**
 * Preserves strings with leading zeros (SKU, phone, PIN, employee code) strictly as string,
 * stripping BOM and formula prefixes without converting to Number.
 */
export function preserveLeadingZeroString(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = stripUtf8Bom(String(value)).trim();
  if (!raw) return '';
  // If user/Excel exported with a single leading apostrophe to keep leading zeros (e.g. '0812345678),
  // unwrap only when the remainder is strictly safe digits/alphanumeric (not a formula trigger).
  if (raw.startsWith("'") && raw.length > 1 && !FORMULA_INJECTION_RE.test(raw.slice(1))) {
    return raw.slice(1).trim();
  }
  return sanitizeFormulaCell(raw);
}

/**
 * Checks raw byte size before ingesting to enforce the 5MB safety limit.
 */
export function assertImportByteSize(byteLength: number, label = 'ไฟล์'): void {
  if (byteLength > MAX_IMPORT_BYTES) {
    const mb = (byteLength / (1024 * 1024)).toFixed(2);
    throw new Error(
      `${label}มีขนาดใหญ่เกินกำหนด (${mb} MB) — รองรับสูงสุดไม่เกิน 5 MB กรุณาแบ่งไฟล์แล้วนำเข้าใหม่`
    );
  }
}

/**
 * Runs row processing in non-blocking chunks so 5,000-row imports never freeze the UI thread.
 */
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

  // Already a published CSV link (e.g. /d/e/2PACX-.../pub?output=csv or /pub?gid=123&single=true&output=csv)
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
  // IMPORTANT: NEVER force &gid=0 when no gid is specified (prevents HTTP 400 if sheet 0 was deleted)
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

function looksLikeGoogleLoginOrHtmlError(text: string, finalUrl: string, contentType: string): boolean {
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

export interface FetchGoogleSheetsCsvOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Optional authenticated proxy endpoint (e.g. '/api/import/google-sheet') to try first. */
  proxyEndpoint?: string;
  authToken?: string;
}

export interface FetchGoogleSheetsCsvResult {
  csvText: string;
  csvUrl: string;
  finalUrl: string;
  syncMode: 'SERVER_SYNCED' | 'LOCAL_DEVICE_ONLY';
}

export async function fetchGoogleSheetsCsvWithMeta(
  sourceUrl: string,
  options: FetchGoogleSheetsCsvOptions = {}
): Promise<FetchGoogleSheetsCsvResult> {
  const parsed = parseGoogleSheetsUrl(sourceUrl);
  if (!parsed.csvUrl) {
    throw new Error('กรุณาวางลิงก์ Google Sheets หรือลิงก์ไฟล์ .csv ให้ถูกต้อง');
  }
  if (!/^https?:\/\//i.test(parsed.csvUrl)) {
    throw new Error('ลิงก์ต้องขึ้นต้นด้วย https:// หรือ http:// เท่านั้น');
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;

  // 1) Optional server proxy path (with 18s timeout & strict JSON content-type guard)
  if (options.proxyEndpoint) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (options.authToken) headers.Authorization = `Bearer ${options.authToken}`;
    const proxyRes = await safeFetchJson<{ ok?: boolean; csv?: string; error?: string }>(
      options.proxyEndpoint,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ url: parsed.csvUrl }),
        timeoutMs,
        fetchImpl: options.fetchImpl,
      }
    );
    if (proxyRes.ok && proxyRes.data?.ok && typeof proxyRes.data.csv === 'string') {
      const cleaned = stripUtf8Bom(proxyRes.data.csv);
      assertImportByteSize(new TextEncoder().encode(cleaned).byteLength, 'ข้อมูล Google Sheets');
      if (looksLikeGoogleLoginOrHtmlError(cleaned, parsed.csvUrl, 'text/csv')) {
        throw new Error(GOOGLE_SHEETS_ACCESS_ERROR_TH);
      }
      return {
        csvText: cleaned,
        csvUrl: parsed.csvUrl,
        finalUrl: parsed.csvUrl,
        syncMode: 'SERVER_SYNCED',
      };
    }
    if (proxyRes.status === 401 || proxyRes.status === 403) {
      throw new Error(GOOGLE_SHEETS_ACCESS_ERROR_TH);
    }
    // Otherwise fall through to direct public CSV fetch so Static/PWA/Local modes still work!
  }

  // 2) Direct public CSV fetch with 18s AbortController timeout
  const directRes = await safeFetchText(parsed.csvUrl, {
    method: 'GET',
    redirect: 'follow',
    timeoutMs,
    fetchImpl: options.fetchImpl,
  });

  if (directRes.timedOut) {
    throw new Error(
      `หมดเวลาเชื่อมต่อ Google Sheets (${Math.round(timeoutMs / 1000)} วินาที) กรุณาลองใหม่หรือดาวน์โหลดเป็น .csv แล้วอัปโหลดตรง`
    );
  }

  if (
    directRes.isNetworkError ||
    directRes.status === 401 ||
    directRes.status === 403 ||
    looksLikeGoogleLoginOrHtmlError(directRes.text, directRes.finalUrl, directRes.contentType)
  ) {
    throw new Error(GOOGLE_SHEETS_ACCESS_ERROR_TH);
  }

  if (!directRes.ok) {
    throw new Error(
      `ดึงข้อมูลจาก Google Sheets ไม่สำเร็จ (HTTP ${directRes.status}) — ${GOOGLE_SHEETS_ACCESS_ERROR_TH}`
    );
  }

  const cleaned = stripUtf8Bom(directRes.text);
  assertImportByteSize(new TextEncoder().encode(cleaned).byteLength, 'ข้อมูล Google Sheets');
  return {
    csvText: cleaned,
    csvUrl: parsed.csvUrl,
    finalUrl: directRes.finalUrl,
    syncMode: 'LOCAL_DEVICE_ONLY',
  };
}

export async function fetchGoogleSheetsCsv(
  sourceUrl: string,
  options: FetchGoogleSheetsCsvOptions = {}
): Promise<string> {
  const res = await fetchGoogleSheetsCsvWithMeta(sourceUrl, options);
  return res.csvText;
}

// ============================================================================
// RFC 4180 Delimited Parser (UTF-8 BOM Safe, Leading-Zero Safe, Formula Safe)
// ============================================================================

export function parseDelimitedText(
  text: string,
  options?: { maxRows?: number; sanitizeFormulas?: boolean }
): string[][] {
  const maxRows = options?.maxRows ?? MAX_IMPORT_ROWS + 1; // +1 for header row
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

// ============================================================================
// Pure-TS Multi-Sheet OOXML (.xlsx) & Legacy (.xls) Parser
// ============================================================================

function excelColToIndex(colRef: string): number {
  let idx = 0;
  for (let i = 0; i < colRef.length; i++) {
    const code = colRef.charCodeAt(i) - 64;
    if (code >= 1 && code <= 26) {
      idx = idx * 26 + code;
    }
  }
  return Math.max(0, idx - 1);
}

function excelSerialToIsoDate(serial: number): string {
  const utcDays = Math.floor(serial - 25569);
  const d = new Date(utcDays * 86_400_000);
  if (Number.isNaN(d.getTime())) return String(serial);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการแตกไฟล์ .xlsx อัตโนมัติ กรุณาบันทึกเป็น .csv แล้วนำเข้าอีกครั้ง');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  void writer.write(copy).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = ds.readable.getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function extractZipEntries(buffer: ArrayBuffer): Promise<Map<string, string>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder('utf-8');
  const entries = new Map<string, string>();

  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.length - 65_557);
  for (let i = bytes.length - 22; i >= searchStart; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('รูปแบบไฟล์ .xlsx ไม่ถูกต้อง');
  }

  const cdCount = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < cdCount; i++) {
    if (cdOffset + 46 > bytes.length || view.getUint32(cdOffset, true) !== 0x02014b50) {
      break;
    }
    const method = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const fileName = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    const needed =
      fileName === 'xl/workbook.xml' ||
      fileName === 'xl/_rels/workbook.xml.rels' ||
      fileName === 'xl/sharedStrings.xml' ||
      fileName === 'xl/styles.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(fileName);
    if (!needed) continue;

    if (localHeaderOffset + 30 > bytes.length) continue;
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compressedSize);

    let rawData: Uint8Array;
    if (method === 0) {
      rawData = slice;
    } else if (method === 8) {
      rawData = await inflateRawBytes(slice);
    } else {
      continue;
    }
    entries.set(fileName, decoder.decode(rawData));
  }

  return entries;
}

function parseWorksheetXml(
  sheetXml: string,
  parser: DOMParser,
  sharedStrings: string[],
  dateStyleIndexes: Set<number>
): string[][] {
  const sheetDoc = parser.parseFromString(sheetXml, 'application/xml');
  const rowNodes = Array.from(sheetDoc.getElementsByTagName('row'));
  const matrix: string[][] = [];

  for (const rNode of rowNodes) {
    if (matrix.length >= MAX_IMPORT_ROWS + 1) break;
    const rowArr: string[] = [];
    const cNodes = Array.from(rNode.getElementsByTagName('c'));
    for (const cNode of cNodes) {
      const ref = cNode.getAttribute('r') || '';
      const colLetters = ref.replace(/\d+/g, '');
      const colIdx = colLetters ? excelColToIndex(colLetters) : rowArr.length;
      const cellType = cNode.getAttribute('t') || '';
      const styleIdx = Number(cNode.getAttribute('s') || '-1');

      let val = '';
      if (cellType === 'inlineStr') {
        const tNodes = Array.from(cNode.getElementsByTagName('t'));
        val = tNodes.map((t) => t.textContent || '').join('');
      } else {
        const vNode = cNode.getElementsByTagName('v')[0];
        const rawV = vNode?.textContent || '';
        if (cellType === 's') {
          val = sharedStrings[Number(rawV)] ?? '';
        } else if (cellType === 'b') {
          val = rawV === '1' ? 'TRUE' : 'FALSE';
        } else if (rawV && !cellType && dateStyleIndexes.has(styleIdx)) {
          const num = Number(rawV);
          val = Number.isFinite(num) && num > 20_000 && num < 80_000 ? excelSerialToIsoDate(num) : rawV;
        } else {
          val = rawV;
        }
      }

      while (rowArr.length <= colIdx) rowArr.push('');
      rowArr[colIdx] = sanitizeFormulaCell(val);
    }
    if (rowArr.some((c) => c !== '')) {
      matrix.push(rowArr);
    }
  }
  return matrix;
}

/**
 * Parses ALL worksheets from an OOXML .xlsx file.
 */
async function parseXlsxWorkbookTabs(buffer: ArrayBuffer): Promise<ParsedSheetTab[]> {
  const entries = await extractZipEntries(buffer);
  const parser = new DOMParser();

  const sharedStrings: string[] = [];
  const ssXml = entries.get('xl/sharedStrings.xml');
  if (ssXml) {
    const ssDoc = parser.parseFromString(ssXml, 'application/xml');
    const siNodes = Array.from(ssDoc.getElementsByTagName('si'));
    for (const si of siNodes) {
      const tNodes = Array.from(si.getElementsByTagName('t'));
      sharedStrings.push(tNodes.map((t) => t.textContent || '').join(''));
    }
  }

  const dateStyleIndexes = new Set<number>();
  const stylesXml = entries.get('xl/styles.xml');
  if (stylesXml) {
    const stDoc = parser.parseFromString(stylesXml, 'application/xml');
    const cellXfs = stDoc.getElementsByTagName('cellXfs')[0];
    if (cellXfs) {
      const xfs = Array.from(cellXfs.getElementsByTagName('xf'));
      xfs.forEach((xf, idx) => {
        const numFmtId = Number(xf.getAttribute('numFmtId') || '0');
        if ((numFmtId >= 14 && numFmtId <= 22) || (numFmtId >= 45 && numFmtId <= 47)) {
          dateStyleIndexes.add(idx);
        }
      });
    }
  }

  // Resolve sheet names & target paths from workbook.xml + workbook.xml.rels
  const relMap = new Map<string, string>();
  const relsXml = entries.get('xl/_rels/workbook.xml.rels');
  if (relsXml) {
    const relsDoc = parser.parseFromString(relsXml, 'application/xml');
    for (const rel of Array.from(relsDoc.getElementsByTagName('Relationship'))) {
      const id = rel.getAttribute('Id') || '';
      const target = (rel.getAttribute('Target') || '').replace(/^\/+/, '');
      if (id && target) {
        relMap.set(id, target.startsWith('xl/') ? target : `xl/${target}`);
      }
    }
  }

  const orderedSheets: Array<{ name: string; path: string }> = [];
  const wbXml = entries.get('xl/workbook.xml');
  if (wbXml) {
    const wbDoc = parser.parseFromString(wbXml, 'application/xml');
    const sheetNodes = Array.from(wbDoc.getElementsByTagName('sheet'));
    sheetNodes.forEach((node, idx) => {
      const name = node.getAttribute('name') || `Sheet${idx + 1}`;
      const rId =
        node.getAttribute('r:id') ||
        node.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ||
        '';
      const targetPath = (rId && relMap.get(rId)) || `xl/worksheets/sheet${idx + 1}.xml`;
      if (entries.has(targetPath)) {
        orderedSheets.push({ name, path: targetPath });
      }
    });
  }

  if (orderedSheets.length === 0) {
    const fallbackKeys = Array.from(entries.keys())
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    fallbackKeys.forEach((key, idx) => {
      orderedSheets.push({ name: `Sheet${idx + 1}`, path: key });
    });
  }

  if (orderedSheets.length === 0) {
    throw new Error('ไม่พบแผ่นงาน (Worksheet) ในไฟล์ Excel');
  }

  const tabs: ParsedSheetTab[] = [];
  for (const sheet of orderedSheets) {
    const xml = entries.get(sheet.path);
    if (!xml) continue;
    const matrix = parseWorksheetXml(xml, parser, sharedStrings, dateStyleIndexes);
    if (matrix.length === 0) continue;
    const headers = matrix[0].map((h) => sanitizeFormulaCell(h));
    const rows = matrix.slice(1).filter((r) => r.some((cell) => String(cell || '').trim() !== ''));
    tabs.push({ sheetName: sheet.name, headers, rows });
  }
  return tabs;
}

function parseLegacyXlsTabs(text: string): ParsedSheetTab[] {
  const parser = new DOMParser();
  if (/<Worksheet[\s>]/i.test(text) && /<Row[\s>]/i.test(text)) {
    const doc = parser.parseFromString(text, 'application/xml');
    const wsNodes = Array.from(doc.getElementsByTagName('Worksheet'));
    if (wsNodes.length > 0) {
      const tabs: ParsedSheetTab[] = [];
      wsNodes.forEach((ws, idx) => {
        const name = ws.getAttribute('ss:Name') || ws.getAttribute('Name') || `Sheet${idx + 1}`;
        const out: string[][] = [];
        for (const rowEl of Array.from(ws.getElementsByTagName('Row'))) {
          if (out.length >= MAX_IMPORT_ROWS + 1) break;
          const cells = Array.from(rowEl.getElementsByTagName('Cell')).map((c) => {
            const data = c.getElementsByTagName('Data')[0];
            return sanitizeFormulaCell(data?.textContent || '');
          });
          if (cells.some(Boolean)) out.push(cells);
        }
        if (out.length > 0) {
          tabs.push({ sheetName: name, headers: out[0], rows: out.slice(1) });
        }
      });
      if (tabs.length > 0) return tabs;
    }
  }

  if (/<table[\s>]/i.test(text)) {
    const doc = parser.parseFromString(text, 'text/html');
    const tables = Array.from(doc.querySelectorAll('table'));
    const tabs: ParsedSheetTab[] = [];
    tables.forEach((table, idx) => {
      const out: string[][] = [];
      for (const tr of Array.from(table.querySelectorAll('tr'))) {
        if (out.length >= MAX_IMPORT_ROWS + 1) break;
        const cells = Array.from(tr.querySelectorAll('th, td')).map((el) =>
          sanitizeFormulaCell((el.textContent || '').replace(/\s+/g, ' '))
        );
        if (cells.some(Boolean)) out.push(cells);
      }
      if (out.length > 0) {
        tabs.push({ sheetName: `Table${idx + 1}`, headers: out[0], rows: out.slice(1) });
      }
    });
    if (tabs.length > 0) return tabs;
  }

  const matrix = parseDelimitedText(text);
  if (matrix.length === 0) return [];
  return [{ sheetName: 'Sheet1', headers: matrix[0], rows: matrix.slice(1) }];
}

function mergeCompatibleTabs(tabs: ParsedSheetTab[]): {
  headers: string[];
  rows: string[][];
  truncated: boolean;
  totalRowsBeforeLimit: number;
} {
  if (tabs.length === 0) {
    return { headers: [], rows: [], truncated: false, totalRowsBeforeLimit: 0 };
  }
  const primaryHeaders = tabs[0].headers;
  const primarySig = primaryHeaders.map((h) => h.toLowerCase().trim()).join('|');
  const combinedRows: string[][] = [];

  for (const tab of tabs) {
    const sig = tab.headers.map((h) => h.toLowerCase().trim()).join('|');
    if (tab === tabs[0] || sig === primarySig) {
      combinedRows.push(...tab.rows);
    } else if (tab.headers.length === primaryHeaders.length) {
      combinedRows.push(...tab.rows);
    }
  }

  const totalRowsBeforeLimit = combinedRows.length;
  const truncated = totalRowsBeforeLimit > MAX_IMPORT_ROWS;
  return {
    headers: primaryHeaders,
    rows: truncated ? combinedRows.slice(0, MAX_IMPORT_ROWS) : combinedRows,
    truncated,
    totalRowsBeforeLimit,
  };
}

/**
 * Reads an uploaded File (.xlsx, .xls, .csv, .tsv) with 5MB & 5,000-row safety guards and multi-sheet support.
 */
export async function parseSpreadsheetFile(file: File): Promise<ParsedSheetMatrix> {
  assertImportByteSize(file.size, `ไฟล์ "${file.name}"`);
  const lower = (file.name || '').toLowerCase();
  let tabs: ParsedSheetTab[] = [];
  let detectedFormat: ParsedSheetMatrix['detectedFormat'] = 'csv';

  if (lower.endsWith('.xlsx')) {
    detectedFormat = 'xlsx';
    const buf = await file.arrayBuffer();
    tabs = await parseXlsxWorkbookTabs(buf);
  } else if (lower.endsWith('.xls')) {
    detectedFormat = 'xls';
    const buf = await file.arrayBuffer();
    const headerBytes = new Uint8Array(buf.slice(0, 4));
    if (headerBytes[0] === 0x50 && headerBytes[1] === 0x4b) {
      tabs = await parseXlsxWorkbookTabs(buf);
    } else {
      const text = new TextDecoder('utf-8').decode(buf);
      tabs = parseLegacyXlsTabs(text);
    }
  } else {
    detectedFormat = 'csv';
    const text = await file.text();
    const matrix = parseDelimitedText(text, { maxRows: MAX_IMPORT_ROWS + 2 });
    if (matrix.length > 0) {
      tabs = [
        {
          sheetName: 'CSV',
          headers: matrix[0].map((h) => sanitizeFormulaCell(h)),
          rows: matrix.slice(1).filter((r) => r.some((cell) => String(cell || '').trim() !== '')),
        },
      ];
    }
  }

  if (tabs.length === 0) {
    throw new Error('ไม่พบข้อมูลในไฟล์ที่เลือก กรุณาตรวจสอบว่ามีหัวตารางและข้อมูลอย่างน้อย 1 แถว');
  }

  const merged = mergeCompatibleTabs(tabs);
  return {
    headers: merged.headers,
    rows: merged.rows,
    sourceName: file.name,
    detectedFormat,
    sheets: tabs,
    truncated: merged.truncated,
    totalRowsBeforeLimit: merged.totalRowsBeforeLimit,
  };
}

/**
 * Parses CSV text fetched from a Google Sheets URL.
 */
export function parseGoogleSheetsCsv(
  csvText: string,
  sourceName = 'Google Sheets'
): ParsedSheetMatrix {
  const cleaned = stripUtf8Bom(csvText);
  if (looksLikeGoogleLoginOrHtmlError(cleaned, '', '')) {
    throw new Error(GOOGLE_SHEETS_ACCESS_ERROR_TH);
  }
  const matrix = parseDelimitedText(cleaned, { maxRows: MAX_IMPORT_ROWS + 2 });
  if (matrix.length === 0) {
    throw new Error(GOOGLE_SHEETS_ACCESS_ERROR_TH);
  }
  const allRows = matrix.slice(1).filter((r) => r.some((cell) => String(cell || '').trim() !== ''));
  const truncated = allRows.length > MAX_IMPORT_ROWS;
  const rows = truncated ? allRows.slice(0, MAX_IMPORT_ROWS) : allRows;
  const headers = matrix[0].map((h) => sanitizeFormulaCell(h));

  return {
    headers,
    rows,
    sourceName,
    detectedFormat: 'google_sheets',
    sheets: [{ sheetName: 'Google Sheets', headers, rows }],
    truncated,
    totalRowsBeforeLimit: allRows.length,
  };
}

// ============================================================================
// Auto-Categorization (Thai & English Headers) + Mismatch Detection
// ============================================================================

const CATEGORY_HEADER_PATTERNS: Record<UnifiedImportCategory, RegExp[]> = {
  shift_roster: [
    /shift.?code/,
    /work.?date/,
    /รหัสกะ/,
    /กะทำงาน/,
    /ตารางกะ/,
    /employee.?id/,
    /รหัสพนักงาน/,
  ],
  pm_schedule: [
    /frequency/,
    /next.?due/,
    /due.?date/,
    /checklist/,
    /pm.?name/,
    /แผนงาน/,
    /ความถี่/,
    /รอบตรวจ/,
    /กำหนดตรวจ/,
    /asset.?id/,
    /รหัสเครื่อง/,
  ],
  stock_products: [
    /^sku$/,
    /รหัสอะไหล่/,
    /รหัสสินค้า/,
    /reorder/,
    /จุดสั่งซื้อ/,
    /ราคาทุน/,
    /คงเหลือ/,
    /stock.?qty/,
    /unit.?cost/,
    /หน่วยนับ/,
  ],
  employees: [
    /employee.?code/,
    /access.?role/,
    /^pin$/,
    /รหัสผ่าน/,
    /เบอร์โทร/,
    /ตำแหน่ง/,
    /ชื่อพนักงาน/,
    /ชื่อ-นามสกุล/,
  ],
  attendance: [
    /check.?in/,
    /check.?out/,
    /เวลาเข้า/,
    /เวลาออก/,
    /สแกนนิ้ว/,
    /เข้างาน/,
    /ออกงาน/,
  ],
  gear: [/condition.?label/, /shipping.?fee/, /secret.?mark/, /ค่าจัดส่ง/, /สภาพสินค้า/],
  motorcycle: [/brand.?model/, /mileage.?km/, /plate.?no/, /cash.?price/, /เลขไมล์/, /เงินดาวน์/],
  software: [/license.?type/, /monthly.?rent/, /demo.?url/, /features.?summary/],
  affiliate: [/affiliate.?url/, /shop.?name/, /ลิงก์ข้อเสนอ/, /อัตราค่าคอมมิชชัน/],
  vehicleAffiliate: [/vehicle.?title/],
  diagnostic: [/dtc.?or.?symptom/, /measured.?values.?json/, /verified.?fix.?steps/],
};

export const CATEGORY_LABELS_TH: Record<UnifiedImportCategory, string> = {
  shift_roster: 'ตารางกะพนักงาน (Shift Roster)',
  pm_schedule: 'แผนบำรุงรักษาเชิงป้องกัน (PM Schedule)',
  stock_products: 'คลังอะไหล่ / สต็อกสินค้า (Inventory)',
  employees: 'ทะเบียนพนักงาน (Employees)',
  attendance: 'บันทึกเวลาเข้า-ออกงาน (Attendance)',
  gear: 'คลังสินค้าและอะไหล่ (Gear)',
  motorcycle: 'โชว์รูมรถมอเตอร์ไซค์ (Motorcycle)',
  software: 'โค้ดและซอฟต์แวร์ (Software)',
  affiliate: 'สินค้าพาร์ทเนอร์ (Affiliate)',
  vehicleAffiliate: 'รถพาร์ทเนอร์ (Vehicle Affiliate)',
  diagnostic: 'ฐานความรู้การซ่อม (Diagnostic)',
};

export function autoCategorizeHeaders(headers: readonly string[]): AutoCategorizeResult {
  const normalized = headers.map((h) => stripUtf8Bom(String(h || '')).trim().toLowerCase());
  const scores: Partial<Record<UnifiedImportCategory, number>> = {};
  const matchedByCategory: Partial<Record<UnifiedImportCategory, string[]>> = {};

  // Bonus: detect monthly 1..31 grid columns
  const dayColCount = normalized.filter((h) => /^\d{1,2}$/.test(h) && Number(h) >= 1 && Number(h) <= 31).length;

  for (const [cat, patterns] of Object.entries(CATEGORY_HEADER_PATTERNS) as Array<
    [UnifiedImportCategory, RegExp[]]
  >) {
    const hits: string[] = [];
    for (const h of normalized) {
      if (patterns.some((re) => re.test(h))) {
        hits.push(h);
      }
    }
    let score = hits.length;
    if (dayColCount >= 5) {
      const hasEmp = normalized.some((h) => /พนักงาน|employee|ชื่อ/.test(h));
      const hasEquip = normalized.some((h) => /อุปกรณ์|ชื่องาน|เครื่อง|pm|title|equipment/.test(h));
      if (cat === 'shift_roster' && hasEmp) score += 2;
      if (cat === 'pm_schedule' && hasEquip) score += 2;
    }
    if (score > 0) {
      scores[cat] = score;
      matchedByCategory[cat] = hits;
    }
  }

  const ranked = (Object.entries(scores) as Array<[UnifiedImportCategory, number]>).sort(
    (a, b) => b[1] - a[1]
  );

  if (ranked.length === 0) {
    return { category: null, confidence: 0, matchedHeaders: [], scores };
  }

  const [bestCategory, bestScore] = ranked[0];
  return {
    category: bestCategory,
    confidence: Math.min(1, bestScore / Math.max(2, Math.min(normalized.length, 5))),
    matchedHeaders: matchedByCategory[bestCategory] || [],
    scores,
  };
}

// ============================================================================
// Upsert by ID + idempotency_key Deduplication (Shared Unified Contract)
// ============================================================================

export function buildIdempotencyKey(namespace: string, ...parts: Array<string | number | undefined>): string {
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
// Domain Mappers (Shift Roster, PM Schedule, Stock Products, Employees)
// ============================================================================

export function normalizeFlexibleIsoDate(raw: string, fallbackYearMonth?: string): string {
  const s = stripUtf8Bom(String(raw || '')).trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    if (year > 2400) year -= 543;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  if (fallbackYearMonth && /^\d{4}-\d{2}$/.test(fallbackYearMonth)) {
    const dayOnly = s.match(/^(\d{1,2})$/);
    if (dayOnly) {
      const d = Number(dayOnly[1]);
      if (d >= 1 && d <= 31) {
        return `${fallbackYearMonth}-${String(d).padStart(2, '0')}`;
      }
    }
  }
  return '';
}

export function mapSheetToShiftRosterPreview(
  sheet: ParsedSheetMatrix,
  opts: {
    defaultDepartment: string;
    defaultMonthKey: string; // YYYY-MM
    cycleMode?: 'cycle_1_end' | 'cycle_16_15';
    employees: Array<{ id: string; code?: string; name: string; department?: string; branch?: string }>;
  }
): ImportedShiftRosterItem[] {
  const { headers, rows } = sheet;
  const lowerHeaders = headers.map((h) => h.toLowerCase().trim());

  const findCol = (patterns: RegExp[]): number =>
    lowerHeaders.findIndex((h) => patterns.some((re) => re.test(h)));

  const empIdCol = findCol([/employee.?id/, /รหัสพนักงาน/, /^emp/, /^id$/]);
  const empNameCol = findCol([/employee.?name/, /ชื่อพนักงาน/, /ชื่อ-นามสกุล/, /^ชื่อ/, /^name$/]);
  const deptCol = findCol([/department/, /แผนก/, /ฝ่าย/]);
  const branchCol = findCol([/branch/, /site/, /area/, /สาขา/, /พื้นที่/, /จังหวัด/]);
  const workDateCol = findCol([/work.?date/, /วันที่/, /^date$/]);
  const shiftCodeCol = findCol([/shift.?code/, /รหัสกะ/, /กะทำงาน/, /^shift$/]);

  const matchEmployee = (rawId: string, rawName: string) => {
    const idClean = rawId.trim().toLowerCase();
    const nameClean = rawName.trim().toLowerCase();
    return opts.employees.find(
      (e) =>
        (idClean && (e.id.toLowerCase() === idClean || (e.code || '').toLowerCase() === idClean)) ||
        (nameClean && e.name.trim().toLowerCase() === nameClean)
    );
  };

  const results: ImportedShiftRosterItem[] = [];

  if (workDateCol !== -1 && shiftCodeCol !== -1) {
    for (const r of rows) {
      const rawId = empIdCol !== -1 ? preserveLeadingZeroString(r[empIdCol]) : '';
      const rawName = empNameCol !== -1 ? sanitizeFormulaCell(r[empNameCol]) : '';
      const matched = matchEmployee(rawId, rawName);
      const employeeId = matched?.id || rawId || `EMP-${rawName.slice(0, 8)}`;
      const employeeName = matched?.name || rawName || rawId;
      const department =
        (deptCol !== -1 ? sanitizeFormulaCell(r[deptCol]) : '') ||
        matched?.department ||
        opts.defaultDepartment;
      const branch =
        (branchCol !== -1 ? sanitizeFormulaCell(r[branchCol]) : '') ||
        matched?.branch ||
        undefined;
      const workDate = normalizeFlexibleIsoDate(String(r[workDateCol] || ''), opts.defaultMonthKey);
      const shiftCode = sanitizeFormulaCell(r[shiftCodeCol]).toUpperCase();
      if (!employeeName && !employeeId) continue;

      const valid = Boolean(employeeId && workDate && shiftCode);
      results.push({
        employeeId,
        employeeName: employeeName || employeeId,
        department,
        branch,
        workDate,
        shiftCode,
        idempotencyKey: buildIdempotencyKey('shift_roster', employeeId, workDate, shiftCode),
        valid,
        warning: !workDate
          ? 'รูปแบบวันที่ไม่ถูกต้อง'
          : !shiftCode
            ? 'ไม่มีรหัสกะ'
            : !matched
              ? 'ไม่พบรหัสในทะเบียนพนักงาน (จะบันทึกตามชื่อที่นำเข้า)'
              : undefined,
      });
    }
    return results;
  }

  const dateCols: Array<{ idx: number; isoDate: string }> = [];
  const [baseYear, baseMonth] = opts.defaultMonthKey.split('-').map(Number);

  headers.forEach((h, idx) => {
    if (idx === empIdCol || idx === empNameCol || idx === deptCol || idx === branchCol) return;
    const isoDirect = normalizeFlexibleIsoDate(h);
    if (isoDirect) {
      dateCols.push({ idx, isoDate: isoDirect });
      return;
    }
    const dayMatch = h.match(/(?:^|\D)(\d{1,2})(?:\D|$)/);
    if (dayMatch) {
      const dayNum = Number(dayMatch[1]);
      if (dayNum >= 1 && dayNum <= 31 && baseYear && baseMonth) {
        let targetYear = baseYear;
        let targetMonth = baseMonth;
        if (opts.cycleMode === 'cycle_16_15' && dayNum <= 15) {
          targetMonth += 1;
          if (targetMonth > 12) {
            targetMonth = 1;
            targetYear += 1;
          }
        }
        dateCols.push({
          idx,
          isoDate: `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`,
        });
      }
    }
  });

  const resolvedNameCol = empNameCol !== -1 ? empNameCol : empIdCol !== -1 ? empIdCol : 0;

  for (const r of rows) {
    const rawId = empIdCol !== -1 ? preserveLeadingZeroString(r[empIdCol]) : '';
    const rawName = sanitizeFormulaCell(r[resolvedNameCol]);
    if (!rawId && !rawName) continue;
    const matched = matchEmployee(rawId, rawName);
    const employeeId = matched?.id || rawId || `EMP-${rawName.slice(0, 8)}`;
    const employeeName = matched?.name || rawName || rawId;
    const department =
      (deptCol !== -1 ? sanitizeFormulaCell(r[deptCol]) : '') ||
      matched?.department ||
      opts.defaultDepartment;
    const branch =
      (branchCol !== -1 ? sanitizeFormulaCell(r[branchCol]) : '') ||
      matched?.branch ||
      undefined;

    for (const dc of dateCols) {
      const code = sanitizeFormulaCell(r[dc.idx]).toUpperCase();
      if (!code || code === '-' || code === '–' || code === "'-") continue;
      results.push({
        employeeId,
        employeeName,
        department,
        branch,
        workDate: dc.isoDate,
        shiftCode: code,
        idempotencyKey: buildIdempotencyKey('shift_roster', employeeId, dc.isoDate, code),
        valid: Boolean(employeeId && dc.isoDate && code),
        warning: !matched ? 'ไม่พบชื่อในทะเบียนพนักงาน (จะบันทึกตามชื่อที่นำเข้า)' : undefined,
      });
    }
  }

  return results;
}

export function mapSheetToPmSchedulePreview(
  sheet: ParsedSheetMatrix,
  opts: {
    defaultDepartment: string;
    defaultMonthKey: string;
    todayKey: string;
  }
): ImportedPmScheduleItem[] {
  const { headers, rows } = sheet;
  const lowerHeaders = headers.map((h) => h.toLowerCase().trim());

  const findCol = (patterns: RegExp[]): number =>
    lowerHeaders.findIndex((h) => patterns.some((re) => re.test(h)));

  const idCol = findCol([/^id$/, /pm.?id/, /รหัสแผน/]);
  const titleCol = findCol([/title/, /ชื่องาน/, /รายการ/, /แผนงาน/, /pm.?name/, /อุปกรณ์/, /task/]);
  const deptCol = findCol([/department/, /แผนก/, /สถานที่/, /ฝ่าย/, /location/]);
  const branchCol = findCol([/branch/, /site/, /area/, /สาขา/, /พื้นที่/, /จังหวัด/]);
  const issueCol = findCol([/issue/, /หมวด/, /ระบบ/, /category/, /system/]);
  const freqCol = findCol([/freq/, /รอบ/, /ความถี่/, /days/]);
  const dueCol = findCol([/next.?due/, /due.?date/, /กำหนด/, /วันที่/]);
  const techCol = findCol([/tech/, /ช่าง/, /ผู้รับผิดชอบ/, /assigned/]);
  const checkCol = findCol([/check/, /หมายเหตุ/, /ขั้นตอน/, /note/]);
  const assetCol = findCol([/asset/, /รหัสเครื่อง/, /เครื่องจักร/]);

  const dayCols: Array<{ idx: number; day: number }> = [];
  headers.forEach((h, idx) => {
    if (
      idx === idCol ||
      idx === titleCol ||
      idx === deptCol ||
      idx === branchCol ||
      idx === issueCol ||
      idx === freqCol ||
      idx === dueCol ||
      idx === techCol ||
      idx === checkCol ||
      idx === assetCol
    ) {
      return;
    }
    const trimmed = h.trim();
    if (/^\d{1,2}$/.test(trimmed)) {
      const d = Number(trimmed);
      if (d >= 1 && d <= 31) dayCols.push({ idx, day: d });
    }
  });

  const resolvedTitleCol = titleCol !== -1 ? titleCol : 0;
  const out: ImportedPmScheduleItem[] = [];

  for (const r of rows) {
    const title = sanitizeFormulaCell(r[resolvedTitleCol]);
    if (!title) continue;

    const id = idCol !== -1 ? preserveLeadingZeroString(r[idCol]) || undefined : undefined;
    const department =
      (deptCol !== -1 ? sanitizeFormulaCell(r[deptCol]) : '') || opts.defaultDepartment;
    const branch = branchCol !== -1 ? sanitizeFormulaCell(r[branchCol]) || undefined : undefined;
    const issueGroup =
      (issueCol !== -1 ? sanitizeFormulaCell(r[issueCol]) : '') || 'ระบบปรับอากาศ (HVAC)';
    const assignedTechnician =
      techCol !== -1 ? sanitizeFormulaCell(r[techCol]) || undefined : undefined;
    const checklistNote =
      checkCol !== -1 ? sanitizeFormulaCell(r[checkCol]) || undefined : undefined;
    const assetId = assetCol !== -1 ? preserveLeadingZeroString(r[assetCol]) || undefined : undefined;

    const markedDays: number[] = [];
    for (const dc of dayCols) {
      const mark = String(r[dc.idx] || '').trim();
      if (mark && mark !== '-' && mark !== "'-" && mark !== '0' && mark.toLowerCase() !== 'false') {
        markedDays.push(dc.day);
      }
    }

    let freq = 30;
    if (freqCol !== -1) {
      const rawFreq = String(r[freqCol] || '').trim();
      const numMatch = rawFreq.match(/\d+/);
      if (numMatch) {
        freq = Math.max(1, Math.min(3650, Number(numMatch[0])));
      } else if (/สัปดาห์|week/i.test(rawFreq)) {
        freq = 7;
      } else if (/ปี|year/i.test(rawFreq)) {
        freq = 365;
      } else if (/ไตรมาส|quarter/i.test(rawFreq)) {
        freq = 90;
      }
    } else if (markedDays.length >= 2) {
      const avgGap = Math.round((markedDays[markedDays.length - 1] - markedDays[0]) / (markedDays.length - 1));
      freq = Math.max(1, Math.min(31, avgGap || 7));
    }

    let nextDueDate = dueCol !== -1 ? normalizeFlexibleIsoDate(String(r[dueCol] || ''), opts.defaultMonthKey) : '';
    if (!nextDueDate && markedDays.length > 0 && /^\d{4}-\d{2}$/.test(opts.defaultMonthKey)) {
      const firstDay = markedDays[0];
      nextDueDate = `${opts.defaultMonthKey}-${String(firstDay).padStart(2, '0')}`;
    }
    if (!nextDueDate) {
      nextDueDate = opts.todayKey;
    }

    const extraChecklist =
      markedDays.length > 0
        ? [checklistNote, `วันตรวจประจำเดือน: วันที่ ${markedDays.join(', ')}`].filter(Boolean).join('\n')
        : checklistNote;

    out.push({
      id,
      title,
      department,
      branch,
      issueGroup,
      frequencyDays: freq,
      nextDueDate,
      assignedTechnician,
      checklistNote: extraChecklist,
      assetId,
      scheduledDaysOfMonth: markedDays.length > 0 ? markedDays : undefined,
      idempotencyKey: buildIdempotencyKey('pm_schedule', id || title, department, nextDueDate),
      valid: Boolean(title && department && nextDueDate),
      warning: !nextDueDate ? 'ใช้กำหนดวันที่วันนี้แทน' : undefined,
    });
  }

  return out;
}

export function mapSheetToStockProductsPreview(
  sheet: ParsedSheetMatrix,
  opts?: { defaultBranch?: string }
): ImportedStockProductItem[] {
  const { headers, rows } = sheet;
  const lowerHeaders = headers.map((h) => h.toLowerCase().trim());
  const findCol = (patterns: RegExp[]): number =>
    lowerHeaders.findIndex((h) => patterns.some((re) => re.test(h)));

  const skuCol = findCol([/^sku$/, /รหัสอะไหล่/, /รหัสสินค้า/, /^id$/, /part.?code/]);
  const nameCol = findCol([/^name$/, /ชื่ออะไหล่/, /ชื่อสินค้า/, /รายการ/, /product.?name/]);
  const catCol = findCol([/category/, /หมวด/, /ประเภท/]);
  const unitCol = findCol([/unit/, /หน่วย/]);
  const branchCol = findCol([/branch/, /สาขา/, /คลัง/]);
  const costCol = findCol([/cost/, /ราคาทุน/, /ต้นทุน/]);
  const priceCol = findCol([/price/, /ราคาขาย/, /ราคาเบิก/, /^ราคา$/]);
  const qtyCol = findCol([/^qty$/, /stock.?qty/, /จำนวน/, /คงเหลือ/, /สต็อก/]);
  const minCol = findCol([/^min$/, /min.?qty/, /ขั้นต่ำ/, /จุดสั่งซื้อ/]);
  const reorderCol = findCol([/reorder/, /สั่งซื้อแนะนำ/]);
  const locCol = findCol([/location/, /ชั้นวาง/, /ตำแหน่ง/, /หมายเหตุ/]);

  const toSafeNum = (val: unknown, fallback = 0): number => {
    const cleaned = String(val ?? '').replace(/[฿,\s]/g, '').trim();
    if (!cleaned) return fallback;
    const n = Number(cleaned);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  };

  const out: ImportedStockProductItem[] = [];
  for (const r of rows) {
    const sku = skuCol !== -1 ? preserveLeadingZeroString(r[skuCol]) : '';
    const name = nameCol !== -1 ? sanitizeFormulaCell(r[nameCol]) : '';
    if (!sku && !name) continue;
    const category = (catCol !== -1 ? sanitizeFormulaCell(r[catCol]) : '') || 'ระบบไฟฟ้า';
    const unit = (unitCol !== -1 ? sanitizeFormulaCell(r[unitCol]) : '') || 'ชิ้น';
    const branch =
      (branchCol !== -1 ? sanitizeFormulaCell(r[branchCol]) : '') ||
      opts?.defaultBranch ||
      'สาขาหลัก';
    const cost = costCol !== -1 ? toSafeNum(r[costCol], 0) : 0;
    const price = priceCol !== -1 ? toSafeNum(r[priceCol], cost) : cost;
    const qty = Math.floor(qtyCol !== -1 ? toSafeNum(r[qtyCol], 0) : 0);
    const min = Math.floor(minCol !== -1 ? toSafeNum(r[minCol], 5) : 5);
    const reorderQty = Math.floor(
      reorderCol !== -1 ? toSafeNum(r[reorderCol], Math.max(min * 2, 5)) : Math.max(min * 2, 5)
    );
    const locationNote = locCol !== -1 ? sanitizeFormulaCell(r[locCol]) || undefined : undefined;
    const valid = Boolean(sku && name);
    out.push({
      sku,
      name,
      category,
      unit,
      branch,
      cost,
      price,
      qty,
      min,
      reorderQty,
      locationNote,
      idempotencyKey: buildIdempotencyKey('stock_product', sku || name, branch),
      valid,
      warning: !sku ? 'ไม่พบรหัสอะไหล่ (SKU)' : !name ? 'ไม่พบชื่ออะไหล่' : undefined,
    });
  }
  return out;
}

export function mapSheetToEmployeesPreview(
  sheet: ParsedSheetMatrix,
  opts?: { defaultDepartment?: string }
): ImportedEmployeeItem[] {
  const { headers, rows } = sheet;
  const lowerHeaders = headers.map((h) => h.toLowerCase().trim());
  const findCol = (patterns: RegExp[]): number =>
    lowerHeaders.findIndex((h) => patterns.some((re) => re.test(h)));

  const idCol = findCol([/employee.?id/, /^id$/, /รหัสพนักงาน/]);
  const codeCol = findCol([/employee.?code/, /^code$/, /รหัสย่อ/]);
  const nameCol = findCol([/employee.?name/, /ชื่อพนักงาน/, /ชื่อ-นามสกุล/, /^ชื่อ/, /^name$/]);
  const deptCol = findCol([/department/, /แผนก/, /ฝ่าย/]);
  const branchCol = findCol([/branch/, /สาขา/]);
  const roleCol = findCol([/role/, /ตำแหน่ง/, /หน้าที่/]);
  const phoneCol = findCol([/phone/, /tel/, /เบอร์โทร/, /โทรศัพท์/]);
  const pinCol = findCol([/^pin$/, /passcode/, /รหัสผ่าน/]);

  const out: ImportedEmployeeItem[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const name = nameCol !== -1 ? sanitizeFormulaCell(r[nameCol]) : '';
    const rawId = idCol !== -1 ? preserveLeadingZeroString(r[idCol]) : '';
    if (!name && !rawId) continue;
    const code = codeCol !== -1 ? preserveLeadingZeroString(r[codeCol]) : rawId;
    const id = rawId || `EMP-IMP-${String(i + 1).padStart(3, '0')}`;
    const department =
      (deptCol !== -1 ? sanitizeFormulaCell(r[deptCol]) : '') ||
      opts?.defaultDepartment ||
      'ฝ่ายอาคาร';
    const branch = branchCol !== -1 ? sanitizeFormulaCell(r[branchCol]) || undefined : undefined;
    const role = (roleCol !== -1 ? sanitizeFormulaCell(r[roleCol]) : '') || 'ช่างเทคนิค';
    const phone = phoneCol !== -1 ? preserveLeadingZeroString(r[phoneCol]) : '';
    const pin = pinCol !== -1 ? preserveLeadingZeroString(r[pinCol]) || undefined : undefined;
    const valid = Boolean(name && department);
    out.push({
      id,
      code: code || id,
      name,
      department,
      branch,
      role,
      phone,
      pin,
      idempotencyKey: buildIdempotencyKey('employee', id, name),
      valid,
      warning: !name ? 'ไม่มีชื่อพนักงาน' : undefined,
    });
  }
  return out;
}

// ============================================================================
// Import Preview Builder + CSV Template Export
// ============================================================================

export function buildUnifiedImportPreview<T extends { valid: boolean; warning?: string }>(params: {
  sheet: ParsedSheetMatrix;
  expectedCategory?: UnifiedImportCategory;
  items: T[];
  extraErrors?: string[];
}): UnifiedImportPreviewSummary<T> {
  const { sheet, expectedCategory, items, extraErrors = [] } = params;
  const auto = autoCategorizeHeaders(sheet.headers);
  const validCount = items.filter((item) => item.valid).length;
  const errorCount = items.length - validCount;
  const warnings = Array.from(
    new Set(items.map((item) => item.warning).filter((w): w is string => Boolean(w)))
  );
  if (sheet.truncated) {
    warnings.unshift(
      `ไฟล์มีข้อมูลทั้งหมด ${(Number(sheet.totalRowsBeforeLimit) || 0).toLocaleString('th-TH')} แถว ระบบจำกัดการนำเข้าปลอดภัยไว้ที่ ${(Number(MAX_IMPORT_ROWS) || 5000).toLocaleString('th-TH')} แถวต่อครั้ง`
    );
  }

  const isCategoryMismatch = Boolean(
    expectedCategory && auto.category && auto.category !== expectedCategory
  );
  const mismatchMessage = isCategoryMismatch
    ? `ตรวจพบหัวตารางตรงกับหมวด "${CATEGORY_LABELS_TH[auto.category!]}" แต่กำลังนำเข้าในหมวด "${CATEGORY_LABELS_TH[expectedCategory!]}" กรุณาตรวจสอบไฟล์ก่อนบันทึก`
    : undefined;

  const errors = [...extraErrors];
  if (items.length === 0 && errors.length === 0) {
    errors.push('ไม่พบแถวข้อมูลที่นำเข้าได้ในไฟล์หรือชีตนี้');
  }

  return {
    sourceName: sheet.sourceName,
    detectedFormat: sheet.detectedFormat,
    sheetCount: sheet.sheets?.length || 1,
    totalRows: items.length,
    validCount,
    errorCount,
    warningCount: warnings.length,
    truncated: Boolean(sheet.truncated),
    detectedCategory: auto.category,
    expectedCategory,
    isCategoryMismatch,
    mismatchMessage,
    items,
    errors,
    warnings,
    idempotencyBatchKey: buildIdempotencyKey(
      'import_batch',
      expectedCategory || auto.category || 'generic',
      sheet.sourceName,
      items.length,
      validCount
    ),
  };
}

const STAFF_CSV_TEMPLATES: Record<
  'shift_roster' | 'pm_schedule' | 'stock_products' | 'employees',
  { filename: string; headers: string[]; sampleRows: string[][] }
> = {
  shift_roster: {
    filename: 'template-shift-roster.csv',
    headers: ['Employee_ID', 'Employee_Name', 'Department', 'Branch', 'Work_Date', 'Shift_Code'],
    sampleRows: [
      ['00101', 'สมชาย ใจดี', 'ฝ่ายอาคาร (MEP)', 'สาขาหลัก', '2026-05-01', 'M'],
      ['00102', 'วิชัย ช่างแอร์', 'ฝ่ายอาคาร (MEP)', 'สาขาหลัก', '2026-05-01', 'A'],
    ],
  },
  pm_schedule: {
    filename: 'template-pm-schedule.csv',
    headers: [
      'ID',
      'Title',
      'Department',
      'Branch',
      'Issue_Group',
      'Frequency_Days',
      'Next_Due_Date',
      'Assigned_Technician',
      'Asset_ID',
      'Checklist_Note',
    ],
    sampleRows: [
      [
        'PM-001',
        'ล้างฟิลเตอร์ AHU ชั้น 1',
        'ฝ่ายอาคาร (MEP)',
        'สาขาหลัก',
        'ระบบปรับอากาศ (HVAC)',
        '30',
        '2026-05-15',
        'สมชาย ใจดี',
        'AHU-01',
        'ตรวจสายพาน วัดกระแสมอเตอร์ ล้างคอยล์',
      ],
    ],
  },
  stock_products: {
    filename: 'template-stock-products.csv',
    headers: [
      'SKU',
      'Name',
      'Category',
      'Unit',
      'Branch',
      'Cost',
      'Price',
      'Qty',
      'Min',
      'Reorder_Qty',
      'Location_Note',
    ],
    sampleRows: [
      ['00125', 'เบรกเกอร์ 32A 2P', 'ระบบไฟฟ้า', 'ตัว', 'สาขาหลัก', '280', '350', '12', '5', '10', 'ชั้น A-01'],
      ['00126', 'แคปรันแอร์ 35uF', 'ระบบปรับอากาศ', 'ตัว', 'สาขาหลัก', '120', '180', '20', '6', '12', 'ชั้น B-02'],
    ],
  },
  employees: {
    filename: 'template-employees.csv',
    headers: ['Employee_ID', 'Employee_Code', 'Employee_Name', 'Department', 'Branch', 'Role', 'Phone', 'PIN'],
    sampleRows: [
      ['00201', 'STF-01', 'นพดล ช่างไฟ', 'ฝ่ายอาคาร (MEP)', 'สาขาหลัก', 'ช่างไฟฟ้า', '0812345678', '0619'],
    ],
  },
};

export function buildUnifiedCsvTemplate(
  category: 'shift_roster' | 'pm_schedule' | 'stock_products' | 'employees'
): { filename: string; content: string } {
  const tpl = STAFF_CSV_TEMPLATES[category];
  const escapeCsv = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
  const lines = [tpl.headers, ...tpl.sampleRows].map((row) => row.map(escapeCsv).join(','));
  return {
    filename: tpl.filename,
    content: lines.join('\r\n'),
  };
}

export function downloadUnifiedCsvTemplate(
  category: 'shift_roster' | 'pm_schedule' | 'stock_products' | 'employees'
): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const { filename, content } = buildUnifiedCsvTemplate(category);
  const blob = new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    URL.revokeObjectURL(url);
  }
}

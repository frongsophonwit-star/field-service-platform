import { DEFAULT_WEBMAIN_GAS_URL } from './commerceEngine';
import { safeJsonParse } from './safeStorage';
import { DEFAULT_HTTP_TIMEOUT_MS, fetchWithTimeout, safeFetchJson } from './safeHttp';

export const DYNAMIC_HUB_STORAGE_KEY = 'webmain_dynamic_sheets_hub_v1';

export type DynamicFieldKind =
  | 'id'
  | 'image'
  | 'price'
  | 'status'
  | 'phone'
  | 'date'
  | 'url'
  | 'textarea'
  | 'number'
  | 'text';

export interface DynamicSheetRecord {
  [key: string]: string | number | boolean;
}

export interface DynamicSheetTab {
  index?: number;
  name: string;
  isCore: boolean;
  isPrivate: boolean;
  locked: boolean;
  headers: string[];
  rowCount: number;
  rows: DynamicSheetRecord[];
  source: 'remote' | 'local';
}

export interface StoredDynamicHubConfig {
  webAppUrl: string;
  spreadsheetName: string;
  spreadsheetUrl: string;
  lastSyncedAt?: string;
  customLocalSheets: DynamicSheetTab[];
}

export interface DynamicSheetDiscoveryResult {
  ok: boolean;
  spreadsheetName?: string;
  spreadsheetUrl?: string;
  ownerUnlocked?: boolean;
  sheets?: DynamicSheetTab[];
  fallbackFromLegacyCatalog?: boolean;
  authRequiredWarning?: boolean;
  error?: string;
}

export interface DynamicSheetPreset {
  id: string;
  label: string;
  sheetName: string;
  description: string;
  headers: string[];
}

export const DYNAMIC_SHEET_PRESETS: DynamicSheetPreset[] = [
  {
    id: 'tool-rental',
    label: 'คลังให้เช่าเครื่องมือช่าง',
    sheetName: 'Tool_Rentals',
    description: 'รายการเครื่องมือช่างให้เช่ารายวัน ค่ามัดจำ และสถานะว่าง/กำลังเช่า',
    headers: ['ID', 'ชื่อเครื่องมือ', 'หมวดหมู่', 'ค่าเช่าต่อวัน', 'ค่ามัดจำ', 'สถานะ', 'รูปภาพ', 'หมายเหตุ'],
  },
  {
    id: 'service-booking',
    label: 'ตารางนัดหมายหน้างาน / PM',
    sheetName: 'Site_Schedules',
    description: 'คิวงานตรวจหน้างาน บำรุงรักษาระบบอาคาร และติดตามผู้รับผิดชอบ',
    headers: ['ID', 'ชื่องาน', 'ชื่อลูกค้า', 'เบอร์โทร', 'วันที่นัดหมาย', 'ประเมินราคา', 'สถานะ', 'หมายเหตุ'],
  },
  {
    id: 'custom-catalog',
    label: 'หน้าร้านหมวดสินค้าใหม่',
    sheetName: 'New_Catalog',
    description: 'เปิดหน้าร้านสินค้าหมวดใหม่ทันที แสดงรูป ราคา และสถานะสต็อกอัตโนมัติ',
    headers: ['ID', 'ชื่อสินค้า', 'หมวดหมู่', 'ราคา', 'สต็อก', 'สถานะ', 'รูปภาพ', 'รายละเอียด'],
  },
  {
    id: 'knowledge-docs',
    label: 'คลังคู่มือ / ลิงก์เอกสาร',
    sheetName: 'Knowledge_Base',
    description: 'รวมเอกสาร คู่มือช่าง วิดีโอสอนใช้งาน และลิงก์ไฟล์อ้างอิง',
    headers: ['ID', 'หัวข้อ', 'หมวดหมู่', 'ลิงก์เอกสาร', 'สถานะ', 'รายละเอียด'],
  },
];

export const CORE_SHEET_ORDER = [
  'Products',
  'Orders',
  'Repair_Jobs',
  'Motorcycles',
  'Installment_Contracts',
  'Subscriptions',
  'Consignments',
  'Apps_Registry',
] as const;

export const CORE_SHEET_LABELS: Record<string, { th: string; en: string; desc: string }> = {
  Products: {
    th: 'คลังอะไหล่ & เครื่องมือ',
    en: 'Products',
    desc: 'สินค้าอะไหล่ เครื่องมือช่าง และอุปกรณ์อิเล็กทรอนิกส์พร้อมส่ง',
  },
  Orders: {
    th: 'ออเดอร์ & คำขอจองรถ',
    en: 'Orders',
    desc: 'รายการจองรถ สั่งซื้อสินค้า เลขพัสดุ และสถานะตรวจสอบสลิป',
  },
  Repair_Jobs: {
    th: 'งานส่งซ่อมอิเล็กทรอนิกส์',
    en: 'Repair Jobs',
    desc: 'ใบรับซ่อมพัสดุ อาการเสีย ราคาประเมิน และเลขพัสดุส่งกลับ',
  },
  Motorcycles: {
    th: 'โชว์รูมรถมือ 2',
    en: 'Motorcycles',
    desc: 'สต็อกรถมอเตอร์ไซค์ ราคาสด เงินดาวน์ และสถานะพร้อมขาย/ติดจอง',
  },
  Installment_Contracts: {
    th: 'สัญญาผ่อนชำระ',
    en: 'Installments',
    desc: 'ตารางสัญญาเช่าซื้อ ยอดผ่อนรายเดือน และวันครบกำหนดงวดถัดไป',
  },
  Subscriptions: {
    th: 'สมาชิกเช่าโค้ด & ระบบ',
    en: 'Subscriptions',
    desc: 'รายการเช่าระบบรายเดือน/รายปี วันหมดอายุ และสถานะการอนุมัติสลิป',
  },
  Consignments: {
    th: 'รับฝากขาย & ค่าคอมฯ',
    en: 'Consignments',
    desc: 'รายการฝากขายรถและอะไหล่ ค่าคอมมิชชัน ยอดโอนคืนเจ้าของ และสถานะการขาย',
  },
  Apps_Registry: {
    th: 'ศูนย์รวมแอป (Apps Registry)',
    en: 'Apps Registry',
    desc: 'ทะเบียนเว็บแอปทุกประเภท ลิงก์ทดลองใช้งาน ราคาซื้อขาด/เช่ารายเดือน และสิทธิ์การแสดงผล',
  },
};

export function validateWebMainGasUrl(rawUrl: string): {
  ok: boolean;
  value?: string;
  error?: string;
} {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'กรุณากรอก URL ของ Google Apps Script Web App' };
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isGoogleScript =
      parsed.protocol === 'https:' &&
      (host === 'script.google.com' || host === 'script.googleusercontent.com');
    if (!isGoogleScript) {
      return {
        ok: false,
        error: 'URL ต้องขึ้นต้นด้วย https://script.google.com/macros/s/.../exec',
      };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return { ok: false, error: 'รูปแบบ URL ไม่ถูกต้อง' };
  }
}

export function isSensitiveColumnName(header: string): boolean {
  const normalized = String(header || '').trim().toLowerCase();
  return (
    normalized.includes('cost_price') ||
    normalized.includes('secret') ||
    normalized.includes('password') ||
    normalized.includes('private') ||
    normalized.includes('token') ||
    normalized.includes('commission') ||
    normalized.includes('net_payout') ||
    normalized.includes('owner_note') ||
    normalized.includes('seller_phone') ||
    normalized.includes('seller_line')
  );
}

export function isPrivateSheetName(name: string): boolean {
  const trimmed = String(name || '').trim();
  if (
    trimmed === 'Installment_Contracts' ||
    trimmed === 'Orders' ||
    trimmed === 'Repair_Jobs' ||
    trimmed === 'Subscriptions' ||
    trimmed === 'Consignments'
  ) {
    return true;
  }
  return trimmed.startsWith('_') || trimmed.toLowerCase().startsWith('private');
}

export function isCoreSheetName(name: string): boolean {
  return (CORE_SHEET_ORDER as readonly string[]).includes(String(name || '').trim());
}

export interface RawRemoteSheetPayload {
  index?: number;
  name?: string;
  sheetName?: string;
  isCore?: boolean;
  isPrivate?: boolean;
  locked?: boolean;
  headers?: string[];
  rowCount?: number;
  rows?: DynamicSheetRecord[];
}

/**
 * Normalizes remote sheets from Code.gs (action=getAll / getSheets / discoverSheets)
 * preserving the exact `index` ordering (or exact array order if index is omitted).
 */
export function normalizeRemoteSheets(rawSheets: RawRemoteSheetPayload[]): DynamicSheetTab[] {
  const indexed = rawSheets.map((s, arrPos) => {
    const name = String(s.name || s.sheetName || 'Untitled').trim() || 'Untitled';
    const numericIndex =
      typeof s.index === 'number' && Number.isFinite(s.index) ? s.index : arrPos + 1;
    const rows = Array.isArray(s.rows) ? s.rows : [];
    const headers =
      Array.isArray(s.headers) && s.headers.length > 0
        ? s.headers
        : rows[0]
          ? Object.keys(rows[0])
          : [];
    return {
      sortKey: numericIndex,
      arrPos,
      tab: {
        index: numericIndex,
        name,
        isCore: typeof s.isCore === 'boolean' ? s.isCore : isCoreSheetName(name),
        isPrivate: typeof s.isPrivate === 'boolean' ? s.isPrivate : isPrivateSheetName(name),
        locked: Boolean(s.locked),
        headers,
        rowCount: typeof s.rowCount === 'number' ? s.rowCount : rows.length,
        rows,
        source: 'remote' as const,
      },
    };
  });

  indexed.sort((a, b) => a.sortKey - b.sortKey || a.arrPos - b.arrPos);
  return indexed.map((entry) => entry.tab);
}

/**
 * Merges remote sheets with local core fallbacks and local custom sheets while
 * strictly preserving the exact order returned by Code.gs (`sheets` array / `index`).
 */
export function mergeDiscoveredSheetsInOrder(
  remoteSheets: DynamicSheetTab[] | null,
  localCoreSheets: DynamicSheetTab[],
  customLocalSheets: DynamicSheetTab[]
): DynamicSheetTab[] {
  const localCoreMap = new Map<string, DynamicSheetTab>();
  localCoreSheets.forEach((s) => localCoreMap.set(s.name, s));

  if (remoteSheets && remoteSheets.length > 0) {
    const ordered: DynamicSheetTab[] = [];
    const seen = new Set<string>();

    remoteSheets.forEach((rs) => {
      if (seen.has(rs.name)) return;
      seen.add(rs.name);
      const localMatch = localCoreMap.get(rs.name);
      if (!localMatch || !rs.isCore || rs.rows.length > 0 || rs.locked) {
        ordered.push(rs);
      } else {
        ordered.push({
          ...rs,
          rows: localMatch.rows,
          rowCount: localMatch.rowCount,
        });
      }
    });

    // Append any local core sheets missing from older Code.gs deployments
    localCoreSheets.forEach((lc) => {
      if (!seen.has(lc.name)) {
        seen.add(lc.name);
        ordered.push(lc);
      }
    });

    // Append user-created local-only custom sheets at the end
    customLocalSheets.forEach((ls) => {
      if (!seen.has(ls.name)) {
        seen.add(ls.name);
        ordered.push(ls);
      }
    });

    return ordered;
  }

  // Offline / before first sync: canonical CORE_SHEET_ORDER + custom local sheets
  const ordered: DynamicSheetTab[] = [];
  const seen = new Set<string>();
  CORE_SHEET_ORDER.forEach((coreName, idx) => {
    const match = localCoreMap.get(coreName);
    if (match) {
      seen.add(coreName);
      ordered.push({ ...match, index: idx + 1 });
    }
  });
  localCoreSheets.forEach((lc) => {
    if (!seen.has(lc.name)) {
      seen.add(lc.name);
      ordered.push(lc);
    }
  });
  customLocalSheets.forEach((ls) => {
    if (!seen.has(ls.name)) {
      seen.add(ls.name);
      ordered.push(ls);
    }
  });
  return ordered;
}

export function inferFieldKind(header: string, colIndex = 0): DynamicFieldKind {
  const h = String(header || '').trim().toLowerCase();
  if (colIndex === 0 || h === 'id' || h.endsWith('_id')) return 'id';
  if (
    h.includes('image') ||
    h.includes('photo') ||
    h.includes('thumb') ||
    h.includes('รูป') ||
    h.includes('ภาพ')
  ) {
    return 'image';
  }
  if (
    h.includes('price') ||
    h.includes('amount') ||
    h.includes('payment') ||
    h.includes('fee') ||
    h.includes('total') ||
    h.includes('cost') ||
    h.includes('ราคา') ||
    h.includes('ยอด') ||
    h.includes('ค่าเช่า') ||
    h.includes('มัดจำ')
  ) {
    return 'price';
  }
  if (h.includes('status') || h.includes('สถานะ')) return 'status';
  if (h.includes('phone') || h.includes('tel') || h.includes('เบอร์') || h.includes('โทร')) {
    return 'phone';
  }
  if (
    h.includes('date') ||
    h.includes('updated_at') ||
    h.includes('created_at') ||
    h.includes('วันที่') ||
    h.includes('นัดหมาย')
  ) {
    return 'date';
  }
  if (h.includes('url') || h.includes('link') || h.includes('ลิงก์')) return 'url';
  if (
    h.includes('note') ||
    h.includes('detail') ||
    h.includes('desc') ||
    h.includes('issue') ||
    h.includes('json') ||
    h.includes('หมายเหตุ') ||
    h.includes('รายละเอียด') ||
    h.includes('อาการ')
  ) {
    return 'textarea';
  }
  if (
    h.includes('qty') ||
    h.includes('year') ||
    h.includes('km') ||
    h.includes('month') ||
    h.includes('rate') ||
    h.includes('จำนวน') ||
    h.includes('สต็อก')
  ) {
    return 'number';
  }
  return 'text';
}

export function formatDynamicSheetTitle(sheetName: string): string {
  const core = CORE_SHEET_LABELS[sheetName];
  if (core) return core.th;
  return sheetName.replace(/_/g, ' ').trim();
}

export function getDefaultDynamicHubConfig(): StoredDynamicHubConfig {
  return {
    webAppUrl: DEFAULT_WEBMAIN_GAS_URL,
    spreadsheetName: 'web--main All-in-One Sheet',
    spreadsheetUrl: '',
    customLocalSheets: [],
  };
}

export function parseStoredDynamicHubConfig(raw: string | null): StoredDynamicHubConfig {
  const fallback = getDefaultDynamicHubConfig();
  if (!raw) return fallback;
  try {
    const parsed = safeJsonParse<Partial<StoredDynamicHubConfig>>(raw, {});
    const urlCheck = parsed.webAppUrl ? validateWebMainGasUrl(parsed.webAppUrl) : { ok: false };
    return {
      webAppUrl: urlCheck.ok && urlCheck.value ? urlCheck.value : fallback.webAppUrl,
      spreadsheetName:
        typeof parsed.spreadsheetName === 'string' && parsed.spreadsheetName.trim()
          ? parsed.spreadsheetName.trim()
          : fallback.spreadsheetName,
      spreadsheetUrl: typeof parsed.spreadsheetUrl === 'string' ? parsed.spreadsheetUrl.trim() : '',
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : undefined,
      customLocalSheets: Array.isArray(parsed.customLocalSheets)
        ? parsed.customLocalSheets.filter(
            (s): s is DynamicSheetTab =>
              Boolean(s && typeof s.name === 'string' && Array.isArray(s.headers))
          )
        : [],
    };
  } catch {
    return fallback;
  }
}

export function sanitizeDynamicSheetRows(
  rows: DynamicSheetRecord[],
  includeSensitive = false
): DynamicSheetRecord[] {
  return rows.map((row) => {
    const next: DynamicSheetRecord = {};
    Object.keys(row).forEach((key) => {
      if (includeSensitive || !isSensitiveColumnName(key)) {
        next[key] = row[key];
      }
    });
    return next;
  });
}

export function filterDynamicSheetRows(
  rows: DynamicSheetRecord[],
  query: string,
  statusFilter = 'ALL'
): DynamicSheetRecord[] {
  const q = query.trim().toLowerCase();
  const s = statusFilter.trim().toLowerCase();
  return rows.filter((row) => {
    if (s && s !== 'all') {
      const statusKey = Object.keys(row).find(
        (k) => k.toLowerCase() === 'status' || k.includes('สถานะ')
      );
      if (statusKey) {
        const val = String(row[statusKey] ?? '').trim().toLowerCase();
        if (val !== s) return false;
      }
    }
    if (!q) return true;
    return Object.values(row).some((val) =>
      String(val ?? '').toLowerCase().includes(q)
    );
  });
}

export function exportDynamicSheetToCsv(sheet: DynamicSheetTab): string {
  const headers = sheet.headers.length > 0 ? sheet.headers : ['ID'];
  const escapeCell = (raw: unknown): string => {
    let text = String(raw ?? '');
    // Neutralize CSV formula injection (=, +, -, @, tab, CR)
    if (/^[=+\-@\t\r]/.test(text)) {
      text = `'${text}`;
    }
    if (/[",\r\n]/.test(text)) {
      text = `"${text.replace(/"/g, '""')}"`;
    }
    return text;
  };
  const lines = [
    headers.map(escapeCell).join(','),
    ...sheet.rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

async function fetchSheetsByAction(
  baseUrl: string,
  action: 'getAll' | 'discoverSheets' | 'getSheets',
  ownerKey: string,
  signal: AbortSignal
): Promise<{
  authRequiredWarning?: boolean;
  unsupported?: boolean;
  ok?: boolean;
  spreadsheetName?: string;
  spreadsheetUrl?: string;
  ownerUnlocked?: boolean;
  sheets?: DynamicSheetTab[];
  error?: string;
}> {
  const url = new URL(baseUrl);
  url.searchParams.set('action', action);
  if (ownerKey.trim()) {
    url.searchParams.set('ownerKey', ownerKey.trim());
  }

  const res = await fetchWithTimeout(url.toString(), {
    method: 'GET',
    mode: 'cors',
    cache: 'no-store',
    signal,
    timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
  });

  const contentType = res.headers.get('content-type') || '';
  const rawText = await res.text();

  // Detect Google Accounts login redirect (when Apps Script deployment access is not "Anyone")
  if (
    rawText.includes('accounts.google.com') ||
    rawText.trim().startsWith('<!doctype html') ||
    rawText.trim().startsWith('<html') ||
    (!contentType.includes('json') && !rawText.trim().startsWith('{'))
  ) {
    return {
      ok: false,
      authRequiredWarning: true,
      error:
        'Google Apps Script ยังไม่ได้เปิดสิทธิ์การเข้าถึงเป็น "ทุกคน (Anyone)" — กรุณาไปที่ Apps Script → Deploy → Manage deployments → ตั้งค่า Who has access เป็น Anyone แล้วกดซิงค์อีกครั้ง',
    };
  }

  const json = safeJsonParse<{
    ok?: boolean;
    success?: boolean;
    error?: string;
    spreadsheetName?: string;
    spreadsheetUrl?: string;
    ownerUnlocked?: boolean;
    sheets?: RawRemoteSheetPayload[];
  }>(rawText, {});

  if ((json.success || json.ok) && Array.isArray(json.sheets)) {
    return {
      ok: true,
      spreadsheetName: json.spreadsheetName || 'Google Sheets (web--main)',
      spreadsheetUrl: json.spreadsheetUrl || '',
      ownerUnlocked: Boolean(json.ownerUnlocked),
      sheets: normalizeRemoteSheets(json.sheets),
    };
  }

  if (json.error && json.error.toLowerCase().includes('unsupported')) {
    return { ok: false, unsupported: true, error: json.error };
  }

  return { ok: false, error: json.error || 'ไม่สามารถอ่านข้อมูลจาก Google Sheets ได้' };
}

export async function discoverAllSheetsRemote(
  webAppUrl: string,
  ownerKey = ''
): Promise<DynamicSheetDiscoveryResult> {
  const valid = validateWebMainGasUrl(webAppUrl);
  if (!valid.ok || !valid.value) {
    return { ok: false, error: valid.error || 'URL ไม่ถูกต้อง' };
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 12000);

  try {
    // 1) Try canonical action=getAll first (returns sheets sorted by Code.gs `index`),
    //    falling back cleanly to discoverSheets / getSheets for older deployments
    const candidateActions: Array<'getAll' | 'discoverSheets' | 'getSheets'> = [
      'getAll',
      'discoverSheets',
      'getSheets',
    ];
    let lastError = 'ไม่สามารถอ่านข้อมูลจาก Google Sheets ได้';
    let sawUnsupported = false;

    for (const action of candidateActions) {
      const attempt = await fetchSheetsByAction(valid.value, action, ownerKey, controller.signal);
      if (attempt.authRequiredWarning) {
        return {
          ok: false,
          authRequiredWarning: true,
          error: attempt.error,
        };
      }
      if (attempt.ok && attempt.sheets) {
        return {
          ok: true,
          spreadsheetName: attempt.spreadsheetName,
          spreadsheetUrl: attempt.spreadsheetUrl,
          ownerUnlocked: attempt.ownerUnlocked,
          sheets: attempt.sheets,
        };
      }
      if (attempt.unsupported) {
        sawUnsupported = true;
        lastError = attempt.error || lastError;
        continue;
      }
      return { ok: false, error: attempt.error || lastError };
    }

    // Legacy Code.gs fallback: if script returns Unsupported action for all dynamic endpoints, try getPublicCatalog
    if (sawUnsupported) {
      const fallbackUrl = new URL(valid.value);
      fallbackUrl.searchParams.set('action', 'getPublicCatalog');
      const fbRes = await safeFetchJson<{
        success?: boolean;
        motorcycles?: DynamicSheetRecord[];
        products?: DynamicSheetRecord[];
      }>(fallbackUrl.toString(), {
        method: 'GET',
        mode: 'cors',
        cache: 'no-store',
        signal: controller.signal,
        timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
        allowTextJson: true,
      });
      const fbJson = fbRes.data || {};
      if (fbRes.ok && fbJson.success) {
        const prodRows = Array.isArray(fbJson.products) ? fbJson.products : [];
        const motoRows = Array.isArray(fbJson.motorcycles) ? fbJson.motorcycles : [];
        const sheets: DynamicSheetTab[] = [
          {
            index: 1,
            name: 'Products',
            isCore: true,
            isPrivate: false,
            locked: false,
            headers: prodRows[0]
              ? Object.keys(prodRows[0])
              : ['ID', 'Name', 'Category', 'Price', 'Status'],
            rowCount: prodRows.length,
            rows: prodRows,
            source: 'remote',
          },
          {
            index: 4,
            name: 'Motorcycles',
            isCore: true,
            isPrivate: false,
            locked: false,
            headers: motoRows[0]
              ? Object.keys(motoRows[0])
              : ['ID', 'Brand_Model', 'Year', 'Cash_Price', 'Status'],
            rowCount: motoRows.length,
            rows: motoRows,
            source: 'remote',
          },
        ];
        return {
          ok: true,
          fallbackFromLegacyCatalog: true,
          spreadsheetName: 'web--main (เวอร์ชัน Code.gs เดิม)',
          sheets,
        };
      }
    }

    return { ok: false, error: lastError };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      authRequiredWarning: !isAbort,
      error: isAbort
        ? 'เชื่อมต่อ Google Sheets เกินเวลาที่กำหนด (12 วินาที) กรุณาลองใหม่อีกครั้ง'
        : 'ไม่สามารถเชื่อมต่อ Apps Script ได้ (โปรดตรวจสอบว่าเปิดสิทธิ์ Deploy → Who has access: Anyone และวาง Code.gs รุ่นล่าสุดแล้ว)',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function postDynamicSheetAction(
  webAppUrl: string,
  payload: {
    action: 'createDynamicSheet' | 'upsertDynamicRow' | 'deleteDynamicRow';
    ownerKey: string;
    data: Record<string, unknown>;
  }
): Promise<{ ok: boolean; id?: string; error?: string }> {
  const valid = validateWebMainGasUrl(webAppUrl);
  if (!valid.ok || !valid.value) {
    return { ok: false, error: valid.error || 'URL ไม่ถูกต้อง' };
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), DEFAULT_HTTP_TIMEOUT_MS);

  try {
    const res = await fetchWithTimeout(valid.value, {
      method: 'POST',
      mode: 'cors',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: controller.signal,
      timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
    });
    const text = await res.text();
    if (text.trim().startsWith('<')) {
      return {
        ok: false,
        error: 'Apps Script ต้องการสิทธิ์ "ทุกคน (Anyone)" จึงจะบันทึกลงชีตได้',
      };
    }
    const json = safeJsonParse<{ success?: boolean; id?: string; error?: string } | null>(text, null);
    if (!json || !json.success) {
      return { ok: false, error: json?.error || 'บันทึกข้อมูลลง Google Sheets ไม่สำเร็จ' };
    }
    return { ok: true, id: json.id };
  } catch {
    return {
      ok: false,
      error: 'เชื่อมต่อ Apps Script ไม่สำเร็จ (ระบบบันทึกสำรองในเครื่องให้แล้ว)',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

import { DEFAULT_STAFF_PROD_GAS_URL, normalizePhoneDigitsHub } from './commerceHubLogic';
import { safeFetchJson } from './safeHttp';

export type CanonicalRepairStatus = 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'CLOSED';

export const CANONICAL_REPAIR_STATUS_LABELS: Record<CanonicalRepairStatus, string> = {
  OPEN: 'รอรับงาน',
  IN_PROGRESS: 'กำลังตรวจเช็ก/ซ่อม',
  COMPLETED: 'ซ่อมเสร็จแล้ว',
  CLOSED: 'ปิดงาน/ส่งมอบแล้ว',
};

export const SHOWCASE_CACHE_STORAGE_KEY = 'web_repair_showcase_cache_v1';
export const HIDDEN_SHOWCASE_IDS_STORAGE_KEY = 'hiddenShowcaseIds';
export const SHOWCASE_SWR_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const STAFF_GAS_FETCH_TIMEOUT_MS = 15_000;

export function toCanonicalRepairStatus(
  rawStatus?: string | null,
  explicitCanonical?: string | null
): CanonicalRepairStatus {
  const candidates = [explicitCanonical, rawStatus];
  for (const candidate of candidates) {
    const val = String(candidate ?? '').trim();
    if (!val) continue;
    const upper = val.toUpperCase();
    if (
      upper === 'CLOSED' ||
      upper === 'SHIPPED_BACK' ||
      val === 'ปิดงาน' ||
      val === 'ปิดงาน/ส่งมอบแล้ว'
    ) {
      return 'CLOSED';
    }
    if (
      upper === 'COMPLETED' ||
      upper === 'REPAIRED_UNPAID' ||
      val === 'ดำเนินการเสร็จสิ้น' ||
      val === 'ซ่อมเสร็จสิ้น' ||
      val === 'ซ่อมเสร็จแล้ว' ||
      val === 'เสร็จสิ้น'
    ) {
      return 'COMPLETED';
    }
    if (
      upper === 'IN_PROGRESS' ||
      upper === 'RECEIVED_REPAIRING' ||
      val === 'กำลังดำเนินการ' ||
      val === 'กำลังตรวจเช็ก/ซ่อม'
    ) {
      return 'IN_PROGRESS';
    }
    if (
      upper === 'OPEN' ||
      upper === 'WAITING_PARCEL' ||
      upper === 'PENDING_QUOTE' ||
      upper === 'QUOTED_WAIT_SHIP' ||
      val === 'รอดำเนินการ' ||
      val === 'รอรับงาน'
    ) {
      return 'OPEN';
    }
  }
  return 'OPEN';
}

export function getCustomerParityStatusLabel(
  rawStatus?: string | null,
  explicitCanonical?: string | null
): string {
  const canonical = toCanonicalRepairStatus(rawStatus, explicitCanonical);
  return CANONICAL_REPAIR_STATUS_LABELS[canonical];
}

export interface RawStaffRepairRecord {
  id?: string;
  workOrderCode?: string;
  ticketId?: string;
  jobNo?: string;
  status?: string;
  canonicalStatus?: string;
  publishToWeb?: unknown;
  publicSummary?: string;
  publicImages?: string[];
  afterPhotoUrls?: string[];
  imageUrls?: string[];
  category?: string;
  issueGroup?: string;
  title?: string;
  description?: string;
  deviceName?: string;
  note?: string;
  technician?: string;
  completedAt?: string;
  updatedAt?: string;
  timestamp?: string;
  // Sensitive fields that MUST be stripped before public showcase rendering
  customerName?: string;
  name?: string;
  customerPhone?: string;
  phone?: string;
  customerAddress?: string;
  address?: string;
  cost?: number;
  repairCost?: number;
  repairFeeThb?: number;
}

export interface PublicRepairShowcaseItem {
  id: string;
  workOrderCode: string;
  status: 'COMPLETED' | 'CLOSED';
  statusLabel: string;
  category: string;
  title: string;
  publicSummary: string;
  publicImages: string[];
  completedAt: string;
  publishToWeb: true;
}

export interface CustomerStaffStatusRecord {
  workOrderCode: string;
  status: CanonicalRepairStatus;
  statusLabel: string;
  title: string;
  category: string;
  technician: string;
  summary: string;
  completedAt: string;
  updatedAt: string;
  afterImages: string[];
  customerPhoneDigits: string;
}

// PDPA / PII Scrubbing patterns
const THAI_PHONE_RE = /(?:\+66[\s-]?|0)\d{1,2}[\s-]?\d{3}[\s-]?\d{4}\b/g;
const COMPACT_PHONE_RE = /\b0\d{2}-?\d{3}-?\d{4}\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const LINE_ID_RE = /(?:line\s*(?:id)?\s*[:=@]?\s*@?[a-z0-9._-]{3,}|(?:^|\s)@[a-z0-9._-]{3,})/gi;
const CUSTOMER_LABEL_RE = /(?:คุณ|ชื่อลูกค้า|ลูกค้า|ผู้แจ้ง|โทร(?:ศัพท์)?|ที่อยู่)\s*[:：]?\s*[^\n,|]+/gi;

/**
 * Defense-in-depth PDPA / PII sanitizer for public showcase copy.
 * Removes phone numbers (080-123-4567 / 0801234567 / +66...), emails, LINE IDs,
 * and explicit customer/address labels.
 */
export function sanitizePublicRepairText(raw: string): string {
  const input = String(raw || '');
  if (!input.trim()) return '';
  return input
    .replace(COMPACT_PHONE_RE, '[ซ่อนข้อมูลติดต่อ]')
    .replace(THAI_PHONE_RE, '[ซ่อนข้อมูลติดต่อ]')
    .replace(EMAIL_RE, '[ซ่อนอีเมล]')
    .replace(LINE_ID_RE, ' [ซ่อน LINE]')
    .replace(CUSTOMER_LABEL_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isSafeDisplayImageUrl(url: string): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/')
  );
}

/**
 * Strict Fail-Closed Filter + PDPA Sanitizer:
 * - Renders ONLY items where (status === 'COMPLETED' || status === 'CLOSED') && publishToWeb === true
 * - If publishToWeb is false, undefined, null, or anything other than boolean true -> MUST be rejected.
 * - Strips customerName, phone, address, and cost fields completely.
 */
export function filterPublishableShowcaseItems(
  records: RawStaffRepairRecord[],
  hiddenIds: Iterable<string> = []
): PublicRepairShowcaseItem[] {
  const hiddenSet = new Set(
    Array.from(hiddenIds)
      .map((id) => String(id || '').trim().toUpperCase())
      .filter(Boolean)
  );

  const results: PublicRepairShowcaseItem[] = [];
  const seen = new Set<string>();

  for (const rec of records) {
    if (!rec || typeof rec !== 'object') continue;
    // STRICT FAIL-CLOSED: publishToWeb MUST be strictly boolean true
    if (rec.publishToWeb !== true) continue;

    const canonical = toCanonicalRepairStatus(rec.status, rec.canonicalStatus);
    if (canonical !== 'COMPLETED' && canonical !== 'CLOSED') continue;

    const workOrderCode = String(
      rec.workOrderCode || rec.ticketId || rec.jobNo || rec.id || ''
    )
      .trim()
      .toUpperCase();
    if (!workOrderCode) continue;
    if (hiddenSet.has(workOrderCode) || seen.has(workOrderCode)) continue;
    seen.add(workOrderCode);

    const rawImages = [
      ...(Array.isArray(rec.publicImages) ? rec.publicImages : []),
      ...(Array.isArray(rec.afterPhotoUrls) ? rec.afterPhotoUrls : []),
      ...(Array.isArray(rec.imageUrls) ? rec.imageUrls : []),
    ];
    const publicImages = Array.from(
      new Set(rawImages.map((u) => String(u || '').trim()).filter(isSafeDisplayImageUrl))
    ).slice(0, 6);

    const rawTitle = rec.title || rec.deviceName || rec.description || 'งานซ่อมบำรุงอุปกรณ์';
    const rawSummary = rec.publicSummary || rec.note || rec.description || 'ซ่อมเสร็จและทดสอบผ่านมาตรฐาน';

    results.push({
      id: workOrderCode,
      workOrderCode,
      status: canonical,
      statusLabel: CANONICAL_REPAIR_STATUS_LABELS[canonical],
      category: sanitizePublicRepairText(
        String(rec.category || rec.issueGroup || 'ซ่อมบอร์ดอิเล็กทรอนิกส์ / เครื่องใช้ไฟฟ้า')
      ),
      title: sanitizePublicRepairText(String(rawTitle)).replace(/^\[REP-[A-Z0-9-]+\]\s*/i, ''),
      publicSummary: sanitizePublicRepairText(String(rawSummary)),
      publicImages,
      completedAt: String(rec.completedAt || rec.updatedAt || rec.timestamp || '').trim(),
      publishToWeb: true,
    });
  }

  return results;
}

function extractRawRecordsFromGasPayload(payload: unknown): RawStaffRepairRecord[] {
  if (!payload || typeof payload !== 'object') return [];
  const data = payload as Record<string, unknown>;
  const records: RawStaffRepairRecord[] = [];

  const structured = Array.isArray(data.repairs)
    ? data.repairs
    : Array.isArray(data.tickets)
      ? data.tickets
      : Array.isArray(data.items)
        ? data.items
        : Array.isArray(data.data)
          ? data.data
          : null;

  if (structured) {
    for (const item of structured) {
      if (item && typeof item === 'object') {
        records.push(item as RawStaffRepairRecord);
      }
    }
  }

  // Also parse Google Sheets 2D rows if present in tabs['การตอบแบบฟอร์ม 1']
  const tabs = data.tabs as Record<string, unknown> | undefined;
  if (tabs && typeof tabs === 'object') {
    const sheetRows = tabs['การตอบแบบฟอร์ม 1'];
    if (Array.isArray(sheetRows) && sheetRows.length > 1) {
      for (let i = 1; i < sheetRows.length; i++) {
        const row = sheetRows[i];
        if (!Array.isArray(row)) continue;
        const timestamp = String(row[0] ?? '').trim();
        const desc = String(row[1] ?? '').trim();
        const imageCell = String(row[2] ?? '').trim();
        const reporter = String(row[3] ?? '').trim();
        const issueGroup = String(row[5] ?? '').trim();
        const status = String(row[6] ?? '').trim();
        const technician = String(row[7] ?? '').trim();
        const note = String(row[8] ?? '').trim();
        const completedAt = String(row[9] ?? '').trim();
        const idMatch =
          desc.match(/\[(REP-[A-Z0-9-]+)\]/i) ||
          note.match(/(?:รหัส(?:ใบงาน)?\s*:\s*|\[)(REP-[A-Z0-9-]+)/i) ||
          desc.match(/\b(REP-[A-Z0-9-]+)\b/i);
        const workOrderCode = idMatch?.[1]?.toUpperCase() || '';
        if (!workOrderCode) continue;

        const phoneMatch =
          reporter.match(/\((?:โทร:\s*)?([0-9+\-\s]{8,20})\)/i) ||
          note.match(/โทร(?:ลูกค้า)?:\s*([0-9+\-\s]{8,20})/i);

        // Fail-closed: sheet rows do NOT opt-in unless explicit publishToWeb === true
        // Only structured column 11/metadata explicitly marked publishToWeb:true can opt in
        const publishCol = row[11];
        const publishToWeb = publishCol === true;
        const publicSummaryCol = typeof row[12] === 'string' ? row[12].trim() : '';

        records.push({
          workOrderCode,
          timestamp,
          description: desc,
          imageUrls: imageCell
            ? imageCell
                .split(/\r?\n/)
                .map((s) => s.trim())
                .filter(Boolean)
            : [],
          customerPhone: phoneMatch?.[1]?.trim() || '',
          issueGroup,
          status,
          technician,
          note,
          completedAt,
          publishToWeb,
          publicSummary: publishToWeb ? publicSummaryCol : undefined,
        });
      }
    }
  }

  return records;
}

export function readHiddenShowcaseIds(
  storage?: Pick<Storage, 'getItem'> | null
): string[] {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return [];
  try {
    const raw = target.getItem(HIDDEN_SHOWCASE_IDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.map((id) => String(id || '').trim().toUpperCase()).filter(Boolean);
  } catch {
    return [];
  }
}

export function addHiddenShowcaseId(
  id: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): string[] {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  const existing = readHiddenShowcaseIds(target);
  const next = Array.from(new Set([...existing, String(id || '').trim().toUpperCase()])).filter(
    Boolean
  );
  if (target) {
    try {
      target.setItem(HIDDEN_SHOWCASE_IDS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

interface ShowcaseCacheEnvelope {
  fetchedAt: number;
  items: PublicRepairShowcaseItem[];
}

export function readShowcaseCache(
  storage?: Pick<Storage, 'getItem'> | null
): ShowcaseCacheEnvelope | null {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return null;
  try {
    const raw = target.getItem(SHOWCASE_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ShowcaseCacheEnvelope>;
    if (typeof parsed.fetchedAt !== 'number' || !Array.isArray(parsed.items)) return null;
    // Re-run fail-closed filter on cached items as defense-in-depth
    const safeItems = filterPublishableShowcaseItems(parsed.items);
    return { fetchedAt: parsed.fetchedAt, items: safeItems };
  } catch {
    return null;
  }
}

export function writeShowcaseCache(
  items: PublicRepairShowcaseItem[],
  nowMs: number = Date.now(),
  storage?: Pick<Storage, 'setItem'> | null
): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!target) return;
  try {
    const envelope: ShowcaseCacheEnvelope = {
      fetchedAt: nowMs,
      items,
    };
    target.setItem(SHOWCASE_CACHE_STORAGE_KEY, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchPublishedShowcaseFromGas(
  gasUrl: string = DEFAULT_STAFF_PROD_GAS_URL
): Promise<{ ok: boolean; items: PublicRepairShowcaseItem[]; error?: string }> {
  const hiddenIds = readHiddenShowcaseIds();
  const url = new URL(gasUrl);
  if (!url.searchParams.has('action')) {
    url.searchParams.set('action', 'pull');
  }
  const res = await safeFetchJson<Record<string, unknown>>(url.toString(), {
    method: 'GET',
    timeoutMs: STAFF_GAS_FETCH_TIMEOUT_MS,
    allowTextJson: true,
  });
  if (!res.ok || !res.data) {
    return { ok: false, items: [], error: res.error || `HTTP_${res.status}` };
  }
  const rawRecords = extractRawRecordsFromGasPayload(res.data);
  const filtered = filterPublishableShowcaseItems(rawRecords, hiddenIds);
  writeShowcaseCache(filtered);
  return { ok: true, items: filtered };
}

/**
 * Stale-While-Revalidate loader (10-minute TTL):
 * - Fresh cache (< 10 min) and !forceRefresh -> returns cached immediately, no network call.
 * - Stale cache (>= 10 min) -> returns stale immediately, triggers background refresh via onRevalidated.
 * - Empty cache or forceRefresh -> awaits live GAS fetch.
 */
export async function loadRepairShowcaseWithSwr(options?: {
  forceRefresh?: boolean;
  gasUrl?: string;
  onRevalidated?: (items: PublicRepairShowcaseItem[]) => void;
}): Promise<{ items: PublicRepairShowcaseItem[]; fromCache: boolean; fetchedAt: number | null }> {
  const forceRefresh = options?.forceRefresh === true;
  const gasUrl = options?.gasUrl || DEFAULT_STAFF_PROD_GAS_URL;
  const hiddenSet = new Set(readHiddenShowcaseIds());
  const cached = readShowcaseCache();
  const now = Date.now();

  if (cached && !forceRefresh) {
    const visibleCached = cached.items.filter((item) => !hiddenSet.has(item.id.toUpperCase()));
    const isFresh = now - cached.fetchedAt < SHOWCASE_SWR_TTL_MS;
    if (isFresh) {
      return { items: visibleCached, fromCache: true, fetchedAt: cached.fetchedAt };
    }
    // Stale: return cached immediately and revalidate in background
    void fetchPublishedShowcaseFromGas(gasUrl).then((fresh) => {
      if (fresh.ok && options?.onRevalidated) {
        options.onRevalidated(fresh.items);
      }
    });
    return { items: visibleCached, fromCache: true, fetchedAt: cached.fetchedAt };
  }

  const live = await fetchPublishedShowcaseFromGas(gasUrl);
  if (live.ok) {
    return { items: live.items, fromCache: false, fetchedAt: Date.now() };
  }
  const fallback = cached
    ? cached.items.filter((item) => !hiddenSet.has(item.id.toUpperCase()))
    : [];
  return { items: fallback, fromCache: Boolean(cached), fetchedAt: cached?.fetchedAt ?? null };
}

/**
 * Two-Way Customer Status Parity lookup from DEFAULT_STAFF_PROD_GAS_URL
 * Supports searching by either customer phone number OR REP-XXXX work order code.
 */
export async function fetchCustomerRepairStatusFromStaffGas(
  query: string,
  gasUrl: string = DEFAULT_STAFF_PROD_GAS_URL
): Promise<{ ok: boolean; records: CustomerStaffStatusRecord[]; error?: string }> {
  const trimmed = String(query || '').trim();
  const upperQuery = trimmed.toUpperCase();
  const queryDigits = normalizePhoneDigitsHub(trimmed);
  const isCodeQuery = /^REP-[A-Z0-9-]+$/i.test(upperQuery);

  if (!isCodeQuery && queryDigits.length < 9) {
    return { ok: false, records: [], error: 'กรุณาระบุเบอร์โทร 9–10 หลัก หรือรหัสใบงาน REP-XXXX' };
  }

  const url = new URL(gasUrl);
  if (!url.searchParams.has('action')) {
    url.searchParams.set('action', 'pull');
  }
  const res = await safeFetchJson<Record<string, unknown>>(url.toString(), {
    method: 'GET',
    timeoutMs: STAFF_GAS_FETCH_TIMEOUT_MS,
    allowTextJson: true,
  });
  if (!res.ok || !res.data) {
    return { ok: false, records: [], error: res.error || `HTTP_${res.status}` };
  }

  const rawRecords = extractRawRecordsFromGasPayload(res.data);
  const byCode = new Map<string, CustomerStaffStatusRecord>();

  for (const rec of rawRecords) {
    const code = String(rec.workOrderCode || rec.ticketId || rec.jobNo || rec.id || '')
      .trim()
      .toUpperCase();
    if (!code) continue;
    const phoneDigits = normalizePhoneDigitsHub(String(rec.customerPhone || rec.phone || ''));

    const matched = isCodeQuery
      ? code === upperQuery
      : phoneDigits.length >= 9 && phoneDigits === queryDigits;
    if (!matched) continue;

    const canonical = toCanonicalRepairStatus(rec.status, rec.canonicalStatus);
    const images = [
      ...(Array.isArray(rec.afterPhotoUrls) ? rec.afterPhotoUrls : []),
      ...(Array.isArray(rec.publicImages) ? rec.publicImages : []),
    ]
      .map((u) => String(u || '').trim())
      .filter(isSafeDisplayImageUrl);

    byCode.set(code, {
      workOrderCode: code,
      status: canonical,
      statusLabel: CANONICAL_REPAIR_STATUS_LABELS[canonical],
      title: String(rec.title || rec.deviceName || rec.description || code).replace(
        /^\[REP-[A-Z0-9-]+\]\s*/i,
        ''
      ),
      category: String(rec.category || rec.issueGroup || 'ซ่อมบอร์ดอิเล็กทรอนิกส์ / เครื่องใช้ไฟฟ้า'),
      technician: String(rec.technician || '').trim(),
      summary: sanitizePublicRepairText(String(rec.publicSummary || rec.note || '')),
      completedAt: String(rec.completedAt || '').trim(),
      updatedAt: String(rec.updatedAt || rec.timestamp || '').trim(),
      afterImages: Array.from(new Set(images)).slice(0, 6),
      customerPhoneDigits: phoneDigits,
    });
  }

  return { ok: true, records: Array.from(byCode.values()) };
}

import type { AppView, RepairStatus, RepairTicket } from '../types/index.ts';
import { DEFAULT_GAS_URL, getEffectiveGasUrl } from './gasModeClient.ts';
import {
  formatThaiDateTime,
  isWebStorefrontRepairTicket,
  normalizeStatusLabel,
  parseImageCellUrls,
  parseRepairsFromSheetRows,
} from './repairLogic.ts';

export const DEFAULT_STAFF_PROD_GAS_URL = DEFAULT_GAS_URL;
export const STAFF_WEB_SYNC_TIMEOUT_MS = 15_000;
export const STAFF_WEB_POLL_INTERVAL_MS = 30_000;
export const SEEN_WEB_TICKET_IDS_STORAGE_KEY = 'seenWebTicketIds';

export type CanonicalRepairStatus = 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | 'CLOSED';

export const CANONICAL_REPAIR_STATUS_LABELS: Record<CanonicalRepairStatus, string> = {
  OPEN: 'รอรับงาน',
  IN_PROGRESS: 'กำลังตรวจเช็ก/ซ่อม',
  COMPLETED: 'ซ่อมเสร็จแล้ว',
  CLOSED: 'ปิดงาน/ส่งมอบแล้ว',
};

export function toCanonicalRepairStatus(
  rawStatus?: string | null,
  explicitCanonical?: string | null
): CanonicalRepairStatus {
  const candidates = [explicitCanonical, rawStatus];
  for (const candidate of candidates) {
    const val = String(candidate ?? '').trim();
    if (!val) continue;
    const upper = val.toUpperCase();
    if (upper === 'CLOSED' || val === 'ปิดงาน' || val === 'ปิดงาน/ส่งมอบแล้ว') {
      return 'CLOSED';
    }
    if (
      upper === 'COMPLETED' ||
      val === 'ดำเนินการเสร็จสิ้น' ||
      val === 'ซ่อมเสร็จสิ้น' ||
      val === 'ซ่อมเสร็จแล้ว' ||
      val === 'เสร็จสิ้น'
    ) {
      return 'COMPLETED';
    }
    if (
      upper === 'IN_PROGRESS' ||
      val === 'กำลังดำเนินการ' ||
      val === 'กำลังตรวจเช็ก/ซ่อม'
    ) {
      return 'IN_PROGRESS';
    }
    if (upper === 'OPEN' || val === 'รอดำเนินการ' || val === 'รอรับงาน') {
      return 'OPEN';
    }
  }
  return 'OPEN';
}

export function fromCanonicalRepairStatus(canonical?: string | null): RepairStatus {
  const normalized = toCanonicalRepairStatus(canonical);
  if (normalized === 'COMPLETED' || normalized === 'CLOSED') {
    return 'ดำเนินการเสร็จสิ้น';
  }
  if (normalized === 'IN_PROGRESS') {
    return 'กำลังดำเนินการ';
  }
  return 'รอดำเนินการ';
}

export function getCanonicalStatusThaiLabel(status?: string | null): string {
  const canonical = toCanonicalRepairStatus(status);
  return CANONICAL_REPAIR_STATUS_LABELS[canonical];
}

export interface StaffDeepLinkTarget {
  view: AppView | null;
  ticketId: string | null;
}

const VALID_DEEP_LINK_VIEWS = new Set<string>([
  'home',
  'form',
  'customer',
  'staff',
  'employees',
  'portal',
  'strack',
  'quotations',
  'summary',
  'settings',
  'users',
]);

/**
 * Parses URL hash and/or query string for deep links such as:
 * - #view=staff&ticket=REP-1234
 * - #view=staff/REP-1234
 * - ?view=staff&ticket=REP-1234
 * - #ticket=REP-1234
 */
export function parseStaffDeepLink(
  rawHash: string = '',
  rawSearch: string = ''
): StaffDeepLinkTarget {
  let view: AppView | null = null;
  let ticketId: string | null = null;

  const cleanHash = String(rawHash || '').trim().replace(/^#/, '');
  const cleanSearch = String(rawSearch || '').trim().replace(/^\?/, '');

  const extractFromParams = (paramStr: string) => {
    if (!paramStr) return;
    const params = new URLSearchParams(paramStr);
    const viewParam = params.get('view');
    if (viewParam) {
      const [baseView, slashTicket] = viewParam.split('/');
      const normalizedView = baseView.trim().toLowerCase();
      if (VALID_DEEP_LINK_VIEWS.has(normalizedView)) {
        view = normalizedView as AppView;
      }
      if (!ticketId && slashTicket && slashTicket.trim()) {
        ticketId = decodeURIComponent(slashTicket.trim());
      }
    }
    const ticketParam = params.get('ticket') || params.get('ticketId') || params.get('workOrderCode');
    if (ticketParam && ticketParam.trim()) {
      ticketId = ticketParam.trim();
    }
  };

  if (cleanHash) {
    extractFromParams(cleanHash);
  }
  if (cleanSearch) {
    extractFromParams(cleanSearch);
  }

  if (ticketId && !view) {
    view = 'staff';
  }

  return { view, ticketId };
}

export function readSeenWebTicketIds(
  storage?: Pick<Storage, 'getItem'> | null
): Set<string> {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!targetStorage) return new Set();
  try {
    const raw = targetStorage.getItem(SEEN_WEB_TICKET_IDS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed
        .map((item) => String(item || '').trim().toUpperCase())
        .filter(Boolean)
    );
  } catch {
    return new Set();
  }
}

export function saveSeenWebTicketIds(
  ids: Iterable<string>,
  storage?: Pick<Storage, 'setItem'> | null
): string[] {
  const normalized = Array.from(
    new Set(
      Array.from(ids)
        .map((id) => String(id || '').trim().toUpperCase())
        .filter(Boolean)
    )
  ).slice(-500);

  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (targetStorage) {
    try {
      targetStorage.setItem(SEEN_WEB_TICKET_IDS_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors
    }
  }
  return normalized;
}

function normalizeStructuredGasRepair(raw: unknown): RepairTicket | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const id = String(
    row.workOrderCode ?? row.ticketId ?? row.jobNo ?? row.id ?? ''
  )
    .trim()
    .toUpperCase();
  if (!id) return null;

  const sourceRaw = String(row.source ?? row.sourceApp ?? '').trim().toLowerCase();
  const source: RepairTicket['source'] =
    sourceRaw === 'web--main' || sourceRaw === 'web_portal' || /^REP-/i.test(id)
      ? 'web--main'
      : sourceRaw === 'customer'
        ? 'customer'
        : 'staff';

  const canonicalStatus = toCanonicalRepairStatus(
    typeof row.status === 'string' ? row.status : undefined,
    typeof row.canonicalStatus === 'string' ? row.canonicalStatus : undefined
  );
  const status = fromCanonicalRepairStatus(canonicalStatus);
  const timestamp = String(row.timestamp ?? row.createdAt ?? formatThaiDateTime()).trim();
  const description = String(
    row.description ?? row.faultDescription ?? row.deviceName ?? 'แจ้งซ่อมผ่านหน้าเว็บ'
  ).trim();

  const imageUrls = Array.isArray(row.imageUrls)
    ? row.imageUrls.map((u) => String(u || '').trim()).filter(Boolean)
    : Array.isArray(row.faultPhotos)
      ? row.faultPhotos.map((u) => String(u || '').trim()).filter(Boolean)
      : parseImageCellUrls(String(row.imageUrl ?? ''));

  const afterPhotoUrls = Array.isArray(row.afterPhotoUrls)
    ? row.afterPhotoUrls.map((u) => String(u || '').trim()).filter(Boolean)
    : Array.isArray(row.publicImages)
      ? row.publicImages.map((u) => String(u || '').trim()).filter(Boolean)
      : undefined;

  const publishToWeb = row.publishToWeb === true;

  return {
    id,
    timestamp,
    description,
    imageUrls,
    afterPhotoUrls,
    name: String(row.name ?? row.customerName ?? 'ลูกค้าหน้าร้าน Web').trim(),
    customerPhone: String(row.customerPhone ?? row.phone ?? '').trim() || undefined,
    source,
    department: String(row.department ?? 'แจ้งซ่อมผ่านหน้าเว็บ (web--main)').trim(),
    issueGroup: String(row.issueGroup ?? 'ซ่อมบอร์ดอิเล็กทรอนิกส์ / เครื่องใช้ไฟฟ้า').trim(),
    status,
    canonicalStatus,
    technician: String(row.technician ?? '').trim(),
    note: String(row.note ?? '').trim(),
    completedAt: String(row.completedAt ?? '').trim(),
    publishToWeb,
    publicSummary: publishToWeb ? String(row.publicSummary ?? '').trim() : undefined,
    publicImages:
      publishToWeb && Array.isArray(row.publicImages)
        ? row.publicImages.map((u) => String(u || '').trim()).filter(Boolean)
        : undefined,
    history: [
      {
        id: `web-sync-${id}`,
        timestamp,
        status,
        technician: String(row.technician ?? '').trim(),
        note: String(row.note ?? 'นำเข้าจากคิวแจ้งซ่อมหน้าร้าน Web').trim(),
        actor: 'web--main',
      },
    ],
    syncState: 'synced',
    updatedAt: String(row.updatedAt ?? new Date().toISOString()),
  };
}

export function extractWebTicketsFromGasPayload(payload: unknown): RepairTicket[] {
  if (!payload || typeof payload !== 'object') return [];
  const data = payload as Record<string, unknown>;
  const byId = new Map<string, RepairTicket>();

  const structuredList = Array.isArray(data.repairs)
    ? data.repairs
    : Array.isArray(data.tickets)
      ? data.tickets
      : Array.isArray(data.items)
        ? data.items
        : Array.isArray(data.data)
          ? data.data
          : null;

  if (structuredList) {
    for (const item of structuredList) {
      const normalized = normalizeStructuredGasRepair(item);
      if (normalized && isWebStorefrontRepairTicket(normalized)) {
        byId.set(normalized.id.toUpperCase(), {
          ...normalized,
          source: 'web--main',
        });
      }
    }
  }

  const tabs = data.tabs as Record<string, unknown> | undefined;
  if (tabs && typeof tabs === 'object') {
    const rawRows = tabs['การตอบแบบฟอร์ม 1'];
    if (Array.isArray(rawRows) && rawRows.length > 1) {
      const parsedTickets = parseRepairsFromSheetRows(rawRows as string[][]);
      for (const ticket of parsedTickets) {
        if (!isWebStorefrontRepairTicket(ticket)) continue;
        const key = ticket.id.toUpperCase();
        if (!byId.has(key)) {
          byId.set(key, {
            ...ticket,
            source: 'web--main',
            canonicalStatus: toCanonicalRepairStatus(ticket.status),
          });
        }
      }
    }
  }

  return Array.from(byId.values());
}

export async function fetchWebRepairTicketsFromGas(
  gasUrl?: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = STAFF_WEB_SYNC_TIMEOUT_MS
): Promise<{ ok: boolean; tickets: RepairTicket[]; error?: string }> {
  const baseUrl = (gasUrl || getEffectiveGasUrl('PROD')).trim() || DEFAULT_STAFF_PROD_GAS_URL;
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = new URL(baseUrl);
    if (!url.searchParams.has('action')) {
      url.searchParams.set('action', 'pull');
    }
    const res = await fetchImpl(url.toString(), {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, tickets: [], error: `HTTP_${res.status}` };
    }
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, tickets: [], error: 'INVALID_JSON' };
    }
    const tickets = extractWebTicketsFromGasPayload(parsed);
    return { ok: true, tickets };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      tickets: [],
      error: isAbort ? 'TIMEOUT' : err instanceof Error ? err.message : 'NETWORK_ERROR',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export interface SyncRepairStatusGasInput {
  ticketId: string;
  status: RepairStatus;
  canonicalStatus?: CanonicalRepairStatus;
  technician?: string;
  note?: string;
  completedAt?: string;
  afterPhotoUrls?: string[];
  publishToWeb?: boolean;
  publicSummary?: string;
  publicImages?: string[];
  category?: string;
  title?: string;
}

export async function syncRepairStatusToGas(
  input: SyncRepairStatusGasInput,
  gasUrl?: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs: number = STAFF_WEB_SYNC_TIMEOUT_MS
): Promise<{ ok: boolean; offlineFallback?: boolean; error?: string }> {
  const baseUrl = (gasUrl || getEffectiveGasUrl('PROD')).trim() || DEFAULT_STAFF_PROD_GAS_URL;
  const canonicalStatus = toCanonicalRepairStatus(input.status, input.canonicalStatus);
  const thaiStatus = normalizeStatusLabel(input.status);
  // Fail-closed: publishToWeb MUST be explicitly true
  const publishToWeb = input.publishToWeb === true;
  const safePublicImages = publishToWeb
    ? (input.publicImages && input.publicImages.length > 0
        ? input.publicImages
        : input.afterPhotoUrls || []
      )
        .map((u) => String(u || '').trim())
        .filter(Boolean)
        .slice(0, 6)
    : [];
  const safePublicSummary = publishToWeb ? String(input.publicSummary || '').trim() : '';

  const payload = {
    action: 'update_repair_status',
    workOrderCode: input.ticketId,
    ticketId: input.ticketId,
    source: 'staff-main',
    status: canonicalStatus,
    canonicalStatus,
    thaiStatus,
    statusLabel: CANONICAL_REPAIR_STATUS_LABELS[canonicalStatus],
    technician: String(input.technician || '').trim(),
    note: String(input.note || '').trim(),
    completedAt: String(input.completedAt || '').trim(),
    afterPhotoUrls: (input.afterPhotoUrls || []).slice(0, 6),
    category: String(input.category || '').trim(),
    title: String(input.title || '').trim(),
    publishToWeb,
    publicSummary: safePublicSummary,
    publicImages: safePublicImages,
    updatedAt: new Date().toISOString(),
  };

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(baseUrl, {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, offlineFallback: true, error: `HTTP_${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      offlineFallback: true,
      error: isAbort ? 'TIMEOUT' : err instanceof Error ? err.message : 'NETWORK_ERROR',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

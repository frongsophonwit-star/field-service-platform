import { DEFAULT_WEBMAIN_GAS_URL } from './commerceEngine';
import type { RepairJob } from './commerceHubLogic';

/**
 * Decoupled Ecosystem Bridge: web--main -> staff-main (via PROD Google Apps Script)
 * Zero secrets/API keys in frontend. Supports Owner URL override.
 */
export const DEFAULT_STAFF_GAS_URL = DEFAULT_WEBMAIN_GAS_URL;
export const STAFF_OS_APP_URL = 'https://main.staff-os-prod.pages.dev/#view=staff';
export const STAFF_GAS_OVERRIDE_STORAGE_KEY = 'webmain_staff_gas_url_override_v1';
export const STAFF_BRIDGE_TIMEOUT_MS = 18_000;

const MAX_SHEET_IMAGE_CELL_CHARS = 45_000;

function isValidGasExecUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname === 'script.google.com' && parsed.pathname.startsWith('/macros/s/');
  } catch {
    return false;
  }
}

export function getEffectiveStaffGasUrl(overrideUrl?: string | null): string {
  if (isValidGasExecUrl(overrideUrl)) {
    return overrideUrl.trim();
  }
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(STAFF_GAS_OVERRIDE_STORAGE_KEY);
      if (isValidGasExecUrl(stored)) {
        return stored.trim();
      }
    } catch {
      // Ignore storage restrictions
    }
  }
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_STAFF_GAS_URL as string | undefined)
      : undefined;
  if (isValidGasExecUrl(envUrl)) {
    return envUrl.trim();
  }
  return DEFAULT_STAFF_GAS_URL;
}

export function formatBangkokTimestamp(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const rawHour = pick('hour');
  const hh = rawHour === '24' ? '00' : rawHour;
  return `${pick('day')}/${pick('month')}/${pick('year')}, ${hh}:${pick('minute')}:${pick('second')}`;
}

function fitImagesForSheetCell(images: string[]): string[] {
  const valid = (Array.isArray(images) ? images : [])
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter((u) => u.startsWith('https://') || u.startsWith('http://') || u.startsWith('data:image/'));

  const fitted: string[] = [];
  let totalChars = 0;
  for (const img of valid) {
    const nextTotal = totalChars + img.length + (fitted.length > 0 ? 1 : 0);
    if (nextTotal > MAX_SHEET_IMAGE_CELL_CHARS) {
      break;
    }
    fitted.push(img);
    totalChars = nextTotal;
  }
  return fitted;
}

export interface StaffRepairBridgePayload {
  action: 'append_repair';
  source: 'web--main';
  ticketId: string;
  title: string;
  location: string;
  reporterName: string;
  phone: string;
  customerPhone: string;
  issueType: string;
  description: string;
  images: string[];
  priority: 'ปกติ' | 'ด่วน' | 'ด่วนมาก';
  tenant_id: string;
  row: string[];
}

export function buildStaffRepairPayload(
  job: RepairJob,
  options?: { tenantId?: string; now?: Date }
): StaffRepairBridgePayload {
  const timestamp = formatBangkokTimestamp(options?.now);
  const jobNo = String(job.jobNo || job.id || '').trim();
  const deviceName = String(job.deviceName || 'อุปกรณ์อิเล็กทรอนิกส์').trim();
  const faultDesc = String(job.faultDescription || '').trim();
  const customerName = String(job.customerName || 'ลูกค้าหน้าร้าน').trim();
  const customerPhone = String(job.customerPhone || '').trim();
  const location = 'หน้าร้าน Web (ซ่อมพัสดุ Mail-in)';
  const issueType = `ซ่อมบอร์ด/อิเล็กทรอนิกส์ (${deviceName})`;
  const title = `[${jobNo}] ${deviceName}`;
  const description = `[${jobNo}] ${deviceName} — ${faultDesc}`;
  const note = `[source:web--main] รหัส: ${jobNo}${customerPhone ? ` | โทร: ${customerPhone}` : ''}`;
  const reporterCell = customerPhone ? `${customerName} (โทร: ${customerPhone})` : customerName;
  const safeImages = fitImagesForSheetCell(job.faultPhotos || []);
  const imagesCell = safeImages.join('\n');

  return {
    action: 'append_repair',
    source: 'web--main',
    ticketId: jobNo,
    title,
    location,
    reporterName: customerName,
    phone: customerPhone,
    customerPhone,
    issueType,
    description,
    images: safeImages,
    priority: 'ปกติ',
    tenant_id: (options?.tenantId || 'org-main-prod').trim() || 'org-main-prod',
    // Exact column order matching staff-main 'การตอบแบบฟอร์ม 1'
    row: [
      timestamp,
      description,
      imagesCell,
      reporterCell,
      location,
      issueType,
      'รอดำเนินการ',
      '',
      note,
      '',
    ],
  };
}

export async function pushRepairToStaffQueue(
  job: RepairJob,
  options?: { overrideUrl?: string | null; timeoutMs?: number; tenantId?: string }
): Promise<{ ok: boolean; endpoint: string; error?: string }> {
  const endpoint = getEffectiveStaffGasUrl(options?.overrideUrl);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, endpoint, error: 'อุปกรณ์อยู่ในโหมดออฟไลน์' };
  }

  const payload = buildStaffRepairPayload(job, { tenantId: options?.tenantId });
  const timeoutMs = options?.timeoutMs ?? STAFF_BRIDGE_TIMEOUT_MS;
  const controller = new AbortController();
  const timer =
    typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      mode: 'cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      return { ok: false, endpoint, error: `เซิร์ฟเวอร์ตอบกลับ HTTP ${res.status}` };
    }

    const rawText = await res.text().catch(() => '');
    if (rawText) {
      try {
        const parsed = JSON.parse(rawText) as { ok?: boolean; error?: string };
        if (parsed && parsed.ok === false) {
          return { ok: false, endpoint, error: parsed.error || 'ปลายทางปฏิเสธคำขอ' };
        }
      } catch {
        // Non-JSON 200 OK from GAS redirect still counts as delivered
      }
    }

    return { ok: true, endpoint };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      ok: false,
      endpoint,
      error: isAbort
        ? 'หมดเวลาเชื่อมต่อคิวช่าง (18 วินาที)'
        : err instanceof Error
          ? err.message
          : 'เชื่อมต่อคิวช่างไม่สำเร็จ',
    };
  } finally {
    clearTimeout(timer);
  }
}

export const STAFF_LINE_ALERT_ENDPOINT =
  'https://staff-control-worker.frongsophonwit.workers.dev/alerts/line-notify';

export const STAFF_LINE_ALERT_TIMEOUT_MS = 8_000;

export type StaffLineAlertEventType = 'NEW_REPAIR' | 'NEW_ORDER' | 'SOS_ALERT' | 'TEST';

export interface StaffLineAlertPayload {
  eventId: string;
  eventType: StaffLineAlertEventType;
  code: string;
  title: string;
  detail: string;
  phone?: string;
  amount?: number;
  deepLinkUrl?: string;
}

export interface StaffLineAlertResult {
  ok: boolean;
  mode?: string;
  deduplicated?: boolean;
  error?: string;
}

export function isUrgentOrLotoWorkOrder(input: {
  id?: string;
  priority?: string;
  issueGroup?: string;
  description?: string;
  note?: string;
}): boolean {
  const code = String(input.id || '').trim().toUpperCase();
  if (code.startsWith('WO-H-')) return true;
  if (input.priority === 'ด่วนมาก') return true;
  const combined = `${input.issueGroup || ''} ${input.description || ''} ${input.note || ''}`;
  return /\bloto\b|ตัดแยกพลังงาน|ฉุกเฉิน/i.test(combined);
}

/**
 * Best-effort LINE Messaging API push via staff-control-worker.
 * Enforces an 8s timeout and never throws so field workflows are never blocked.
 */
export async function sendStaffLineAlertBestEffort(
  payload: StaffLineAlertPayload,
  endpoint: string = STAFF_LINE_ALERT_ENDPOINT
): Promise<StaffLineAlertResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STAFF_LINE_ALERT_TIMEOUT_MS);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      mode?: string;
      deduplicated?: boolean;
      error?: string;
    } | null;
    if (data && typeof data === 'object') {
      return {
        ok: Boolean(res.ok && data.ok === true),
        mode: data.mode,
        deduplicated: data.deduplicated,
        error: data.error,
      };
    }
    return { ok: false, error: `HTTP ${res.status}` };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'LINE alert request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

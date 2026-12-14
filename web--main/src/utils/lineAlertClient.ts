import { safeFetchJson } from './safeHttp';

export const DEFAULT_LINE_ALERT_ENDPOINT =
  'https://staff-control-worker.frongsophonwit.workers.dev/alerts/line-notify';

export const DEFAULT_STAFF_TICKET_BASE_URL =
  'https://main.staff-os-prod.pages.dev/#view=staff&ticket=';

export const LINE_ALERT_TIMEOUT_MS = 8_000;

export type LineAlertEventType = 'NEW_REPAIR' | 'NEW_ORDER' | 'SOS_ALERT' | 'TEST';

export interface LineAlertPayload {
  eventId: string;
  eventType: LineAlertEventType;
  code: string;
  title: string;
  detail: string;
  phone?: string;
  amount?: number;
  deepLinkUrl?: string;
}

export interface LineAlertResult {
  ok: boolean;
  mode?: string;
  deduplicated?: boolean;
  error?: string;
}

export function buildStaffTicketDeepLink(ticketCode: string): string {
  const cleanCode = String(ticketCode || '').trim();
  return `${DEFAULT_STAFF_TICKET_BASE_URL}${encodeURIComponent(cleanCode)}`;
}

/**
 * Best-effort LINE Messaging API relay via staff-control-worker.
 * Never throws and enforces an 8s timeout so primary user flows are never blocked.
 */
export async function sendLineAlertBestEffort(
  payload: LineAlertPayload,
  endpoint: string = DEFAULT_LINE_ALERT_ENDPOINT
): Promise<LineAlertResult> {
  try {
    const res = await safeFetchJson<{
      ok?: boolean;
      mode?: string;
      deduplicated?: boolean;
      error?: string;
    }>(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      timeoutMs: LINE_ALERT_TIMEOUT_MS,
    });

    if (res.data && typeof res.data === 'object') {
      return {
        ok: Boolean(res.ok && res.data.ok === true),
        mode: res.data.mode,
        deduplicated: res.data.deduplicated,
        error: res.data.error || res.error,
      };
    }

    return {
      ok: false,
      error: res.error || `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'LINE alert request failed',
    };
  }
}

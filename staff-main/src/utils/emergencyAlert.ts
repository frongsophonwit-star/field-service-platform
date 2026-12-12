import { DEFAULT_HTTP_TIMEOUT_MS, fetchWithTimeout } from './safeHttp';
import { safeStorageGet, safeStorageGetString, safeStorageSet } from './safeStorage';

export interface EmergencyAlertPayload {
  eventId: string; tenantId: string; siteCode: string;
  severity: "HIGH" | "CRITICAL"; category: "SAFETY" | "EQUIPMENT" | "SECURITY" | "SLA_BREACH";
  title: string; reportedBy: string; role: string;
}
const SENT_KEY = "tf_sent_alerts_v1";
export async function dispatchEmergencyAlert(payload: EmergencyAlertPayload, webhookUrl?: string) {
  const sent = safeStorageGet<string[]>(SENT_KEY, []);
  if (Array.isArray(sent) && sent.includes(payload.eventId)) return { ok: true, deduplicated: true };
  const safeSent = Array.isArray(sent) ? sent : [];
  const url = (webhookUrl || safeStorageGetString("tf_alert_webhook_url", "")).trim();
  if (!url) {
    safeStorageSet(SENT_KEY, [payload.eventId, ...safeSent].slice(0, 100));
    return { ok: true, mode: "DRY_RUN_LOGGED", eventId: payload.eventId };
  }
  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
  });
  if (!res.ok) throw new Error("Alert webhook failed: " + res.status);
  safeStorageSet(SENT_KEY, [payload.eventId, ...safeSent].slice(0, 100));
  return { ok: true, mode: "WEBHOOK_SENT", eventId: payload.eventId };
}

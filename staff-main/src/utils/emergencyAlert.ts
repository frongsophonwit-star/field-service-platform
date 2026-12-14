export interface EmergencyAlertPayload {
  eventId: string; tenantId: string; siteCode: string;
  severity: "HIGH" | "CRITICAL"; category: "SAFETY" | "EQUIPMENT" | "SECURITY" | "SLA_BREACH";
  title: string; reportedBy: string; role: string;
}
const SENT_KEY = "tf_sent_alerts_v1";
export async function dispatchEmergencyAlert(payload: EmergencyAlertPayload, webhookUrl?: string) {
  let sent: string[] = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(SENT_KEY) || "[]");
    if (Array.isArray(parsed)) sent = parsed.filter((v): v is string => typeof v === "string");
  } catch {
    sent = [];
  }
  if (sent.includes(payload.eventId)) return { ok: true, deduplicated: true };
  const url = (webhookUrl || localStorage.getItem("tf_alert_webhook_url") || "").trim();
  if (!url) {
    localStorage.setItem(SENT_KEY, JSON.stringify([payload.eventId, ...sent].slice(0, 100)));
    return { ok: true, mode: "DRY_RUN_LOGGED", eventId: payload.eventId };
  }
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  if (!res.ok) throw new Error("Alert webhook failed: " + res.status);
  localStorage.setItem(SENT_KEY, JSON.stringify([payload.eventId, ...sent].slice(0, 100)));
  return { ok: true, mode: "WEBHOOK_SENT", eventId: payload.eventId };
}

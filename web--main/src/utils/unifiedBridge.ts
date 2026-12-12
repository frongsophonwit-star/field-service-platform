export interface UnifiedBridgePayload {
  tenantId: string;
  siteCode: string;
  sourceApp: "WEB_PORTAL" | "OBD2_SCANNER" | "FIELD_DIAG" | "STAFF_OS";
  eventType: "TICKET_CREATED" | "TICKET_SIGNED_OFF" | "DIAG_RESULT" | "BILLING_STOCK";
  jobId?: string;
  assetId?: string;
  eventId: string;
  record: Record<string, unknown>;
}

const FORMULA_RE = /^[=+\-@\t\r]/;
function cleanVal(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const s = v.trim();
  return FORMULA_RE.test(s) ? `'${s}` : s;
}

export async function pushToUnifiedSheet(gasUrl: string, apiKey: string, payload: UnifiedBridgePayload) {
  if (!gasUrl || !apiKey) return { ok: false, skipped: true, reason: "MISSING_GAS_CONFIG" };
  const safeRecord: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload.record)) safeRecord[k] = cleanVal(v);
  const res = await fetch(gasUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      api_key: apiKey,
      tenant_id: payload.tenantId,
      sheet: payload.eventType === "BILLING_STOCK" ? "10_billing_inventory" : "09_client_tickets_telemetry",
      event_id: payload.eventId,
      record: {
        ...safeRecord,
        source_app: payload.sourceApp,
        event_type: payload.eventType,
        site_code: payload.siteCode,
        job_id: payload.jobId || "",
        asset_id: payload.assetId || "",
        synced_at: new Date().toISOString()
      }
    })
  });
  if (!res.ok) throw new Error("Unified sync failed: " + res.status);
  return { ok: true, eventId: payload.eventId };
}

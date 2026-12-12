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

export interface DeepLinkContext {
  jobId: string;
  assetId: string;
  assetName: string;
  tenantId: string;
  returnUrl: string;
  source: string;
  dtc: string;
  symptom: string;
  context: string;
  discipline: string;
}

export interface LiveDiagnosticSnapshot {
  summary: string;
  title?: string;
  dtcCodes?: string[];
  recommendedParts?: string[];
  extra?: Record<string, unknown>;
  updatedAt?: string;
}

const DEEPLINK_STORAGE_KEY = "techflow_deeplink_context_v1";
const LIVE_SNAPSHOT_EVENT = "techflow-diag-snapshot";

let latestSnapshot: LiveDiagnosticSnapshot | null = null;

function sanitizeHttpUrl(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return "";
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.toString();
  } catch {
    return "";
  }
}

export function resolveDeepLinkContext(): DeepLinkContext {
  const empty: DeepLinkContext = {
    jobId: "",
    assetId: "",
    assetName: "",
    tenantId: "",
    returnUrl: "",
    source: "",
    dtc: "",
    symptom: "",
    context: "",
    discipline: "",
  };
  if (typeof window === "undefined") return empty;

  let stored: Partial<DeepLinkContext> = {};
  try {
    const raw = window.sessionStorage.getItem(DEEPLINK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DeepLinkContext>;
      if (parsed && typeof parsed === "object") stored = parsed;
    }
  } catch {
    stored = {};
  }

  const params = new URLSearchParams(window.location.search);
  const pick = (...keys: string[]): string => {
    for (const k of keys) {
      const v = params.get(k)?.trim();
      if (v) return v;
    }
    return "";
  };

  const merged: DeepLinkContext = {
    jobId: pick("job_id", "jobId") || stored.jobId || "",
    assetId: pick("asset_id", "assetId") || stored.assetId || "",
    assetName: pick("asset_name", "assetName") || stored.assetName || "",
    tenantId: pick("tenant_id", "tenantId") || stored.tenantId || "",
    returnUrl: sanitizeHttpUrl(pick("return_url", "returnUrl")) || sanitizeHttpUrl(stored.returnUrl) || "",
    source: pick("source", "source_app", "sourceApp") || stored.source || "",
    dtc: pick("dtc", "code", "dtc_code") || stored.dtc || "",
    symptom: pick("symptom") || stored.symptom || "",
    context: pick("context") || stored.context || "",
    discipline: pick("discipline", "category") || stored.discipline || "",
  };

  try {
    window.sessionStorage.setItem(DEEPLINK_STORAGE_KEY, JSON.stringify(merged));
    if (merged.tenantId) {
      window.localStorage.setItem("techflow_tenant_id", merged.tenantId);
    }
  } catch {
    // Ignore restricted storage environments
  }

  return merged;
}

export function updateDeepLinkJobId(jobId: string): DeepLinkContext {
  const ctx = resolveDeepLinkContext();
  const next: DeepLinkContext = { ...ctx, jobId: jobId.trim() };
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(DEEPLINK_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(LIVE_SNAPSHOT_EVENT));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

export function publishLiveDiagnosticSnapshot(snapshot: LiveDiagnosticSnapshot | null): void {
  latestSnapshot = snapshot
    ? { ...snapshot, updatedAt: snapshot.updatedAt || new Date().toISOString() }
    : null;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(LIVE_SNAPSHOT_EVENT));
  }
}

export function getLiveDiagnosticSnapshot(): LiveDiagnosticSnapshot | null {
  return latestSnapshot;
}

export function subscribeLiveDiagnosticSnapshot(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(LIVE_SNAPSHOT_EVENT, listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener(LIVE_SNAPSHOT_EVENT, listener);
    window.removeEventListener("popstate", listener);
  };
}

export function resolveUnifiedGasConfig(): {
  gasUrl: string;
  apiKey: string;
  tenantId: string;
  siteCode: string;
} {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env || {};
  const ctx = resolveDeepLinkContext();
  let storedUrl = "";
  let storedKey = "";
  let storedTenant = "";
  if (typeof window !== "undefined") {
    try {
      storedUrl = (window.localStorage.getItem("techflow_gas_url") || "").trim();
      storedKey = (window.localStorage.getItem("techflow_api_key") || "").trim();
      storedTenant = (
        window.localStorage.getItem("techflow_tenant_id") ||
        window.localStorage.getItem("staff_tenant_id") ||
        ""
      ).trim();
    } catch {
      // Ignore restricted storage
    }
  }
  const gasUrl =
    storedUrl ||
    (env.VITE_GAS_WEBAPP_URL || env.VITE_UNIFIED_GAS_URL || env.VITE_GAS_URL || "").trim();
  const apiKey =
    storedKey ||
    (env.VITE_INGEST_API_KEY || env.VITE_UNIFIED_API_KEY || env.VITE_GAS_API_KEY || "").trim();
  const tenantId =
    ctx.tenantId || storedTenant || (env.VITE_TENANT_ID || "").trim() || "default-tenant";
  const siteCode = (env.VITE_SITE_CODE || "").trim() || "FIELD-OPS";
  return { gasUrl, apiKey, tenantId, siteCode };
}

export function buildStaffReturnLink(
  returnUrl: string,
  payload: {
    sourceApp: "OBD2_SCANNER" | "FIELD_DIAG";
    jobId: string;
    summary: string;
    dtcCodes?: string[];
    recommendedParts?: string[];
  }
): string {
  const safeBase = sanitizeHttpUrl(returnUrl);
  if (!safeBase) return "";
  try {
    const url = new URL(safeBase);
    url.searchParams.set("source_app", payload.sourceApp === "OBD2_SCANNER" ? "obd2" : "enghelper");
    if (payload.jobId && payload.jobId !== "STANDALONE") {
      url.searchParams.set("job_id", payload.jobId);
    }
    url.searchParams.set("summary", payload.summary.slice(0, 800));
    if (payload.dtcCodes && payload.dtcCodes.length > 0) {
      url.searchParams.set("dtc_codes", payload.dtcCodes.slice(0, 15).join(","));
    }
    if (payload.recommendedParts && payload.recommendedParts.length > 0) {
      url.searchParams.set("recommended_parts", payload.recommendedParts.slice(0, 15).join(","));
    }
    url.searchParams.set("timestamp", new Date().toISOString());
    return url.toString();
  } catch {
    return safeBase;
  }
}

export function broadcastDiagnosticToStaff(payload: {
  sourceApp: "OBD2_SCANNER" | "FIELD_DIAG";
  jobId: string;
  assetId?: string;
  summary: string;
  dtcCodes?: string[];
  recommendedParts?: string[];
}): void {
  if (typeof window === "undefined") return;
  const message = {
    type: "TECHFLOW_DIAG_SYNC",
    payload: {
      sourceApp: payload.sourceApp === "OBD2_SCANNER" ? "obd2" : "enghelper",
      jobId: payload.jobId,
      assetId: payload.assetId || "",
      summary: payload.summary,
      dtcCodes: payload.dtcCodes || [],
      recommendedParts: payload.recommendedParts || [],
      timestamp: new Date().toISOString(),
    },
  };
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel("techflow_unified_sync_v1");
      ch.postMessage(message);
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel errors
  }
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(message, "*");
    }
  } catch {
    // Ignore cross-origin opener errors
  }
}

const FORMULA_RE = /^[=+\-@\t\r]/;
function cleanVal(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const s = v.trim();
  return FORMULA_RE.test(s) ? `'${s}` : s;
}

export async function pushToUnifiedSheet(gasUrl: string, apiKey: string, payload: UnifiedBridgePayload) {
  const cleanUrl = (gasUrl || "").trim();
  const cleanKey = (apiKey || "").trim();
  if (!cleanUrl || !cleanKey) return { ok: false, skipped: true, reason: "MISSING_GAS_CONFIG" };
  const safeRecord: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload.record)) safeRecord[k] = cleanVal(v);
  const res = await fetch(cleanUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      api_key: cleanKey,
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
        synced_at: new Date().toISOString(),
      },
    }),
  });
  if (!res.ok) throw new Error("Unified sync failed: " + res.status);
  return { ok: true, skipped: false, eventId: payload.eventId };
}

import {
  DEFAULT_HTTP_TIMEOUT_MS,
  SYNC_STATUS_BADGE_LABELS,
  safeFetchJson,
  type SyncDeliveryMode,
} from './safeHttp';

export interface UnifiedBridgePayload {
  tenantId: string;
  siteCode: string;
  sourceApp: 'WEB_PORTAL' | 'OBD2_SCANNER' | 'FIELD_DIAG' | 'STAFF_OS';
  eventType: 'TICKET_CREATED' | 'TICKET_SIGNED_OFF' | 'DIAG_RESULT' | 'BILLING_STOCK';
  jobId?: string;
  assetId?: string;
  eventId: string;
  record: Record<string, unknown>;
}

const FORMULA_RE = /^[\s]*[=+\-@\t\r]/;
function cleanVal(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  const s = v.trim();
  return FORMULA_RE.test(s) ? `'${s}` : s;
}

export async function pushToUnifiedSheet(
  gasUrl: string,
  apiKey: string,
  payload: UnifiedBridgePayload
): Promise<{
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  eventId?: string;
  mode: SyncDeliveryMode;
  syncLabel: string;
}> {
  if (!gasUrl || !apiKey) {
    return {
      ok: false,
      skipped: true,
      reason: 'MISSING_GAS_CONFIG',
      mode: 'LOCAL_DEVICE_ONLY',
      syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
    };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      skipped: true,
      reason: 'OFFLINE',
      mode: 'LOCAL_DEVICE_ONLY',
      syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
    };
  }
  const safeRecord: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload.record)) safeRecord[k] = cleanVal(v);

  const res = await safeFetchJson<Record<string, unknown>>(gasUrl, {
    method: 'POST',
    mode: 'cors',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    timeoutMs: DEFAULT_HTTP_TIMEOUT_MS,
    allowTextJson: true,
    body: JSON.stringify({
      api_key: apiKey,
      tenant_id: payload.tenantId,
      sheet:
        payload.eventType === 'BILLING_STOCK'
          ? '10_billing_inventory'
          : '09_client_tickets_telemetry',
      event_id: payload.eventId,
      record: {
        ...safeRecord,
        source_app: payload.sourceApp,
        event_type: payload.eventType,
        site_code: payload.siteCode,
        job_id: payload.jobId || '',
        asset_id: payload.assetId || '',
        synced_at: new Date().toISOString(),
      },
    }),
  });

  if (!res.ok) {
    return {
      ok: false,
      reason: res.error || `HTTP_${res.status}`,
      eventId: payload.eventId,
      mode: 'LOCAL_DEVICE_ONLY',
      syncLabel: SYNC_STATUS_BADGE_LABELS.LOCAL_DEVICE_ONLY,
    };
  }
  return {
    ok: true,
    eventId: payload.eventId,
    mode: 'SERVER_SYNCED',
    syncLabel: SYNC_STATUS_BADGE_LABELS.SERVER_SYNCED,
  };
}

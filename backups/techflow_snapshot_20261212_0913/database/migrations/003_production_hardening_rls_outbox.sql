-- Migration 003: Production Hardening (Force RLS, Transactional Outbox, DLQ, Audit Trail & Media Keys)

-- 1. Immutable Security & Operational Audit Trail
CREATE TABLE IF NOT EXISTS security_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  actor_id UUID NOT NULL,
  actor_role TEXT NOT NULL,
  action_type TEXT NOT NULL, -- e.g. LOTO_VERIFIED, WO_CLOSED, CROSS_TENANT_DENIED, AI_APPROVED
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_tenant_time ON security_audit_logs (tenant_id, created_at DESC);

-- 2. Transactional Outbox & Dead Letter Queue (DLQ) for Reliable Cross-App Sync
CREATE TABLE IF NOT EXISTS integration_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  event_type TEXT NOT NULL, -- e.g. WO_DIAGNOSTIC_SYNCED, PART_STOCK_DEDUCTED, VERIFIED_CASE_PUBLISHED
  aggregate_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  payload_json JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING, DELIVERED, RETRYING, DEAD_LETTER
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_outbox_status_retry ON integration_outbox (status, next_retry_at);

-- 3. Media & PDF Object Storage Registry (No Base64 blobs in PostgreSQL)
CREATE TABLE IF NOT EXISTS work_order_media_objects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  media_role TEXT NOT NULL, -- BEFORE_REPAIR, AFTER_REPAIR, LOTO_TAG_PHOTO, SIGNED_PDF_REPORT
  object_storage_key TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  sha256_checksum TEXT NOT NULL,
  uploaded_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_media_tenant_wo ON work_order_media_objects (tenant_id, work_order_id);

-- 4. Enforce FORCE ROW LEVEL SECURITY across all tenant tables (Prevents Service Role Bypass)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY[
    'assets', 'work_orders', 'work_order_inspections',
    'diagnostic_measurements', 'work_order_parts_usage',
    'technician_assigned_tools', 'technician_profiles',
    'security_audit_logs', 'integration_outbox', 'work_order_media_objects'
  ])
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_%I ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid) WITH CHECK (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid);',
      tbl, tbl
    );
  END LOOP;
END $$;

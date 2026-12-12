-- Migration 001: Phase 4 Multi-Tenant PostgreSQL + RLS & Phase 5 Telemetry/Knowledge Outbox
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ตารางองค์กร / ร้านค้า (Multi-Tenant Isolation)
CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  industry_pack TEXT NOT NULL DEFAULT 'BUILDING_MEP',
  plan_tier TEXT NOT NULL DEFAULT 'STARTER',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ตารางใบงานหลักแยกตาม tenant_id
CREATE TABLE IF NOT EXISTS jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  job_code TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  sync_version INTEGER NOT NULL DEFAULT 1,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_jobs_tenant_status ON jobs (tenant_id, status);

-- เปิดใช้งาน Row-Level Security (RLS) ป้องกันข้อมูลรั่วข้ามบริษัท
ALTER TABLE jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_jobs ON jobs;
CREATE POLICY tenant_isolation_jobs ON jobs
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- [เตรียมรองรับระยะที่ 5] ตารางเก็บค่า Telemetry ความถี่สูง (OBD2 / มิเตอร์อาคาร) แบบ Partition
CREATE TABLE IF NOT EXISTS obd2_telemetry (
  id BIGSERIAL,
  tenant_id UUID NOT NULL,
  job_id UUID,
  vehicle_model TEXT,
  dtc_codes TEXT[] DEFAULT '{}',
  pid_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (id, recorded_at)
) PARTITION BY RANGE (recorded_at);

CREATE TABLE IF NOT EXISTS obd2_telemetry_2026_12 PARTITION OF obd2_telemetry
  FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');
CREATE INDEX IF NOT EXISTS idx_obd2_telemetry_tenant_time ON obd2_telemetry (tenant_id, recorded_at DESC);

-- [เตรียมรองรับระยะที่ 5] ตาราง Knowledge Outbox (ลบข้อมูลส่วนบุคคลตาม PDPA แล้ว เตรียมสอน AI)
CREATE TABLE IF NOT EXISTS knowledge_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  industry_pack TEXT NOT NULL,
  equipment_category TEXT NOT NULL,
  symptom_or_dtc TEXT NOT NULL,
  measured_values JSONB NOT NULL DEFAULT '{}'::jsonb,
  parts_replaced TEXT[] DEFAULT '{}',
  verified_fix_summary TEXT NOT NULL,
  ai_feedback_score SMALLINT DEFAULT 1,
  exported_to_rag BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

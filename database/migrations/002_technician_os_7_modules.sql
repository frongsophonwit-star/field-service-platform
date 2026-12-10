-- Migration 002: Technician Operating System (Technician OS) — 7 Core Modules + Security & RLS
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Asset Lifecycle (ติดตามอายุอุปกรณ์ตั้งแต่ติดตั้งจนปลดระวาง)
CREATE TABLE IF NOT EXISTS assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  asset_code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  manufacturer_model TEXT,
  serial_no TEXT,
  location_zone TEXT,
  commissioned_at DATE,
  expected_lifespan_hours INTEGER DEFAULT 20000,
  operating_hours NUMERIC(10,2) DEFAULT 0,
  health_score SMALLINT DEFAULT 100,
  lifecycle_status TEXT NOT NULL DEFAULT 'ACTIVE', -- ACTIVE, DEGRADED, RETIRED
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, asset_code)
);
CREATE INDEX IF NOT EXISTS idx_assets_tenant_status ON assets (tenant_id, lifecycle_status);

-- 2. Smart Work Order + Safety & Permit to Work (LOTO / PPE) + Digital Service Report
CREATE TABLE IF NOT EXISTS work_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  work_order_code TEXT NOT NULL,
  asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
  technician_id UUID NOT NULL,
  priority TEXT NOT NULL DEFAULT 'NORMAL', -- LOW, NORMAL, HIGH, CRITICAL
  status TEXT NOT NULL DEFAULT 'ASSIGNED', -- ASSIGNED, SAFETY_CHECK, IN_PROGRESS, QC_PENDING, COMPLETED
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  -- Safety & Permit to Work
  requires_loto BOOLEAN NOT NULL DEFAULT FALSE,
  loto_verified BOOLEAN NOT NULL DEFAULT FALSE,
  ppe_checklist_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  risk_assessment_level TEXT NOT NULL DEFAULT 'LOW',
  permit_number TEXT,
  incident_note TEXT,
  -- Digital Service Report
  root_cause_summary TEXT,
  before_photos_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  after_photos_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  customer_signature_data TEXT,
  customer_rating SMALLINT,
  labor_cost_thb NUMERIC(10,2) DEFAULT 0,
  parts_cost_thb NUMERIC(10,2) DEFAULT 0,
  sync_version INTEGER NOT NULL DEFAULT 1,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, work_order_code)
);
CREATE INDEX IF NOT EXISTS idx_wo_tenant_asset_tech ON work_orders (tenant_id, asset_id, technician_id, status);

-- 3. Smart Inspection Checklists (ก่อนซ่อม / หลังซ่อม)
CREATE TABLE IF NOT EXISTS work_order_inspections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
  phase TEXT NOT NULL, -- PRE_REPAIR, POST_REPAIR, PM_STANDARD
  checklist_items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  result_status TEXT NOT NULL DEFAULT 'PASS', -- PASS, FAIL, RECHECK_REQUIRED
  inspected_by UUID NOT NULL,
  inspected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_inspections_tenant_wo ON work_order_inspections (tenant_id, work_order_id);

-- 4. Diagnostic History (เก็บค่าที่วัดได้พร้อมหน่วย เครื่องมือ เวลา และจุดวัด)
CREATE TABLE IF NOT EXISTS diagnostic_measurements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  asset_id UUID REFERENCES assets(id) ON DELETE SET NULL,
  technician_id UUID NOT NULL,
  parameter_name TEXT NOT NULL, -- e.g. DC_BUS_VOLTAGE, PHASE_L1_CURRENT, WINDING_INSULATION
  measured_value NUMERIC(12,4) NOT NULL,
  unit TEXT NOT NULL, -- V, A, Ohm, MOhm, Bar, C, RPM
  instrument_used TEXT NOT NULL, -- e.g. Fluke 87V, Megohmmeter, OBD2 ELM327
  test_point TEXT NOT NULL, -- e.g. Terminal U-V-W, ECM Pin 14
  ambient_condition TEXT, -- e.g. 34C, Load 80%
  normal_min NUMERIC(12,4),
  normal_max NUMERIC(12,4),
  evaluation TEXT NOT NULL DEFAULT 'NORMAL', -- NORMAL, WARNING, CRITICAL
  measured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_diag_tenant_asset_time ON diagnostic_measurements (tenant_id, asset_id, measured_at DESC);

-- 5. Smart Parts & Technician Tools Tracking
CREATE TABLE IF NOT EXISTS work_order_parts_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  part_sku TEXT NOT NULL,
  barcode_qr TEXT,
  part_name TEXT NOT NULL,
  action_type TEXT NOT NULL DEFAULT 'ISSUE', -- ISSUE, RETURN
  qty NUMERIC(10,2) NOT NULL,
  unit_cost_thb NUMERIC(10,2) NOT NULL DEFAULT 0,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS technician_assigned_tools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL,
  technician_id UUID NOT NULL,
  tool_code TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  calibration_due_date DATE,
  status TEXT NOT NULL DEFAULT 'ASSIGNED', -- ASSIGNED, CALIBRATION_DUE, RETURNED
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Technician Skill, Certifications & Performance KPI
CREATE TABLE IF NOT EXISTS technician_profiles (
  technician_id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL,
  full_name TEXT NOT NULL,
  skill_tags TEXT[] DEFAULT '{}',
  certifications_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_jobs_completed INTEGER NOT NULL DEFAULT 0,
  first_time_fix_rate NUMERIC(5,2) NOT NULL DEFAULT 100.00,
  rework_count INTEGER NOT NULL DEFAULT 0,
  avg_customer_rating NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- เปิดใช้งาน Row-Level Security (RLS) ทุกตารางตามหลัก Zero Trust
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY[
    'assets', 'work_orders', 'work_order_inspections',
    'diagnostic_measurements', 'work_order_parts_usage',
    'technician_assigned_tools', 'technician_profiles'
  ])
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_%I ON %I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_%I ON %I USING (tenant_id = NULLIF(current_setting(''app.current_tenant_id'', true), '''')::uuid);',
      tbl, tbl
    );
  END LOOP;
END $$;

-- =============================================================================
-- Migration 004: Work-Order-Centric ERP Chain (Phase 4 PostgreSQL Blueprint)
-- =============================================================================
-- STATUS: BLUEPRINT ONLY — ยังไม่รันบนระบบ Google Sheets 12 แท็บปัจจุบัน
-- PURPOSE:
--   พิมพ์เขียวสคีมาฐานข้อมูล PostgreSQL สำหรับ Phase 4 (Multi-Tenant + RLS)
--   เชื่อมโยงห่วงโซ่งานซ่อมแบบ Work-Order-Centric ตั้งแต่:
--     1. work_orders           (ใบงานหลัก รองรับรหัส WO-N-YYMM-XXXX / WO-H-YYMM-XXXX)
--     2. loto_logs             (บันทึกความปลอดภัย LOTO แบบ Minimal Input: wp_ref, padlock_code)
--     3. spare_parts           (ทะเบียนอะไหล่คงคลังกลาง)
--     4. material_requisitions (ใบเบิกอะไหล่ผูกตรงกับใบงาน)
--     5. purchase_requests     (คำขอจัดซื้อ PR เมื่ออะไหล่ไม่พอ — รอเปิดใช้งาน Phase 4)
--     6. finance_transactions  (บันทึกต้นทุน/บัญชี AP-AR ผูกกับใบงาน — รอเปิดใช้งาน Phase 4)
--     7. service_reports       (รายงานปิดงาน ลายเซ็นลูกค้า และลิงก์ PDF)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1) work_orders: ตารางใบงานหลัก (WO-N = งานทั่วไป, WO-H = งานเสี่ยงสูงบังคับ LOTO)
CREATE TABLE IF NOT EXISTS work_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  wo_code TEXT NOT NULL,
  risk_level TEXT NOT NULL DEFAULT 'NORMAL' CHECK (risk_level IN ('NORMAL', 'HIGH')),
  asset_id TEXT,
  department TEXT NOT NULL,
  branch TEXT,
  issue_group TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'ปกติ',
  workflow_stage TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (workflow_stage IN ('OPEN', 'IN_PROGRESS', 'WAITING', 'DONE', 'CLOSED')),
  sub_status TEXT,
  reporter_name TEXT NOT NULL,
  technician_name TEXT,
  evidence_photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  sync_version INTEGER NOT NULL DEFAULT 1,
  idempotency_key TEXT UNIQUE,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_work_orders_tenant_code UNIQUE (tenant_id, wo_code),
  CONSTRAINT chk_wo_code_prefix CHECK (wo_code ~ '^WO-[NH]-[0-9]{4}-[0-9]{4}$')
);

CREATE INDEX IF NOT EXISTS idx_work_orders_tenant_stage
  ON work_orders (tenant_id, workflow_stage, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_work_orders_tenant_risk
  ON work_orders (tenant_id, risk_level);

-- 2) loto_logs: บันทึก LOTO แบบ Minimal Input (ดึงผู้ประเมิน/เวลาอัตโนมัติ)
CREATE TABLE IF NOT EXISTS loto_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  risk_level TEXT NOT NULL DEFAULT 'NORMAL' CHECK (risk_level IN ('NORMAL', 'HIGH')),
  wp_ref TEXT,
  padlock_code TEXT,
  lock_status TEXT NOT NULL DEFAULT 'NONE'
    CHECK (lock_status IN ('NONE', 'LOCKED', 'UNLOCKED')),
  assessor_id TEXT,
  assessor_name TEXT NOT NULL,
  assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unlocked_by TEXT,
  unlocked_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_loto_logs_work_order
  ON loto_logs (tenant_id, work_order_id, assessed_at DESC);

-- 3) spare_parts: ทะเบียนอะไหล่คงคลัง
CREATE TABLE IF NOT EXISTS spare_parts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  part_name TEXT NOT NULL,
  category TEXT,
  unit TEXT NOT NULL DEFAULT 'ชิ้น',
  stock_qty NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  min_qty NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (min_qty >= 0),
  unit_cost NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  warehouse_location TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_spare_parts_tenant_sku UNIQUE (tenant_id, sku)
);

CREATE INDEX IF NOT EXISTS idx_spare_parts_tenant_low
  ON spare_parts (tenant_id, stock_qty, min_qty);

-- 4) material_requisitions: ใบเบิกอะไหล่เชื่อมตรงกับใบงาน
CREATE TABLE IF NOT EXISTS material_requisitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  spare_part_id UUID NOT NULL REFERENCES spare_parts(id) ON DELETE RESTRICT,
  req_code TEXT NOT NULL,
  qty_requested NUMERIC(14, 3) NOT NULL CHECK (qty_requested > 0),
  qty_issued NUMERIC(14, 3) NOT NULL DEFAULT 0 CHECK (qty_issued >= 0),
  unit_cost_snapshot NUMERIC(14, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED', 'APPROVED', 'ISSUED', 'RETURNED', 'CANCELLED')),
  requested_by TEXT NOT NULL,
  approved_by TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_material_req_tenant_code UNIQUE (tenant_id, req_code)
);

CREATE INDEX IF NOT EXISTS idx_material_req_work_order
  ON material_requisitions (tenant_id, work_order_id);

-- 5) purchase_requests: คำขอจัดซื้อ PR (Phase 4 Blueprint — ยังไม่เปิดหน้าจอ PR/PO ใน Phase ปัจจุบัน)
CREATE TABLE IF NOT EXISTS purchase_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  work_order_id UUID REFERENCES work_orders(id) ON DELETE SET NULL,
  requisition_id UUID REFERENCES material_requisitions(id) ON DELETE SET NULL,
  pr_code TEXT NOT NULL,
  vendor_name TEXT,
  items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  estimated_total NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (estimated_total >= 0),
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'ORDERED', 'RECEIVED', 'REJECTED')),
  requested_by TEXT NOT NULL,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_purchase_req_tenant_code UNIQUE (tenant_id, pr_code)
);

CREATE INDEX IF NOT EXISTS idx_purchase_req_work_order
  ON purchase_requests (tenant_id, work_order_id, status);

-- 6) finance_transactions: รายการบัญชี/ต้นทุนผูกกับใบงาน (Phase 4 Blueprint — ยังไม่เปิดหน้า AP ใน Phase ปัจจุบัน)
CREATE TABLE IF NOT EXISTS finance_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  work_order_id UUID REFERENCES work_orders(id) ON DELETE SET NULL,
  purchase_request_id UUID REFERENCES purchase_requests(id) ON DELETE SET NULL,
  tx_code TEXT NOT NULL,
  tx_type TEXT NOT NULL CHECK (tx_type IN ('PART_COST', 'LABOR_COST', 'VENDOR_AP', 'CUSTOMER_AR', 'ADJUSTMENT')),
  amount NUMERIC(14, 2) NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'THB',
  status TEXT NOT NULL DEFAULT 'POSTED'
    CHECK (status IN ('PENDING', 'POSTED', 'PAID', 'VOID')),
  reference_no TEXT,
  recorded_by TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_finance_tx_tenant_code UNIQUE (tenant_id, tx_code)
);

CREATE INDEX IF NOT EXISTS idx_finance_tx_work_order
  ON finance_transactions (tenant_id, work_order_id, recorded_at DESC);

-- 7) service_reports: รายงานปิดงานบริการ ลายเซ็น และเอกสาร PDF
CREATE TABLE IF NOT EXISTS service_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  work_order_id UUID NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  report_code TEXT NOT NULL,
  root_cause TEXT,
  resolution_summary TEXT NOT NULL,
  before_photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  after_photo_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  customer_signature_url TEXT,
  signed_by_name TEXT,
  signed_at TIMESTAMPTZ,
  pdf_url TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_service_reports_tenant_code UNIQUE (tenant_id, report_code)
);

CREATE INDEX IF NOT EXISTS idx_service_reports_work_order
  ON service_reports (tenant_id, work_order_id);

-- =============================================================================
-- Row-Level Security (RLS) Multi-Tenant Isolation Policies (Phase 4 Ready)
-- =============================================================================
ALTER TABLE work_orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_work_orders ON work_orders;
CREATE POLICY tenant_isolation_work_orders ON work_orders
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE loto_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_loto_logs ON loto_logs;
CREATE POLICY tenant_isolation_loto_logs ON loto_logs
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE spare_parts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_spare_parts ON spare_parts;
CREATE POLICY tenant_isolation_spare_parts ON spare_parts
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE material_requisitions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_material_requisitions ON material_requisitions;
CREATE POLICY tenant_isolation_material_requisitions ON material_requisitions
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE purchase_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_purchase_requests ON purchase_requests;
CREATE POLICY tenant_isolation_purchase_requests ON purchase_requests
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE finance_transactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_finance_transactions ON finance_transactions;
CREATE POLICY tenant_isolation_finance_transactions ON finance_transactions
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE service_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_service_reports ON service_reports;
CREATE POLICY tenant_isolation_service_reports ON service_reports
  USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

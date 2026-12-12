-- Database RLS Isolation Verification Test (Run in Staging/CI)
BEGIN;
  -- จำลองตั้งค่า Tenant A
  SET LOCAL app.current_tenant_id = '11111111-1111-4111-8111-111111111111';
  INSERT INTO assets (tenant_id, asset_code, name, category)
  VALUES ('11111111-1111-4111-8111-111111111111', 'TEST-A-01', 'Pump Tenant A', 'MECHANICAL');

  -- สลับสิทธิ์เป็น Tenant B และพยายามอ่านข้อมูลของ Tenant A
  SET LOCAL app.current_tenant_id = '22222222-2222-4222-8222-222222222222';
  DO $$
  DECLARE
    leaked_count INTEGER;
  BEGIN
    SELECT COUNT(*) INTO leaked_count FROM assets WHERE asset_code = 'TEST-A-01';
    IF leaked_count > 0 THEN
      RAISE EXCEPTION 'CRITICAL RLS FAILURE: Tenant B can read Tenant A data!';
    END IF;
  END $$;
ROLLBACK;

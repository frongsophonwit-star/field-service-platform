import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PostgresCoreAdapter,
  SheetsCoreAdapter,
  clampCacheTtlMs,
  createCoreDataAdapter,
  formatSafeCsvCell,
  preventFormulaInjection,
  sanitizeOutboundRecord,
  sanitizeSafeEvidenceImageUrl,
  sanitizeUtf8Strict,
  type KeyValueStorage,
} from './coreDataAdapter';

function createMemoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => (data.has(k) ? data.get(k)! : null),
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

test('sanitizeUtf8Strict strips control chars, BiDi overrides, and unpaired surrogates while preserving Thai UTF-8', () => {
  const dirty = '\uFEFF\u0000บริษัท\u0007 เทคโฟลว์\u202E\uD800 จำกัด\u007F';
  const cleaned = sanitizeUtf8Strict(dirty);
  assert.equal(cleaned, 'บริษัท เทคโฟลว์ จำกัด');
});

test('preventFormulaInjection neutralizes =, +, -, @ prefixes including leading spaces', () => {
  assert.equal(preventFormulaInjection('=HYPERLINK("http://evil")'), '\'=HYPERLINK("http://evil")');
  assert.equal(preventFormulaInjection('+cmd|"/C calc"!A0'), '\'+cmd|"/C calc"!A0');
  assert.equal(preventFormulaInjection('-2+3+cmd'), '\'-2+3+cmd');
  assert.equal(preventFormulaInjection('  @SUM(A1:A5)'), '\'@SUM(A1:A5)');
  assert.equal(preventFormulaInjection('บจก. เอเพ็กซ์'), 'บจก. เอเพ็กซ์');
});

test('sanitizeOutboundRecord recursively sanitizes nested objects/arrays and strips prototype pollution keys', () => {
  const payload = JSON.parse(
    '{"name":"=SUM(1,2)","nested":{"note":"+123","items":["@evil","ok"]},"__proto__":{"polluted":true}}'
  ) as Record<string, unknown>;
  const safe = sanitizeOutboundRecord(payload);
  assert.equal(safe.name, "'=SUM(1,2)");
  assert.deepEqual(safe.nested, { note: "'+123", items: ["'@evil", 'ok'] });
  assert.equal(Object.prototype.hasOwnProperty.call(safe, '__proto__'), false);
});

test('formatSafeCsvCell protects CSV cells from formula injection and escapes quotes', () => {
  assert.equal(formatSafeCsvCell('=1+1'), `"'=1+1"`);
  assert.equal(formatSafeCsvCell('Say "Hi"'), `"Say ""Hi"""`);
});

test('clampCacheTtlMs enforces 30s to 60s window', () => {
  assert.equal(clampCacheTtlMs(5_000), 30_000);
  assert.equal(clampCacheTtlMs(45_000), 45_000);
  assert.equal(clampCacheTtlMs(120_000), 60_000);
});

test('SheetsCoreAdapter caches listTenants within TTL and invalidates after mutation + appends audit event', async () => {
  let now = 1_700_000_000_000;
  let fetchCalls = 0;

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    fetchCalls += 1;

    if (url.endsWith('/api/owner/tenants') && (!init?.method || init.method === 'GET')) {
      return new Response(
        JSON.stringify({
          tenants: [
            {
              id: 'TNT-001',
              label: 'Apex Co.',
              gasWebAppUrl: 'https://script.google.com/macros/s/abc/exec',
              addedAt: '2026-01-01',
            },
          ],
          hasEnvOwnerKey: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.endsWith('/api/audit-logs')) {
      return new Response(JSON.stringify({ auditLogs: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const storage = createMemoryStorage();
  const adapter = new SheetsCoreAdapter({
    authToken: 'test-token',
    envMode: 'DEV',
    cacheTtlMs: 45_000,
    fetchImpl: mockFetch,
    storage,
    nowFn: () => now,
  });

  const first = await adapter.listTenants();
  assert.equal(first.fromCache, false);
  assert.equal(first.tenants.length, 1);
  assert.equal(fetchCalls, 1);

  // Within 45s TTL -> served from cache without calling fetch again
  now += 20_000;
  const second = await adapter.listTenants();
  assert.equal(second.fromCache, true);
  assert.equal(fetchCalls, 1);

  // Toggling app flag records an immutable audit event
  const updatedState = await adapter.setTenantAppFlag(
    {
      tenant: first.tenants[0],
      appKey: 'obd2',
      enabled: true,
    },
    { id: 'USR-1', name: 'Owner', role: 'SUPER_ADMIN' }
  );
  assert.equal(updatedState.flags.obd2, true);

  const audit = await adapter.listAuditLogs({ forceRefresh: true });
  assert.equal(audit.logs.length, 1);
  assert.equal(audit.logs[0].action, 'TENANT_APP_ENABLE');
  assert.equal(audit.logs[0].tenantId, 'TNT-001');

  // After TTL expires -> refetches
  now += 46_000;
  const third = await adapter.listTenants();
  assert.equal(third.fromCache, false);
  assert.equal(fetchCalls, 3); // +1 for /api/audit-logs, +1 for expired /api/owner/tenants
});

test('createCoreDataAdapter factory switches cleanly between SheetsCoreAdapter and PostgresCoreAdapter', async () => {
  const sheets = createCoreDataAdapter({ kind: 'GOOGLE_SHEETS', authToken: 't', envMode: 'DEV' });
  assert.equal(sheets.kind, 'GOOGLE_SHEETS');
  assert.equal(sheets instanceof SheetsCoreAdapter, true);

  const pg = createCoreDataAdapter({ kind: 'POSTGRESQL', authToken: 't', envMode: 'PROD' });
  assert.equal(pg.kind, 'POSTGRESQL');
  assert.equal(pg instanceof PostgresCoreAdapter, true);
  assert.equal(pg.getConnectorDescriptor().status, 'STANDBY');

  const ping = await pg.pingConnector();
  assert.equal(ping.ok, false);
  assert.match(ping.message, /Standby\/Stub/);
});

test('SheetsCoreAdapter PIN Governance & Role Change record Append-Only Audit Logs with zero plaintext PIN leakage', async () => {
  const storage = createMemoryStorage();
  const mockFetch = (async () =>
    new Response(JSON.stringify({ auditLogs: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const adapter = new SheetsCoreAdapter({
    authToken: 'local-jwt-usr-PRES-01',
    envMode: 'DEV',
    fetchImpl: mockFetch,
    storage,
    nowFn: () => 1_750_000_000_000,
  });

  // 1. Dept Head creates a staff member WITHOUT setting PIN directly and submits a PIN reset request
  const chiefActor = { id: 'CHIEF-01', name: 'หัวหน้าช่างอาคาร', role: 'CHIEF_ENG' };
  const createdStaff = await adapter.createUser(
    {
      name: 'ช่างใหม่ แผนกไฟฟ้า',
      createWithoutPin: true,
      role: 'STAFF',
      department: 'แผนกช่างอาคาร (MEP)',
    },
    chiefActor
  );
  assert.equal(createdStaff.hasPin, false);
  assert.equal(createdStaff.pinStatus, 'UNSET');

  const req = await adapter.submitPinResetRequest(
    {
      targetUserId: createdStaff.id,
      targetUserName: createdStaff.name,
      targetDepartment: createdStaff.department,
      reason: 'พนักงานใหม่เริ่มงานกะเช้า ยังไม่มีรหัส PIN',
    },
    chiefActor
  );
  assert.equal(req.status, 'PENDING');

  // 2. Owner/President approves request & issues 15-min Temporary Reset PIN
  const presidentActor = { id: 'PRES-01', name: 'ประธานบริษัท', role: 'PRESIDENT' };
  const issued = await adapter.issueTemporaryResetPin(
    {
      targetUserId: createdStaff.id,
      targetUserName: createdStaff.name,
      reason: 'อนุมัติคำขอจากหัวหน้าช่างอาคาร',
      requestId: req.id,
    },
    presidentActor
  );
  assert.match(issued.temporaryPin, /^\d{4,6}$/);
  assert.equal(issued.ttlMinutes, 15);

  // 3. Manager promotes staff to TENANT_ADMIN (records beforeRole -> afterRole)
  const managerActor = { id: 'MGR-01', name: 'ผู้จัดการอาคาร', role: 'MANAGER' };
  await adapter.updateUserRoleAndStatus(
    createdStaff.id,
    { role: 'TENANT_ADMIN', reason: 'เลื่อนตำแหน่งหัวหน้าชุด' },
    managerActor
  );

  // 4. Personal PIN change audit
  await adapter.recordPersonalPinChangeAudit(
    {
      targetUserId: createdStaff.id,
      targetUserName: createdStaff.name,
      syncMode: 'LOCAL_DEVICE_ONLY',
      clearedTemporaryPin: true,
    },
    { id: createdStaff.id, name: createdStaff.name, role: 'TECH' }
  );

  const auditRes = await adapter.listAuditLogs({ forceRefresh: true });
  const actions = auditRes.logs.map((l) => l.action);
  assert.equal(actions.includes('PIN_RESET_REQUEST'), true);
  assert.equal(actions.includes('PIN_RESET_REQUEST_APPROVE'), true);
  assert.equal(actions.includes('USER_ROLE_UPDATE'), true);
  assert.equal(actions.includes('PIN_TEMP_REPLACED_SELF'), true);

  const roleUpdateLog = auditRes.logs.find((l) => l.action === 'USER_ROLE_UPDATE');
  assert.match(roleUpdateLog?.summary || '', /STAFF -> TENANT_ADMIN/);
  assert.equal(roleUpdateLog?.reason, 'เลื่อนตำแหน่งหัวหน้าชุด');

  // Zero plaintext PIN anywhere in Audit Log!
  const serializedAudit = JSON.stringify(auditRes.logs);
  assert.equal(
    serializedAudit.includes(issued.temporaryPin),
    false,
    'Audit logs must NEVER contain plaintext temporary PIN'
  );
});

test('sanitizeSafeEvidenceImageUrl accepts safe raster data/https URLs and blocks XSS vectors', () => {
  assert.equal(
    sanitizeSafeEvidenceImageUrl('https://cdn.example.com/tools/clamp.jpg'),
    'https://cdn.example.com/tools/clamp.jpg'
  );
  assert.equal(
    sanitizeSafeEvidenceImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
    'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
  );
  assert.equal(sanitizeSafeEvidenceImageUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeSafeEvidenceImageUrl('data:text/html,<script>alert(1)</script>'), undefined);
  assert.equal(sanitizeSafeEvidenceImageUrl('data:image/svg+xml;base64,PHN2Zz4='), undefined);
});

test('SheetsCoreAdapter createToolRequisition stores in 12_safety_measurements_log with idempotency_key and Append-Only Audit Log', async () => {
  const storage = createMemoryStorage();
  const mockFetch = (async () =>
    new Response(JSON.stringify({ auditLogs: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const adapter = new SheetsCoreAdapter({
    authToken: 'local-jwt-usr-TECH-01',
    envMode: 'DEV',
    fetchImpl: mockFetch,
    storage,
    nowFn: () => Date.parse('2026-12-13T03:30:00.000Z'),
  });
  const actor = { id: 'TECH-01', name: 'ช่างสมชาย', role: 'TECH' };

  // Unsafe URL rejected
  await assert.rejects(
    () =>
      adapter.createToolRequisition(
        {
          toolCode: 'TOOL-MM-01',
          toolName: 'คลิปแอมป์ Fluke 376',
          requesterName: 'ช่างสมชาย',
          jobOrBuilding: 'REP-1001 อาคาร A',
          quantity: 1,
          borrowDate: '2026-12-13',
          dueReturnDate: '2026-12-14',
          evidencePhotoUrl: 'javascript:alert(1)',
        },
        actor
      ),
    /ไม่ปลอดภัย/
  );

  // Due return date before borrow date rejected
  await assert.rejects(
    () =>
      adapter.createToolRequisition(
        {
          toolCode: 'TOOL-MM-01',
          toolName: 'คลิปแอมป์ Fluke 376',
          requesterName: 'ช่างสมชาย',
          jobOrBuilding: 'REP-1001 อาคาร A',
          quantity: 1,
          borrowDate: '2026-12-15',
          dueReturnDate: '2026-12-13',
        },
        actor
      ),
    /กำหนดคืน/
  );

  // Valid creation + compressed raster data URL
  const created = await adapter.createToolRequisition(
    {
      toolCode: 'TOOL-MM-01',
      toolName: 'คลิปแอมป์ Fluke 376',
      requesterName: 'ช่างสมชาย',
      jobOrBuilding: 'REP-1001 อาคาร A',
      quantity: 2,
      unit: 'ชุด',
      borrowDate: '2026-12-13',
      dueReturnDate: '2026-12-15',
      evidencePhotoUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      idempotencyKey: 'TOOLREQ-DEDUP-001',
    },
    actor
  );
  assert.equal(created.deduplicated, false);
  assert.equal(created.record.status, 'ISSUED');
  assert.equal(created.record.idempotencyKey, 'TOOLREQ-DEDUP-001');

  // Replay with same idempotency_key deduplicates cleanly
  const replay = await adapter.createToolRequisition(
    {
      toolCode: 'TOOL-MM-01',
      toolName: 'คลิปแอมป์ Fluke 376',
      requesterName: 'ช่างสมชาย',
      jobOrBuilding: 'REP-1001 อาคาร A',
      quantity: 2,
      borrowDate: '2026-12-13',
      dueReturnDate: '2026-12-15',
      idempotencyKey: 'TOOLREQ-DEDUP-001',
    },
    actor
  );
  assert.equal(replay.deduplicated, true);
  assert.equal(replay.record.id, created.record.id);

  // Verify stored in Tab 12 (12_safety_measurements_log)
  const safetyLogs = await adapter.listSafetyMeasurementLogs({
    recordType: 'TOOL_REQUISITION',
    forceRefresh: true,
  });
  assert.equal(safetyLogs.records.length, 1);
  assert.equal(safetyLogs.records[0].idempotency_key, 'TOOLREQ-DEDUP-001');

  // Mark returned & check audit log
  const ret = await adapter.markToolRequisitionReturned(
    { requisitionId: created.record.id, returnNote: 'สภาพสมบูรณ์' },
    actor
  );
  assert.equal(ret.record.status, 'RETURNED');

  const audits = await adapter.listAuditLogs({ forceRefresh: true });
  const actions = audits.logs.map((l) => l.action);
  assert.equal(actions.includes('TOOL_REQUISITION_CREATED'), true);
  assert.equal(actions.includes('TOOL_REQUISITION_RETURNED'), true);
});

test('SheetsCoreAdapter upsertStockProduct validates duplicates, surfaces real API errors, and supports Local Fallback + idempotency_key', async () => {
  const storage = createMemoryStorage();
  const baseProducts = [
    {
      sku: 'EL-CB20',
      name: 'เบรกเกอร์ 20A',
      category: 'ระบบไฟฟ้า',
      branch: 'สาขาหลัก',
      unit: 'ตัว',
      cost: 120,
      price: 180,
      qty: 10,
      min: 3,
    },
  ];
  const actor = { id: 'USR-ADMIN', name: 'ผู้ดูแลระบบ', role: 'Admin' };

  // 1. Local Fallback auth token adds item cleanly + deduplicates on idempotencyKey
  const localAdapter = new SheetsCoreAdapter({
    authToken: 'local-jwt-usr-ADMIN',
    envMode: 'DEV',
    storage,
    nowFn: () => Date.parse('2026-12-13T04:00:00.000Z'),
  });

  // Duplicate SKU blocked
  await assert.rejects(
    () =>
      localAdapter.upsertStockProduct(
        {
          product: {
            sku: 'el-cb20',
            name: 'สินค้าใหม่',
            category: 'ระบบไฟฟ้า',
            branch: 'สาขาหลัก',
            unit: 'ตัว',
            cost: 100,
            price: 150,
            qty: 5,
            min: 2,
          },
          existingProducts: baseProducts,
          existingTransactions: [],
        },
        actor
      ),
    /รหัสอะไหล่ \(SKU\)/
  );

  // Duplicate Name blocked
  await assert.rejects(
    () =>
      localAdapter.upsertStockProduct(
        {
          product: {
            sku: 'EL-CB25',
            name: 'เบรกเกอร์ 20A',
            category: 'ระบบไฟฟ้า',
            branch: 'สาขาหลัก',
            unit: 'ตัว',
            cost: 100,
            price: 150,
            qty: 5,
            min: 2,
          },
          existingProducts: baseProducts,
          existingTransactions: [],
        },
        actor
      ),
    /ชื่ออะไหล่/
  );

  const added = await localAdapter.upsertStockProduct(
    {
      product: {
        sku: 'AC-CAP35',
        name: 'คาปาซิเตอร์ 35uF',
        category: 'เครื่องปรับอากาศ',
        branch: 'สาขาหลัก',
        unit: 'ชิ้น',
        cost: 85,
        price: 150,
        qty: 12,
        min: 4,
      },
      existingProducts: baseProducts,
      existingTransactions: [],
      idempotencyKey: 'REQ-STOCK-ADD-01',
    },
    actor
  );
  assert.equal(added.mode, 'LOCAL_FALLBACK');
  assert.equal(added.deduplicated, false);
  assert.equal(added.products.length, 2);
  assert.equal(added.transactions.length, 1);
  assert.equal(added.transactions[0].type, 'IN');

  // Same idempotencyKey -> deduplicated without duplicating row
  const deduped = await localAdapter.upsertStockProduct(
    {
      product: {
        sku: 'AC-CAP35',
        name: 'คาปาซิเตอร์ 35uF',
        category: 'เครื่องปรับอากาศ',
        branch: 'สาขาหลัก',
        unit: 'ชิ้น',
        cost: 85,
        price: 150,
        qty: 12,
        min: 4,
      },
      existingProducts: baseProducts,
      existingTransactions: [],
      idempotencyKey: 'REQ-STOCK-ADD-01',
    },
    actor
  );
  assert.equal(deduped.deduplicated, true);

  // 2. Real backend validation error is surfaced directly (not masked)
  const failingFetch = (async () =>
    new Response(JSON.stringify({ error: 'SKU นี้ถูกสงวนสิทธิ์โดยคลังกลาง' }), {
      status: 409,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;

  const backendAdapter = new SheetsCoreAdapter({
    authToken: 'real-server-token-abc',
    envMode: 'DEV',
    fetchImpl: failingFetch,
    storage,
  });

  await assert.rejects(
    () =>
      backendAdapter.upsertStockProduct(
        {
          product: {
            sku: 'RSV-001',
            name: 'อะไหล่สำรอง',
            category: 'ทั่วไป',
            branch: 'สาขาหลัก',
            unit: 'ชิ้น',
            cost: 10,
            price: 20,
            qty: 1,
            min: 0,
          },
          existingProducts: baseProducts,
          existingTransactions: [],
        },
        actor
      ),
    /SKU นี้ถูกสงวนสิทธิ์โดยคลังกลาง/
  );
});

test('SheetsCoreAdapter saveShiftRosterBatch falls back cleanly to Local Device Only on HTTP 200 text/html response', async () => {
  const storage = createMemoryStorage();
  const staticHostHtmlFetch = (async () =>
    new Response('<!doctype html><html><body>SPA Shell</body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html; charset=utf-8' },
    })) as typeof fetch;

  const adapter = new SheetsCoreAdapter({
    authToken: 'real-server-token-static-host',
    envMode: 'DEV',
    fetchImpl: staticHostHtmlFetch,
    storage,
    nowFn: () => Date.parse('2026-12-13T05:00:00.000Z'),
  });

  const cacheKey = 'galaxy_shift_rosters_2026-12-16_2027-01-15';
  const result = await adapter.saveShiftRosterBatch(
    [
      {
        employeeId: 'EMP-01',
        employeeName: 'ช่างสมชาย',
        department: 'ฝ่ายอาคาร',
        workDate: '2026-12-16',
        shiftCode: 'M',
        valid: true,
      },
      {
        employeeId: 'EMP-02',
        employeeName: 'ช่างวิชัย',
        department: 'ฝ่ายอาคาร',
        workDate: '2026-12-16',
        shiftCode: 'B1',
        valid: true,
      },
    ],
    { id: 'ADM-01', name: 'หัวหน้าช่าง', role: 'Admin' },
    { storageCacheKey: cacheKey }
  );

  assert.equal(result.mode, 'LOCAL_DEVICE_ONLY');
  assert.equal(result.syncLabel, 'Local Device Only');
  assert.equal(result.upsertedCount, 2);
  assert.equal(result.gasSynced, false);

  const cached = JSON.parse(storage.getItem(cacheKey) || '{}') as Record<string, string>;
  assert.equal(cached['EMP-01__2026-12-16'], 'M');
  assert.equal(cached['EMP-02__2026-12-16'], 'B1');

  const audits = await adapter.listAuditLogs({ forceRefresh: true });
  assert.ok(
    audits.logs.some((a) => a.action === 'SHIFT_ROSTER_IMPORT_LOCAL'),
    'must record SHIFT_ROSTER_IMPORT_LOCAL audit event'
  );
});

test('SheetsCoreAdapter createToolRequisition records MANUAL_FALLBACK and requisitionId in 12_safety_measurements_log & Audit Log', async () => {
  const storage = createMemoryStorage();
  const adapter = new SheetsCoreAdapter({
    authToken: 'local-jwt-usr-TECH',
    envMode: 'DEV',
    storage,
    nowFn: () => Date.parse('2026-12-13T06:00:00.000Z'),
  });

  const created = await adapter.createToolRequisition(
    {
      requisitionId: 'TRQ-20261213-009',
      toolCode: 'TL-MM-09',
      toolName: 'มัลติมิเตอร์ดิจิทัล',
      toolCategory: 'เครื่องมือวัดและทดสอบ',
      requesterName: 'ช่างเอกชัย',
      borrowerDepartment: 'ฝ่ายอาคาร',
      jobOrBuilding: 'REP-2048 อาคาร B',
      quantity: 2,
      unit: 'เครื่อง',
      borrowDate: '2026-12-13',
      borrowedAt: '2026-12-13T06:00:00.000Z',
      dueReturnDate: '2026-12-13',
      dueReturnTime: '17:00',
      evidencePhotoUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      scanConfidence: 42,
      identificationMode: 'MANUAL_FALLBACK',
      idempotencyKey: 'TOOLREQ-FALLBACK-009',
    },
    { id: 'TECH-09', name: 'ช่างเอกชัย', role: 'TECH' }
  );

  assert.equal(created.deduplicated, false);
  assert.equal(created.record.requisitionId, 'TRQ-20261213-009');
  assert.equal(created.record.identificationMode, 'MANUAL_FALLBACK');
  assert.equal(created.record.scanConfidence, 42);
  assert.equal(created.record.borrowerDepartment, 'ฝ่ายอาคาร');

  const audits = await adapter.listAuditLogs({ forceRefresh: true });
  const fallbackAudit = audits.logs.find(
    (a) => a.action === 'TOOL_REQUISITION_MANUAL_FALLBACK'
  );
  assert.ok(fallbackAudit, 'must append TOOL_REQUISITION_MANUAL_FALLBACK audit event');
  assert.match(fallbackAudit.summary, /MANUAL_FALLBACK/);
  assert.match(fallbackAudit.summary, /TRQ-20261213-009/);
});

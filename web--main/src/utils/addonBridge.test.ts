import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_URL_RETURN_LENGTH,
  StorageAdapter,
  bindStandalonePayloadToJob,
  buildAddonDeepLink,
  buildIdempotencyKey,
  buildReturnToStaffUrl,
  createFieldDiagPayload,
  createObd2Payload,
  decodePayloadFromUrl,
  deserializeAddonPayload,
  enqueueStandaloneAddonPayload,
  formatAddonResultForWorkOrderLog,
  loadStandaloneAddonQueue,
  markStandaloneRecordLinked,
  parseAddonLaunchParams,
  serializeAddonPayload,
  validateAddonSyncPayload,
  validateSafeBridgeUrl,
} from './addonBridge';
import {
  DEFAULT_STAFF_TENANT_ID,
  applyAddonSyncPayloadToStaffState,
  createInitialStaffDemoState,
} from './staffLiveDemoLogic';

function createMemoryStorage(): StorageAdapter {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

test('creates, validates, serializes, and deserializes a linked field_diag payload', () => {
  const created = createFieldDiagPayload({
    mode: 'linked',
    context: {
      tenant_id: DEFAULT_STAFF_TENANT_ID,
      job_id: 'WO-2569-104',
      work_category: 'ระบบแอร์',
      asset_type: 'เครื่องปรับอากาศ Split Type',
      initial_symptom: 'แอร์ไม่เย็น คอมเพรสเซอร์ตัดบ่อย',
      asset_label: 'FCU ห้อง 504',
      location: 'อาคาร A ชั้น 5',
    },
    result: {
      preliminary_cause: 'Capacitor คอยล์ร้อนเสื่อมค่าทำให้คอมเพรสเซอร์ออกตัวไม่ไหว',
      next_checkpoints: ['วัดค่าไมโครฟารัด Capacitor', 'ตรวจกระแสคอมเพรสเซอร์ขณะเดินเครื่อง'],
      recommended_parts: [
        { part_code: 'SP-AC-008', part_name: 'Capacitor 35uF 450V', quantity: 1 },
      ],
      recommended_checklist: ['ตัดเบรกเกอร์ก่อนปลดสาย', 'ทดสอบอุณหภูมิลมออกหลังเปลี่ยน'],
      media_urls: ['https://cdn.example.com/photos/cap-504.jpg'],
      technician_notes: 'วัดค่าได้ 18uF ต่ำกว่าสเปก 35uF',
      severity: 'HIGH',
    },
  });

  assert.equal(created.ok, true);
  assert.ok(created.value);
  assert.equal(created.value.meta.schema_version, '1.0');
  assert.equal(created.value.meta.source_module, 'field_diag');
  assert.equal(created.value.meta.mode, 'linked');

  const serialized = serializeAddonPayload(created.value, true);
  assert.equal(serialized.ok, true);
  assert.ok(serialized.value);

  const deserialized = deserializeAddonPayload(serialized.value);
  assert.equal(deserialized.ok, true);
  assert.deepEqual(deserialized.value, created.value);

  const summary = formatAddonResultForWorkOrderLog(created.value);
  assert.match(summary, /\[ผลวิเคราะห์หน้างาน\]/);
  assert.match(summary, /Capacitor 35uF 450V x1/);
});

test('creates and validates a linked obd2 payload with DTC codes and key metrics', () => {
  const created = createObd2Payload({
    mode: 'linked',
    context: {
      tenant_id: DEFAULT_STAFF_TENANT_ID,
      job_id: 'WO-2569-105',
      work_category: 'ซ่อมบำรุงยานยนต์',
      asset_type: 'รถจักรยานยนต์หัวฉีด PGM-FI',
      initial_symptom: 'ไฟ MIL กระพริบ เร่งสะดุดช่วงรอบกลาง',
    },
    result: {
      protocol: 'ISO 14230-4 KWP / Honda DLC',
      vehicle_label: 'Honda PCX 160 (2024)',
      dtc_codes: [
        {
          code: 'P0122',
          mil_blink: '8 ครั้งสั้น',
          description: 'TPS Sensor Voltage Low',
          severity: 'HIGH',
        },
      ],
      key_metrics: [
        { label: 'Battery', value: '12.6', unit: 'V', status: 'NORMAL' },
        { label: 'TPS Voltage', value: '0.18', unit: 'V', status: 'FAULT' },
      ],
      inspection_notes: 'ปลั๊กเซ็นเซอร์เรือนลิ้นเร่งหลวมและค่าแรงดันต่ำกว่าเกณฑ์',
      recommended_parts: [{ part_code: 'TPS-160', part_name: 'ชุดเซ็นเซอร์ TPS', quantity: 1 }],
      recommended_checkpoints: ['เช็กสายไฟ 5V จากกล่อง ECM', 'รีเซ็ต ECM หลังเปลี่ยนอะไหล่'],
    },
  });

  assert.equal(created.ok, true);
  assert.ok(created.value);
  assert.equal(created.value.meta.source_module, 'obd2');
  assert.equal(created.value.obd2.dtc_codes[0].code, 'P0122');

  const summary = formatAddonResultForWorkOrderLog(created.value);
  assert.match(summary, /\[ผลสแกน OBD2 · Honda PCX 160 \(2024\)\]/);
  assert.match(summary, /P0122/);
});

test('rejects malformed payloads, missing job_id in linked mode, prototype keys, and unsafe media URLs', () => {
  // Missing job_id in linked mode
  const missingJob = createFieldDiagPayload({
    mode: 'linked',
    context: {
      tenant_id: DEFAULT_STAFF_TENANT_ID,
      job_id: null,
      work_category: 'ระบบแอร์',
      asset_type: 'FCU',
      initial_symptom: 'น้ำหยด',
    },
    result: {
      preliminary_cause: 'ท่อน้ำทิ้งตัน',
      next_checkpoints: [],
      recommended_parts: [],
      recommended_checklist: [],
      media_urls: [],
      technician_notes: '',
    },
  });
  assert.equal(missingJob.ok, false);
  assert.equal(missingJob.code, 'MISSING_JOB_ID');

  // Unsafe media URL (javascript: and image/svg+xml)
  const unsafeMediaJs = createFieldDiagPayload({
    mode: 'standalone',
    context: {
      tenant_id: DEFAULT_STAFF_TENANT_ID,
      job_id: null,
      work_category: 'ระบบไฟฟ้า',
      asset_type: 'MDB',
      initial_symptom: 'เบรกเกอร์ทริป',
    },
    result: {
      preliminary_cause: 'โหลดเกิน',
      next_checkpoints: [],
      recommended_parts: [],
      recommended_checklist: [],
      media_urls: ['javascript:alert(1)'],
      technician_notes: '',
    },
  });
  assert.equal(unsafeMediaJs.ok, false);
  assert.equal(unsafeMediaJs.code, 'UNSAFE_URL');

  const unsafeMediaSvg = createFieldDiagPayload({
    mode: 'standalone',
    context: {
      tenant_id: DEFAULT_STAFF_TENANT_ID,
      job_id: null,
      work_category: 'ระบบไฟฟ้า',
      asset_type: 'MDB',
      initial_symptom: 'เบรกเกอร์ทริป',
    },
    result: {
      preliminary_cause: 'โหลดเกิน',
      next_checkpoints: [],
      recommended_parts: [],
      recommended_checklist: [],
      media_urls: ['data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='],
      technician_notes: '',
    },
  });
  assert.equal(unsafeMediaSvg.ok, false);
  assert.equal(unsafeMediaSvg.code, 'UNSAFE_URL');

  // Prototype pollution key in raw JSON
  const polluted = deserializeAddonPayload(
    '{"__proto__":{"polluted":true},"meta":{"schema_version":"1.0"}}'
  );
  assert.equal(polluted.ok, false);
  assert.equal(polluted.code, 'SCHEMA_INVALID');

  // Invalid UUID / timestamp
  const badMeta = validateAddonSyncPayload({
    meta: {
      schema_version: '1.0',
      event_id: 'not-a-uuid',
      idempotency_key: 'idem:tenant:job:field_diag:abc',
      created_at: 'not-a-date',
      source_module: 'field_diag',
      mode: 'standalone',
    },
    context: {
      tenant_id: DEFAULT_STAFF_TENANT_ID,
      job_id: null,
      work_category: 'ระบบแอร์',
      asset_type: 'แอร์',
      initial_symptom: 'ไม่เย็น',
    },
    field_diag: {
      preliminary_cause: 'ทดสอบ',
      next_checkpoints: [],
      recommended_parts: [],
      recommended_checklist: [],
      media_urls: [],
      technician_notes: '',
    },
  });
  assert.equal(badMeta.ok, false);
  assert.equal(badMeta.code, 'SCHEMA_INVALID');
});

test('deep link builder and parser preserve context, block unsafe URLs, and fall back to standalone when job_id is absent', () => {
  const built = buildAddonDeepLink({
    targetBaseUrl: 'https://addons.example.com/field-diag',
    sourceModule: 'field_diag',
    context: {
      tenant_id: DEFAULT_STAFF_TENANT_ID,
      job_id: 'WO-2569-104',
      work_category: 'ระบบแอร์',
      asset_type: 'Split Type',
      initial_symptom: 'มีน้ำแข็งเกาะท่อ',
      asset_label: 'AC-504',
      location: 'ชั้น 5 ห้อง 504',
    },
    returnUrl: 'https://staff.example.com/work-orders',
    allowedTargetOrigins: ['https://addons.example.com'],
    allowedReturnOrigins: ['https://staff.example.com'],
  });

  assert.equal(built.ok, true);
  assert.ok(built.value);

  const parsedUrl = new URL(built.value);
  const parsed = parseAddonLaunchParams(parsedUrl.search, 'field_diag', {
    allowedReturnOrigins: ['https://staff.example.com'],
  });
  assert.equal(parsed.mode, 'linked');
  assert.equal(parsed.source_module, 'field_diag');
  assert.equal(parsed.context.job_id, 'WO-2569-104');
  assert.equal(parsed.context.tenant_id, DEFAULT_STAFF_TENANT_ID);
  assert.equal(parsed.return_url, 'https://staff.example.com/work-orders');

  // Standalone fallback when opened directly with no query params
  const standaloneLaunch = parseAddonLaunchParams('', 'obd2');
  assert.equal(standaloneLaunch.mode, 'standalone');
  assert.equal(standaloneLaunch.context.job_id, null);
  assert.equal(standaloneLaunch.source_module, 'obd2');

  // Unsafe URL blocking
  assert.equal(validateSafeBridgeUrl('javascript:alert(1)').ok, false);
  assert.equal(validateSafeBridgeUrl('//evil.example.com/phish').ok, false);
  assert.equal(
    validateSafeBridgeUrl('https://evil.example.com/steal', {
      allowedOrigins: ['https://staff.example.com'],
    }).ok,
    false
  );
});

test('buildReturnToStaffUrl round-trips via URL and switches to clipboard fallback when exceeding max length', () => {
  const smallPayload = createObd2Payload({
    mode: 'linked',
    context: {
      tenant_id: DEFAULT_STAFF_TENANT_ID,
      job_id: 'WO-2569-104',
      work_category: 'ยานยนต์',
      asset_type: 'มอเตอร์ไซค์',
      initial_symptom: 'เร่งไม่ขึ้น',
    },
    result: {
      dtc_codes: [{ code: 'P0107', description: 'MAP Sensor Low', severity: 'MEDIUM' }],
      key_metrics: [{ label: 'Battery', value: '12.5', unit: 'V', status: 'NORMAL' }],
      inspection_notes: 'พบโค้ด P0107',
      recommended_parts: [],
      recommended_checkpoints: ['เช็กท่อแวคคั่ม'],
    },
  });
  assert.equal(smallPayload.ok, true);

  const retSmall = buildReturnToStaffUrl(
    'https://staff.example.com/app',
    smallPayload.value!,
    ['https://staff.example.com']
  );
  assert.equal(retSmall.ok, true);
  assert.equal(retSmall.value?.useClipboardFallback, false);

  const encodedParam = new URL(retSmall.value!.url).searchParams.get('addon_sync');
  assert.ok(encodedParam);
  const decoded = decodePayloadFromUrl(encodedParam);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.value?.meta.event_id, smallPayload.value!.meta.event_id);

  // Oversized payload triggers clipboard fallback cleanly instead of truncating JSON
  const largePayload = createFieldDiagPayload({
    mode: 'linked',
    context: {
      tenant_id: DEFAULT_STAFF_TENANT_ID,
      job_id: 'WO-2569-104',
      work_category: 'ระบบแอร์',
      asset_type: 'Chiller',
      initial_symptom: 'A'.repeat(1600),
    },
    result: {
      preliminary_cause: 'B'.repeat(1600),
      next_checkpoints: Array.from({ length: 10 }, (_, i) => `Checkpoint ${i} ${'C'.repeat(120)}`),
      recommended_parts: [{ part_name: 'Valve', quantity: 1 }],
      recommended_checklist: ['Check 1'],
      media_urls: [],
      technician_notes: 'D'.repeat(1800),
    },
  });
  assert.equal(largePayload.ok, true);

  const retLarge = buildReturnToStaffUrl('https://staff.example.com/app', largePayload.value!);
  assert.equal(retLarge.ok, true);
  assert.equal(retLarge.value?.useClipboardFallback, true);
  assert.ok(retLarge.value!.url.length < MAX_URL_RETURN_LENGTH);
  assert.equal(new URL(retLarge.value!.url).searchParams.get('addon_sync_mode'), 'clipboard');
});

test('applyAddonSyncPayloadToStaffState enforces tenant isolation, idempotency, and merges logs & parts', () => {
  const initialState = createInitialStaffDemoState();
  const targetJobId = initialState.workOrders[0].id;
  const initialLogCount = initialState.workOrders[0].logs.length;

  const idempotencyKey = buildIdempotencyKey({
    tenant_id: DEFAULT_STAFF_TENANT_ID,
    job_id: targetJobId,
    source_module: 'obd2',
    fingerprint: 'scan-p0122-001',
  });

  const payloadRes = createObd2Payload({
    mode: 'linked',
    idempotencyKey,
    context: {
      tenant_id: DEFAULT_STAFF_TENANT_ID,
      job_id: targetJobId,
      work_category: 'ซ่อมบำรุงยานยนต์',
      asset_type: 'รถจักรยานยนต์',
      initial_symptom: 'ไฟเครื่องโชว์',
    },
    result: {
      vehicle_label: 'Yamaha NMAX 155',
      dtc_codes: [{ code: 'P0122', description: 'TPS Low Voltage', severity: 'HIGH' }],
      key_metrics: [{ label: 'Battery', value: '12.4', unit: 'V', status: 'NORMAL' }],
      inspection_notes: 'วัดแรงดัน TPS ได้ 0.2V',
      recommended_parts: [{ part_code: 'TPS-155', part_name: 'เซ็นเซอร์ TPS', quantity: 1 }],
      recommended_checkpoints: ['ตรวจปลั๊กเรือนลิ้นเร่ง'],
    },
  });
  assert.equal(payloadRes.ok, true);

  // 1) First sync succeeds
  const firstApply = applyAddonSyncPayloadToStaffState(
    initialState,
    payloadRes.value!,
    'ช่างสมชาย'
  );
  assert.equal(firstApply.ok, true);
  assert.equal(firstApply.status, 'APPLIED');
  const updatedOrder = firstApply.state.workOrders.find((w) => w.id === targetJobId)!;
  assert.equal(updatedOrder.logs.length, initialLogCount + 1);
  assert.equal(updatedOrder.addonResults?.length, 1);
  assert.ok(
    updatedOrder.recommendedPartsChecklist?.some((line) => line.includes('TPS-155 · เซ็นเซอร์ TPS (x1)'))
  );

  // 2) Duplicate with same idempotency_key is ignored without duplicating logs
  const duplicateKeyRes = applyAddonSyncPayloadToStaffState(
    firstApply.state,
    payloadRes.value!,
    'ช่างสมชาย'
  );
  assert.equal(duplicateKeyRes.ok, true);
  assert.equal(duplicateKeyRes.status, 'DUPLICATE_IGNORED');
  assert.equal(
    duplicateKeyRes.state.workOrders.find((w) => w.id === targetJobId)!.logs.length,
    initialLogCount + 1
  );

  // 3) Duplicate with different idempotency_key but same event_id is also ignored
  const duplicateEventPayload = {
    ...payloadRes.value!,
    meta: {
      ...payloadRes.value!.meta,
      idempotency_key: 'idem:different-key-same-event',
    },
  };
  const duplicateEventRes = applyAddonSyncPayloadToStaffState(
    firstApply.state,
    duplicateEventPayload,
    'ช่างสมชาย'
  );
  assert.equal(duplicateEventRes.ok, true);
  assert.equal(duplicateEventRes.status, 'DUPLICATE_IGNORED');

  // 4) Cross-tenant payload is strictly rejected
  const foreignTenantPayload = createObd2Payload({
    mode: 'linked',
    context: {
      tenant_id: 'tenant-other-company',
      job_id: targetJobId,
      work_category: 'ยานยนต์',
      asset_type: 'มอเตอร์ไซค์',
      initial_symptom: 'ทดสอบข้ามองค์กร',
    },
    result: {
      dtc_codes: [],
      key_metrics: [],
      inspection_notes: 'test',
      recommended_parts: [],
      recommended_checkpoints: [],
    },
  });
  assert.equal(foreignTenantPayload.ok, true);
  const crossTenantRes = applyAddonSyncPayloadToStaffState(
    initialState,
    foreignTenantPayload.value!
  );
  assert.equal(crossTenantRes.ok, false);
  assert.equal(crossTenantRes.status, 'REJECTED');
});

test('Standalone Mode supports offline queue, pending-bind guard, late binding with audit trail, and idempotent sync', () => {
  const storage = createMemoryStorage();
  const initialState = createInitialStaffDemoState();
  const targetJobId = initialState.workOrders[1].id;

  const standalonePayload = createFieldDiagPayload({
    mode: 'standalone',
    context: {
      tenant_id: DEFAULT_STAFF_TENANT_ID,
      job_id: null,
      work_category: 'ระบบไฟฟ้า',
      asset_type: 'ตู้ MDB',
      initial_symptom: 'เบรกเกอร์ย่อยร้อนผิดปกติระหว่างตรวจงานด่วน',
    },
    result: {
      preliminary_cause: 'ขั้วสายไฟหลวมทำให้เกิดความร้อนสะสมที่ขั้วเบรกเกอร์',
      next_checkpoints: ['ขันย้ำหางปลาด้วยประแจปอนด์', 'สแกนกล้อง Thermal ซ้ำหลังเดินโหลด 15 นาที'],
      recommended_parts: [{ part_code: 'SP-EL-310', part_name: 'RCBO 32A', quantity: 1 }],
      recommended_checklist: ['ตัดไฟเมนก่อนตรวจขั้ว'],
      media_urls: [],
      technician_notes: 'เคสฉุกเฉินยังไม่มีใบงานตอนตรวจ',
      severity: 'CRITICAL',
    },
  });
  assert.equal(standalonePayload.ok, true);

  // Enqueue into offline standalone queue (deduplicates on repeat)
  const enq1 = enqueueStandaloneAddonPayload(standalonePayload.value!, storage);
  assert.equal(enq1.ok, true);
  assert.equal(enq1.value?.duplicate, false);
  assert.equal(enq1.value?.queue.length, 1);

  const enq2 = enqueueStandaloneAddonPayload(standalonePayload.value!, storage);
  assert.equal(enq2.ok, true);
  assert.equal(enq2.value?.duplicate, true);
  assert.equal(loadStandaloneAddonQueue(storage).length, 1);

  // Applying unbound standalone payload returns PENDING_BIND
  const pendingRes = applyAddonSyncPayloadToStaffState(initialState, standalonePayload.value!);
  assert.equal(pendingRes.ok, false);
  assert.equal(pendingRes.status, 'PENDING_BIND');

  // Cross-tenant late bind is rejected
  const badBind = bindStandalonePayloadToJob(standalonePayload.value!, {
    tenant_id: 'tenant-unauthorized',
    job_id: targetJobId,
  });
  assert.equal(badBind.ok, false);
  assert.equal(badBind.code, 'TENANT_MISMATCH');

  // Valid late bind preserves standalone_origin_event_id and transitions to linked mode
  const bound = bindStandalonePayloadToJob(standalonePayload.value!, {
    tenant_id: DEFAULT_STAFF_TENANT_ID,
    job_id: targetJobId,
  });
  assert.equal(bound.ok, true);
  assert.equal(bound.value?.meta.mode, 'linked');
  assert.equal(bound.value?.context.job_id, targetJobId);
  assert.equal(
    bound.value?.meta.standalone_origin_event_id,
    standalonePayload.value!.meta.event_id
  );

  // Sync bound payload into staff-main work order
  const applied = applyAddonSyncPayloadToStaffState(initialState, bound.value!, 'หัวหน้าช่าง');
  assert.equal(applied.ok, true);
  assert.equal(applied.status, 'APPLIED');
  assert.equal(applied.jobId, targetJobId);

  // Mark record linked in offline queue
  const afterMark = markStandaloneRecordLinked(
    standalonePayload.value!.meta.event_id,
    targetJobId,
    storage
  );
  assert.equal(afterMark[0].status, 'LINKED');
  assert.equal(afterMark[0].linked_job_id, targetJobId);
});

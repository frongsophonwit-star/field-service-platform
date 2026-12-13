import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateToolFieldLocks,
  evaluateToolRequisitionStepAccess,
  generateRequisitionId,
  identifyToolFromImage,
  TOOL_AI_LOCK_CONFIDENCE_THRESHOLD,
  validateDueReturnDateTime,
} from './toolRequisitionFlow';

test('generateRequisitionId formats TRQ-YYYYMMDD-XXX deterministically', () => {
  const dt = new Date(2026, 11, 13, 9, 30, 0);
  const id = generateRequisitionId(dt, 7);
  assert.equal(id, 'TRQ-20261213-007');
});

test('4-step progressive disclosure locks subsequent steps until current step requirements are met', () => {
  const now = new Date(2026, 11, 13, 10, 0, 0);

  // Step 1 incomplete (no photo)
  const s1 = evaluateToolRequisitionStepAccess({
    evidencePhotoUrl: '',
    scanCompleted: false,
    toolName: '',
    toolCategory: '',
    toolCode: '',
    quantity: 1,
    jobOrBuilding: '',
    dueReturnDate: '2026-12-13',
    dueReturnTime: '14:00',
    now,
  });
  assert.equal(s1.step1Done, false);
  assert.equal(s1.maxUnlockedStep, 1);

  // Step 1 complete -> unlocks Step 2 only (quantity 0 keeps Step 3 locked)
  const s2Locked = evaluateToolRequisitionStepAccess({
    evidencePhotoUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    scanCompleted: true,
    toolName: 'คลิปแอมป์ Fluke 376',
    toolCategory: 'เครื่องมือวัดและทดสอบ',
    toolCode: 'TL-FLUKE-376',
    quantity: 0,
    jobOrBuilding: 'REP-1024',
    dueReturnDate: '2026-12-13',
    dueReturnTime: '14:00',
    now,
  });
  assert.equal(s2Locked.step1Done, true);
  assert.equal(s2Locked.step2Done, false);
  assert.equal(s2Locked.maxUnlockedStep, 2);

  // Step 2 complete, Step 3 has past due return time -> unlocks Step 3 only
  const s3PastDue = evaluateToolRequisitionStepAccess({
    evidencePhotoUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    scanCompleted: true,
    toolName: 'คลิปแอมป์ Fluke 376',
    toolCategory: 'เครื่องมือวัดและทดสอบ',
    toolCode: 'TL-FLUKE-376',
    quantity: 2,
    jobOrBuilding: 'REP-1024',
    dueReturnDate: '2026-12-13',
    dueReturnTime: '08:00',
    now,
  });
  assert.equal(s3PastDue.step2Done, true);
  assert.equal(s3PastDue.step3Done, false);
  assert.equal(s3PastDue.maxUnlockedStep, 3);
  assert.match(s3PastDue.stepErrors[3] || '', /ย้อนหลัง/);

  // All 3 steps complete -> unlocks Step 4
  const s4Ready = evaluateToolRequisitionStepAccess({
    evidencePhotoUrl: 'data:image/jpeg;base64,/9j/4AAQ',
    scanCompleted: true,
    toolName: 'คลิปแอมป์ Fluke 376',
    toolCategory: 'เครื่องมือวัดและทดสอบ',
    toolCode: 'TL-FLUKE-376',
    quantity: 2,
    jobOrBuilding: 'REP-1024',
    dueReturnDate: '2026-12-13',
    dueReturnTime: '16:30',
    now,
  });
  assert.equal(s4Ready.step1Done, true);
  assert.equal(s4Ready.step2Done, true);
  assert.equal(s4Ready.step3Done, true);
  assert.equal(s4Ready.maxUnlockedStep, 4);
});

test('validateDueReturnDateTime rejects past timestamps and accepts future timestamps', () => {
  const now = new Date(2026, 11, 13, 12, 0, 0);
  const past = validateDueReturnDateTime('2026-12-12', '18:00', now);
  assert.equal(past.valid, false);
  const future = validateDueReturnDateTime('2026-12-13', '15:00', now);
  assert.equal(future.valid, true);
});

test('evaluateToolFieldLocks permanently locks metadata and locks AI fields only at >= 75% online', () => {
  const aiLocked = evaluateToolFieldLocks({
    confidence: TOOL_AI_LOCK_CONFIDENCE_THRESHOLD,
    isOffline: false,
    scanSucceeded: true,
  });
  assert.equal(aiLocked.requisitionId, true);
  assert.equal(aiLocked.borrowerName, true);
  assert.equal(aiLocked.borrowerDepartment, true);
  assert.equal(aiLocked.borrowedAt, true);
  assert.equal(aiLocked.status, true);
  assert.equal(aiLocked.toolName, true);
  assert.equal(aiLocked.toolCategory, true);
  assert.equal(aiLocked.toolCode, true);
  assert.equal(aiLocked.identificationMode, 'AI_AUTO_LOCK');

  const lowConfidence = evaluateToolFieldLocks({
    confidence: 62,
    isOffline: false,
    scanSucceeded: true,
  });
  assert.equal(lowConfidence.requisitionId, true);
  assert.equal(lowConfidence.borrowerName, true);
  assert.equal(lowConfidence.toolName, false);
  assert.equal(lowConfidence.toolCategory, false);
  assert.equal(lowConfidence.toolCode, false);
  assert.equal(lowConfidence.identificationMode, 'MANUAL_FALLBACK');

  const offline = evaluateToolFieldLocks({
    confidence: 95,
    isOffline: true,
    scanSucceeded: true,
  });
  assert.equal(offline.toolName, false);
  assert.equal(offline.identificationMode, 'MANUAL_FALLBACK');
});

test('identifyToolFromImage sends mode tool_identify and handles AI_AUTO_LOCK vs MANUAL_FALLBACK', async () => {
  const captured: { body?: Record<string, unknown> } = {};
  const highConfFetch: typeof fetch = async (_url, init) => {
    captured.body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
    return new Response(
      JSON.stringify({
        toolName: 'สว่านโรตารี่ไร้สาย Bosch',
        toolCategory: 'เครื่องมือไฟฟ้า',
        toolCode: 'TL-DRILL-01',
        confidence: 88,
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };

  const okRes = await identifyToolFromImage({
    imageBase64: 'data:image/jpeg;base64,/9j/4AAQ',
    endpointUrl: 'https://meter-ocr-worker.example.dev',
    fetchImpl: highConfFetch,
    isOffline: false,
  });
  assert.equal(captured.body?.mode, 'tool_identify');
  assert.equal(okRes.ok, true);
  assert.equal(okRes.aiLocked, true);
  assert.equal(okRes.identificationMode, 'AI_AUTO_LOCK');
  assert.equal(okRes.confidence, 88);
  assert.equal(okRes.toolCode, 'TL-DRILL-01');

  // Low confidence (< 75%) -> unlocked MANUAL_FALLBACK
  const lowConfFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        toolName: 'ประแจเลื่อน',
        toolCategory: 'เครื่องมือช่างทั่วไป',
        toolCode: 'TL-WR-02',
        confidence: 54,
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  const lowRes = await identifyToolFromImage({
    imageBase64: 'data:image/jpeg;base64,/9j/4AAQ',
    endpointUrl: 'https://meter-ocr-worker.example.dev',
    fetchImpl: lowConfFetch,
    isOffline: false,
  });
  assert.equal(lowRes.ok, true);
  assert.equal(lowRes.aiLocked, false);
  assert.equal(lowRes.identificationMode, 'MANUAL_FALLBACK');

  // Non-JSON / HTML response -> graceful MANUAL_FALLBACK
  const htmlFetch: typeof fetch = async () =>
    new Response('<html><body>Not supported</body></html>', {
      status: 200,
      headers: { 'content-type': 'text/html' },
    });
  const htmlRes = await identifyToolFromImage({
    imageBase64: 'data:image/jpeg;base64,/9j/4AAQ',
    endpointUrl: 'https://meter-ocr-worker.example.dev',
    fetchImpl: htmlFetch,
    isOffline: false,
  });
  assert.equal(htmlRes.ok, false);
  assert.equal(htmlRes.aiLocked, false);
  assert.equal(htmlRes.identificationMode, 'MANUAL_FALLBACK');

  // Offline -> immediate MANUAL_FALLBACK without fetch
  const offlineRes = await identifyToolFromImage({
    imageBase64: 'data:image/jpeg;base64,/9j/4AAQ',
    isOffline: true,
  });
  assert.equal(offlineRes.ok, false);
  assert.equal(offlineRes.identificationMode, 'MANUAL_FALLBACK');
});

test('identifyToolFromImage parses strict worker schema (confidence_pct, brand_model, estimated_qty, notes)', async () => {
  const workerSchemaFetch: typeof fetch = async () =>
    new Response(
      JSON.stringify({
        ok: true,
        mode: 'tool_identify',
        tool_name: 'คลิปแอมป์ดิจิทัล',
        tool_category: 'เครื่องมือวัดและทดสอบ',
        tool_code: 'TL-CLAMP-09',
        brand_model: 'Fluke 376 FC',
        estimated_qty: 2,
        confidence_pct: 91,
        notes: 'สภาพพร้อมใช้งาน มีสายวัดครบชุด',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );

  const res = await identifyToolFromImage({
    imageBase64: 'data:image/jpeg;base64,/9j/4AAQ',
    endpointUrl: 'https://meter-ocr-worker.example.dev',
    fetchImpl: workerSchemaFetch,
    isOffline: false,
  });

  assert.equal(res.ok, true);
  assert.equal(res.toolName, 'คลิปแอมป์ดิจิทัล');
  assert.equal(res.toolCategory, 'เครื่องมือวัดและทดสอบ');
  assert.equal(res.toolCode, 'TL-CLAMP-09');
  assert.equal(res.brandModel, 'Fluke 376 FC');
  assert.equal(res.estimatedQty, 2);
  assert.equal(res.confidence, 91);
  assert.equal(res.notes, 'สภาพพร้อมใช้งาน มีสายวัดครบชุด');
  assert.equal(res.aiLocked, true);
  assert.equal(res.identificationMode, 'AI_AUTO_LOCK');
});

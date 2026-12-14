import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CANONICAL_REPAIR_STATUS_LABELS,
  fromCanonicalRepairStatus,
  getCanonicalStatusThaiLabel,
  parseStaffDeepLink,
  readSeenWebTicketIds,
  saveSeenWebTicketIds,
  syncRepairStatusToGas,
  toCanonicalRepairStatus,
} from './webRepairSync.ts';

test('Deep-Link Test: parses #view=staff&ticket=REP-1234 accurately', () => {
  const parsed = parseStaffDeepLink('#view=staff&ticket=REP-1234', '');
  assert.equal(parsed.view, 'staff');
  assert.equal(parsed.ticketId, 'REP-1234');

  const parsedQuery = parseStaffDeepLink('', '?view=staff&ticket=REP-9988');
  assert.equal(parsedQuery.view, 'staff');
  assert.equal(parsedQuery.ticketId, 'REP-9988');

  const parsedSlash = parseStaffDeepLink('#view=staff/REP-5566', '');
  assert.equal(parsedSlash.view, 'staff');
  assert.equal(parsedSlash.ticketId, 'REP-5566');

  const parsedTicketOnly = parseStaffDeepLink('#ticket=REP-7777', '');
  assert.equal(parsedTicketOnly.view, 'staff');
  assert.equal(parsedTicketOnly.ticketId, 'REP-7777');
});

test('Status Parity Test: OPEN / IN_PROGRESS / COMPLETED / CLOSED mapping matches 100%', () => {
  assert.equal(toCanonicalRepairStatus('OPEN'), 'OPEN');
  assert.equal(toCanonicalRepairStatus('รอดำเนินการ'), 'OPEN');
  assert.equal(getCanonicalStatusThaiLabel('OPEN'), 'รอรับงาน');

  assert.equal(toCanonicalRepairStatus('IN_PROGRESS'), 'IN_PROGRESS');
  assert.equal(toCanonicalRepairStatus('กำลังดำเนินการ'), 'IN_PROGRESS');
  assert.equal(getCanonicalStatusThaiLabel('IN_PROGRESS'), 'กำลังตรวจเช็ก/ซ่อม');

  assert.equal(toCanonicalRepairStatus('COMPLETED'), 'COMPLETED');
  assert.equal(toCanonicalRepairStatus('ดำเนินการเสร็จสิ้น'), 'COMPLETED');
  assert.equal(getCanonicalStatusThaiLabel('COMPLETED'), 'ซ่อมเสร็จแล้ว');

  assert.equal(toCanonicalRepairStatus('CLOSED'), 'CLOSED');
  assert.equal(toCanonicalRepairStatus('ปิดงาน/ส่งมอบแล้ว'), 'CLOSED');
  assert.equal(getCanonicalStatusThaiLabel('CLOSED'), 'ปิดงาน/ส่งมอบแล้ว');

  assert.deepEqual(CANONICAL_REPAIR_STATUS_LABELS, {
    OPEN: 'รอรับงาน',
    IN_PROGRESS: 'กำลังตรวจเช็ก/ซ่อม',
    COMPLETED: 'ซ่อมเสร็จแล้ว',
    CLOSED: 'ปิดงาน/ส่งมอบแล้ว',
  });

  assert.equal(fromCanonicalRepairStatus('OPEN'), 'รอดำเนินการ');
  assert.equal(fromCanonicalRepairStatus('IN_PROGRESS'), 'กำลังดำเนินการ');
  assert.equal(fromCanonicalRepairStatus('COMPLETED'), 'ดำเนินการเสร็จสิ้น');
  assert.equal(fromCanonicalRepairStatus('CLOSED'), 'ดำเนินการเสร็จสิ้น');
});

test('Fail-Closed Sync Test: publishToWeb defaults to false and strips public fields unless explicitly true', async () => {
  let capturedBody: Record<string, unknown> = {};
  const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    capturedBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;

  await syncRepairStatusToGas(
    {
      ticketId: 'REP-1001',
      status: 'ดำเนินการเสร็จสิ้น',
      technician: 'ช่างเอก',
      note: 'ซ่อมเสร็จแล้ว',
      publicSummary: 'ไม่ควรถูกส่งเมื่อไม่ได้เปิด publishToWeb',
      publicImages: ['https://example.com/after.jpg'],
    },
    'https://script.google.com/macros/s/test/exec',
    mockFetch
  );

  assert.equal(capturedBody.publishToWeb, false);
  assert.equal(capturedBody.publicSummary, '');
  assert.deepEqual(capturedBody.publicImages, []);

  await syncRepairStatusToGas(
    {
      ticketId: 'REP-1002',
      status: 'ดำเนินการเสร็จสิ้น',
      technician: 'ช่างเอก',
      note: 'ซ่อมเสร็จแล้ว',
      publishToWeb: true,
      publicSummary: 'เปลี่ยน IC Switching ทดสอบโหลดผ่าน 100%',
      publicImages: ['https://example.com/after2.jpg'],
    },
    'https://script.google.com/macros/s/test/exec',
    mockFetch
  );

  assert.equal(capturedBody.publishToWeb, true);
  assert.equal(capturedBody.publicSummary, 'เปลี่ยน IC Switching ทดสอบโหลดผ่าน 100%');
  assert.deepEqual(capturedBody.publicImages, ['https://example.com/after2.jpg']);
});

test('Seen Web Ticket IDs storage deduplicates case-insensitively', () => {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
  };

  saveSeenWebTicketIds(['rep-001', 'REP-001', 'REP-002'], storage);
  const seen = readSeenWebTicketIds(storage);
  assert.equal(seen.has('REP-001'), true);
  assert.equal(seen.has('REP-002'), true);
  assert.equal(seen.size, 2);
});

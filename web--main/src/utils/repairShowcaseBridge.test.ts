import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CANONICAL_REPAIR_STATUS_LABELS,
  filterPublishableShowcaseItems,
  getCustomerParityStatusLabel,
  sanitizePublicRepairText,
  toCanonicalRepairStatus,
} from './repairShowcaseBridge.ts';
import { buildStaffRepairDeepLink } from './commerceHubLogic.ts';

test('Fail-Closed Test: closed/completed jobs with publishToWeb false or undefined are 100% rejected', () => {
  const result = filterPublishableShowcaseItems([
    {
      workOrderCode: 'REP-1001',
      status: 'COMPLETED',
      publishToWeb: false,
      publicSummary: 'ห้ามแสดงเพราะ publishToWeb = false',
    },
    {
      workOrderCode: 'REP-1002',
      status: 'CLOSED',
      // publishToWeb is undefined
      publicSummary: 'ห้ามแสดงเพราะ publishToWeb = undefined',
    },
    {
      workOrderCode: 'REP-1003',
      status: 'COMPLETED',
      publishToWeb: 'true', // string instead of strict boolean true
      publicSummary: 'ห้ามแสดงเพราะไม่ใช่ boolean true',
    },
    {
      workOrderCode: 'REP-1004',
      status: 'IN_PROGRESS',
      publishToWeb: true,
      publicSummary: 'ห้ามแสดงเพราะยังไม่ COMPLETED/CLOSED',
    },
    {
      workOrderCode: 'REP-1005',
      status: 'COMPLETED',
      publishToWeb: true,
      title: 'บอร์ดแอร์อินเวอร์เตอร์ Daikin',
      publicSummary: 'เปลี่ยน IC Switching และทดสอบโหลดผ่าน 100%',
      publicImages: ['https://example.com/board-after.jpg'],
      customerName: 'สมชาย ใจดี',
      customerPhone: '080-123-4567',
      customerAddress: '123 ถนนพระราม 3 กทม.',
      cost: 1500,
    },
    {
      workOrderCode: 'REP-1006',
      status: 'CLOSED',
      publishToWeb: true,
      title: 'บอร์ดเครื่องซักผ้า LG',
      publicSummary: 'ซ่อมภาคจ่ายไฟ 5V เรียบร้อย',
    },
  ]);

  assert.equal(result.length, 2);
  assert.deepEqual(
    result.map((r) => r.workOrderCode),
    ['REP-1005', 'REP-1006']
  );

  // Ensure sensitive PII / cost fields are NOT present on output objects
  const first = result[0] as unknown as Record<string, unknown>;
  assert.equal('customerName' in first, false);
  assert.equal('customerPhone' in first, false);
  assert.equal('customerAddress' in first, false);
  assert.equal('cost' in first, false);
});

test('PDPA Sanitizer Test: removes phone numbers (080-123-4567 and 0801234567), email, and LINE ID', () => {
  const dirty =
    'ซ่อมบอร์ดแอร์เสร็จแล้ว ติดต่อกลับ 080-123-4567 หรือ 0801234567 อีเมล test.user@example.com LINE ID: @myshop99';
  const cleaned = sanitizePublicRepairText(dirty);

  assert.equal(cleaned.includes('080-123-4567'), false);
  assert.equal(cleaned.includes('0801234567'), false);
  assert.equal(cleaned.includes('test.user@example.com'), false);
  assert.equal(cleaned.includes('@myshop99'), false);
  assert.equal(cleaned.includes('ซ่อมบอร์ดแอร์เสร็จแล้ว'), true);
});

test('Status Parity Test: OPEN / IN_PROGRESS / COMPLETED / CLOSED match staff-main 100%', () => {
  assert.equal(toCanonicalRepairStatus('OPEN'), 'OPEN');
  assert.equal(toCanonicalRepairStatus('รอดำเนินการ'), 'OPEN');
  assert.equal(getCustomerParityStatusLabel('OPEN'), 'รอรับงาน');

  assert.equal(toCanonicalRepairStatus('IN_PROGRESS'), 'IN_PROGRESS');
  assert.equal(toCanonicalRepairStatus('กำลังดำเนินการ'), 'IN_PROGRESS');
  assert.equal(getCustomerParityStatusLabel('IN_PROGRESS'), 'กำลังตรวจเช็ก/ซ่อม');

  assert.equal(toCanonicalRepairStatus('COMPLETED'), 'COMPLETED');
  assert.equal(toCanonicalRepairStatus('ดำเนินการเสร็จสิ้น'), 'COMPLETED');
  assert.equal(getCustomerParityStatusLabel('COMPLETED'), 'ซ่อมเสร็จแล้ว');

  assert.equal(toCanonicalRepairStatus('CLOSED'), 'CLOSED');
  assert.equal(toCanonicalRepairStatus('ปิดงาน/ส่งมอบแล้ว'), 'CLOSED');
  assert.equal(getCustomerParityStatusLabel('CLOSED'), 'ปิดงาน/ส่งมอบแล้ว');

  assert.deepEqual(CANONICAL_REPAIR_STATUS_LABELS, {
    OPEN: 'รอรับงาน',
    IN_PROGRESS: 'กำลังตรวจเช็ก/ซ่อม',
    COMPLETED: 'ซ่อมเสร็จแล้ว',
    CLOSED: 'ปิดงาน/ส่งมอบแล้ว',
  });
});

test('Deep-Link Test: web--main builds canonical #view=staff&ticket=REP-1234 link', () => {
  assert.equal(
    buildStaffRepairDeepLink('REP-1234'),
    'https://main.staff-os-prod.pages.dev/#view=staff&ticket=REP-1234'
  );
});

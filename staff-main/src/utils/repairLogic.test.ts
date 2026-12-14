import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditStockLedger,
  buildCustomerRepairQrUrl,
  buildLineStatusFlexPayload,
  buildSheetRowsFromRepairs,
  canClaimRepairJob,
  cleanSiteLabel,
  computeDashboardSummary,
  computeEmployeeWorkload,
  computeIssueGroupChartSummary,
  computeMonthlyAttendanceSummary,
  computePivotSummary,
  computeQuotationTotals,
  computeStockStatus,
  computeWorkMinutesBetween,
  deduplicateEmployees,
  evaluateAttendancePunctuality,
  extractDriveImagePreviewUrl,
  extractSpreadsheetIdFromInput,
  filterAndSearchRepairs,
  formatDecimalHoursThai,
  formatOverdueDurationThai,
  formatThaiBahtText,
  formatWorkDurationThai,
  generateNextPONumber,
  generateNextQuotationNumber,
  getOverduePendingTickets,
  isTicketOverduePending,
  isWebStorefrontRepairTicket,
  normalizeStatusLabel,
  normalizeTechGroupLabel,
  parseImageCellUrls,
  parseRepairTimestampMs,
  parseReporterCell,
  parseRepairsFromSheetRows,
  REPAIR_ISSUE_GROUPS,
  sanitizePublicTicket,
  validateCustomerRepairInput,
  validateEmployeeInput,
  validateQuotationInput,
  validateRepairInput,
  validateStockProductInput,
  validateStockTransaction,
} from './repairLogic';
import type { Employee, RepairTicket, StockProduct, StockTransaction } from '../types';

const sampleTickets: RepairTicket[] = [
  {
    id: 'REP-1001',
    timestamp: '22/11/2026, 08:30:00',
    description: 'ลิฟต์โดยสารชั้น 3 มีเสียงดังผิดปกติ',
    imageUrls: [],
    name: 'คุณสมชาย ใจดี',
    department: 'อาคาร A',
    issueGroup: 'ลิฟต์ / เครื่องจักร',
    status: 'รอดำเนินการ',
    technician: '',
    note: '',
    completedAt: '',
    history: [],
    updatedAt: '2026-11-22T08:30:00.000Z',
  },
  {
    id: 'REP-1002',
    timestamp: '22/11/2026, 09:00:00',
    description: 'แอร์ห้องประชุม 2 ไม่เย็น',
    imageUrls: [],
    name: 'คุณวิภา สวัสดิ์',
    department: 'สำนักงาน',
    issueGroup: 'เครื่องปรับอากาศ / ลม',
    status: 'กำลังดำเนินการ',
    technician: 'ช่างเอก, ช่างบอส',
    note: 'กำลังตรวจสอบน้ำยาแอร์',
    completedAt: '',
    history: [],
    updatedAt: '2026-11-22T09:00:00.000Z',
  },
  {
    id: 'REP-1003',
    timestamp: '21/11/2026, 15:20:00',
    description: 'เปลี่ยนหลอดไฟ LED โถงทางเดิน',
    imageUrls: [],
    name: 'คุณกิตติ พงษ์',
    department: 'อาคาร A',
    issueGroup: 'ระบบไฟฟ้า / แสงสว่าง',
    status: 'ดำเนินการเสร็จสิ้น',
    technician: 'ช่างเอก',
    note: 'เปลี่ยนหลอดใหม่เรียบร้อย',
    completedAt: '21/11/2026, 16:10:00',
    history: [],
    updatedAt: '2026-11-21T16:10:00.000Z',
  },
];

test('normalizeStatusLabel maps legacy labels accurately', () => {
  assert.equal(normalizeStatusLabel('ซ่อมเสร็จสิ้น'), 'ดำเนินการเสร็จสิ้น');
  assert.equal(normalizeStatusLabel('เสร็จสิ้น'), 'ดำเนินการเสร็จสิ้น');
  assert.equal(normalizeStatusLabel('กำลังดำเนินการ'), 'กำลังดำเนินการ');
  assert.equal(normalizeStatusLabel(''), 'รอดำเนินการ');
  assert.equal(normalizeStatusLabel('รอแก้ไข'), 'รอดำเนินการ');
});

test('cleanSiteLabel and normalizeTechGroupLabel strip prefixes and whitespace', () => {
  assert.equal(cleanSiteLabel('พิมพ์ที่อยู่: อาคาร A'), 'อาคาร A');
  assert.equal(cleanSiteLabel(''), 'ไม่ระบุสถานที่');
  assert.equal(normalizeTechGroupLabel(' ช่างเอก ,  ช่างบอส , '), 'ช่างเอก, ช่างบอส');
  assert.equal(normalizeTechGroupLabel(''), 'ไม่ระบุผู้รับผิดชอบ');
});

test('computeDashboardSummary returns exact status counts and latest pending notice', () => {
  const summary = computeDashboardSummary(sampleTickets);
  assert.equal(summary.done, 1);
  assert.equal(summary.doing, 1);
  assert.equal(summary.wait, 1);
  assert.equal(summary.total, 3);
  assert.equal(summary.latestNotice?.id, 'REP-1001');
  assert.equal(summary.latestNotice?.department, 'อาคาร A');
});

test('computePivotSummary aggregates counts by site and technician', () => {
  const pivot = computePivotSummary(sampleTickets);
  assert.equal(pivot.totalJobs, 3);
  assert.deepEqual(pivot.bySite['อาคาร A'], { pending: 1, doing: 0, done: 1, total: 2 });
  assert.deepEqual(pivot.byTechnician['ช่างเอก'], { pending: 0, doing: 0, done: 1, total: 1 });
});

test('generateNextPONumber increments highest existing PO sequence', () => {
  const txs: StockTransaction[] = [
    {
      id: '1',
      timestamp: '22/11/2026',
      type: 'IN',
      sku: 'SKU-01',
      productName: 'หลอด LED',
      branch: 'สาขาหลัก',
      qty: 10,
      newQty: 20,
      user: 'ช่างคลัง',
      ref: 'PO-0004',
    },
  ];
  assert.equal(generateNextPONumber([]), 'PO-0001');
  assert.equal(generateNextPONumber(txs), 'PO-0005');
});

test('validateRepairInput enforces required fields', () => {
  assert.equal(validateRepairInput({ name: '', department: 'อาคาร A', issueGroup: 'ไฟฟ้า', description: 'ดับ' }).valid, false);
  assert.equal(validateRepairInput({ name: 'ก', department: 'อาคาร A', issueGroup: 'ไฟฟ้า', description: 'ดับ' }).valid, true);
});

test('validateStockTransaction blocks overdraft and allows valid IN/OUT', () => {
  const prod: StockProduct = {
    sku: 'AC-01',
    name: 'คาปาซิเตอร์แอร์',
    category: 'แอร์',
    branch: 'สาขาหลัก',
    cost: 150,
    price: 250,
    qty: 5,
    min: 2,
  };
  assert.equal(validateStockTransaction(prod, 'OUT', 6).valid, false);
  assert.equal(validateStockTransaction(prod, 'OUT', 3).newQty, 2);
  assert.equal(validateStockTransaction(prod, 'IN', 4).newQty, 9);
});

test('filterAndSearchRepairs filters by status and Thai keyword', () => {
  const res = filterAndSearchRepairs(sampleTickets, { status: 'ALL', keyword: 'ลิฟต์' });
  assert.equal(res.length, 1);
  assert.equal(res[0].id, 'REP-1001');
});

test('Google Sheet row round-trip preserves repair fields', () => {
  const rows = buildSheetRowsFromRepairs(sampleTickets);
  assert.equal(rows.length, 4);
  const parsed = parseRepairsFromSheetRows(rows);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].description, sampleTickets[0].description);
  assert.equal(parsed[2].status, 'ดำเนินการเสร็จสิ้น');
});

test('buildLineStatusFlexPayload builds valid LINE Flex bubble with status transition', () => {
  const payload = buildLineStatusFlexPayload('U1234', sampleTickets[1], 'รอดำเนินการ');
  assert.equal(payload.to, 'U1234');
  assert.equal(payload.messages[0].type, 'flex');
  assert.match(payload.messages[0].altText, /กำลังดำเนินการ/);
});

test('validateCustomerRepairInput validates customer phone and required fields', () => {
  assert.equal(
    validateCustomerRepairInput({
      name: 'ลูกค้า เอ',
      customerPhone: '081',
      department: 'อาคาร A',
      issueGroup: 'ระบบไฟฟ้า / แสงสว่าง',
      description: 'ไฟดับ',
    }).valid,
    false
  );
  assert.equal(
    validateCustomerRepairInput({
      name: 'ลูกค้า เอ',
      customerPhone: '0812345678',
      department: 'อาคาร A',
      issueGroup: 'ระบบไฟฟ้า / แสงสว่าง',
      description: 'ไฟดับ',
    }).valid,
    true
  );
});

test('validateEmployeeInput enforces name, role, department, and phone', () => {
  assert.equal(
    validateEmployeeInput({ name: 'สมชาย', role: '', department: 'ทีมซ่อมบำรุง', phone: '0891112222' }).valid,
    false
  );
  assert.equal(
    validateEmployeeInput({ name: 'สมชาย', role: 'ช่างเทคนิค', department: 'ทีมซ่อมบำรุง', phone: '0891112222' }).valid,
    true
  );
});

test('computeEmployeeWorkload counts active and done jobs per employee', () => {
  const employees: Employee[] = [
    {
      id: 'EMP-001',
      code: 'STF-01',
      name: 'ช่างเอก',
      role: 'หัวหน้าช่าง',
      department: 'ทีมซ่อมบำรุง',
      phone: '0811111111',
      specialty: 'ระบบไฟฟ้า / แสงสว่าง',
      status: 'กำลังออกหน้างาน',
      createdAt: '2026-11-20',
    },
    {
      id: 'EMP-002',
      code: 'STF-02',
      name: 'ช่างบอส',
      role: 'ช่างเทคนิค',
      department: 'ทีมปรับอากาศ',
      phone: '0822222222',
      specialty: 'เครื่องปรับอากาศ / ลม',
      status: 'พร้อมปฏิบัติงาน',
      createdAt: '2026-11-20',
    },
  ];
  const workload = computeEmployeeWorkload(employees, sampleTickets);
  assert.deepEqual(workload['EMP-001'], { active: 1, done: 1, total: 2 });
  assert.deepEqual(workload['EMP-002'], { active: 1, done: 0, total: 1 });
});

test('sanitizePublicTicket strips internal notes and history', () => {
  const sanitized = sanitizePublicTicket(sampleTickets[1]);
  assert.equal(sanitized.id, 'REP-1002');
  assert.equal('note' in sanitized, false);
  assert.equal('history' in sanitized, false);
});

test('extractSpreadsheetIdFromInput extracts ID from full Google Sheets URL or raw ID', () => {
  assert.equal(
    extractSpreadsheetIdFromInput('https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz12345678/edit#gid=0'),
    '1AbCdEfGhIjKlMnOpQrStUvWxYz12345678'
  );
  assert.equal(extractSpreadsheetIdFromInput('1AbCdEfGhIjKlMnOpQrStUvWxYz12345678'), '1AbCdEfGhIjKlMnOpQrStUvWxYz12345678');
  assert.equal(extractSpreadsheetIdFromInput('not-valid'), null);
});

test('extractDriveImagePreviewUrl converts Drive file links safely and blocks javascript URLs', () => {
  const drive = extractDriveImagePreviewUrl('https://drive.google.com/file/d/1XGNoBZaYyfqiZkfmEj5L105XL8Q1TA7q/view?usp=drivesdk');
  assert.equal(drive.isSafeUrl, true);
  assert.equal(drive.previewUrl, 'https://lh3.googleusercontent.com/d/1XGNoBZaYyfqiZkfmEj5L105XL8Q1TA7q');
  assert.equal(drive.openUrl, 'https://drive.google.com/file/d/1XGNoBZaYyfqiZkfmEj5L105XL8Q1TA7q/view');

  const unsafe = extractDriveImagePreviewUrl('javascript:alert(1)');
  assert.equal(unsafe.isSafeUrl, false);
});

test('parseReporterCell splits name and team/company cleanly from แจ้งซ่อม 1 format', () => {
  assert.deepEqual(parseReporterCell('ท่านประธาน (ทีม: galaxy)'), {
    name: 'ท่านประธาน',
    company: 'galaxy',
  });
  assert.deepEqual(parseReporterCell('ลูกค้าท่านรอง (บริษัท: head of fice)'), {
    name: 'ลูกค้าท่านรอง',
    company: 'head of fice',
  });
  assert.equal(REPAIR_ISSUE_GROUPS.includes('❄️ ระบบปรับอากาศและระบายอากาศ (HVAC)'), true);
});

test('validateStockProductInput validates SKU, name, category, and non-negative numeric fields', () => {
  assert.equal(
    validateStockProductInput({
      sku: '',
      name: 'เทปพันสายไฟ',
      category: 'ไฟฟ้า',
      cost: 20,
      price: 35,
      qty: 10,
      min: 3,
    }).valid,
    false
  );
  assert.equal(
    validateStockProductInput({
      sku: 'EL-TAPE01',
      name: 'เทปพันสายไฟ 3M',
      category: 'ไฟฟ้า',
      branch: 'สาขาหลัก',
      cost: 20,
      price: 35,
      qty: 10,
      min: 3,
    }).valid,
    true
  );
});

test('computeIssueGroupChartSummary groups and sorts repair counts accurately', () => {
  const stats = computeIssueGroupChartSummary([
    ...sampleTickets,
    { ...sampleTickets[2], id: 'REP-1004', status: 'รอดำเนินการ' },
  ]);
  assert.equal(stats.length, 3);
  assert.deepEqual(stats[0], {
    issueGroup: 'ระบบไฟฟ้า / แสงสว่าง',
    pending: 1,
    doing: 0,
    done: 1,
    total: 2,
  });
});

test('computeQuotationTotals computes discount, VAT 7%, WHT, and net payable cleanly', () => {
  const totals = computeQuotationTotals({
    items: [
      { qty: 2, unitPrice: 1000 },
      { qty: 1, unitPrice: 500 },
    ],
    discountAmount: 500,
    vatEnabled: true,
    withholdingTaxRate: 3,
  });
  assert.equal(totals.itemsSubtotal, 2500);
  assert.equal(totals.afterDiscount, 2000);
  assert.equal(totals.vatAmount, 140);
  assert.equal(totals.grandTotal, 2140);
  assert.equal(totals.withholdingAmount, 60);
  assert.equal(totals.netPayable, 2080);
});

test('formatThaiBahtText converts numeric currency into standard Thai accounting text', () => {
  assert.equal(formatThaiBahtText(2140), 'สองพันหนึ่งร้อยสี่สิบบาทถ้วน');
  assert.equal(formatThaiBahtText(1001.5), 'หนึ่งพันเอ็ดบาทห้าสิบสตางค์');
  assert.equal(formatThaiBahtText(11), 'สิบเอ็ดบาทถ้วน');
});

test('validateQuotationInput and generateNextQuotationNumber enforce completeness and sequence', () => {
  assert.equal(validateQuotationInput({ customerName: '', projectTitle: 'ซ่อมแอร์', items: [] }).valid, false);
  assert.equal(
    validateQuotationInput({
      customerName: 'บ. กาแล็กซี่ จำกัด',
      projectTitle: 'ตรวจเช็คระบบแอร์',
      items: [{ description: 'ล้างแอร์ 18,000 BTU', qty: 2, unitPrice: 650 }],
    }).valid,
    true
  );
  assert.equal(generateNextQuotationNumber([{ id: 'QT-2026-002' }, { id: 'QT-2026-001' }], 2026), 'QT-2026-003');
});

test('buildCustomerRepairQrUrl builds general and location-prefilled customer repair URLs', () => {
  assert.equal(
    buildCustomerRepairQrUrl('https://galaxy.example.com/'),
    'https://galaxy.example.com/?mode=customer'
  );
  assert.equal(
    buildCustomerRepairQrUrl('https://galaxy.example.com', 'อาคาร A ชั้น 3'),
    'https://galaxy.example.com/?mode=customer&dept=%E0%B8%AD%E0%B8%B2%E0%B8%84%E0%B8%B2%E0%B8%A3+A+%E0%B8%8A%E0%B8%B1%E0%B9%89%E0%B8%99+3'
  );
});

test('parseRepairTimestampMs parses DD/MM/YYYY, Buddhist Era, single-digit hour, and ISO strings', () => {
  const ce = parseRepairTimestampMs('18/11/2026, 9:21:08');
  assert.equal(ce, new Date(2026, 10, 18, 9, 21, 8).getTime());

  const be = parseRepairTimestampMs('18/11/2569, 09:21:08');
  assert.equal(be, new Date(2026, 10, 18, 9, 21, 8).getTime());

  const iso = parseRepairTimestampMs('invalid-date', '2026-11-18T09:21:08.000Z');
  assert.equal(iso, Date.parse('2026-11-18T09:21:08.000Z'));
});

test('getOverduePendingTickets flags only รอดำเนินการ tickets older than 48 hours and sorts longest first', () => {
  const nowMs = new Date(2026, 10, 22, 12, 0, 0).getTime();
  const tickets: RepairTicket[] = [
    {
      ...sampleTickets[0],
      id: 'REP-OLD-72H',
      timestamp: '19/11/2026, 10:00:00',
      status: 'รอดำเนินการ',
      history: [],
    },
    {
      ...sampleTickets[0],
      id: 'REP-OLD-50H',
      timestamp: '20/11/2026, 10:00:00',
      status: 'รอดำเนินการ',
      history: [],
    },
    {
      ...sampleTickets[0],
      id: 'REP-EXACT-48H',
      timestamp: '20/11/2026, 12:00:00',
      status: 'รอดำเนินการ',
      history: [],
    },
    {
      ...sampleTickets[0],
      id: 'REP-FRESH-12H',
      timestamp: '22/11/2026, 00:00:00',
      status: 'รอดำเนินการ',
      history: [],
    },
    {
      ...sampleTickets[1],
      id: 'REP-DOING-90H',
      timestamp: '18/11/2026, 18:00:00',
      status: 'กำลังดำเนินการ',
      history: [],
    },
  ];

  const overdue = getOverduePendingTickets(tickets, nowMs);
  assert.equal(overdue.length, 2);
  assert.equal(overdue[0].ticket.id, 'REP-OLD-72H');
  assert.equal(overdue[1].ticket.id, 'REP-OLD-50H');
  assert.equal(isTicketOverduePending(tickets[2], nowMs), false);
  assert.equal(isTicketOverduePending(tickets[4], nowMs), false);
  assert.equal(formatOverdueDurationThai(50), '2 วัน 2 ชม.');
  assert.equal(formatOverdueDurationThai(72), '3 วัน');
});

test('computeStockStatus classifies OUT_OF_STOCK, LOW_STOCK, and NORMAL accurately', () => {
  assert.equal(computeStockStatus(0, 3), 'OUT_OF_STOCK');
  assert.equal(computeStockStatus(3, 3), 'LOW_STOCK');
  assert.equal(computeStockStatus(2, 5), 'LOW_STOCK');
  assert.equal(computeStockStatus(6, 5), 'NORMAL');
});

test('validateStockTransaction supports RETURN and Admin ADJUST (requires note + blocks overdraft)', () => {
  const prod: StockProduct = {
    sku: 'AC-02',
    name: 'น้ำยาแอร์ R32',
    category: 'เครื่องปรับอากาศ',
    branch: 'สาขาหลัก',
    unit: 'ถัง',
    cost: 1200,
    price: 1800,
    qty: 4,
    min: 2,
  };
  const ret = validateStockTransaction(prod, 'RETURN', 2);
  assert.equal(ret.valid, true);
  assert.equal(ret.newQty, 6);
  assert.equal(ret.signedQty, 2);

  const adjNoNote = validateStockTransaction(prod, 'ADJUST', 1, { adjustDirection: 'SUB', note: '' });
  assert.equal(adjNoNote.valid, false);

  const adjSubOk = validateStockTransaction(prod, 'ADJUST', 2, {
    adjustDirection: 'SUB',
    note: 'ตรวจนับจริงหาย 2 ถัง',
  });
  assert.equal(adjSubOk.valid, true);
  assert.equal(adjSubOk.newQty, 2);
  assert.equal(adjSubOk.signedQty, -2);

  const adjSubOver = validateStockTransaction(prod, 'ADJUST', 5, {
    adjustDirection: 'SUB',
    note: 'ตรวจนับ',
  });
  assert.equal(adjSubOver.valid, false);
});

test('auditStockLedger detects healthy continuity, balance mismatch, continuity gap, and duplicate active OUT refs', () => {
  const products: StockProduct[] = [
    {
      sku: 'EL-01',
      name: 'เบรกเกอร์ 20A',
      category: 'ไฟฟ้า',
      branch: 'สาขาหลัก',
      cost: 100,
      price: 150,
      qty: 8,
      min: 3,
    },
  ];

  const healthyTxs: StockTransaction[] = [
    {
      id: 'MOV-20261123-002',
      timestamp: '2026-11-23 10:15:00',
      type: 'OUT',
      sku: 'EL-01',
      productName: 'เบรกเกอร์ 20A',
      branch: 'สาขาหลัก',
      qty: 2,
      signedQty: -2,
      qtyBefore: 10,
      newQty: 8,
      user: 'ช่างเอ',
      refType: 'JOB',
      ref: 'REP-1001',
      status: 'ACTIVE',
    },
    {
      id: 'MOV-20261123-001',
      timestamp: '2026-11-23 09:00:00',
      type: 'IN',
      sku: 'EL-01',
      productName: 'เบรกเกอร์ 20A',
      branch: 'สาขาหลัก',
      qty: 10,
      signedQty: 10,
      qtyBefore: 0,
      newQty: 10,
      user: 'Admin',
      refType: 'PO',
      ref: 'PO-0001',
      status: 'ACTIVE',
    },
  ];

  const healthy = auditStockLedger(products, healthyTxs);
  assert.equal(healthy.length, 0);

  const brokenTxs: StockTransaction[] = [
    {
      ...healthyTxs[0],
      id: 'MOV-20261123-003',
      timestamp: '2026-11-23 11:00:00',
      qtyBefore: 7, // continuity gap (prev newQty was 8)
      newQty: 5, // balance mismatch (product qty is 8)
      ref: 'REP-1001', // duplicate active OUT ref for same SKU
    },
    ...healthyTxs,
  ];
  const broken = auditStockLedger(products, brokenTxs);
  assert.equal(broken.length > 0, true);
  const kinds = new Set(broken.map((i) => i.kind));
  assert.equal(kinds.has('continuity_gap'), true);
  assert.equal(kinds.has('balance_mismatch'), true);
  assert.equal(kinds.has('duplicate_out_ref'), true);
});

test('computeWorkMinutesBetween and formatWorkDurationThai calculate Thai work durations accurately and reject invalid ranges', () => {
  assert.equal(
    computeWorkMinutesBetween('2026-11-23 08:30:00', '2026-11-23 16:45:00'),
    495
  );
  assert.equal(formatWorkDurationThai(495), '8 ชม. 15 นาที');
  assert.equal(formatWorkDurationThai(60), '1 ชม.');
  assert.equal(formatWorkDurationThai(45), '45 นาที');
  assert.equal(formatWorkDurationThai(0), '0 นาที');
  assert.equal(
    computeWorkMinutesBetween('2026-11-23 17:00:00', '2026-11-23 08:00:00'),
    null
  );
});

test('deduplicateEmployees removes duplicate IDs and case-insensitive duplicate names cleanly', () => {
  const deduped = deduplicateEmployees([
    { id: 'EMP-001', name: 'โสภณวิชญ์ สุขสวัสดิ์' },
    { id: 'EMP-001', name: 'ซ้ำรหัส' },
    { id: 'EMP-002', name: ' โสภณวิชญ์ สุขสวัสดิ์ ' },
    { id: 'EMP-003', name: 'ช่างสมชาย' },
  ]);
  assert.equal(deduped.length, 2);
  assert.deepEqual(
    deduped.map((e) => e.id),
    ['EMP-001', 'EMP-003']
  );
});

test('evaluateAttendancePunctuality handles Shift_Start, Grace_Minutes, ON_TIME, and LATE minutes accurately', () => {
  const policy = { shiftStart: '08:30', graceMinutes: 5 };

  // Before shift start -> ON_TIME
  const early = evaluateAttendancePunctuality('2026-11-23 08:25:00', '2026-11-23', policy);
  assert.equal(early.punctuality, 'ON_TIME');
  assert.equal(early.lateMinutes, 0);

  // Within grace period (08:35:00) -> ON_TIME
  const withinGrace = evaluateAttendancePunctuality('2026-11-23 08:35:00', '2026-11-23', policy);
  assert.equal(withinGrace.punctuality, 'ON_TIME');
  assert.equal(withinGrace.lateMinutes, 0);

  // Past grace period (08:42:00 -> 12 mins late from 08:30) -> LATE
  const late = evaluateAttendancePunctuality('2026-11-23 08:42:00', '2026-11-23', policy);
  assert.equal(late.punctuality, 'LATE');
  assert.equal(late.lateMinutes, 12);

  assert.equal(formatDecimalHoursThai(510), '8.5 ชม.');
  assert.equal(formatDecimalHoursThai(480), '8 ชม.');
});

test('computeMonthlyAttendanceSummary aggregates Work_Days, completed hours, late counts, and AUTO_CLOSED per employee', () => {
  const policy = { shiftStart: '08:30', graceMinutes: 5 };
  const logs = [
    {
      employeeId: 'EMP-001',
      employeeName: 'โสภณวิชญ์ สุขสวัสดิ์',
      role: 'Staff' as const,
      workDate: '2026-11-21',
      loginAt: '2026-11-21 08:28:00',
      status: 'COMPLETED' as const,
      workMinutes: 510,
    },
    {
      employeeId: 'EMP-001',
      employeeName: 'โสภณวิชญ์ สุขสวัสดิ์',
      role: 'Staff' as const,
      workDate: '2026-11-22',
      loginAt: '2026-11-22 08:42:00',
      status: 'AUTO_CLOSED' as const,
      workMinutes: 0,
    },
    {
      employeeId: 'EMP-001',
      employeeName: 'โสภณวิชญ์ สุขสวัสดิ์',
      role: 'Staff' as const,
      workDate: '2026-11-23',
      loginAt: '2026-11-23 08:50:00',
      status: 'MANUAL_ADJUSTED' as const,
      workMinutes: 480,
    },
    {
      employeeId: 'EMP-001',
      employeeName: 'โสภณวิชญ์ สุขสวัสดิ์',
      role: 'Staff' as const,
      workDate: '2026-10-30', // different month -> excluded
      loginAt: '2026-10-30 09:00:00',
      status: 'COMPLETED' as const,
      workMinutes: 480,
    },
  ];

  const rows = computeMonthlyAttendanceSummary(logs, '2026-11', policy);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].workDays, 3);
  assert.equal(rows[0].completedMinutes, 990);
  assert.equal(rows[0].completedShiftsCount, 2);
  assert.equal(rows[0].autoClosedCount, 1);
  assert.equal(rows[0].lateCount, 2);
  assert.equal(rows[0].totalLateMinutes, 32); // 12 + 20
  assert.equal(rows[0].onTimeCount, 1);
});

test('canClaimRepairJob allows technician roles (Staff / Dept Head / Deputy Chief / Admin) to claim REP-* identically to WO-*', () => {
  const repTicket: Pick<RepairTicket, 'id' | 'status' | 'source'> = {
    id: 'REP-2026-0042',
    status: 'รอดำเนินการ',
    source: 'web--main',
  };
  const woTicket: Pick<RepairTicket, 'id' | 'status' | 'source'> = {
    id: 'WO-2026-0042',
    status: 'รอดำเนินการ',
    source: 'staff',
  };
  const doneRepTicket: Pick<RepairTicket, 'id' | 'status' | 'source'> = {
    id: 'REP-2026-0043',
    status: 'ดำเนินการเสร็จสิ้น',
    source: 'web--main',
  };

  // สตาฟช่าง / หัวหน้าช่าง / รองหัวหน้าช่าง / Admin
  assert.equal(canClaimRepairJob({ accessRole: 'Staff', role: 'สตาฟช่าง', active: true, permissions: ['staff'] }, repTicket), true);
  assert.equal(canClaimRepairJob({ accessRole: 'Dept Head', role: 'หัวหน้าช่าง', active: true, permissions: ['staff'] }, repTicket), true);
  assert.equal(canClaimRepairJob({ accessRole: 'Staff', role: 'รองหัวหน้าช่าง', active: true }, repTicket), true);
  assert.equal(canClaimRepairJob({ accessRole: 'Admin', active: true }, repTicket), true);

  // Parity with WO-*
  assert.equal(canClaimRepairJob({ accessRole: 'Staff', active: true, permissions: ['staff'] }, woTicket), true);

  // Blocked cases: inactive user, non-staff permission user, or completed ticket
  assert.equal(canClaimRepairJob({ accessRole: 'Staff', active: false, permissions: ['staff'] }, repTicket), false);
  assert.equal(canClaimRepairJob({ accessRole: 'Staff', active: true, permissions: ['home', 'summary'] }, repTicket), false);
  assert.equal(canClaimRepairJob({ accessRole: 'Staff', active: true, permissions: ['staff'] }, doneRepTicket), false);
  assert.equal(canClaimRepairJob(null, repTicket), false);
});

test('parseRepairsFromSheetRows and isWebStorefrontRepairTicket preserve REP-* ID, customerPhone, compressed images, and web--main badge', () => {
  const compressedDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA==';
  const sheetRows: string[][] = [
    [
      'ประทับเวลา',
      'รายละเอียดของปัญหา',
      'รูปภาพประกอบ (ถ้ามี)',
      'ชื่อ-นามสกุล',
      'แผนก',
      'กลุ่มอาการแจ้งซ่อม',
      'สถานะ',
      'ช่างผู้รับผิดชอบ',
      'หมายเหตุ',
      'วันที่เสร็จ',
    ],
    [
      '14/12/2026, 04:15:00',
      '[REP-2026-0099] บอร์ดแอร์ Daikin Inverter — เปิดไม่ติด ไฟกระพริบ 3 ครั้ง',
      `${compressedDataUrl}\nhttps://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view`,
      'คุณสมชาย ใจดี (โทร: 081-234-5678)',
      'หน้าร้าน Web (ซ่อมพัสดุ Mail-in)',
      'ซ่อมบอร์ด/อิเล็กทรอนิกส์ (บอร์ดแอร์ Daikin Inverter)',
      'รอดำเนินการ',
      '',
      '[source:web--main] รหัส: REP-2026-0099 | โทร: 081-234-5678',
      '',
    ],
  ];

  const parsed = parseRepairsFromSheetRows(sheetRows);
  assert.equal(parsed.length, 1);
  const ticket = parsed[0];
  assert.equal(ticket.id, 'REP-2026-0099');
  assert.equal(ticket.source, 'web--main');
  assert.equal(ticket.name, 'คุณสมชาย ใจดี');
  assert.equal(ticket.customerPhone, '081-234-5678');
  assert.equal(ticket.imageUrls.length, 2);
  assert.equal(ticket.imageUrls[0], compressedDataUrl);
  assert.equal(isWebStorefrontRepairTicket(ticket), true);
  assert.equal(parseImageCellUrls(compressedDataUrl)[0], compressedDataUrl);
});








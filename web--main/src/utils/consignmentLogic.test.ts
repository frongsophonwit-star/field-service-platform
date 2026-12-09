import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMotorcycleFromConsignment,
  buildSurplusProductFromConsignment,
  calculateConsignmentBreakdown,
  createConsignmentSubmission,
  DEFAULT_CONSIGNMENT_RATES,
  isSafeConsignmentDriveUrl,
  sanitizeConsignmentList,
  syncConsignmentSoldByPublishedId,
} from './consignmentLogic';

test('calculateConsignmentBreakdown calculates real-time commission fee and net payout accurately', () => {
  const moto = calculateConsignmentBreakdown(45000, 'MOTORCYCLE', DEFAULT_CONSIGNMENT_RATES);
  assert.equal(moto.appliedRatePct, 5);
  assert.equal(moto.commissionFeeThb, 2250);
  assert.equal(moto.netPayoutThb, 42750);

  const customOverride = calculateConsignmentBreakdown(
    3600,
    'SURPLUS_ITEM',
    DEFAULT_CONSIGNMENT_RATES,
    12.5
  );
  assert.equal(customOverride.appliedRatePct, 12.5);
  assert.equal(customOverride.commissionFeeThb, 450);
  assert.equal(customOverride.netPayoutThb, 3150);
});

test('createConsignmentSubmission supports owner custom rate, categoryLabel, ownerNote, and HTTPS Drive URL', () => {
  const res = createConsignmentSubmission(
    [],
    {
      type: 'SURPLUS_ITEM',
      title: 'Fluke 302+ Digital Clamp Meter',
      categoryLabel: 'เครื่องมือวัดไฟฟ้า',
      surplusCategory: 'TOOLS',
      condition: 'BENCH_TESTED',
      askingPriceThb: 3200,
      commissionRatePct: 8,
      locationArea: 'บางนา กรุงเทพฯ',
      description: 'ใช้งานปกติ วัดกระแสแม่นยำ ตรวจเช็กหัววัดครบชุดพร้อมซอง',
      imageDriveUrl: 'https://drive.google.com/file/d/abc123/view',
      sellerName: 'คุณวิชัย',
      sellerPhone: '089-123-4567',
      sellerLineId: 'wichai_tools',
      ownerNote: 'โอนคืนกสิกร 012-3-45678-9 หลังปิดการขาย',
    },
    DEFAULT_CONSIGNMENT_RATES
  );

  assert.equal(res.ok, true);
  assert.ok(res.value);
  assert.equal(res.value.categoryLabel, 'เครื่องมือวัดไฟฟ้า');
  assert.equal(res.value.commissionRatePct, 8);
  assert.equal(res.value.commissionFeeThb, 256);
  assert.equal(res.value.netPayoutThb, 2944);
  assert.equal(res.value.imageDriveUrl, 'https://drive.google.com/file/d/abc123/view');
  assert.equal(res.value.ownerNote, 'โอนคืนกสิกร 012-3-45678-9 หลังปิดการขาย');
  assert.equal(res.value.status, 'PENDING_REVIEW');
});

test('sanitizeConsignmentList preserves valid Google Drive URLs and strips unsafe URLs', () => {
  assert.equal(isSafeConsignmentDriveUrl('https://drive.google.com/file/d/xyz/view'), true);
  assert.equal(isSafeConsignmentDriveUrl('javascript:alert(1)'), false);
  assert.equal(isSafeConsignmentDriveUrl('http://insecure.example.com/pic.jpg'), false);

  const sanitized = sanitizeConsignmentList([
    {
      id: 'csg-1',
      code: 'CSG-2601-01',
      type: 'SURPLUS_ITEM',
      title: 'Test Tool',
      categoryLabel: 'เครื่องมือช่าง',
      askingPriceThb: 1000,
      commissionRatePct: 10,
      commissionFeeThb: 100,
      netPayoutThb: 900,
      locationArea: 'กทม.',
      description: 'สภาพดีพร้อมใช้งานจริง',
      imageUrl: 'https://example.com/tool.jpg',
      imageDriveUrl: 'https://drive.google.com/file/d/xyz/view',
      sellerName: 'คุณเอ',
      sellerPhone: '0812345678',
      status: 'PENDING_REVIEW',
      createdAt: '2026-12-06',
      updatedAt: '2026-12-06',
    },
    {
      id: 'csg-2',
      code: 'CSG-2601-02',
      type: 'SURPLUS_ITEM',
      title: 'Bad URL Item',
      categoryLabel: 'เครื่องมือช่าง',
      askingPriceThb: 1000,
      commissionRatePct: 10,
      commissionFeeThb: 100,
      netPayoutThb: 900,
      locationArea: 'กทม.',
      description: 'สภาพดีพร้อมใช้งานจริง',
      imageUrl: 'javascript:alert(1)',
      imageDriveUrl: 'javascript:alert(1)',
      sellerName: 'คุณบี',
      sellerPhone: '0812345679',
      status: 'PENDING_REVIEW',
      createdAt: '2026-12-06',
      updatedAt: '2026-12-06',
    },
  ]);

  assert.equal(sanitized[0].imageDriveUrl, 'https://drive.google.com/file/d/xyz/view');
  assert.equal(sanitized[1].imageDriveUrl, undefined);
  assert.ok(!sanitized[1].imageUrl.startsWith('javascript:'));
});

test('buildMotorcycleFromConsignment and buildSurplusProductFromConsignment NEVER leak private seller, commission, or ownerNote fields', () => {
  const motoCreated = createConsignmentSubmission(
    [],
    {
      type: 'MOTORCYCLE',
      title: 'Honda PCX 160 ABS 2024',
      askingPriceThb: 72000,
      commissionRatePct: 5,
      locationArea: 'นนทบุรี',
      description: 'รถบ้านไมล์น้อย สภาพสวยมาก ไม่เคยล้ม',
      sellerName: 'คุณสมชาย (ลับ)',
      sellerPhone: '089-999-8888',
      sellerLineId: 'secret_line_id',
      ownerNote: 'หักค่าคอม 3600 โอนคืน 68400',
    },
    DEFAULT_CONSIGNMENT_RATES
  );
  assert.ok(motoCreated.value);
  const publicBike = buildMotorcycleFromConsignment(motoCreated.value, 72000);
  const bikeJson = JSON.stringify(publicBike);

  assert.equal(publicBike.isConsignment, true);
  assert.equal(publicBike.cashPriceThb, 72000);
  assert.ok(!bikeJson.includes('089-999-8888'));
  assert.ok(!bikeJson.includes('secret_line_id'));
  assert.ok(!bikeJson.includes('คุณสมชาย'));
  assert.ok(!bikeJson.includes('หักค่าคอม'));
  assert.equal('commissionRatePct' in publicBike, false);
  assert.equal('commissionFeeThb' in publicBike, false);
  assert.equal('netPayoutThb' in publicBike, false);
  assert.equal('ownerNote' in publicBike, false);

  const surplusCreated = createConsignmentSubmission(
    [],
    {
      type: 'SURPLUS_ITEM',
      title: 'Bosch GSB 18V Impact Drill',
      askingPriceThb: 2800,
      commissionRatePct: 10,
      locationArea: 'ลาดพร้าว',
      description: 'สว่านไร้สายพร้อมแบต 2 ก้อนและแท่นชาร์จแท้',
      sellerName: 'คุณประวิทย์ (ลับ)',
      sellerPhone: '085-555-4444',
      sellerLineId: 'private_seller_99',
      ownerNote: 'โอนคืนเจ้าของ 2520 บาท',
    },
    DEFAULT_CONSIGNMENT_RATES
  );
  assert.ok(surplusCreated.value);
  const publicProduct = buildSurplusProductFromConsignment(surplusCreated.value, 2800);
  const productJson = JSON.stringify(publicProduct);

  assert.equal(publicProduct.isConsignment, true);
  assert.equal(publicProduct.priceThb, 2800);
  assert.ok(!productJson.includes('085-555-4444'));
  assert.ok(!productJson.includes('private_seller_99'));
  assert.ok(!productJson.includes('คุณประวิทย์'));
  assert.ok(!productJson.includes('โอนคืนเจ้าของ'));
  assert.equal('commissionRatePct' in publicProduct, false);
  assert.equal('commissionFeeThb' in publicProduct, false);
  assert.equal('netPayoutThb' in publicProduct, false);
  assert.equal('ownerNote' in publicProduct, false);
});

test('syncConsignmentSoldByPublishedId automatically moves matching APPROVED_LISTED consignment to SOLD_PENDING_PAYOUT', () => {
  const list = [
    {
      id: 'csg-10',
      code: 'CSG-2612-01',
      type: 'SURPLUS_ITEM' as const,
      title: 'Fluke 117',
      categoryLabel: 'เครื่องมือช่าง',
      askingPriceThb: 4000,
      commissionRatePct: 10,
      commissionFeeThb: 400,
      netPayoutThb: 3600,
      locationArea: 'กทม.',
      description: 'สภาพสวยพร้อมสายวัด',
      imageUrl: 'https://example.com/117.jpg',
      sellerName: 'คุณหนึ่ง',
      sellerPhone: '0811112222',
      status: 'APPROVED_LISTED' as const,
      publishedItemId: 'prod-csg-999',
      createdAt: '2026-12-01',
      updatedAt: '2026-12-01',
    },
  ];

  const synced = syncConsignmentSoldByPublishedId(list, 'prod-csg-999', '2026-12-06');
  assert.equal(synced[0].status, 'SOLD_PENDING_PAYOUT');
  assert.equal(synced[0].soldAt, '2026-12-06');

  // Calling again or with non-matching ID should leave it unchanged
  const unchanged = syncConsignmentSoldByPublishedId(synced, 'prod-other', '2026-12-07');
  assert.equal(unchanged, synced);
});

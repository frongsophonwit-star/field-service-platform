import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateNextBookingNo,
  generateNextOrderNo,
  generateNextRepairNo,
  generateNextWorkOrderNo,
  normalizeOrderChannel,
  normalizeRepairSourceChannel,
} from './documentNumberEngine';
import {
  addRepairJob,
  createChannelOrder,
  createCustomerRepairRequest,
  generateCommerceBackendCodeGs,
  INITIAL_SURPLUS_PRODUCTS,
  SurplusOrder,
} from './commerceHubLogic';
import { generateWebMainAppsScriptCode } from './commerceEngine';
import {
  createMotorcycleBookingWithLock,
  INITIAL_MOTORCYCLES,
} from './motorcycleLogic';
import {
  createInitialStaffDemoState,
  createWorkOrder,
} from './staffLiveDemoLogic';

test('normalizeOrderChannel handles Shoppy/Shopee, Lazada, Car/Web Auto, and LINE aliases', () => {
  assert.equal(normalizeOrderChannel('shoppy'), 'SHOPEE');
  assert.equal(normalizeOrderChannel('SHOPEE'), 'SHOPEE');
  assert.equal(normalizeOrderChannel('SHP'), 'SHOPEE');
  assert.equal(normalizeOrderChannel('lazada'), 'LAZADA');
  assert.equal(normalizeOrderChannel('LZD'), 'LAZADA');
  assert.equal(normalizeOrderChannel('car'), 'WEB_AUTO');
  assert.equal(normalizeOrderChannel('WEB_AUTO'), 'WEB_AUTO');
  assert.equal(normalizeOrderChannel('pos'), 'LINE_WALKIN');
  assert.equal(normalizeOrderChannel('unknown'), 'WEB_STORE');

  assert.equal(normalizeRepairSourceChannel('shoppy'), 'SHOPEE');
  assert.equal(normalizeRepairSourceChannel('lazada'), 'LAZADA');
  assert.equal(normalizeRepairSourceChannel('moto'), 'WEB_AUTO');
  assert.equal(normalizeRepairSourceChannel(''), 'WEB_REPAIR');
});

test('generateNextOrderNo produces channel-specific sequential numbers and stays gap-safe after deletions', () => {
  const fixedDate = new Date('2026-12-08T10:00:00.000Z');

  assert.equal(generateNextOrderNo([], 'WEB_STORE', fixedDate), 'ORD-26001');
  assert.equal(generateNextOrderNo([], 'WEB_AUTO', fixedDate), 'CAR-26001');
  assert.equal(generateNextOrderNo([], 'SHOPEE', fixedDate), 'SHP-26001');
  assert.equal(generateNextOrderNo([], 'LAZADA', fixedDate), 'LZD-26001');
  assert.equal(generateNextOrderNo([], 'LINE_WALKIN', fixedDate), 'POS-26001');

  // Even if SHP-26002..26004 were deleted, next number advances past max (26005 -> 26006)
  const existing = [
    'ORD-26001',
    'ORD-26010',
    'SHP-26001',
    'SHP-26005',
    'LZD-26002',
    'CAR-26003',
  ];
  assert.equal(generateNextOrderNo(existing, 'WEB_STORE', fixedDate), 'ORD-26011');
  assert.equal(generateNextOrderNo(existing, 'SHOPEE', fixedDate), 'SHP-26006');
  assert.equal(generateNextOrderNo(existing, 'LAZADA', fixedDate), 'LZD-26003');
  assert.equal(generateNextOrderNo(existing, 'WEB_AUTO', fixedDate), 'CAR-26004');
});

test('generateNextRepairNo, generateNextBookingNo, and generateNextWorkOrderNo increment sequentially without collisions', () => {
  const fixedDate = new Date('2026-12-08T10:00:00.000Z');

  assert.equal(generateNextRepairNo([], fixedDate), 'REP-2601');
  assert.equal(generateNextRepairNo(['REP-2601', 'REP-2604'], fixedDate), 'REP-2605');
  assert.equal(generateNextRepairNo(['REP-2699'], fixedDate), 'REP-26100');

  assert.equal(generateNextBookingNo([], fixedDate), 'BK-2612-001');
  assert.equal(
    generateNextBookingNo(['BK-2612-001', 'BK-2612-007'], fixedDate),
    'BK-2612-008'
  );

  assert.equal(generateNextWorkOrderNo(['WO-2569-101', 'WO-2569-106']), 'WO-2569-107');
});

test('createChannelOrder auto-runs channel numbers for Shopee, Lazada, and Web Auto and deducts linked stock', () => {
  const products = INITIAL_SURPLUS_PRODUCTS.map((p) => ({ ...p }));
  const linkedProduct = products.find((p) => p.status === 'AVAILABLE' && p.quantity > 0)!;
  const initialQty = linkedProduct.quantity;
  const orders: SurplusOrder[] = [];

  const shopeeRes = createChannelOrder(products, orders, {
    channel: 'SHOPEE',
    externalOrderRef: '261208SHP999',
    productId: linkedProduct.id,
    productTitle: linkedProduct.title,
    quantity: 1,
    itemPriceThb: linkedProduct.priceThb,
    shippingFeeThb: 0,
    customerName: 'คุณเอ ช้อปปี้',
    customerPhone: '0811112222',
    shippingAddress: 'กรุงเทพฯ',
  });

  assert.equal(shopeeRes.ok, true);
  assert.ok(shopeeRes.value);
  assert.match(shopeeRes.value.createdOrder.orderNo, /^SHP-\d{2}001$/);
  assert.equal(shopeeRes.value.createdOrder.channel, 'SHOPEE');
  assert.equal(shopeeRes.value.createdOrder.externalOrderRef, '261208SHP999');

  const updatedProduct = shopeeRes.value.products.find((p) => p.id === linkedProduct.id)!;
  assert.equal(updatedProduct.quantity, initialQty - 1);

  const lazadaRes = createChannelOrder(
    shopeeRes.value.products,
    shopeeRes.value.orders,
    {
      channel: 'LAZADA',
      externalOrderRef: '92837465001',
      productTitle: 'สายวัดมัลติมิเตอร์ Cat III',
      quantity: 2,
      itemPriceThb: 350,
      shippingFeeThb: 40,
      customerName: 'คุณบี ลาซาด้า',
    }
  );

  assert.equal(lazadaRes.ok, true);
  assert.ok(lazadaRes.value);
  assert.match(lazadaRes.value.createdOrder.orderNo, /^LZD-\d{2}001$/);
  assert.equal(lazadaRes.value.createdOrder.totalThb, 740);

  const autoRes = createChannelOrder(
    lazadaRes.value.products,
    lazadaRes.value.orders,
    {
      channel: 'WEB_AUTO',
      externalOrderRef: '4กฉ 9012',
      productTitle: 'Honda Wave 125i จองคิวออกรถ',
      quantity: 1,
      itemPriceThb: 3000,
      customerName: 'คุณซี เว็บขายรถ',
    }
  );

  assert.equal(autoRes.ok, true);
  assert.ok(autoRes.value);
  assert.match(autoRes.value.createdOrder.orderNo, /^CAR-\d{2}001$/);
  assert.equal(autoRes.value.createdOrder.channel, 'WEB_AUTO');
});

test('customer and owner repair job creation auto-runs sequential REP numbers with sourceChannel', () => {
  const first = createCustomerRepairRequest([], {
    sourceChannel: 'SHOPEE',
    externalOrderRef: '261208CLAIM01',
    customerName: 'คุณสมชาย',
    customerPhone: '0899998888',
    deviceName: 'บอร์ดแอร์ Inverter',
    faultDescription: 'ไฟไม่เข้า ต้องการตรวจเช็กวงจรจ่ายไฟ',
    faultPhotos: ['data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
  });
  assert.equal(first.ok, true);
  assert.ok(first.created);
  assert.ok(first.value);
  assert.match(first.created.jobNo, /^REP-\d{2}01$/);
  assert.equal(first.created.sourceChannel, 'SHOPEE');
  assert.equal(first.created.externalOrderRef, '261208CLAIM01');

  const second = addRepairJob(first.value, {
    sourceChannel: 'WEB_AUTO',
    externalOrderRef: '1กข 4455',
    customerName: 'คุณสมหญิง',
    customerPhone: '0812345678',
    deviceName: 'กล่อง ECU มอเตอร์ไซค์',
    faultDescription: 'รอบเดินเบาสะดุด',
    repairFeeThb: 1200,
    returnShippingFeeThb: 60,
  });
  assert.equal(second.ok, true);
  assert.ok(second.value);
  assert.match(second.value[0].jobNo, /^REP-\d{2}02$/);
  assert.equal(second.value[0].sourceChannel, 'WEB_AUTO');
});

test('vehicle booking and staff work order creation use gap-safe sequential numbering', () => {
  const availableBikes = INITIAL_MOTORCYCLES.filter((m) => m.status === 'AVAILABLE');
  assert.ok(availableBikes.length >= 2);

  const slip = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const booking1 = createMotorcycleBookingWithLock(INITIAL_MOTORCYCLES, [], {
    motorcycleId: availableBikes[0].id,
    paymentType: 'CASH',
    downPaymentThb: 0,
    termMonths: 12,
    depositAmountThb: 1000,
    customerName: 'คุณทดสอบ จองรถ',
    customerPhone: '0812345678',
    slipDataUrl: slip,
  });
  assert.equal(booking1.ok, true);
  assert.ok(booking1.value);
  assert.match(booking1.value.createdBooking.bookingNo, /^BK-\d{4}-001$/);

  const booking2 = createMotorcycleBookingWithLock(
    booking1.value.motorcycles,
    booking1.value.bookings,
    {
      motorcycleId: availableBikes[1].id,
      paymentType: 'INSTALLMENT',
      downPaymentThb: 5000,
      termMonths: 12,
      depositAmountThb: 1500,
      customerName: 'คุณทดสอบ จองรถ 2',
      customerPhone: '0898765432',
      slipDataUrl: slip,
    }
  );
  assert.equal(booking2.ok, true);
  assert.ok(booking2.value);
  assert.match(booking2.value.createdBooking.bookingNo, /^BK-\d{4}-002$/);

  const staffState = createInitialStaffDemoState();
  const nextStaff = createWorkOrder(staffState, {
    title: 'เช็กปั๊มน้ำดาดฟ้า',
    location: 'อาคาร B ชั้นดาดฟ้า',
    system: 'ซ่อมบำรุงอาคาร',
    priority: 'ด่วนมาก',
    assigneeId: staffState.staffMembers[0].id,
    reportedBy: 'ฝ่ายอาคาร',
  });
  assert.equal(nextStaff.workOrders[0].id, 'WO-2569-107');
});

test('Code.gs backend templates include atomic sequential numbering for all channels', () => {
  const commerceCode = generateCommerceBackendCodeGs();
  assert.match(commerceCode, /nextRunningDocNo_/);
  assert.match(commerceCode, /orderPrefixByChannel_/);
  assert.match(commerceCode, /SHOPEE/);
  assert.match(commerceCode, /LAZADA/);
  assert.match(commerceCode, /WEB_AUTO/);

  const masterCode = generateWebMainAppsScriptCode();
  assert.match(masterCode, /nextSeqDocNo/);
  assert.match(masterCode, /channelOrderPrefix/);
  assert.match(masterCode, /SHOPEE/);
  assert.match(masterCode, /LAZADA/);
  assert.match(masterCode, /WEB_AUTO/);
});

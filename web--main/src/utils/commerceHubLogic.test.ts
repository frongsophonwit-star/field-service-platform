import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addRepairJob,
  addSurplusProduct,
  cancelRepairByCustomerLocal,
  cancelSurplusOrderAndRestoreStock,
  confirmSurplusOrderPayment,
  countPendingRepairNotifications,
  createCustomerRepairRequest,
  createSurplusOrderWithStockLock,
  filterSurplusProducts,
  formatOrderShippingLabel,
  generateCommerceBackendCodeGs,
  INITIAL_REPAIR_JOBS,
  INITIAL_SURPLUS_ORDERS,
  INITIAL_SURPLUS_PRODUCTS,
  lookupCustomerTrackingByPhone,
  MAX_REPAIR_FAULT_PHOTOS,
  normalizeRepairJobStatus,
  submitRepairInboundTrackingLocal,
  submitRepairPaymentSlipLocal,
  updateRepairJob,
  updateSurplusOrderTracking,
} from './commerceHubLogic';
import { DEFAULT_SITE_CONFIG, validateSiteConfig } from './portfolioLogic';

test('Surplus store anti-fraud stock lock prevents double ordering and supports confirm or cancel/restore', () => {
  const products = INITIAL_SURPLUS_PRODUCTS;
  const target = products[0]; // quantity = 1, AVAILABLE

  // Customer submits order with slip -> product immediately locks to PENDING_VERIFY
  const placed = createSurplusOrderWithStockLock(products, [], {
    productId: target.id,
    customerName: 'เธเธธเธ“เธชเธกเธเธฒเธข เธ—เธ”เธชเธญเธ',
    customerPhone: '081-999-8877',
    shippingAddress: '123/4 เธ–.เธเธฃเธฐเธฃเธฒเธก 9 เนเธเธงเธเธซเนเธงเธขเธเธงเธฒเธ เธเธฃเธธเธเน€เธ—เธเธฏ 10310',
    slipDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    slipFileName: 'slip-order.png',
  });
  assert.equal(placed.ok, true);
  assert.equal(placed.value!.createdOrder.totalThb, target.priceThb + target.shippingFeeThb);
  assert.equal(placed.value!.createdOrder.status, 'PENDING_SLIP');
  assert.equal(placed.value!.products[0].status, 'PENDING_VERIFY');

  // Second buyer cannot double-order while locked
  const secondTry = createSurplusOrderWithStockLock(
    placed.value!.products,
    placed.value!.orders,
    {
      productId: target.id,
      customerName: 'เธเธธเธ“เธเธเธ—เธตเนเธชเธญเธ',
      customerPhone: '082-111-2222',
      shippingAddress: '45/6 เธเธฃเธธเธเน€เธ—เธเธฏ 10200',
      slipDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    }
  );
  assert.equal(secondTry.ok, false);

  // Fake slip -> Owner cancels and restores stock back to AVAILABLE
  const cancelled = cancelSurplusOrderAndRestoreStock(
    placed.value!.products,
    placed.value!.orders,
    placed.value!.createdOrder.id
  );
  assert.equal(cancelled.orders[0].status, 'CANCELLED');
  assert.equal(cancelled.products[0].status, 'AVAILABLE');
  assert.equal(cancelled.products[0].quantity, 1);

  // Genuine order -> Owner confirms payment -> marks PACKING and decrements quantity to SOLD (qty=0)
  const placed2 = createSurplusOrderWithStockLock(cancelled.products, cancelled.orders, {
    productId: target.id,
    customerName: 'เธเธธเธ“เธฅเธนเธเธเนเธฒเธ•เธฑเธงเธเธฃเธดเธ',
    customerPhone: '089-412-5580',
    shippingAddress: '99/1 เธเธเธ—เธเธธเธฃเธต 11000',
    slipDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  });
  const confirmed = confirmSurplusOrderPayment(
    placed2.value!.products,
    placed2.value!.orders,
    placed2.value!.createdOrder.id
  );
  assert.equal(confirmed.orders[0].status, 'PACKING');
  assert.equal(confirmed.products[0].quantity, 0);
  assert.equal(confirmed.products[0].status, 'SOLD');

  // Add tracking number -> transitions order to SHIPPED
  const shipped = updateSurplusOrderTracking(
    confirmed.orders,
    placed2.value!.createdOrder.id,
    'TH9988776655Z',
    'Flash Express'
  );
  assert.equal(shipped[0].status, 'SHIPPED');
  assert.equal(shipped[0].trackingNo, 'TH9988776655Z');

  const label = formatOrderShippingLabel(shipped[0]);
  assert.match(label, /เธเธธเธ“เธฅเธนเธเธเนเธฒเธ•เธฑเธงเธเธฃเธดเธ/);
  assert.match(label, /089-412-5580/);
});

test('Product filters, Mail-in Repair jobs, sanitized phone tracking, and 3-sheet Code.gs template', () => {
  const tools = filterSurplusProducts(INITIAL_SURPLUS_PRODUCTS, 'TOOLS');
  assert.ok(tools.length >= 2 && tools.every((p) => p.category === 'TOOLS'));

  const addedProd = addSurplusProduct(INITIAL_SURPLUS_PRODUCTS, {
    title: 'เน€เธเธฒเน€เธงเธญเธฃเนเธเธฑเธเธเธฅเธฒเธข 24V 5A เธกเธทเธญเธชเธญเธเธชเธ เธฒเธเธ”เธต',
    category: 'ELECTRONICS',
    condition: 'USED_GOOD',
    priceThb: 450,
    shippingFeeThb: 50,
    quantity: 3,
    status: 'AVAILABLE',
    imageUrl: '/src/assets/images/elec_inverter_pcb_1796403725662.jpg',
    description: 'เน€เธ—เธชเธ•เนเนเธซเธฅเธ”เน€เธ•เนเธกเธเธดเธเธฑเธ”เนเธฅเนเธง',
    secretSerialMark: 'SECRET-MARK-99',
  });
  assert.equal(addedProd.ok, true);

  // Add Mail-in Repair Job & submit customer slip
  const addedRep = addRepairJob(INITIAL_REPAIR_JOBS, {
    customerName: 'เธเธธเธ“เธ—เธ”เธชเธญเธ เธเนเธญเธกเธเธญเธฃเนเธ”',
    customerPhone: '085-555-4321',
    deviceName: 'เธเธญเธฃเนเธ”เนเธญเธฃเน Mitsubishi Inverter',
    faultDescription: 'เธเธฑเธ”เธฅเธกเธเธญเธขเธฅเนเธฃเนเธญเธเนเธกเนเธซเธกเธธเธ',
    repairFeeThb: 900,
    returnShippingFeeThb: 60,
    status: 'REPAIRED_UNPAID',
  });
  assert.equal(addedRep.ok, true);
  const newJob = addedRep.value![0];
  const withSlip = submitRepairPaymentSlipLocal(addedRep.value!, newJob.id, {
    slipDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    slipFileName: 'repair-slip.png',
  });
  assert.equal(withSlip.ok, true);
  assert.ok(withSlip.value![0].paymentSubmittedAt);

  const updatedJob = updateRepairJob(withSlip.value!, newJob.id, {
    isPaid: true,
    trackingNo: 'EF123456789TH',
    carrierName: 'เนเธเธฃเธฉเธ“เธตเธขเนเนเธ—เธข EMS',
  });
  assert.equal(updatedJob[0].status, 'SHIPPED_BACK');
  assert.equal(updatedJob[0].isPaid, true);

  // Phone tracking returns ONLY that customer's records and masks shipping address
  const tracked = lookupCustomerTrackingByPhone(
    INITIAL_SURPLUS_ORDERS,
    updatedJob,
    '0894125580'
  );
  assert.equal(tracked.orders.length, 1);
  assert.equal(tracked.repairJobs.length, 1);
  assert.equal('shippingAddress' in tracked.orders[0], false);
  assert.ok(tracked.orders[0].maskedAddress.includes('โ€ขโ€ขโ€ข'));

  // Reject short phone
  const empty = lookupCustomerTrackingByPhone(INITIAL_SURPLUS_ORDERS, updatedJob, '089');
  assert.equal(empty.orders.length, 0);
  assert.equal(empty.repairJobs.length, 0);

  // Verify 4-sheet Code.gs template contains required sheets, security, and NO LINE push webhook
  const codeGs = generateCommerceBackendCodeGs();
  assert.match(codeGs, /SHEET_PRODUCTS = 'Products'/);
  assert.match(codeGs, /SHEET_ORDERS = 'Orders'/);
  assert.match(codeGs, /SHEET_REPAIRS = 'Repair_Jobs'/);
  assert.match(codeGs, /SHEET_CONSIGNMENTS = 'Consignments'/);
  assert.match(codeGs, /setupCommerceSheets/);
  assert.match(codeGs, /OWNER_SECRET_KEY/);
  assert.match(codeGs, /PENDING_VERIFY/);
  assert.match(codeGs, /customerTrack/);
  assert.match(codeGs, /createOrder/);
  assert.match(codeGs, /submitRepairSlip/);
  assert.match(codeGs, /submitRepairRequest/);
  assert.match(codeGs, /submitRepairInbound/);
  assert.match(codeGs, /cancelRepairByCustomer/);
  assert.match(codeGs, /faultPhotosJson/);
  assert.doesNotMatch(codeGs, /pushLineAlert_/);
  assert.doesNotMatch(codeGs, /LINE_CHANNEL_ACCESS_TOKEN/);
});

test('In-app Mail-in Repair Request validates 1-7 photos, creates REP-XXXX, supports quote, inbound tracking, cancel, and notifications', () => {
  const sampleImg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

  // Rejects 0 photos
  const zeroPhotos = createCustomerRepairRequest([], {
    customerName: 'เธเธธเธ“เธงเธดเธเธฑเธข เธเนเธฒเธเนเธญเธฃเน',
    customerPhone: '081-222-3344',
    deviceName: 'เธเธญเธฃเนเธ”เธเธญเธขเธฅเนเธฃเนเธญเธ Daikin Inverter',
    faultDescription: 'เน€เธเธดเธ”เนเธกเนเธ•เธดเธ” เธเธดเธงเธชเนเธเธฒเธ” เนเธเธเธฃเธฐเธเธฃเธดเธเนเธ”เธ',
    faultPhotos: [],
  });
  assert.equal(zeroPhotos.ok, false);

  // Rejects 8 photos (exceeds MAX_REPAIR_FAULT_PHOTOS = 7)
  const eightPhotos = createCustomerRepairRequest([], {
    customerName: 'เธเธธเธ“เธงเธดเธเธฑเธข เธเนเธฒเธเนเธญเธฃเน',
    customerPhone: '081-222-3344',
    deviceName: 'เธเธญเธฃเนเธ”เธเธญเธขเธฅเนเธฃเนเธญเธ Daikin Inverter',
    faultDescription: 'เน€เธเธดเธ”เนเธกเนเธ•เธดเธ” เธเธดเธงเธชเนเธเธฒเธ” เนเธเธเธฃเธฐเธเธฃเธดเธเนเธ”เธ',
    faultPhotos: Array.from({ length: MAX_REPAIR_FAULT_PHOTOS + 1 }, () => sampleImg),
  });
  assert.equal(eightPhotos.ok, false);

  // Accepts 6 photos (recommended 5-7) -> creates REP-XXXX with WAITING_PARCEL
  const created = createCustomerRepairRequest([], {
    customerName: 'เธเธธเธ“เธงเธดเธเธฑเธข เธเนเธฒเธเนเธญเธฃเน',
    customerPhone: '081-222-3344',
    deviceName: 'เธเธญเธฃเนเธ”เธเธญเธขเธฅเนเธฃเนเธญเธ Daikin Inverter',
    faultDescription: 'เน€เธเธดเธ”เนเธกเนเธ•เธดเธ” เธเธดเธงเธชเนเธเธฒเธ” เนเธเธเธฃเธฐเธเธฃเธดเธเนเธ”เธ',
    faultPhotos: Array.from({ length: 6 }, () => sampleImg),
  });
  assert.equal(created.ok, true);
  assert.ok(created.created);
  assert.match(created.created!.jobNo, /^REP-\d{4}$/);
  assert.equal(created.created!.status, 'WAITING_PARCEL');
  assert.equal(created.created!.faultPhotos?.length, 6);
  assert.equal(countPendingRepairNotifications(created.value!), 1);

  // Owner sends quote -> status remains WAITING_PARCEL and clears pending quote alert
  const quoted = updateRepairJob(created.value!, created.created!.id, {
    repairFeeThb: 950,
    returnShippingFeeThb: 60,
    quoteNote: 'เธเธฒเธ”เธงเนเธฒเนเธญเธเธตเธชเธงเธดเธ•เธเธดเนเธเนเธฅเธฐเธเธดเธงเธชเนเธเธฒเธ” เธเนเธญเธกเธเธฃเธฐเธกเธฒเธ“ 2 เธงเธฑเธ',
    status: 'WAITING_PARCEL',
  });
  assert.equal(quoted[0].status, 'WAITING_PARCEL');
  assert.equal(quoted[0].repairFeeThb, 950);
  assert.equal(quoted[0].quoteNote, 'เธเธฒเธ”เธงเนเธฒเนเธญเธเธตเธชเธงเธดเธ•เธเธดเนเธเนเธฅเธฐเธเธดเธงเธชเนเธเธฒเธ” เธเนเธญเธกเธเธฃเธฐเธกเธฒเธ“ 2 เธงเธฑเธ');
  assert.equal(countPendingRepairNotifications(quoted), 0);

  // Customer inbound tracking rejects mismatched phone
  const wrongPhone = submitRepairInboundTrackingLocal(quoted, quoted[0].id, '099-000-1111', {
    inboundTrackingNo: 'TH0123456789',
    inboundCarrierName: 'Flash Express',
  });
  assert.equal(wrongPhone.ok, false);

  // Customer accepts & enters inbound tracking
  const withInbound = submitRepairInboundTrackingLocal(quoted, quoted[0].id, '0812223344', {
    inboundTrackingNo: 'TH0123456789',
    inboundCarrierName: 'Flash Express',
  });
  assert.equal(withInbound.ok, true);
  assert.equal(withInbound.value![0].customerQuoteDecision, 'ACCEPTED');
  assert.equal(withInbound.value![0].inboundTrackingNo, 'TH0123456789');
  assert.equal(withInbound.value![0].inboundCarrierName, 'Flash Express');

  // Customer uploads payment slip after repair -> triggers owner red badge count again
  const repaired = updateRepairJob(withInbound.value!, quoted[0].id, {
    status: 'REPAIRED_UNPAID',
  });
  const paidSlip = submitRepairPaymentSlipLocal(repaired, quoted[0].id, {
    slipDataUrl: sampleImg,
    slipFileName: 'slip.jpg',
  });
  assert.equal(paidSlip.ok, true);
  assert.equal(countPendingRepairNotifications(paidSlip.value!), 1);

  // Second request: customer cancels after quote
  const created2 = createCustomerRepairRequest([], {
    customerName: 'เธเธธเธ“เธเธ เธฒ เธ—เธ”เธชเธญเธ',
    customerPhone: '086-777-8899',
    deviceName: 'เธเธญเธฃเนเธ”เน€เธเธฃเธทเนเธญเธเธเธฑเธเธเนเธฒ LG',
    faultDescription: 'เธเธถเนเธเนเธเนเธ” PE เนเธกเนเธเธฑเนเธเธซเธกเธฒเธ”',
    faultPhotos: [sampleImg],
  });
  assert.equal(created2.ok, true);
  const cancelled = cancelRepairByCustomerLocal(
    created2.value!,
    created2.created!.id,
    '086-777-8899'
  );
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.value![0].status, 'CANCELLED');
  assert.equal(cancelled.value![0].customerQuoteDecision, 'CANCELLED');

  // Legacy status normalization preserves backward compatibility
  assert.equal(normalizeRepairJobStatus('RECEIVED'), 'RECEIVED_REPAIRING');
  assert.equal(normalizeRepairJobStatus('INSPECTING_QUOTED'), 'WAITING_PARCEL');
  assert.equal(normalizeRepairJobStatus('UNKNOWN_OLD'), 'WAITING_PARCEL');

  // SiteConfig.repairShopAddress validation & fallback
  const customCfg = validateSiteConfig({
    ...DEFAULT_SITE_CONFIG,
    repairShopAddress: '  เนเธ•เนเธฐเธเนเธฒเธเธชเธกเธจเธฑเธเธ”เธดเน 99/1 เธเธเธ—เธเธธเธฃเธต เนเธ—เธฃ 02-000-TECH (ฝ่ายปฏิบัติการกลาง)  ',
  });
  assert.equal(customCfg.repairShopAddress, 'เนเธ•เนเธฐเธเนเธฒเธเธชเธกเธจเธฑเธเธ”เธดเน 99/1 เธเธเธ—เธเธธเธฃเธต เนเธ—เธฃ 02-000-TECH (ฝ่ายปฏิบัติการกลาง)');
  const fallbackCfg = validateSiteConfig({
    ...DEFAULT_SITE_CONFIG,
    repairShopAddress: '   ',
  });
  assert.equal(fallbackCfg.repairShopAddress, DEFAULT_SITE_CONFIG.repairShopAddress);
});


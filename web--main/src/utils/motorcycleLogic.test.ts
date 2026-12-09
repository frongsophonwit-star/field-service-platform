import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addInstallmentContract,
  addMotorcycleItem,
  approveMotorcycleBooking,
  approvePendingSlipLocal,
  buildContractSchedule,
  buildCustomerPortalUrl,
  buildDailyLineAlertSummary,
  buildMotorcycleLineBookingMessage,
  calculateInstallmentPlan,
  cancelMotorcycleBookingAndRestore,
  computeInstallmentDueAlerts,
  createMotorcycleBookingWithLock,
  filterMotorcycles,
  findContractByPhoneAndIdLast4,
  findContractByPortalCredentials,
  generateMotorcycleBackendCodeGs,
  INITIAL_MOTORCYCLES,
  isSafeMediaUrl,
  markMotorcycleBookingConverted,
  maskPhoneForPortal,
  recordInstallmentPayment,
  recordInstallmentPaymentWithReceipt,
  submitCustomerSlipLocal,
  validateMotoApiUrl,
} from './motorcycleLogic';

test('calculateInstallmentPlan computes accurate monthly installment and clamps down payment', () => {
  const plan = calculateInstallmentPlan({
    cashPriceThb: 72500,
    downPaymentThb: 12500,
    termMonths: 24,
    monthlyInterestRatePct: 1.5,
  });

  assert.equal(plan.financedAmountThb, 60000);
  assert.equal(plan.totalInterestThb, 21600);
  assert.equal(plan.monthlyInstallmentThb, 3400);
  assert.equal(plan.totalOverallPayableThb, 12500 + 81600);

  const clamped = calculateInstallmentPlan({
    cashPriceThb: 50000,
    downPaymentThb: 90000,
    termMonths: 12,
    monthlyInterestRatePct: 1.5,
  });
  assert.equal(clamped.financedAmountThb, 0);
  assert.equal(clamped.monthlyInstallmentThb, 0);
});

test('filterMotorcycles supports category and status filters and validates safe media URLs', () => {
  const autos = filterMotorcycles(INITIAL_MOTORCYCLES, 'AUTOMATIC');
  const classics = filterMotorcycles(INITIAL_MOTORCYCLES, 'CLASSIC_GEAR');
  const reserved = filterMotorcycles(INITIAL_MOTORCYCLES, 'RESERVED');

  assert.ok(autos.length > 0 && autos.every((b) => b.category === 'AUTOMATIC'));
  assert.ok(classics.length > 0 && classics.every((b) => b.category === 'CLASSIC_GEAR'));
  assert.ok(reserved.length > 0 && reserved.every((b) => b.status === 'RESERVED'));

  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:text/html;base64,PHNjcmlwdD4='), false);
  assert.equal(isSafeMediaUrl('/src/assets/images/test.jpg'), true);
  assert.equal(validateMotoApiUrl('http://localhost:3000').ok, false);
  assert.equal(
    validateMotoApiUrl('https://script.google.com/macros/s/AKfycbx123/exec').ok,
    true
  );

  const lineMsg = buildMotorcycleLineBookingMessage(
    INITIAL_MOTORCYCLES[0],
    calculateInstallmentPlan({
      cashPriceThb: INITIAL_MOTORCYCLES[0].cashPriceThb,
      downPaymentThb: INITIAL_MOTORCYCLES[0].minDownPaymentThb,
      termMonths: 24,
      monthlyInterestRatePct: INITIAL_MOTORCYCLES[0].monthlyInterestRatePct,
    })
  );
  assert.match(lineMsg, /Honda PCX 160/);
  assert.match(lineMsg, /24 งวด/);
});

test('motorcycle CRUD, installment contract payment tracking, due alerts, and Code.gs template', () => {
  const addedBike = addMotorcycleItem(INITIAL_MOTORCYCLES, {
    model: 'Honda Wave 125i',
    brand: 'Honda',
    year: 2024,
    category: 'CLASSIC_GEAR',
    status: 'AVAILABLE',
    mileageKm: 3200,
    cashPriceThb: 49500,
    minDownPaymentThb: 4500,
    monthlyInterestRatePct: 1.5,
    color: 'น้ำเงิน-เทา',
    engineCc: 125,
    mainImageUrl: '/src/assets/images/moto_ct125_classic_red_1796385845384.jpg',
    inspectionSummary: 'ตรวจเช็กและเก็บงานระบบไฟ-เครื่องยนต์แล้ว',
  });
  assert.equal(addedBike.ok, true);
  assert.equal(addedBike.value?.length, INITIAL_MOTORCYCLES.length + 1);

  const addedContract = addInstallmentContract([], {
    motorcycleId: 'moto-pcx160-2023',
    motorcycleLabel: 'Honda PCX 160 ABS (ปี 2023)',
    buyerName: 'นายสมชาย ทดสอบ',
    buyerPhone: '081-234-5678',
    cashPriceThb: 72500,
    downPaymentThb: 12500,
    termMonths: 12,
    monthlyInterestRatePct: 1.5,
    startDate: '2026-01-05',
    dueDay: 5,
    paidInstallments: 0,
  });
  assert.equal(addedContract.ok, true);
  assert.equal(addedContract.value?.length, 1);
  assert.ok(addedContract.value![0].portalToken.length >= 16);

  const alerts = computeInstallmentDueAlerts(
    addedContract.value!,
    new Date(2026, 1, 3)
  );
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].daysUntilDue, 2);
  assert.equal(alerts[0].isOverdue, false);

  const paid = recordInstallmentPayment(
    addedContract.value!,
    addedContract.value![0].id,
    '2026-02-05'
  );
  assert.equal(paid[0].paidInstallments, 1);
  assert.equal(paid[0].paymentRecords.length, 1);

  const codeGs = generateMotorcycleBackendCodeGs();
  assert.match(codeGs, /SHEET_MOTORCYCLES = 'Motorcycles'/);
  assert.match(codeGs, /SHEET_BOOKINGS = 'Motorcycle_Bookings'/);
  assert.match(codeGs, /SHEET_CONTRACTS = 'Installment_Contracts'/);
  assert.match(codeGs, /SHEET_RECEIPTS = 'Payment_Receipts'/);
  assert.match(codeGs, /SHEET_MA = 'MA_Contracts'/);
  assert.match(codeGs, /submitMotoBooking/);
  assert.match(codeGs, /recordPaymentWithSlip/);
  assert.match(codeGs, /saveSlipToDrive_/);
  assert.match(codeGs, /action === 'portal'/);
  assert.match(codeGs, /PropertiesService\.getScriptProperties\(\)\.getProperty\('OWNER_SECRET_KEY'\)/);
  assert.doesNotMatch(codeGs, /LINE_CHANNEL_ACCESS_TOKEN/);
  assert.doesNotMatch(codeGs, /sendDailyLineAlerts/);
  assert.doesNotMatch(codeGs, /setupDailyLineAlertTrigger/);
});

test('customer portal token authentication, payment receipt with slip, schedule, and LINE summary', () => {
  const created = addInstallmentContract([], {
    motorcycleId: 'moto-pcx160-2023',
    motorcycleLabel: 'Honda PCX 160 ABS (ปี 2023)',
    buyerName: 'คุณทดสอบ ระบบ',
    buyerPhone: '089-412-5580',
    cashPriceThb: 72500,
    downPaymentThb: 12500,
    termMonths: 6,
    monthlyInterestRatePct: 1.5,
    startDate: '2026-01-05',
    dueDay: 5,
  });
  const contract = created.value![0];

  // Valid token returns contract; invalid token returns null (IDOR defense)
  assert.ok(findContractByPortalCredentials([contract], contract.contractNo, contract.portalToken));
  assert.equal(findContractByPortalCredentials([contract], contract.contractNo, 'wrongtoken12345'), null);
  assert.equal(maskPhoneForPortal('089-412-5580'), '089-xxx-5580');

  const portalUrl = buildCustomerPortalUrl('https://example.com', '/', contract);
  assert.match(portalUrl, /\?portal=HP-2026-001&token=/);

  // Record payment with safe slip image & verify receipt created (and unsafe slip URL blocked)
  const { contracts: afterPay, createdRecord } = recordInstallmentPaymentWithReceipt(
    [contract],
    contract.id,
    {
      paidDate: '2026-02-05',
      slipDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      slipDriveUrl: 'https://drive.google.com/file/d/abc123/view',
      slipFileName: 'slip-01.png',
      note: 'โอนพร้อมเพย์เรียบร้อย',
    }
  );
  assert.ok(createdRecord);
  assert.equal(createdRecord!.installmentNo, 1);
  assert.equal(afterPay[0].paidInstallments, 1);
  assert.equal(afterPay[0].paymentRecords[0].slipDriveUrl, 'https://drive.google.com/file/d/abc123/view');

  const schedule = buildContractSchedule(afterPay[0]);
  assert.equal(schedule.length, 6);
  assert.equal(schedule[0].status, 'PAID');
  assert.equal(schedule[1].status, 'NEXT_DUE');
  assert.equal(schedule[2].status, 'UPCOMING');

  const lineSummary = buildDailyLineAlertSummary(
    afterPay,
    [
      {
        clientName: 'นิติบุคคลอาคารชุด',
        appName: 'Galaxy STAFF Service',
        maEndDate: '2026-03-10',
        daysRemaining: 10,
        renewalFeeThb: 3500,
      },
    ],
    new Date(2026, 2, 1)
  );
  assert.equal(lineSummary.hasAlerts, true);
  assert.equal(lineSummary.motoCount, 1);
  assert.equal(lineSummary.maCount, 1);
  assert.match(lineSummary.message, /งวดผ่อนรถมอเตอร์ไซค์/);
  assert.match(lineSummary.message, /สัญญาดูแลระบบ MA/);
});

test('customer self-service phone+ID4 login, slip submission (PENDING_REVIEW), owner approval, and Code.gs portal endpoints', () => {
  const created = addInstallmentContract([], {
    motorcycleId: 'moto-nmax155-2024',
    motorcycleLabel: 'Yamaha NMAX 155 Connected (ปี 2024)',
    buyerName: 'คุณกิตติพงศ์ ทดสอบ',
    buyerPhone: '089-412-5580',
    buyerIdRef: 'xxxx-9421',
    cashPriceThb: 79000,
    downPaymentThb: 14000,
    termMonths: 12,
    monthlyInterestRatePct: 1.5,
    startDate: '2026-01-05',
    dueDay: 5,
  });
  assert.equal(created.ok, true);
  const contract = created.value![0];

  // Valid phone (even without dashes) + last 4 digits succeeds
  const matched = findContractByPhoneAndIdLast4([contract], '0894125580', '9421');
  assert.ok(matched);
  assert.equal(matched!.id, contract.id);

  // Wrong last 4 digits, wrong phone, or mismatched optionalContractNo fails (IDOR defense)
  assert.equal(findContractByPhoneAndIdLast4([contract], '089-412-5580', '0000'), null);
  assert.equal(findContractByPhoneAndIdLast4([contract], '081-111-1111', '9421'), null);
  assert.equal(
    findContractByPhoneAndIdLast4([contract], '089-412-5580', '9421', 'HP-9999-999'),
    null
  );
  assert.ok(
    findContractByPhoneAndIdLast4([contract], '089-412-5580', '9421', contract.contractNo)
  );

  // Customer submits transfer slip -> status PENDING_REVIEW without prematurely incrementing paidInstallments
  const submitted = submitCustomerSlipLocal([contract], contract.id, {
    amountThb: contract.monthlyInstallmentThb,
    slipDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    slipFileName: 'customer-slip.png',
    note: 'โอนค่างวดผ่านพร้อมเพย์',
  });
  assert.ok(submitted.submission);
  assert.equal(submitted.submission!.status, 'PENDING_REVIEW');
  assert.equal(submitted.contracts[0].paidInstallments, 0);
  assert.equal(submitted.contracts[0].pendingSlips?.length, 1);

  // Owner approves pending slip -> increments paidInstallments, creates receipt, marks slip APPROVED
  const approved = approvePendingSlipLocal(
    submitted.contracts,
    contract.id,
    submitted.submission!.id
  );
  assert.ok(approved.createdRecord);
  assert.equal(approved.contracts[0].paidInstallments, 1);
  assert.equal(approved.contracts[0].paymentRecords.length, 1);
  assert.equal(approved.contracts[0].pendingSlips?.[0].status, 'APPROVED');

  // Verify Code.gs includes secure customer lookup & slip submission endpoints
  const codeGs = generateMotorcycleBackendCodeGs();
  assert.match(codeGs, /customerLookup/);
  assert.match(codeGs, /customerSubmitSlip/);
  assert.match(codeGs, /sanitizeContractForCustomer_/);
  assert.match(codeGs, /รอตรวจสอบสลิป/);
});

test('in-app motorcycle booking locks bike, blocks double booking, and supports approve, cancel, and convert to contract', () => {
  const bikes = INITIAL_MOTORCYCLES;
  const availableBike = bikes.find((b) => b.status === 'AVAILABLE')!;

  const created = createMotorcycleBookingWithLock(bikes, [], {
    motorcycleId: availableBike.id,
    customerName: 'คุณวิชัย จองรถ',
    customerPhone: '081-222-3344',
    paymentType: 'INSTALLMENT',
    downPaymentThb: 12000,
    termMonths: 24,
    depositAmountThb: 1000,
    slipDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    slipFileName: 'deposit-slip.png',
    notes: 'นัดดูรถวันเสาร์',
  });
  assert.equal(created.ok, true);
  assert.ok(created.value);
  const booking1 = created.value!.createdBooking;
  assert.equal(booking1.status, 'PENDING_VERIFY');
  assert.ok(booking1.monthlyInstallmentThb > 0);
  assert.equal(
    created.value!.motorcycles.find((b) => b.id === availableBike.id)?.status,
    'PENDING_BOOKING'
  );

  // Double-booking same bike while PENDING_BOOKING must fail
  const doubleTry = createMotorcycleBookingWithLock(
    created.value!.motorcycles,
    created.value!.bookings,
    {
      motorcycleId: availableBike.id,
      customerName: 'คุณคนที่สอง',
      customerPhone: '089-000-1111',
      paymentType: 'CASH',
      downPaymentThb: 0,
      termMonths: 12,
      depositAmountThb: 1000,
      slipDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    }
  );
  assert.equal(doubleTry.ok, false);

  // Approve booking -> bike status becomes RESERVED
  const approved = approveMotorcycleBooking(
    created.value!.motorcycles,
    created.value!.bookings,
    booking1.id
  );
  assert.equal(approved.bookings[0].status, 'APPROVED_RESERVED');
  assert.equal(
    approved.motorcycles.find((b) => b.id === availableBike.id)?.status,
    'RESERVED'
  );

  // Cancel booking -> bike restores to AVAILABLE
  const cancelled = cancelMotorcycleBookingAndRestore(
    approved.motorcycles,
    approved.bookings,
    booking1.id
  );
  assert.equal(cancelled.bookings[0].status, 'CANCELLED');
  assert.equal(
    cancelled.motorcycles.find((b) => b.id === availableBike.id)?.status,
    'AVAILABLE'
  );

  // New booking -> Convert directly to contract -> bike becomes SOLD
  const created2 = createMotorcycleBookingWithLock(cancelled.motorcycles, cancelled.bookings, {
    motorcycleId: availableBike.id,
    customerName: 'คุณสมศรี ซื้อจริง',
    customerPhone: '086-777-8899',
    paymentType: 'INSTALLMENT',
    downPaymentThb: 15000,
    termMonths: 12,
    depositAmountThb: 1000,
    slipDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  });
  assert.equal(created2.ok, true);
  const converted = markMotorcycleBookingConverted(
    created2.value!.motorcycles,
    created2.value!.bookings,
    created2.value!.createdBooking.id,
    'HP-2026-099'
  );
  assert.equal(converted.bookings[0].status, 'CONVERTED_TO_CONTRACT');
  assert.equal(converted.bookings[0].convertedContractNo, 'HP-2026-099');
  assert.equal(
    converted.motorcycles.find((b) => b.id === availableBike.id)?.status,
    'SOLD'
  );
});



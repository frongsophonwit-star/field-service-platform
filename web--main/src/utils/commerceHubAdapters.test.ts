import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildUnifiedCustomerOrderRecords,
  fromHubCategoryTab,
  lookupUnifiedCustomerOrdersByPhone,
  toHubCategoryTab,
  toInstallmentPlanResult,
  toPublicGearProductItem,
  toPublicMotorcycleItem,
} from './commerceHubAdapters';
import { INITIAL_REPAIR_JOBS, INITIAL_SURPLUS_ORDERS, INITIAL_SURPLUS_PRODUCTS } from './commerceHubLogic';
import {
  calculateInstallmentPlan,
  createMotorcycleBookingWithLock,
  INITIAL_MOTORCYCLES,
} from './motorcycleLogic';

test('commerceHub adapters map category tabs, installment plans, and strip private fields publicly', () => {
  assert.equal(toHubCategoryTab('profile'), 'profile');
  assert.equal(toHubCategoryTab('mep'), 'mep_repair');
  assert.equal(toHubCategoryTab('software'), 'software_plans');
  assert.equal(toHubCategoryTab('showroom'), 'showroom_gear');
  assert.equal(toHubCategoryTab('store'), 'showroom_gear');
  assert.equal(fromHubCategoryTab('profile'), 'profile');
  assert.equal(fromHubCategoryTab('showroom_gear', false), 'store');

  const bike = INITIAL_MOTORCYCLES[0];
  const publicBike = toPublicMotorcycleItem(bike);
  assert.equal(publicBike.brandModel, bike.model);
  assert.equal('costPrice' in publicBike, false);

  const product = INITIAL_SURPLUS_PRODUCTS[0];
  const publicGear = toPublicGearProductItem(product);
  assert.equal(publicGear.name, product.title);
  assert.equal('secretMarkOrSerial' in publicGear, false);

  const calc = calculateInstallmentPlan({
    cashPriceThb: 72500,
    downPaymentThb: 12500,
    termMonths: 24,
    monthlyInterestRatePct: 1.5,
  });
  const plan = toInstallmentPlanResult(calc);
  assert.equal(plan.financePrincipal, 60000);
  assert.equal(plan.monthlyPayment, 3400);
});

test('unified CustomerOrderRecord builder and phone lookup combine MOTO_BOOKING, GEAR_ORDER, and MAIL_REPAIR safely', () => {
  const availableBike = INITIAL_MOTORCYCLES.find((b) => b.status === 'AVAILABLE')!;
  const booked = createMotorcycleBookingWithLock(INITIAL_MOTORCYCLES, [], {
    motorcycleId: availableBike.id,
    customerName: 'คุณลูกค้า ครบวงจร',
    customerPhone: '089-412-5580',
    paymentType: 'INSTALLMENT',
    downPaymentThb: 12000,
    termMonths: 24,
    depositAmountThb: 1000,
    slipDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  });
  assert.equal(booked.ok, true);

  const unified = buildUnifiedCustomerOrderRecords({
    bookings: booked.value!.bookings,
    orders: INITIAL_SURPLUS_ORDERS,
    repairJobs: INITIAL_REPAIR_JOBS,
    includePrivate: false,
  });
  assert.ok(unified.some((r) => r.type === 'MOTO_BOOKING'));
  assert.ok(unified.some((r) => r.type === 'GEAR_ORDER'));
  assert.ok(unified.some((r) => r.type === 'MAIL_REPAIR'));
  assert.ok(unified.every((r) => r.slipDataUrl === undefined));

  const matched = lookupUnifiedCustomerOrdersByPhone(
    {
      bookings: booked.value!.bookings,
      orders: INITIAL_SURPLUS_ORDERS,
      repairJobs: INITIAL_REPAIR_JOBS,
    },
    '0894125580'
  );
  assert.ok(matched.some((r) => r.type === 'MOTO_BOOKING' && r.status === 'รอตรวจสอบยอด'));
  assert.ok(matched.some((r) => r.type === 'GEAR_ORDER'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addManualCodeSubscription,
  approveSubscriptionAndExtend,
  CODE_RENTAL_CATALOG,
  computeSubscriptionRemainingDays,
  countPendingSubscriptions,
  createCodeSubscriptionRequest,
  deleteCodeSubscription,
  extendSubscriptionDays,
  INITIAL_CODE_SUBSCRIPTIONS,
  lookupSubscriptionsByPhone,
  parseSubscriptionUpgradeIntent,
  resolveEffectiveSubscriptionStatus,
  SUBSCRIPTION_ADDON_DEFINITIONS,
  SUBSCRIPTION_PLAN_DEFINITIONS,
  switchSubscriptionBillingCycle,
  toggleSubscriptionSuspend,
} from './subscriptionLogic';

test('subscription plan and add-on definitions match staff-main quota engine', () => {
  assert.deepEqual(SUBSCRIPTION_PLAN_DEFINITIONS.starter.monthly.quota, {
    activeSeats: 3,
    aiCallsPerMonth: 100,
    obd2Enabled: false,
    storageGb: 5,
  });
  assert.deepEqual(SUBSCRIPTION_PLAN_DEFINITIONS.pro.yearly.quota, {
    activeSeats: 10,
    aiCallsPerMonth: 1000,
    obd2Enabled: false,
    storageGb: 50,
  });
  assert.deepEqual(SUBSCRIPTION_PLAN_DEFINITIONS.enterprise.monthly.quota, {
    activeSeats: 50,
    aiCallsPerMonth: 5000,
    obd2Enabled: true,
    storageGb: 500,
  });
  assert.equal(SUBSCRIPTION_ADDON_DEFINITIONS['extra-seats'].quotaAmount, 1);
  assert.equal(SUBSCRIPTION_ADDON_DEFINITIONS['ai-credits'].quotaAmount, 100);
});

test('subscription upgrade intent uses allowlist sanitization', () => {
  assert.deepEqual(
    parseSubscriptionUpgradeIntent(
      '?upgrade=pro&addon=ai-credits&tenant_id=tenant-01'
    ),
    { planId: 'pro', addOnId: 'ai-credits', tenantId: 'tenant-01' }
  );
  assert.equal(
    parseSubscriptionUpgradeIntent('?upgrade=other&tenant_id=tenant-01'),
    null
  );
  assert.equal(
    parseSubscriptionUpgradeIntent('?upgrade=other&addon=ai-credits'),
    null
  );
  assert.deepEqual(
    parseSubscriptionUpgradeIntent('?upgrade=enterprise&tenant_id=bad tenant'),
    { planId: 'enterprise', addOnId: undefined, tenantId: undefined }
  );
});

test('createCodeSubscriptionRequest validates slip and creates PENDING subscription with SUB-XXXX', () => {
  const missingSlip = createCodeSubscriptionRequest(INITIAL_CODE_SUBSCRIPTIONS, {
    productId: CODE_RENTAL_CATALOG[0].id,
    productName: CODE_RENTAL_CATALOG[0].name,
    billingCycle: 'MONTHLY',
    priceThb: 1490,
    customerName: 'คุณกิตติ',
    customerPhone: '089-111-2222',
    customerOrgOrDomain: 'kitti-shop.web.app',
    slipDataUrl: '',
  });
  assert.equal(missingSlip.ok, false);

  const created = createCodeSubscriptionRequest(
    INITIAL_CODE_SUBSCRIPTIONS,
    {
      productId: CODE_RENTAL_CATALOG[0].id,
      productName: CODE_RENTAL_CATALOG[0].name,
      billingCycle: 'YEARLY',
      priceThb: 14900,
      customerName: 'คุณกิตติ',
      customerPhone: '089-111-2222',
      customerOrgOrDomain: 'kitti-shop.web.app',
      slipDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      slipFileName: 'slip.png',
    },
    '2026-05-01'
  );

  assert.equal(created.ok, true);
  assert.ok(created.created);
  assert.equal(created.created.status, 'PENDING');
  assert.equal(created.created.durationDays, 365);
  assert.match(created.created.subNo, /^SUB-\d+$/);
  assert.equal(
    countPendingSubscriptions(created.value!),
    countPendingSubscriptions(INITIAL_CODE_SUBSCRIPTIONS) + 1
  );
});

test('approveSubscriptionAndExtend activates PENDING with +30d (MONTHLY) and +365d (YEARLY) and extends from future expiry', () => {
  const monthlyReq = createCodeSubscriptionRequest(
    [],
    {
      productId: CODE_RENTAL_CATALOG[1].id,
      productName: CODE_RENTAL_CATALOG[1].name,
      billingCycle: 'MONTHLY',
      priceThb: 990,
      customerName: 'ช่างเอ',
      customerPhone: '082-000-1111',
      customerOrgOrDomain: 'a-garage.app',
      slipDataUrl: 'data:image/jpeg;base64,/9j/4AAQ=',
    },
    '2026-05-01'
  );
  assert.equal(monthlyReq.ok, true);
  const subId = monthlyReq.created!.id;

  // Approve on 2026-05-01 -> +30 days = 2026-05-31
  const approved = approveSubscriptionAndExtend(monthlyReq.value!, subId, '2026-05-01');
  assert.equal(approved[0].status, 'ACTIVE');
  assert.equal(approved[0].startDate, '2026-05-01');
  assert.equal(approved[0].expiryDate, '2026-05-31');
  assert.equal(computeSubscriptionRemainingDays(approved[0].expiryDate, '2026-05-11'), 20);

  // Switch to YEARLY and extend +365 from existing future expiry (2026-05-31 + 365d = 2027-05-31)
  const switched = switchSubscriptionBillingCycle(approved, subId, 'YEARLY', '2026-05-11');
  assert.equal(switched[0].billingCycle, 'YEARLY');
  assert.equal(switched[0].durationDays, 365);
  assert.equal(switched[0].priceThb, CODE_RENTAL_CATALOG[1].yearlyPriceThb);

  const extended = extendSubscriptionDays(switched, subId, 365, '2026-05-11');
  assert.equal(extended[0].expiryDate, '2027-05-31');

  // Suspend & reactivate
  const suspended = toggleSubscriptionSuspend(extended, subId, '2026-05-12');
  assert.equal(suspended[0].status, 'SUSPENDED');
  assert.equal(resolveEffectiveSubscriptionStatus(suspended[0], '2026-05-12'), 'SUSPENDED');

  const reactivated = toggleSubscriptionSuspend(suspended, subId, '2026-05-13');
  assert.equal(reactivated[0].status, 'ACTIVE');
});

test('lookupSubscriptionsByPhone strips slipDataUrl and matches normalized phone digits', () => {
  const added = addManualCodeSubscription(
    [],
    {
      productId: CODE_RENTAL_CATALOG[2].id,
      productName: CODE_RENTAL_CATALOG[2].name,
      billingCycle: 'YEARLY',
      priceThb: 19900,
      customerName: 'ร้านช่างบี',
      customerPhone: '085-999-8877',
      customerOrgOrDomain: 'b-hub.app',
    },
    '2026-01-01'
  );
  assert.equal(added.ok, true);
  const found = lookupSubscriptionsByPhone(added.value!, '0859998877');
  assert.equal(found.length, 1);
  assert.equal(found[0].expiryDate, '2027-01-01');
  assert.equal('slipDataUrl' in found[0], false);

  // Expired check after expiry date
  assert.equal(resolveEffectiveSubscriptionStatus(added.value![0], '2027-01-05'), 'EXPIRED');

  // Delete
  const deleted = deleteCodeSubscription(added.value!, added.created!.id);
  assert.equal(deleted.length, 0);
});

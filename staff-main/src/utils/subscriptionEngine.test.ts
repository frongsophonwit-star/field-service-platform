import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SubscriptionMutationLock,
  changeSubscriptionPlan,
  consumeSubscriptionQuota,
  createInitialSubscription,
  getSubscriptionEntitlement,
  processSubscriptionWebhook,
} from './subscriptionEngine';

test('quota consumption rejects when the plan limit is full', () => {
  const now = new Date('2026-12-10T03:00:00Z');
  const state = createInitialSubscription(now);
  state.status = 'active';
  state.currentPeriodEnd = '2027-01-10T03:00:00Z';
  state.usage.aiCallsThisMonth = 100;

  const result = consumeSubscriptionQuota(state, 'aiCalls', 1, now);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.error, /โควตา/);
  }
});

test('changing plan updates limits and preserves add-on entitlements', () => {
  const now = new Date('2026-12-10T03:00:00Z');
  const state = createInitialSubscription(now);
  state.addOns.extraSeats = 2;
  state.addOns.aiCredits = 500;
  const changed = changeSubscriptionPlan(state, 'enterprise', 'yearly', now);
  const entitlement = getSubscriptionEntitlement(changed, now);

  assert.equal(changed.planId, 'enterprise');
  assert.equal(changed.billingCycle, 'yearly');
  assert.equal(entitlement.limits.activeSeats, 52);
  assert.equal(entitlement.limits.aiCallsPerMonth, 5500);
  assert.equal(entitlement.canUseObd2, true);
});

test('webhook idempotency prevents duplicate subscription and invoice effects', () => {
  const state = createInitialSubscription(new Date('2026-12-10T03:00:00Z'));
  const event = {
    idempotencyKey: 'idem-payment-001',
    providerEventId: 'evt-001',
    type: 'payment_succeeded' as const,
    planId: 'pro' as const,
    billingCycle: 'monthly' as const,
    amount: 2490,
    paymentMethod: 'PROMPTPAY_QR' as const,
    periodEnd: '2027-01-10T03:00:00Z',
    receivedAt: '2026-12-10T03:00:00Z',
  };

  const first = processSubscriptionWebhook(state, event);
  const duplicate = processSubscriptionWebhook(first.state, event);
  assert.equal(first.duplicate, false);
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.state.processedWebhookKeys.length, 1);
  assert.equal(duplicate.state.status, 'active');
  assert.equal(duplicate.state.planId, 'pro');
});

test('expired past-due subscription enters grace period and locks creation', () => {
  const now = new Date('2026-12-10T03:00:00Z');
  const state = createInitialSubscription(now);
  state.status = 'past_due';
  state.currentPeriodEnd = '2026-12-09T03:00:00Z';

  const entitlement = getSubscriptionEntitlement(state, now);
  assert.equal(entitlement.status, 'grace_period');
  assert.equal(entitlement.canCreateJob, false);
  assert.equal(entitlement.canUseAddOn, false);
  assert.equal(entitlement.canRead, true);
  assert.equal(entitlement.canExport, true);
});

test('successful payment resets monthly AI usage for the new period', () => {
  const state = createInitialSubscription(new Date('2026-12-10T03:00:00Z'));
  state.status = 'past_due';
  state.usage.aiCallsThisMonth = 90;
  const event = {
    idempotencyKey: 'idem-payment-renew',
    providerEventId: 'evt-renew',
    type: 'payment_succeeded' as const,
    amount: 990,
    paymentMethod: 'CREDIT_CARD' as const,
    periodEnd: '2027-01-10T03:00:00Z',
    receivedAt: '2026-12-10T03:00:00Z',
  };

  const result = processSubscriptionWebhook(state, event);
  assert.equal(result.state.usage.aiCallsThisMonth, 0);
  assert.equal(result.state.currentPeriodStart, event.receivedAt);
  assert.equal(result.state.currentPeriodEnd, event.periodEnd);
});

test('subscription mutation lock serializes concurrent quota changes', async () => {
  const lock = new SubscriptionMutationLock();
  let counter = 0;
  const increment = () =>
    lock.runExclusive(async () => {
      const current = counter;
      await Promise.resolve();
      counter = current + 1;
    });

  await Promise.all([increment(), increment(), increment()]);
  assert.equal(counter, 3);
});

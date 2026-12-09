import type {
  SubscriptionAddOns,
  SubscriptionBillingCycle,
  SubscriptionEntitlement,
  SubscriptionInvoice,
  SubscriptionPlanId,
  SubscriptionPlanLimits,
  SubscriptionQuotaKind,
  SubscriptionState,
  SubscriptionStatus,
  SubscriptionWebhookEvent,
} from '../types';

export const SUBSCRIPTION_PLAN_DEFINITIONS: Record<
  SubscriptionPlanId,
  Record<SubscriptionBillingCycle, { priceThb: number; limits: SubscriptionPlanLimits }>
> = {
  starter: {
    monthly: {
      priceThb: 990,
      limits: { activeSeats: 3, aiCallsPerMonth: 100, obd2Enabled: false, storageGb: 5 },
    },
    yearly: {
      priceThb: 9900,
      limits: { activeSeats: 3, aiCallsPerMonth: 100, obd2Enabled: false, storageGb: 5 },
    },
  },
  pro: {
    monthly: {
      priceThb: 2490,
      limits: { activeSeats: 10, aiCallsPerMonth: 1000, obd2Enabled: false, storageGb: 50 },
    },
    yearly: {
      priceThb: 24900,
      limits: { activeSeats: 10, aiCallsPerMonth: 1000, obd2Enabled: false, storageGb: 50 },
    },
  },
  enterprise: {
    monthly: {
      priceThb: 6990,
      limits: { activeSeats: 50, aiCallsPerMonth: 5000, obd2Enabled: true, storageGb: 500 },
    },
    yearly: {
      priceThb: 69900,
      limits: { activeSeats: 50, aiCallsPerMonth: 5000, obd2Enabled: true, storageGb: 500 },
    },
  },
};

function normalizedAmount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

function addMonths(iso: string, months: number): string {
  const date = new Date(iso);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString();
}

export function createInitialSubscription(now = new Date()): SubscriptionState {
  const currentPeriodStart = now.toISOString();
  const trialEndsAt = addMonths(currentPeriodStart, 0);
  const trialEnd = new Date(trialEndsAt);
  trialEnd.setUTCDate(trialEnd.getUTCDate() + 14);
  return {
    id: 'SUB-PRIMARY',
    planId: 'starter',
    billingCycle: 'monthly',
    status: 'trial',
    currentPeriodStart,
    currentPeriodEnd: trialEnd.toISOString(),
    trialEndsAt: trialEnd.toISOString(),
    cancelAtPeriodEnd: false,
    addOns: { extraSeats: 0, aiCredits: 0 },
    usage: { activeSeats: 0, aiCallsThisMonth: 0, storageGb: 0 },
    processedWebhookKeys: [],
    updatedAt: currentPeriodStart,
  };
}

export function getPlanLimits(state: SubscriptionState): SubscriptionPlanLimits {
  const base = SUBSCRIPTION_PLAN_DEFINITIONS[state.planId][state.billingCycle].limits;
  return {
    activeSeats: base.activeSeats + state.addOns.extraSeats,
    aiCallsPerMonth: base.aiCallsPerMonth + state.addOns.aiCredits,
    obd2Enabled: base.obd2Enabled,
    storageGb: base.storageGb,
  };
}

export function resolveSubscriptionStatus(
  state: SubscriptionState,
  now = new Date()
): SubscriptionStatus {
  if (state.status === 'suspended') return 'suspended';
  if (state.status === 'grace_period') return 'grace_period';
  if (new Date(state.currentPeriodEnd).getTime() <= now.getTime()) {
    if (state.status === 'trial' || state.status === 'past_due') return 'grace_period';
    return 'suspended';
  }
  return state.status;
}

export function getSubscriptionEntitlement(
  state: SubscriptionState,
  now = new Date()
): SubscriptionEntitlement {
  const status = resolveSubscriptionStatus(state, now);
  const limits = getPlanLimits(state);
  const remaining = {
    activeSeats: Math.max(0, limits.activeSeats - state.usage.activeSeats),
    aiCalls: Math.max(0, limits.aiCallsPerMonth - state.usage.aiCallsThisMonth),
    storageGb: Math.max(0, limits.storageGb - state.usage.storageGb),
  };
  const canCreate = status === 'trial' || status === 'active' || status === 'past_due';
  const canUseAddOn = status === 'trial' || status === 'active';
  let reason: string | undefined;
  if (status === 'grace_period') reason = 'ช่วงผ่อนผันสิ้นสุดแล้ว: ดูและส่งออกข้อมูลเก่าได้เท่านั้น';
  if (status === 'suspended') reason = 'การสมัครสมาชิกถูกระงับ: ดูและส่งออกข้อมูลเก่าได้เท่านั้น';
  return {
    planId: state.planId,
    status,
    limits,
    usage: state.usage,
    remaining,
    canRead: true,
    canExport: true,
    canCreateJob: canCreate,
    canUseAddOn,
    canUseObd2: canUseAddOn && limits.obd2Enabled,
    reason,
  };
}

export type QuotaConsumeResult =
  | { ok: true; state: SubscriptionState; entitlement: SubscriptionEntitlement }
  | { ok: false; error: string; entitlement: SubscriptionEntitlement };

export function consumeSubscriptionQuota(
  state: SubscriptionState,
  kind: SubscriptionQuotaKind,
  amount: number,
  now = new Date()
): QuotaConsumeResult {
  const entitlement = getSubscriptionEntitlement(state, now);
  const value = normalizedAmount(amount);
  if (value <= 0) return { ok: false, error: 'จำนวนที่ใช้ต้องมากกว่า 0', entitlement };
  if (!entitlement.canCreateJob) {
    return { ok: false, error: entitlement.reason || 'การสมัครสมาชิกไม่อนุญาตให้ใช้โควตา', entitlement };
  }
  const quotaKey =
    kind === 'activeSeats'
      ? 'activeSeats'
      : kind === 'aiCalls'
        ? 'aiCalls'
        : 'storageGb';
  const available = entitlement.remaining[quotaKey];
  if (value > available) {
    return { ok: false, error: `โควตา${kind}ไม่เพียงพอ (เหลือ ${available})`, entitlement };
  }
  const usage = { ...state.usage };
  if (kind === 'activeSeats') usage.activeSeats += value;
  if (kind === 'aiCalls') usage.aiCallsThisMonth += value;
  if (kind === 'storageGb') usage.storageGb += value;
  const next = { ...state, usage, updatedAt: now.toISOString() };
  return { ok: true, state: next, entitlement: getSubscriptionEntitlement(next, now) };
}

export function changeSubscriptionPlan(
  state: SubscriptionState,
  planId: SubscriptionPlanId,
  billingCycle: SubscriptionBillingCycle,
  now = new Date()
): SubscriptionState {
  return {
    ...state,
    planId,
    billingCycle,
    status: 'active',
    currentPeriodStart: now.toISOString(),
    currentPeriodEnd:
      billingCycle === 'monthly'
        ? addMonths(now.toISOString(), 1)
        : addMonths(now.toISOString(), 12),
    updatedAt: now.toISOString(),
  };
}

export function purchaseSubscriptionAddOn(
  state: SubscriptionState,
  addOn: Partial<SubscriptionAddOns>,
  now = new Date()
): SubscriptionState {
  if (!getSubscriptionEntitlement(state, now).canUseAddOn) {
    throw new Error('Subscription add-ons are not available for the current status');
  }
  const extraSeats = Math.max(0, Math.floor(normalizedAmount(addOn.extraSeats || 0)));
  const aiCredits = Math.max(0, Math.floor(normalizedAmount(addOn.aiCredits || 0)));
  return {
    ...state,
    addOns: {
      extraSeats: state.addOns.extraSeats + extraSeats,
      aiCredits: state.addOns.aiCredits + aiCredits,
    },
    updatedAt: now.toISOString(),
  };
}

export interface WebhookProcessResult {
  state: SubscriptionState;
  duplicate: boolean;
  invoice?: SubscriptionInvoice;
}

export function processSubscriptionWebhook(
  state: SubscriptionState,
  event: SubscriptionWebhookEvent
): WebhookProcessResult {
  const key = event.idempotencyKey.trim();
  if (!key || state.processedWebhookKeys.includes(key)) {
    return { state, duplicate: true };
  }
  let next: SubscriptionState = {
    ...state,
    processedWebhookKeys: [...state.processedWebhookKeys, key],
    updatedAt: event.receivedAt,
  };
  let invoice: SubscriptionInvoice | undefined;

  if (event.type === 'payment_succeeded') {
    next = {
      ...next,
      status: 'active',
      planId: event.planId || next.planId,
      billingCycle: event.billingCycle || next.billingCycle,
      currentPeriodStart: event.receivedAt,
      currentPeriodEnd: event.periodEnd || next.currentPeriodEnd,
      cancelAtPeriodEnd: false,
      usage: {
        ...next.usage,
        aiCallsThisMonth: 0,
      },
    };
    invoice = {
      id: `INV-${event.providerEventId}`,
      providerEventId: event.providerEventId,
      amount: normalizedAmount(event.amount || 0),
      currency: 'THB',
      status: 'PAID',
      paymentMethod: event.paymentMethod || 'CREDIT_CARD',
      issuedAt: event.receivedAt,
      paidAt: event.receivedAt,
    };
  } else if (event.type === 'payment_failed') {
    next = { ...next, status: 'past_due' };
  } else if (event.type === 'subscription_cancelled') {
    next = { ...next, status: 'suspended', cancelAtPeriodEnd: true };
  } else if (event.type === 'subscription_reactivated') {
    next = { ...next, status: 'active', cancelAtPeriodEnd: false };
  }
  return { state: next, duplicate: false, invoice };
}

export class SubscriptionMutationLock {
  private queue: Promise<void> = Promise.resolve();

  runExclusive<T>(task: () => T | Promise<T>): Promise<T> {
    const result = this.queue.then(task, task);
    this.queue = result.then(
      () => undefined,
      () => undefined
    );
    return result;
  }
}

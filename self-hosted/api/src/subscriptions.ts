// Pure subscription entitlement resolver. No I/O, no runtime deps in the hot
// path, so it is directly unit-testable and shared by GET /subscription, family
// limits and OCR monthly quota enforcement.

export type Plan = 'free' | 'plus';
export type SubscriptionStatus = 'free' | 'active' | 'canceling' | 'expired';

export interface SubscriptionRecord {
  plan: Plan;
  status: SubscriptionStatus;
  monthlyPriceInr: number | null;
  /** ISO timestamp of the end of the current paid period, or null when none. */
  periodEnd: string | null;
}

export interface Entitlements {
  plan: Plan;
  status: SubscriptionStatus;
  familyMembers: number;
  ocrPerMonth: number;
}

export const FREE_FAMILY_MEMBERS = 3;
export const FREE_OCR_PER_MONTH = 10;
export const PLUS_FAMILY_MEMBERS = 10;
export const PLUS_OCR_PER_MONTH = 60;

export const DEFAULT_SUBSCRIPTION: SubscriptionRecord = {
  plan: 'free',
  status: 'free',
  monthlyPriceInr: null,
  periodEnd: null,
};

// Resolve current entitlements from the durable record and the wall clock.
// - free plan / expired row => free limits.
// - plus with an ACTIVE period (status active or canceling) => plus limits.
// - plus whose period has ended (periodEnd passed) => downgraded to free
//   entitlements with status 'expired'. The subscription layer never deletes
//   or hides existing records/export on downgrade.
export function resolveEntitlements(rec: SubscriptionRecord, nowMs: number): Entitlements {
  const periodEndMs = rec.periodEnd ? new Date(rec.periodEnd).getTime() : null;
  const periodActive = periodEndMs !== null && periodEndMs > nowMs;
  const paid = rec.plan === 'plus' && (rec.status === 'active' || rec.status === 'canceling');
  if (!paid) {
    return {
      plan: 'free',
      status: rec.status === 'free' ? 'free' : 'expired',
      familyMembers: FREE_FAMILY_MEMBERS,
      ocrPerMonth: FREE_OCR_PER_MONTH,
    };
  }
  if (periodActive) {
    return { plan: 'plus', status: rec.status, familyMembers: PLUS_FAMILY_MEMBERS, ocrPerMonth: PLUS_OCR_PER_MONTH };
  }
  return { plan: 'free', status: 'expired', familyMembers: FREE_FAMILY_MEMBERS, ocrPerMonth: FREE_OCR_PER_MONTH };
}

export function utcMonthKey(d: Date = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function secondsUntilUtcMonthEnd(now: Date = new Date()): number {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return Math.max(1, Math.ceil((next.getTime() - now.getTime()) / 1000));
}

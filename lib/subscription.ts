// When a Pro plan is active.
//
// Pro is paid up front through Razorpay orders (no auto-renewing mandate), so
// each payment buys a fixed period: a month, a year, or for good (lifetime).
// The period end is stored as `expiresAt` (a Firestore Timestamp, so the
// security rules can compare it with request.time). Paying again while still
// active adds the new period on top of the current end date.
//
// Used by both the browser and the server, so it imports no Firebase SDK.

export type Billing = 'monthly' | 'yearly' | 'lifetime' | string;

// Price of a plan in paise, or undefined for anything that isn't a plan.
export function planAmount(billing: unknown): number | undefined {
  return new Map<unknown, number>([['monthly', 29900], ['yearly', 249900], ['lifetime', 599900]]).get(billing);
}

type TimestampLike = { toDate: () => Date } | Date | string | number | null | undefined;

export function toDate(v: TimestampLike): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v === 'object' && typeof (v as { toDate?: unknown }).toDate === 'function') {
    return (v as { toDate: () => Date }).toDate();
  }
  const d = new Date(v as string | number);
  return isNaN(d.getTime()) ? null : d;
}

// End of a period of `billing` that starts at `from` (null = never ends).
export function periodEnd(billing: Billing, from: Date): Date | null {
  if (billing === 'lifetime') return null;
  // Monthly (and anything unknown) adds a month, yearly 12. The day is kept,
  // clamped to the month's last day: 31 Jan + 1 month = 28/29 Feb, not 3 Mar.
  const months = billing === 'yearly' ? 12 : 1;
  const y = from.getUTCFullYear();
  const m = from.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(from.getUTCDate(), lastDay),
    from.getUTCHours(), from.getUTCMinutes(), from.getUTCSeconds()));
}

export interface SubscriptionLike {
  status?: string;
  billing?: Billing;
  expiresAt?: TimestampLike;
  activatedAt?: TimestampLike;
}

// When Pro ends; null = lifetime. Subscriptions saved before expiry dates
// existed are worked out from when they were activated.
export function subscriptionEnd(sub: SubscriptionLike | null | undefined): Date | null | undefined {
  if (!sub) return undefined;
  if (sub.billing === 'lifetime') return null;
  const exp = toDate(sub.expiresAt);
  if (exp) return exp;
  const start = toDate(sub.activatedAt);
  return start ? periodEnd(sub.billing || 'monthly', start) : undefined;
}

export function isSubscriptionActive(sub: SubscriptionLike | null | undefined, now = new Date()): boolean {
  if (!sub || sub.status !== 'active') return false;
  const end = subscriptionEnd(sub);
  if (end === null) return true; // lifetime
  return !!end && end.getTime() > now.getTime();
}

// New end date for a payment of `billing` made now. Time left on a current
// plan is kept, so renewing early loses nothing.
export function renewedEnd(billing: Billing, current: SubscriptionLike | null | undefined, now = new Date()): Date | null {
  if (billing === 'lifetime') return null;
  const currentEnd = isSubscriptionActive(current, now) ? subscriptionEnd(current) : undefined;
  if (currentEnd === null) return null; // already lifetime
  const from = currentEnd && currentEnd.getTime() > now.getTime() ? currentEnd : now;
  return periodEnd(billing, from);
}

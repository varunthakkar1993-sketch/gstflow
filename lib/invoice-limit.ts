// Free plan: 5 invoices a month. Pro (any active subscription): unlimited.
//
// Every new invoice is written together with a per-user counter, usage/{uid},
// in one transaction. Firestore rules (firestore.rules) only accept a new
// invoice from a free user when that counter goes up by exactly one and stays
// within the limit, so the limit holds even if someone skips this code.
//
// The month is the UTC calendar month, because that is what the rules can see
// (request.time). Deleting an invoice does not give a slot back, or delete and
// re-create would make the limit meaningless.

import { doc, collection, getDoc, runTransaction, type DocumentData } from 'firebase/firestore';
import { db } from './firebase';
import { isSubscriptionActive } from './subscription';

export const FREE_INVOICE_LIMIT = 5;

export class InvoiceLimitError extends Error {
  constructor() {
    super(`You have used all ${FREE_INVOICE_LIMIT} free invoices this month.`);
    this.name = 'InvoiceLimitError';
  }
}

export function usageMonth(d = new Date()): string {
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`;
}

function usedThisMonth(data: DocumentData | undefined): number {
  return data && data.month === usageMonth() ? Number(data.count) || 0 : 0;
}

function isActive(data: DocumentData | undefined): boolean {
  return isSubscriptionActive(data);
}

export type InvoiceQuota = { isPro: boolean; used: number; limit: number; remaining: number; atLimit: boolean };

export async function getInvoiceQuota(uid: string): Promise<InvoiceQuota> {
  const [sub, usage] = await Promise.all([
    getDoc(doc(db, 'subscriptions', uid)).catch(() => null),
    getDoc(doc(db, 'usage', uid)).catch(() => null),
  ]);
  const isPro = isActive(sub?.data());
  const used = usedThisMonth(usage?.data());
  const remaining = isPro ? Infinity : Math.max(0, FREE_INVOICE_LIMIT - used);
  return { isPro, used, limit: FREE_INVOICE_LIMIT, remaining, atLimit: !isPro && used >= FREE_INVOICE_LIMIT };
}

// True for the limit error, or for the rules refusing the write (which is what
// happens if the counter was already full when the transaction ran).
export function isInvoiceLimitError(err: unknown): boolean {
  if (err instanceof InvoiceLimitError) return true;
  return (err as { code?: string })?.code === 'permission-denied';
}

// Creates the invoice, counting it against the free plan. Returns its id.
export async function createInvoiceDoc(uid: string, data: DocumentData): Promise<string> {
  const invoiceRef = doc(collection(db, 'invoices'));
  const usageRef = doc(db, 'usage', uid);
  await runTransaction(db, async (tx) => {
    const sub = await tx.get(doc(db, 'subscriptions', uid));
    if (isActive(sub.data())) {
      tx.set(invoiceRef, data);
      return;
    }
    const usage = await tx.get(usageRef);
    const used = usedThisMonth(usage.data());
    if (used >= FREE_INVOICE_LIMIT) throw new InvoiceLimitError();
    tx.set(invoiceRef, data);
    tx.set(usageRef, { month: usageMonth(), count: used + 1, lastInvoiceId: invoiceRef.id });
  });
  return invoiceRef.id;
}

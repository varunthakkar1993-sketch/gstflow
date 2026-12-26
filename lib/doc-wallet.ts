// Server only. Who has how many downloads, and which documents are paid for.
//
// wallets/{walletId}            credits left
// wallets/{walletId}/docs/{key} documents already paid for
// docPayments/{orderId}         one record per paid Razorpay order
//
// Only the Admin SDK touches these. Firestore rules have no match for them, so
// browsers can neither read nor write them.
//
// A signed-in user's wallet is u_{uid}. Someone without an account gets one
// tied to a random key kept in their browser; signing in later moves it across.

import crypto from 'crypto';
import { NextRequest } from 'next/server';
import type Razorpay from 'razorpay';
import { getAdmin, rateLimit, verifyAuth } from './verify-auth';
import { isSubscriptionActive } from './subscription';
import { DOC_PRODUCTS, type DocMeta, type DocProduct, type DocType } from './doc-pricing';

const FIX_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const TYPES: DocType[] = ['invoice', 'quotation', 'receipt'];

const db = () => getAdmin().firestore();
const wallets = () => db().collection('wallets');
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export type Caller = { walletId: string; uid: string | null; guestId: string | null };

// Throws UNAUTHENTICATED for a bad token, or when there is neither an account nor a guest key.
export async function getCaller(req: NextRequest): Promise<Caller> {
  const key = req.headers.get('x-paavti-guest') || '';
  const guestId = /^[a-f0-9]{48}$/.test(key) ? `g_${sha(key)}` : null;
  if (req.headers.get('authorization')) {
    const uid = await verifyAuth(req);
    return { walletId: `u_${uid}`, uid, guestId };
  }
  if (!guestId) throw new Error('UNAUTHENTICATED');
  return { walletId: guestId, uid: null, guestId };
}

export function withinRate(req: NextRequest, name: string, max: number): boolean {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown';
  return rateLimit(`${name}:${ip}`, max, 60_000);
}

export function parseDoc(v: unknown): DocMeta | null {
  const d = v as Partial<DocMeta> | null;
  if (!d || typeof d !== 'object' || !TYPES.includes(d.type as DocType)) return null;
  const s = (x: unknown) => String(x ?? '').slice(0, 300);
  return {
    type: d.type as DocType,
    id: d.id ? s(d.id) : undefined,
    number: s(d.number), seller: s(d.seller), party: s(d.party), date: s(d.date),
    total: Number(d.total) || 0,
  };
}

// Keys that mean "this document is paid for".
//   lasting: the saved document itself, and this exact version.
//   fixes:   the same document with a typo corrected, either in the names or in
//            the date and amount. These lapse after a week, because plenty of people
//            leave the sample number on every document they make.
function docKeys(d: DocMeta) {
  const n = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const total = d.total.toFixed(2);
  const key = (kind: string, ...parts: string[]) => `${kind}_${sha(JSON.stringify([d.type, ...parts]))}`;
  return {
    lasting: [
      ...(d.id ? [key('id', d.id)] : []),
      key('exact', n(d.number), n(d.seller), n(d.party), d.date, total),
    ],
    fixes: [
      key('names', n(d.number), n(d.seller), n(d.party)),
      key('amount', n(d.number), d.date, total),
    ],
  };
}

async function isPro(uid: string | null): Promise<boolean> {
  if (!uid) return false;
  const snap = await db().collection('subscriptions').doc(uid).get();
  return isSubscriptionActive(snap.data());
}

// Moves what was bought before signing in to the account.
async function claimGuest(c: Caller) {
  if (!c.uid || !c.guestId) return;
  const from = wallets().doc(c.guestId);
  const to = wallets().doc(c.walletId);
  if (!(await from.get()).data()?.unclaimed) return;
  await db().runTransaction(async (tx) => {
    const guest = (await tx.get(from)).data();
    if (!guest?.unclaimed) return;
    const docs = await tx.get(from.collection('docs').limit(400));
    const mine = (await tx.get(to)).data();
    tx.set(to, { credits: (mine?.credits || 0) + (guest.credits || 0) }, { merge: true });
    docs.forEach((d) => tx.set(to.collection('docs').doc(d.id), d.data()));
    tx.set(from, { credits: 0, unclaimed: false }, { merge: true });
  });
}

export type UnlockResult = {
  unlocked: boolean;
  via: 'plan' | 'paid_before' | 'credit' | null;
  credits: number;
  pro: boolean;
};

// Unlocks a document, using one download if it isn't paid for yet.
// spend=false only checks. With no document it just reports the balance.
export async function unlock(c: Caller, doc: DocMeta | null, spend: boolean): Promise<UnlockResult> {
  const ref = wallets().doc(c.walletId);
  const [pro] = await Promise.all([isPro(c.uid), claimGuest(c)]);
  if (pro) {
    return { unlocked: !!doc, via: doc ? 'plan' : null, credits: (await ref.get()).data()?.credits || 0, pro: true };
  }
  return db().runTransaction(async (tx) => {
    const credits: number = (await tx.get(ref)).data()?.credits || 0;
    if (!doc) return { unlocked: false, via: null, credits, pro: false };

    const { lasting, fixes } = docKeys(doc);
    const now = Date.now();
    const at = (k: string) => ref.collection('docs').doc(k);
    const snaps = await tx.getAll(...lasting.map(at), ...fixes.map(at));
    const paid = snaps.some((s, i) =>
      s.exists && (i < lasting.length || now - (s.data()?.at || 0) < FIX_WINDOW_MS));
    if (!paid && (credits < 1 || !spend)) return { unlocked: false, via: null, credits, pro: false };

    // A corrected version becomes a paid version too, but does not restart the week.
    const left = paid ? credits : credits - 1;
    const missing = snaps.slice(0, lasting.length).filter((s) => !s.exists);
    for (const s of missing) tx.set(s.ref, { type: doc.type, at: now });
    if (!paid) for (const k of fixes) tx.set(at(k), { type: doc.type, at: now });
    if (!paid || missing.length) {
      tx.set(ref, { credits: left, ...(c.uid ? {} : { unclaimed: true }) }, { merge: true });
    }
    return { unlocked: true, via: paid ? 'paid_before' : 'credit', credits: left, pro: false };
  });
}

export type Settled = {
  status: 'credited' | 'already' | 'unpaid' | 'invalid';
  product?: DocProduct;
  notes?: Record<string, string>;
};

// Asks Razorpay whether an order is paid and, if so, credits the wallet it was
// opened for, once. Everything comes from Razorpay's copy of the order, so this
// is safe to call for any order id, and it also rescues a payment whose browser
// tab closed before it could report back.
export async function settleOrder(razorpay: Razorpay, orderId: string): Promise<Settled> {
  const record = db().collection('docPayments').doc(orderId);
  if ((await record.get()).exists) return { status: 'already' };

  let order;
  try {
    order = await razorpay.orders.fetch(orderId);
  } catch (err) {
    if ((err as { statusCode?: number }).statusCode === 400) return { status: 'invalid' };
    throw err;
  }
  const notes = (order.notes || {}) as Record<string, string>;
  const product = notes.product as DocProduct;
  const item = Object.hasOwn(DOC_PRODUCTS, product || '') ? DOC_PRODUCTS[product] : null;
  if (!item || !notes.wallet || Number(order.amount) !== item.rupees * 100) return { status: 'invalid' };

  if (order.status !== 'paid') {
    // Authorised but not captured yet: take the payment now instead of losing it.
    const { items } = await razorpay.orders.fetchPayments(orderId);
    const held = items.find((p) => p.status === 'authorized');
    if (held) {
      try {
        await razorpay.payments.capture(held.id, order.amount, 'INR');
      } catch {
        // Razorpay may have captured it at the same moment; the check below decides.
      }
    }
    if (held || items.some((p) => p.status === 'captured')) order = await razorpay.orders.fetch(orderId);
    if (order.status !== 'paid') return { status: 'unpaid' };
  }

  const wallet = wallets().doc(notes.wallet);
  const fresh = await db().runTransaction(async (tx) => {
    if ((await tx.get(record)).exists) return false;
    const credits = (await tx.get(wallet)).data()?.credits || 0;
    tx.set(record, {
      wallet: notes.wallet, product, rupees: item.rupees, docType: notes.docType || '',
      source: notes.source || '', paidAt: new Date().toISOString(),
    });
    tx.set(wallet, {
      credits: credits + item.downloads,
      ...(notes.wallet.startsWith('g_') ? { unclaimed: true } : {}),
    }, { merge: true });
    return true;
  });
  return { status: fresh ? 'credited' : 'already', product, notes };
}

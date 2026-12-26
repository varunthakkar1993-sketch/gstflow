'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import posthog from 'posthog-js';
import { DOC_PRODUCTS, type DocProduct } from '../../lib/doc-pricing';
import {
  checkDoc, checkOrders, currentUser, payApi, rememberOrder, setPayHandler,
  type Balance, type DocAction, type PayRequest,
} from '../../lib/doc-pay';
import { loadRazorpay } from '../../lib/razorpay-checkout';

/**
 * The pay step, mounted once for the whole site. lib/doc-pay's unlockDoc() opens it.
 *
 * A document that is already paid for, or covered by a plan, goes straight
 * through without this showing. Styles are inline because the app screens and
 * the public tool pages use different stylesheets.
 *
 * Events: paywall_shown, paywall_option_clicked, paywall_closed,
 * doc_payment_failed, doc_unlocked. The server sends doc_payment_completed once
 * the money is confirmed; count payments from that one.
 */

const NOUN = { invoice: 'invoice', quotation: 'quotation', receipt: 'receipt' } as const;
const NOUN_HI = { invoice: 'इनवॉइस', quotation: 'कोटेशन', receipt: 'रसीद' } as const;
const READY_LABEL: Record<DocAction, string> = { download: 'Download PDF', share: 'Share now', email: 'Send email' };

// Most checks finish sooner than this, so a paid download goes through without a flash.
const SLOW_CHECK_MS = 400;

type View = 'checking' | 'offer' | 'paying' | 'confirming' | 'ready' | 'error';

export default function DocPaywall() {
  const [req, setReq] = useState<PayRequest | null>(null);
  const [view, setView] = useState<View>('checking');
  const [balance, setBalance] = useState<Balance | null>(null);
  const [error, setError] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const [slow, setSlow] = useState(false);
  const reqRef = useRef<PayRequest | null>(null);
  const primary = useRef<HTMLButtonElement>(null);

  const props = (r: PayRequest | null) => ({
    doc_type: r?.doc?.type || 'none', action: r?.action, source: r?.source,
  });

  const finish = useCallback((ok: boolean) => {
    const r = reqRef.current;
    reqRef.current = null;
    setReq(null);
    r?.resolve(ok);
  }, []);

  const start = useCallback(async (r: PayRequest) => {
    setError('');
    setView('checking');
    setSlow(false);
    const began = performance.now();
    const timer = setTimeout(() => { if (reqRef.current === r) setSlow(true); }, SLOW_CHECK_MS);
    try {
      const [b, user] = await Promise.all([checkDoc(r.doc), currentUser()]);
      if (reqRef.current !== r) return;
      setBalance(b);
      setSignedIn(!!user);
      if (b.unlocked) {
        posthog.capture('doc_unlocked', { ...props(r), via: b.via, downloads_left: b.credits });
        // Phones only open the share sheet right after a tap, and the check above
        // used that tap up, so ask for one more.
        if (r.action === 'share') setView('ready');
        else finish(true);
        return;
      }
      setView('offer');
      posthog.capture('paywall_shown', { ...props(r), signed_in: !!user, wait_ms: Math.round(performance.now() - began) });
      void loadRazorpay(); // so the payment window opens quickly after the tap
    } catch (err) {
      if (reqRef.current !== r) return;
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      setView('error');
    } finally {
      clearTimeout(timer);
    }
  }, [finish]);

  useEffect(() => {
    setPayHandler((r) => {
      reqRef.current?.resolve(false);
      reqRef.current = r;
      setReq(r);
      start(r);
    });
    return () => setPayHandler(null);
  }, [start]);

  const close = useCallback(() => {
    const r = reqRef.current;
    if (view === 'offer') posthog.capture('paywall_closed', props(r));
    // Topping up has no document to hand over, so "ready" means it worked.
    finish(view === 'ready' && !r?.doc);
  }, [finish, view]);

  const open = !!req && !(view === 'checking' && !!req.doc && !slow);
  const canClose = view !== 'paying' && view !== 'confirming';
  useEffect(() => {
    if (!open) return;
    primary.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && canClose) close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, canClose, close, view]);

  // Asks the server whether the money arrived. `quiet` is for a closed checkout,
  // where not having paid is the normal case.
  async function confirm(r: PayRequest, orderId: string, quiet: boolean) {
    setView('confirming');
    try {
      const b = await checkOrders(r.doc, orderId);
      if (reqRef.current !== r) return;
      setBalance(b);
      if (r.doc ? b.unlocked : ['credited', 'already'].includes(b.orders[orderId])) {
        if (r.doc) posthog.capture('doc_unlocked', { ...props(r), via: 'payment', downloads_left: b.credits });
        setError('');
        setView('ready');
        return;
      }
      if (!quiet) setError('We have not received the payment yet. If money left your account, wait a minute and tap the button below. You will not be charged twice.');
      setView(quiet ? 'offer' : 'error');
    } catch (err) {
      if (reqRef.current !== r) return;
      setError(quiet ? '' : `${err instanceof Error ? err.message : 'Could not check the payment.'} If money left your account, tap the button below to check again.`);
      setView(quiet ? 'offer' : 'error');
    }
  }

  async function pay(product: DocProduct) {
    const r = req;
    if (!r) return;
    setError('');
    setView('paying');
    posthog.capture('paywall_option_clicked', { ...props(r), product, rupees: DOC_PRODUCTS[product].rupees });
    try {
      const [loaded, order, user] = await Promise.all([
        loadRazorpay(),
        payApi<{ orderId: string; amount: number; currency: string; keyId: string }>('/api/doc-order', {
          product, docType: r.doc?.type, source: r.source, distinctId: posthog.get_distinct_id(),
        }),
        currentUser(),
      ]);
      if (!loaded) throw new Error('The payment window did not load. Check your internet and try again.');
      rememberOrder(order.orderId);
      let paid = false;
      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        name: 'Paavti',
        description: product === 'pack' ? `${DOC_PRODUCTS.pack.downloads} downloads` : `1 ${r.doc ? NOUN[r.doc.type] : 'download'}`,
        prefill: user?.email ? { email: user.email } : undefined,
        theme: { color: '#2563eb' },
        handler: () => { paid = true; confirm(r, order.orderId, false); },
        modal: { ondismiss: () => { if (!paid) confirm(r, order.orderId, true); } },
      });
      rzp.on('payment.failed', (e: { error?: { reason?: string } }) =>
        posthog.capture('doc_payment_failed', { ...props(r), product, reason: e?.error?.reason }));
      rzp.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
      setView('offer');
    }
  }

  if (!req || !open) return null;

  const { doc, action } = req;
  const pack = DOC_PRODUCTS.pack;
  const single = DOC_PRODUCTS.single;
  const left = balance?.credits || 0;
  const here = typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search;
  const busy = view === 'paying' || view === 'confirming' || view === 'checking';

  const big = (filled: boolean): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, width: '100%', minHeight: 58,
    padding: '11px 16px', borderRadius: 11, border: '1.5px solid #2563eb', cursor: 'pointer', textAlign: 'left',
    background: filled ? '#2563eb' : '#fff', color: filled ? '#fff' : '#0f1f5c', fontFamily: 'inherit', fontSize: 15, fontWeight: 600,
  });
  const link: React.CSSProperties = { color: '#1d4ed8', fontWeight: 600, textDecoration: 'underline' };

  return (
    <div
      onClick={() => { if (canClose) close(); }}
      style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(15,23,42,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, fontFamily: "'DM Sans', system-ui, sans-serif" }}
    >
      <div
        role="dialog" aria-modal="true" aria-labelledby="doc-pay-title" onClick={(e) => e.stopPropagation()}
        style={{ position: 'relative', width: '100%', maxWidth: 400, maxHeight: '92vh', overflowY: 'auto', background: '#fff', color: '#0f1f5c', borderRadius: 16, padding: '24px 22px 20px', boxShadow: '0 20px 50px rgba(15,23,42,0.3)' }}
      >
        {canClose ? (
          <button type="button" onClick={close} aria-label="Close"
            style={{ position: 'absolute', top: 8, right: 8, width: 44, height: 44, border: 'none', background: 'none', color: '#64748b', fontSize: 24, lineHeight: 1, cursor: 'pointer' }}>×</button>
        ) : null}

        <h2 id="doc-pay-title" style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.3, margin: 0, paddingRight: 36 }}>
          {view === 'ready' || view === 'checking'
            ? doc ? `Your ${NOUN[doc.type]} is ready` : view === 'ready' ? 'Downloads added' : 'Buy downloads'
            : view === 'error' ? 'Something is not right yet'
              : doc ? `Your ${NOUN[doc.type]} is ready. Pay to ${action} it.` : 'Buy downloads'}
        </h2>
        {view === 'offer' && doc ? (
          <p lang="hi" style={{ fontSize: 14.5, color: '#475569', margin: '5px 0 0' }}>
            आपका {NOUN_HI[doc.type]} तैयार है। UPI से ₹{single.rupees} दें और PDF पाएँ।
          </p>
        ) : null}

        {error ? (
          <p role="alert" style={{ margin: '14px 0 0', padding: '10px 12px', borderRadius: 9, background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: 13.5, lineHeight: 1.5 }}>{error}</p>
        ) : null}

        {busy ? (
          <p role="status" style={{ margin: '18px 0 6px', fontSize: 14.5, color: '#475569' }}>
            {view === 'confirming' ? 'Checking your payment…' : view === 'paying' ? 'Opening the payment window…' : 'One moment…'}
          </p>
        ) : null}

        {view === 'offer' ? (
          <>
            <div style={{ display: 'grid', gap: 10, marginTop: 18 }}>
              {doc ? (
                <button ref={primary} type="button" onClick={() => pay('single')} style={big(true)}>
                  <span>This {NOUN[doc.type]}</span><span style={{ fontSize: 19 }}>₹{single.rupees}</span>
                </button>
              ) : null}
              <button ref={doc ? undefined : primary} type="button" onClick={() => pay('pack')} style={big(!doc)}>
                <span>
                  {pack.downloads} downloads
                  <span style={{ display: 'block', fontSize: 12.5, fontWeight: 500, opacity: 0.85 }}>
                    ₹{pack.rupees / pack.downloads} each, for invoices, quotations and receipts
                  </span>
                </span>
                <span style={{ fontSize: 19 }}>₹{pack.rupees}</span>
              </button>
            </div>
            <p style={{ margin: '14px 0 0', fontSize: 13, lineHeight: 1.55, color: '#475569' }}>
              Pay by UPI, card or net banking.{doc ? ' Downloading the same one again costs nothing.' : ''}
            </p>
            <p style={{ margin: '8px 0 0', fontSize: 13, lineHeight: 1.55, color: '#475569' }}>
              Making many? <a href="/pricing" style={link} onClick={() => posthog.capture('upgrade_cta_clicked', { cta: 'doc_paywall', ...props(req) })}>Unlimited from ₹299 a month</a>
              {signedIn ? null : <>. Already paid? <a href={`/login?next=${encodeURIComponent(here)}`} style={link}>Log in</a></>}
            </p>
          </>
        ) : null}

        {view === 'ready' ? (
          <>
            <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: 1.55, color: '#475569' }}>
              {balance?.pro ? 'Included in your plan.' : `You have ${left} download${left === 1 ? '' : 's'} left.`}
            </p>
            <button ref={primary} type="button" onClick={() => finish(true)} style={{ ...big(true), justifyContent: 'center', marginTop: 16 }}>
              {doc ? READY_LABEL[action] : 'Done'}
            </button>
            {!signedIn && left > 0 ? (
              <p style={{ margin: '12px 0 0', fontSize: 13, lineHeight: 1.55, color: '#475569' }}>
                These downloads are saved in this browser only. <a href={`/signup?from=doc_paywall&next=${encodeURIComponent(here)}`} style={link}>Create an account</a> to keep them on any phone.
              </p>
            ) : null}
          </>
        ) : null}

        {view === 'error' ? (
          <button ref={primary} type="button" onClick={() => start(req)} style={{ ...big(true), justifyContent: 'center', marginTop: 16 }}>
            Check again
          </button>
        ) : null}
      </div>
    </div>
  );
}

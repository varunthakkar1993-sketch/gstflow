'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import posthog from 'posthog-js';
import { db } from '../../lib/firebase';
import { INVOICE_FROM_RECEIPT_HREF, readReceiptHandoff } from '../../lib/receipt-handoff';
import { INVOICE_FROM_DRAFT_HREF, readInvoiceHandoff } from '../../lib/invoice-handoff';

/**
 * First-run checklist on the dashboard. Rendered only while the account has no
 * invoices, so it goes away by itself once the first one is made.
 *
 * The client is not its own step: the invoice editor takes the client's details
 * inline, and a separate step would only delay the first invoice.
 */
export default function FirstInvoiceChecklist({ uid }: { uid: string }) {
  const [state, setState] = useState<{ profileDone: boolean; hasReceipt: boolean; hasDraft: boolean; payer: string; receiptName: string } | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      let profileDone = false;
      try {
        const snap = await getDoc(doc(db, 'profiles', uid));
        profileDone = !!snap.data()?.businessName;
      } catch {
        // Treat as not done; the step just links to the profile page.
      }
      if (!live) return;
      const receipt = readReceiptHandoff(uid);
      const draft = readInvoiceHandoff(uid);
      setState({ profileDone, hasReceipt: !!receipt, hasDraft: !!draft, payer: receipt?.payer || '', receiptName: draft?.seller.name || receipt?.businessName || '' });
      posthog.capture('onboarding_checklist_shown', { profile_done: profileDone, has_receipt: !!receipt, has_invoice_draft: !!draft });
    })();
    return () => { live = false; };
  }, [uid]);

  if (!state) return null;

  const steps = [
    { id: 'account', title: 'Create your account', sub: '', href: '', done: true },
    {
      id: 'profile',
      title: 'Add your business name',
      sub: 'It goes at the top of every invoice. Add your GSTIN and UPI ID if you have them.',
      href: '/profile',
      done: state.profileDone,
    },
    {
      id: 'invoice',
      title: 'Make your first invoice',
      sub: state.hasDraft
        ? 'The invoice you typed is ready. Check it and save it.'
        : state.payer
        ? `We'll fill in ${state.payer} from your last receipt.`
        : 'Add your customer and the amount, then download the PDF.',
      href: state.hasDraft ? INVOICE_FROM_DRAFT_HREF : state.hasReceipt ? INVOICE_FROM_RECEIPT_HREF : '/editor',
      done: false,
    },
  ];
  // If the draft or receipt already carries the business name, go straight to the invoice.
  const nextId = state.profileDone || state.receiptName ? 'invoice' : 'profile';

  return (
    <section aria-label="Get started" style={{ background: '#fff', borderRadius: 12, border: '1.5px solid #bfdbfe', padding: '20px 24px', marginBottom: 24 }}>
      <h3 style={{ fontFamily: 'Lora, serif', fontSize: 18, fontWeight: 600, color: '#0f1f5c' }}>Send your first invoice</h3>
      <p style={{ fontSize: 13, color: '#6b7280', marginTop: 4 }}>{steps.filter(s => s.done).length} of {steps.length} done. It takes about two minutes.</p>
      <ol style={{ listStyle: 'none', marginTop: 14, padding: 0 }}>
        {steps.map((s, i) => (
          <li key={s.id} style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: '12px 0', borderTop: '1px solid #f0f4ff' }}>
            <span aria-hidden="true" style={{ width: 26, height: 26, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 600, background: s.done ? '#dcfce7' : '#eff6ff', color: s.done ? '#15803d' : '#2563eb' }}>
              {s.done ? '✓' : i + 1}
            </span>
            <span style={{ flex: '1 1 180px' }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: s.done ? '#6b7280' : '#0f1f5c' }}>{s.title}{s.done ? ' (done)' : ''}</span>
              {!s.done && s.sub && <span style={{ display: 'block', fontSize: 12.5, color: '#6b7280', marginTop: 2 }}>{s.sub}</span>}
            </span>
            {!s.done && (
              <a
                href={s.href}
                onClick={() => posthog.capture('onboarding_step_clicked', { step: s.id, has_receipt: state.hasReceipt, has_invoice_draft: state.hasDraft })}
                style={{
                  fontSize: 13.5, fontWeight: 600, textDecoration: 'none', padding: '9px 16px', borderRadius: 8,
                  border: '1.5px solid #2563eb',
                  background: s.id === nextId ? '#2563eb' : '#fff',
                  color: s.id === nextId ? '#fff' : '#2563eb',
                }}
              >
                {s.id === 'profile' ? 'Add details' : 'Create invoice'}
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

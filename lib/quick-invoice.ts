// One-tap invoice for a payment someone just made a receipt for: saves the
// invoice to their account, already marked paid, and offers the PDF, without a
// trip through the blank invoice editor.

import { addDoc, collection, doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from './firebase';
import { isProUser } from './branding';
import { buildInvoicePdf } from './invoice-pdf';
import { round2 } from './payments';
import { beforeGst, validGstin } from './receipt-handoff';
import { nextInvoiceNumber } from './invoice-number';
import { unlockDoc } from './doc-pay';

export type QuickInvoiceInput = {
  payer: string;
  amount: number; // what was received, GST included
  date: string; // the receipt's date
  description: string;
  mode: string; // payment mode on the receipt
  reference: string;
  receiptNumber: string;
  businessName: string;
  gstin: string; // '' unless the receipt carried a valid GSTIN
  gstRate: string;
};

// Same shape the profile page saves.
const EMPTY_PROFILE = {
  businessName: '', ownerName: '', gstin: '', address: '',
  city: '', state: '', pincode: '', phone: '', email: '',
  upiId: '', bankName: '', accountNumber: '', ifscCode: '', accountHolder: '',
  logoBase64: '',
};

// The GSTIN saved in the user's business profile, if it is a valid one.
export async function profileGstin(uid: string): Promise<string> {
  const snap = await getDoc(doc(db, 'profiles', uid));
  return snap.exists() ? validGstin(String(snap.data().gstin || '')) : '';
}

export async function createInvoiceFromReceipt(user: User, r: QuickInvoiceInput) {
  const profileSnap = await getDoc(doc(db, 'profiles', user.uid));
  const savedProfile = profileSnap.exists() ? profileSnap.data() : null;
  const profile = savedProfile || { ...EMPTY_PROFILE, businessName: r.businessName, gstin: r.gstin };
  const [isPro, { invoiceNumber, count }] = await Promise.all([isProUser(db, user.uid), nextInvoiceNumber(user.uid)]);

  const item = {
    description: r.description || `Against payment receipt ${r.receiptNumber}`.trim(),
    amount: beforeGst(r.amount, r.gstRate),
  };
  const subtotal = parseFloat(item.amount) || 0;
  const rate = parseFloat(r.gstRate) / 100 || 0;
  // The invoice total must equal what was received, to the paisa, or the
  // payment would leave a tiny balance. So the tax is the difference.
  const total = round2(r.amount);
  const taxAmount = rate > 0 ? round2(total - subtotal) : 0;
  const isIntra = true;

  const pdf = await buildInvoicePdf(
    {
      invoiceNumber, date: r.date, dueDate: r.date,
      clientName: r.payer, clientEmail: '', clientAddress: '', clientGSTIN: '', gstRate: r.gstRate,
    },
    [item],
    { subtotal, taxAmount, total, isIntra },
    profile,
    isPro,
  );

  const { id } = await addDoc(collection(db, 'invoices'), {
    userId: user.uid,
    invoiceNumber,
    date: r.date,
    clientName: r.payer,
    clientEmail: '',
    clientAddress: '',
    clientGSTIN: '',
    items: [{ description: item.description, amount: subtotal }],
    description: item.description,
    amount: subtotal,
    gstRate: r.gstRate,
    isIntraState: isIntra,
    total,
    hsn: '',
    unit: 'OTH',
    recurring: 'none',
    nextDue: '',
    paymentTerms: 0,
    dueDate: r.date,
    clientPhone: '',
    // The receipt is the proof the money came in, so the invoice starts paid.
    payments: [{
      amount: total, date: r.date, mode: r.mode,
      note: [r.receiptNumber && `Receipt ${r.receiptNumber}`, r.reference && `Ref ${r.reference}`].filter(Boolean).join(' · '),
      recordedAt: new Date().toISOString(),
    }],
    amountPaid: total,
    status: 'paid',
    lastPaymentDate: r.date,
    fromReceipt: r.receiptNumber || true,
    createdAt: serverTimestamp(),
  });

  if (!savedProfile && r.businessName) {
    // Best effort, as in the editor: the invoice is already saved.
    try {
      await setDoc(doc(db, 'profiles', user.uid), profile);
    } catch {
      /* ignore */
    }
  }

  // Called by the offer once the invoice is on screen as saved. Resolves to
  // false if they closed the pay step.
  const download = async () => {
    const ok = await unlockDoc({
      type: 'invoice', id, number: invoiceNumber, seller: profile.businessName || '', party: r.payer, date: r.date, total,
    }, 'download', 'quick_invoice');
    if (ok) pdf.save(`Paavti-${invoiceNumber}.pdf`);
    return ok;
  };
  return { id, invoiceNumber, total, isFirst: count === 0, download };
}

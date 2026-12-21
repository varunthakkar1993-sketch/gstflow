// One-tap invoice for a payment someone just made a receipt for: saves the
// invoice to their account, already marked paid, and downloads the PDF,
// without a trip through the blank invoice editor.

import { collection, addDoc, doc, getDoc, setDoc, query, where, getCountFromServer, serverTimestamp } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from './firebase';
import { isProUser } from './branding';
import { buildInvoicePdf } from './invoice-pdf';
import { round2 } from './payments';
import { beforeGst } from './receipt-handoff';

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

export function nextInvoiceNumber(count: number) {
  return `INV-${String(count + 1).padStart(3, '0')}`;
}

export async function countInvoices(uid: string) {
  const snap = await getCountFromServer(query(collection(db, 'invoices'), where('userId', '==', uid)));
  return snap.data().count;
}

export async function createInvoiceFromReceipt(user: User, r: QuickInvoiceInput) {
  const profileSnap = await getDoc(doc(db, 'profiles', user.uid));
  const savedProfile = profileSnap.exists() ? profileSnap.data() : null;
  const profile = savedProfile || { ...EMPTY_PROFILE, businessName: r.businessName, gstin: r.gstin };
  const [isPro, count] = await Promise.all([isProUser(db, user.uid), countInvoices(user.uid)]);

  const invoiceNumber = nextInvoiceNumber(count);
  const item = {
    description: r.description || `Against payment receipt ${r.receiptNumber}`.trim(),
    amount: beforeGst(r.amount, r.gstRate),
  };
  const subtotal = parseFloat(item.amount) || 0;
  const rate = parseFloat(r.gstRate) / 100 || 0;
  const taxAmount = round2(subtotal * rate);
  const total = round2(subtotal + taxAmount);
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

  const ref = await addDoc(collection(db, 'invoices'), {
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

  pdf.save(`Paavti-${invoiceNumber}.pdf`);
  return { id: ref.id, invoiceNumber, total, isFirst: count === 0 };
}

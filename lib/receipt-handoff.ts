// Carries the details of a receipt someone just downloaded into the invoice
// editor, so their first invoice starts filled in instead of blank.
//
// Kept in localStorage rather than the URL: the payer's name and the amount
// are personal details and would otherwise end up in history and analytics.

import { GSTIN_RE, normalizeGSTIN } from './validators';
import { round2 } from './payments';

const KEY = 'paavti_receipt_handoff';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const INVOICE_FROM_RECEIPT_HREF = '/editor?from_receipt=1';

export type ReceiptHandoff = {
  uid: string; // only the account that made the receipt gets it back
  payer: string;
  amount: number; // what was received, so it includes any GST
  description: string;
  businessName: string;
  gstin: string; // '' when the receipt had no valid GSTIN
  source: string;
  // The payment itself, so the invoice gets the receipt's date and starts paid.
  // Optional: handoffs saved before these existed lack them.
  date?: string;
  mode?: string;
  reference?: string;
  receiptNumber?: string;
  savedAt: number;
};

export function saveReceiptHandoff(h: Omit<ReceiptHandoff, 'savedAt'>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...h, savedAt: Date.now() }));
  } catch {
    // Storage blocked: the editor simply opens blank.
  }
}

export function readReceiptHandoff(uid: string): ReceiptHandoff | null {
  try {
    const h = JSON.parse(localStorage.getItem(KEY) || 'null') as ReceiptHandoff | null;
    if (!h || h.uid !== uid || Date.now() - (h.savedAt || 0) > MAX_AGE_MS) return null;
    return h;
  } catch {
    return null;
  }
}

export function clearReceiptHandoff() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function validGstin(v: string): string {
  const g = normalizeGSTIN(v);
  return GSTIN_RE.test(g) ? g : '';
}

// The editor adds GST on top of line amounts, while a receipt records the full
// amount received. Work back to the value before GST so the total stays put.
export function beforeGst(gross: number, gstRate: string): string {
  const rate = parseFloat(gstRate) || 0;
  return gross > 0 ? String(round2(gross / (1 + rate / 100))) : '';
}

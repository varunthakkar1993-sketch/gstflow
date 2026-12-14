// Carries an invoice typed into the free GST invoice generator into the invoice
// editor, so it survives signup and becomes the account's first saved invoice.
//
// Saved only when the visitor asks to keep the invoice. It lives in localStorage
// and not the URL, because it holds the client's name, address and amounts.

const KEY = 'paavti_invoice_handoff';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export const INVOICE_FROM_DRAFT_HREF = '/editor?from_invoice=1';

export type InvoiceHandoff = {
  uid: string; // '' until an account opens it, then only that account can
  seller: { name: string; gstin: string; address: string; state: string; upi: string };
  client: { name: string; gstin: string; address: string };
  date: string;
  isIntraState: boolean;
  gstRate: string; // the editor applies one rate to the whole invoice
  hsn: string;
  items: { description: string; amount: string }[];
  leftOut: number; // lines at other GST rates, which need an invoice of their own
  savedAt: number;
};

export function saveInvoiceHandoff(h: Omit<InvoiceHandoff, 'savedAt' | 'uid'>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...h, uid: '', savedAt: Date.now() }));
  } catch {
    // Storage blocked: the editor simply opens blank.
  }
}

// The first account to read the draft owns it, so on a shared computer the next
// person to sign in does not see it.
export function readInvoiceHandoff(uid: string): InvoiceHandoff | null {
  try {
    const h = JSON.parse(localStorage.getItem(KEY) || 'null') as InvoiceHandoff | null;
    if (!h || Date.now() - (h.savedAt || 0) > MAX_AGE_MS) {
      localStorage.removeItem(KEY);
      return null;
    }
    if (h.uid && h.uid !== uid) return null;
    if (!h.uid) localStorage.setItem(KEY, JSON.stringify({ ...h, uid }));
    return { ...h, uid };
  } catch {
    return null;
  }
}

export function clearInvoiceHandoff() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

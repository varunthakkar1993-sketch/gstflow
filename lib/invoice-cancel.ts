// Invoice cancel / delete rules.
//
// Under GST, an invoice that has gone to a client (or been reported) should be
// cancelled, not deleted: the number stays in the series and the GSTR-1
// "Documents issued" table reports it as cancelled. Deleting is only for
// drafts and test invoices that nobody has paid against or credited.

export interface CancellableInvoice {
  cancelled?: boolean;
  invoiceNumber?: string;
  amountPaid?: number;
  payments?: unknown[];
}

export function isCancelled(inv: { cancelled?: boolean } | null | undefined): boolean {
  return !!inv && inv.cancelled === true;
}

// Invoices that count towards sales, tax, receivables and client totals.
export function activeInvoices<T extends { cancelled?: boolean }>(list: T[]): T[] {
  return list.filter(i => !isCancelled(i));
}

// Why an invoice can't be deleted (null when it can).
export function deleteBlocker(inv: CancellableInvoice, creditNoteCount = 0): string | null {
  if ((Number(inv.amountPaid) || 0) > 0 || (inv.payments && inv.payments.length > 0)) {
    return 'This invoice has payments recorded. Remove the payments first, or cancel the invoice instead.';
  }
  if (creditNoteCount > 0) {
    return 'A credit note is linked to this invoice, so it can\u2019t be deleted. Cancel it instead.';
  }
  return null;
}

// Trailing number in an invoice number, e.g. "INV-012" -> 12.
function serial(num?: string): number {
  const m = String(num || '').match(/(\d+)\D*$/);
  return m ? parseInt(m[1], 10) : NaN;
}

export interface DocIssueRow {
  from: string;
  to: string;
  total: number;
  cancelled: number;
  netIssued: number;
}

// GSTR-1 Table 13 (Documents issued) for the month's invoices, cancelled included.
export function invoiceDocSummary(invoices: CancellableInvoice[]): DocIssueRow | null {
  const numbered = invoices.filter(i => (i.invoiceNumber || '').trim());
  if (!numbered.length) return null;
  const sorted = [...numbered].sort((a, b) => {
    const sa = serial(a.invoiceNumber), sb = serial(b.invoiceNumber);
    if (!isNaN(sa) && !isNaN(sb) && sa !== sb) return sa - sb;
    return String(a.invoiceNumber).localeCompare(String(b.invoiceNumber));
  });
  const cancelled = numbered.filter(isCancelled).length;
  return {
    from: String(sorted[0].invoiceNumber),
    to: String(sorted[sorted.length - 1].invoiceNumber),
    total: numbered.length,
    cancelled,
    netIssued: numbered.length - cancelled,
  };
}

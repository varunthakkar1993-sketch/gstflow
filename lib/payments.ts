// Payment tracking helpers: due dates, ageing, payment log and WhatsApp links.
//
// Data model on an invoice (all optional, so older invoices keep working):
//   paymentTerms: number of days after the invoice date (0 = due on receipt)
//   dueDate:      ISO date. Missing on older invoices; we fall back to `date`.
//   clientPhone:  client's WhatsApp number as typed
//   payments:     [{ amount, date, mode, note, recordedAt }]
//   amountPaid:   running total (kept in sync with payments; older invoices may
//                 have amountPaid without any payments entries)

import { balanceDue } from './recurring';

export const PAYMENT_TERMS: { days: number; label: string }[] = [
  { days: 0, label: 'Due on receipt' },
  { days: 7, label: 'Net 7 days' },
  { days: 15, label: 'Net 15 days' },
  { days: 30, label: 'Net 30 days' },
  { days: 45, label: 'Net 45 days' },
  { days: 60, label: 'Net 60 days' },
  { days: 90, label: 'Net 90 days' },
];

export const PAYMENT_MODES = ['UPI', 'Bank transfer', 'Cash', 'Cheque', 'Card', 'Other'] as const;

export interface PaymentEntry {
  amount: number;
  date: string;
  mode?: string;
  note?: string;
  recordedAt?: string;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function todayISO(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(isoDate: string, days: number): string {
  const parts = (isoDate || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return '';
  const [y, m, d] = parts;
  return todayISO(new Date(y, m - 1, d + (Number(days) || 0)));
}

// Whole days between two ISO dates (b - a).
export function daysBetween(a: string, b: string): number {
  const pa = a.split('-').map(Number);
  const pb = b.split('-').map(Number);
  if (pa.length !== 3 || pb.length !== 3) return 0;
  const ta = Date.UTC(pa[0], pa[1] - 1, pa[2]);
  const tb = Date.UTC(pb[0], pb[1] - 1, pb[2]);
  return Math.round((tb - ta) / 86_400_000);
}

export function effectiveDueDate(inv: { dueDate?: string; date?: string }): string {
  return inv.dueDate || inv.date || '';
}

// Positive = days overdue, 0 = due today, negative = days until due.
export function daysOverdue(inv: { dueDate?: string; date?: string }, today = todayISO()): number {
  const due = effectiveDueDate(inv);
  if (!due) return 0;
  return daysBetween(due, today);
}

export type AgeBucket = 'notdue' | '0-30' | '31-60' | '61-90' | '90+';

export const AGE_BUCKET_LABELS: Record<AgeBucket, string> = {
  notdue: 'Not yet due',
  '0-30': '1–30 days late',
  '31-60': '31–60 days late',
  '61-90': '61–90 days late',
  '90+': '90+ days late',
};

export function ageBucket(overdueDays: number): AgeBucket {
  if (overdueDays <= 0) return 'notdue';
  if (overdueDays <= 30) return '0-30';
  if (overdueDays <= 60) return '31-60';
  if (overdueDays <= 90) return '61-90';
  return '90+';
}

export function outstandingOf(inv: { total?: number; amountPaid?: number; cancelled?: boolean }): number {
  // A cancelled invoice is no longer owed.
  if (inv.cancelled === true) return 0;
  return balanceDue(inv.total || 0, inv.amountPaid || 0);
}

export function sumPayments(payments: PaymentEntry[] | undefined): number {
  return round2((payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0));
}

// Turn whatever the user typed into a wa.me number (country code, digits only).
// Indian 10-digit mobiles get 91 prefixed. Returns '' if it doesn't look valid.
export function toWhatsAppNumber(phone?: string): string {
  if (!phone) return '';
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = '91' + digits;
  if (digits.length < 11 || digits.length > 15) return '';
  return digits;
}

export function whatsAppLink(phone: string | undefined, text: string): string {
  const num = toWhatsAppNumber(phone);
  return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
}

export function inr(n: number): string {
  return `Rs. ${round2(n).toLocaleString('en-IN')}`;
}

export function formatDate(iso?: string): string {
  if (!iso) return '—';
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return iso;
  return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

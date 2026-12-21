// Next number in a user's invoice series.
//
// Counting invoices is not enough once invoices can be deleted: with INV-001 to
// INV-003 saved and INV-002 deleted, the count is 2 and the next number would
// be INV-003 again. A duplicate number breaks GSTR-1, so we go one past the
// highest number used instead.

import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from './firebase';

// Trailing number in an invoice number, e.g. "INV-012" -> 12.
export function invoiceSerial(num?: string): number {
  const m = String(num || '').match(/(\d+)\D*$/);
  return m ? parseInt(m[1], 10) : NaN;
}

export function formatInvoiceNumber(serial: number): string {
  return `INV-${String(serial).padStart(3, '0')}`;
}

export function nextInvoiceNumberFrom(numbers: (string | undefined)[]): string {
  const highest = numbers.reduce((max, n) => {
    const s = invoiceSerial(n);
    return isNaN(s) ? max : Math.max(max, s);
  }, 0);
  return formatInvoiceNumber(Math.max(highest, numbers.length) + 1);
}

// Reads the user's invoices once and returns the next number and how many exist.
export async function nextInvoiceNumber(uid: string): Promise<{ invoiceNumber: string; count: number }> {
  const snap = await getDocs(query(collection(db, 'invoices'), where('userId', '==', uid)));
  const numbers = snap.docs.map(d => d.data().invoiceNumber as string | undefined);
  return { invoiceNumber: nextInvoiceNumberFrom(numbers), count: numbers.length };
}

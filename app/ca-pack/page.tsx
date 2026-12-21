'use client';

import { activeInvoices, isCancelled } from '../../lib/invoice-cancel';
import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../../lib/firebase';
import { collection, query, where, getDocs, doc, getDoc } from 'firebase/firestore';
import posthog from 'posthog-js';
import AppShell from '../components/AppShell';
import { buildGstr3b, Gstr3bResult } from '../../lib/gstr3b';
import { PaymentEntry, daysOverdue, effectiveDueDate, inr, outstandingOf, round2 } from '../../lib/payments';
import { paymentStatus } from '../../lib/recurring';

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

// Default to last month: that's the one the CA needs in the first days of a month.
function defaultPeriod() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return { month: d.getMonth(), year: d.getFullYear() };
}

function inMonth(iso: string | undefined, month: number, year: number): boolean {
  if (!iso) return false;
  const [y, m] = iso.split('-').map(Number);
  return y === year && m === month + 1;
}

interface PackData {
  invoices: any[];
  expenses: any[];
  creditNotes: any[];
  payments: { date: string; invoiceNumber: string; clientName: string; mode: string; amount: number; note: string }[];
  receivables: any[];
  gst: Gstr3bResult;
}

export default function CaPackPage() {
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [{ month, year }, setPeriodState] = useState(defaultPeriod());
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<PackData | null>(null);
  const [downloading, setDownloading] = useState(false);

  // Changing the month clears the old preview so a stale pack can't be downloaded.
  const setPeriod = (p: { month: number; year: number }) => { setPeriodState(p); setData(null); };

  useEffect(() => {
    onAuthStateChanged(auth, async (u) => {
      if (!u) { window.location.href = '/login'; return; }
      setUser(u);
      const p = await getDoc(doc(db, 'profiles', u.uid));
      if (p.exists()) setProfile(p.data());
    });
  }, []);

  const load = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [isnap, esnap, csnap] = await Promise.all([
        getDocs(query(collection(db, 'invoices'), where('userId', '==', user.uid))),
        getDocs(query(collection(db, 'expenses'), where('userId', '==', user.uid))),
        getDocs(query(collection(db, 'creditNotes'), where('userId', '==', user.uid))),
      ]);
      const allInvoices = isnap.docs.map(d => ({ id: d.id, ...d.data() } as any));
      const invoices = allInvoices.filter(i => inMonth(i.date, month, year))
        .sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.invoiceNumber || '').localeCompare(b.invoiceNumber || ''));
      const expenses = esnap.docs.map(d => d.data() as any).filter(e => inMonth(e.date, month, year))
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      const creditNotes = csnap.docs.map(d => d.data() as any).filter(c => inMonth(c.date, month, year))
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      const payments: PackData['payments'] = [];
      allInvoices.forEach(inv => (inv.payments || []).forEach((p: PaymentEntry) => {
        if (inMonth(p.date, month, year)) payments.push({
          date: p.date, invoiceNumber: inv.invoiceNumber || '', clientName: inv.clientName || '',
          mode: p.mode || '', amount: Number(p.amount) || 0, note: p.note || '',
        });
      }));
      payments.sort((a, b) => a.date.localeCompare(b.date));
      const receivables = allInvoices.filter(i => outstandingOf(i) > 0)
        .sort((a, b) => daysOverdue(b) - daysOverdue(a));
      const gst = buildGstr3b(invoices, expenses, month, year, creditNotes);
      setData({ invoices, expenses, creditNotes, payments, receivables, gst });
      posthog.capture('ca_pack_previewed', { month: MONTHS[month], year, invoices: invoices.length, expenses: expenses.length });
    } catch (err) {
      console.error(err);
      alert('Could not load data for this month.');
    } finally {
      setLoading(false);
    }
  };

  const download = async () => {
    if (!data) return;
    setDownloading(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const g = data.gst;
      const period = `${MONTHS[month]} ${year}`;
      const active = activeInvoices(data.invoices);
      const cancelledCount = data.invoices.length - active.length;
      const sales = active.reduce((s, i) => s + (Number(i.total) || 0), 0);
      const received = data.payments.reduce((s, p) => s + p.amount, 0);
      const outstanding = data.receivables.reduce((s, i) => s + outstandingOf(i), 0);

      const summary: (string | number)[][] = [
        ['Paavti — Monthly pack for CA'],
        ['Business', profile?.businessName || ''],
        ['GSTIN', profile?.gstin || ''],
        ['Period', period],
        ['Generated on', new Date().toLocaleDateString('en-IN')],
        [],
        ['SALES (Outward supplies)', 'Value (Rs.)'],
        ['Invoices issued', active.length],
        ['Invoices cancelled', cancelledCount],
        ['Taxable value (after credit notes)', g.outward.taxableValue],
        ['Nil-rated / exempt value', g.nilExempt.taxableValue],
        ['CGST', g.outward.cgst],
        ['SGST', g.outward.sgst],
        ['IGST', g.outward.igst],
        ['Total output tax', g.outward.totalTax],
        ['Gross invoice value (incl. GST)', round2(sales)],
        ['Credit notes issued', data.creditNotes.length],
        [],
        ['PURCHASES (Input tax credit)', ''],
        ['Expense entries', data.expenses.length],
        ['Eligible ITC — CGST', g.itc.cgst],
        ['Eligible ITC — SGST', g.itc.sgst],
        ['Eligible ITC — IGST', g.itc.igst],
        ['Total ITC', g.itc.total],
        [],
        ['NET GST PAYABLE (output − ITC)', ''],
        ['CGST', g.net.cgst],
        ['SGST', g.net.sgst],
        ['IGST', g.net.igst],
        ['Total', g.net.total],
        [],
        ['CASH', ''],
        ['Payments received in month', round2(received)],
        ['Total outstanding from clients (today)', round2(outstanding)],
        [],
        ['Notes'],
        ...g.warnings.map(w => [w.message]),
        ['ITC figures assume every expense with GST is eligible; please verify against GSTR-2B.'],
      ];
      const ws0 = XLSX.utils.aoa_to_sheet(summary);
      ws0['!cols'] = [{ wch: 44 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(wb, ws0, 'Summary');

      const salesRows: (string | number)[][] = [[
        'Invoice No', 'Date', 'Client', 'Client GSTIN', 'Supply', 'HSN/SAC', 'Taxable Value', 'GST Rate %',
        'CGST', 'SGST', 'IGST', 'Invoice Total', 'Received', 'Balance', 'Status', 'Due Date',
      ]];
      data.invoices.forEach(i => {
        if (isCancelled(i)) {
          // Kept in the register so the number series has no gaps; carries no value.
          salesRows.push([
            i.invoiceNumber || '', i.date || '', i.clientName || '', i.clientGSTIN || '',
            '', i.hsn || '', 0, 0, 0, 0, 0, 0, 0, 0,
            `Cancelled${i.cancelReason ? ' — ' + i.cancelReason : ''}`, '',
          ]);
          return;
        }
        const taxable = Number(i.amount) || 0;
        const rate = parseFloat(i.gstRate) || 0;
        const tax = round2(taxable * rate / 100);
        const intra = i.isIntraState === true;
        salesRows.push([
          i.invoiceNumber || '', i.date || '', i.clientName || '', i.clientGSTIN || '',
          intra ? 'Intra-state' : 'Inter-state', i.hsn || '', taxable, rate,
          intra ? round2(tax / 2) : 0, intra ? round2(tax / 2) : 0, intra ? 0 : tax,
          Number(i.total) || 0, Number(i.amountPaid) || 0, outstandingOf(i),
          paymentStatus(i.total || 0, i.amountPaid || 0), effectiveDueDate(i),
        ]);
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(salesRows), 'Sales Register');

      const cnRows: (string | number)[][] = [['Credit Note No', 'Date', 'Against Invoice', 'Client', 'Client GSTIN', 'Taxable Value', 'GST Rate %', 'Tax', 'Total', 'Reason']];
      data.creditNotes.forEach(c => {
        const taxable = Number(c.amount) || 0;
        const rate = parseFloat(c.gstRate) || 0;
        cnRows.push([c.creditNoteNumber || '', c.date || '', c.invoiceRef || '', c.clientName || '', c.clientGSTIN || '', taxable, rate, round2(taxable * rate / 100), Number(c.total) || 0, c.reason || '']);
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cnRows), 'Credit Notes');

      const expRows: (string | number)[][] = [['Date', 'Vendor', 'Category', 'Description', 'Reference', 'Amount (incl. GST)', 'GST Rate %', 'Taxable Value', 'Input GST', 'CGST', 'SGST', 'IGST']];
      data.expenses.forEach(e => {
        const amt = Number(e.amount) || 0;
        const rate = parseFloat(e.gstRate) || 0;
        const gst = round2(amt * rate / (100 + rate));
        const inter = e.isIntraState === false;
        expRows.push([
          e.date || '', e.vendor || '', e.category || '', e.description || '', e.reference || '',
          amt, rate, round2(amt - gst), gst,
          inter ? 0 : round2(gst / 2), inter ? 0 : round2(gst - round2(gst / 2)), inter ? gst : 0,
        ]);
      });
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(expRows), 'Purchases & Expenses');

      const payRows: (string | number)[][] = [['Date', 'Invoice No', 'Client', 'Mode', 'Amount', 'Note']];
      data.payments.forEach(p => payRows.push([p.date, p.invoiceNumber, p.clientName, p.mode, p.amount, p.note]));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(payRows), 'Payments Received');

      const recRows: (string | number)[][] = [['Client', 'Invoice No', 'Invoice Date', 'Due Date', 'Days Overdue', 'Invoice Total', 'Balance']];
      data.receivables.forEach(i => recRows.push([
        i.clientName || '', i.invoiceNumber || '', i.date || '', effectiveDueDate(i),
        Math.max(0, daysOverdue(i)), Number(i.total) || 0, outstandingOf(i),
      ]));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(recRows), 'Outstanding');

      const safeName = (profile?.businessName || 'Paavti').replace(/[^\w-]+/g, '-');
      XLSX.writeFile(wb, `${safeName}-CA-pack-${MONTHS[month].slice(0, 3)}-${year}.xlsx`);
      posthog.capture('ca_pack_downloaded', { month: MONTHS[month], year, invoices: data.invoices.length, expenses: data.expenses.length, net_gst: g.net.total });
    } catch (err) {
      console.error(err);
      alert('Could not create the file.');
    } finally {
      setDownloading(false);
    }
  };

  const years = Array.from({ length: 4 }, (_, i) => new Date().getFullYear() - i);

  return (
    <AppShell active="/ca-pack">
      <style>{`
        .ch h2 { font-family: 'Lora', serif; font-size: 26px; color: #0f1f5c; font-weight: 600; }
        .ch p { color: #6b7280; font-size: 14px; margin-top: 4px; max-width: 640px; }
        .controls { display: flex; gap: 10px; margin: 22px 0; flex-wrap: wrap; }
        .controls select { padding: 10px 12px; border: 1.5px solid #e5e9f5; border-radius: 8px; font-size: 14px; font-family: inherit; background: #fff; }
        .btn { padding: 10px 20px; border-radius: 8px; font-size: 14px; font-weight: 500; font-family: inherit; cursor: pointer; border: none; }
        .btn-primary { background: #2563eb; color: #fff; }
        .btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
        .btn-green { background: #16a34a; color: #fff; }
        .btn-green:disabled { opacity: 0.6; cursor: not-allowed; }
        .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 18px; }
        .card { background: #fff; border: 1px solid #e5e9f5; border-radius: 12px; padding: 18px 20px; }
        .label { font-size: 12px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.6px; font-weight: 600; }
        .value { font-family: 'Lora', serif; font-size: 22px; font-weight: 700; margin-top: 6px; color: #0f1f5c; }
        .sub { font-size: 12.5px; color: #6b7280; margin-top: 4px; }
        .contents { background: #fff; border: 1px solid #e5e9f5; border-radius: 12px; padding: 18px 22px; font-size: 14px; color: #374151; line-height: 1.9; }
        .warn { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; border-radius: 10px; padding: 10px 14px; font-size: 13px; margin-bottom: 8px; }
        @media (max-width: 768px) { .grid { grid-template-columns: 1fr 1fr; } }
      `}</style>

      <div className="ch">
        <h2>CA monthly pack</h2>
        <p>One Excel file with everything your CA needs to file GST for the month: sales register, credit notes, purchases with input credit, payments received, what&apos;s outstanding and the GSTR-3B summary.</p>
      </div>

      <div className="controls">
        <select value={month} onChange={e => setPeriod({ month: Number(e.target.value), year })}>
          {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
        </select>
        <select value={year} onChange={e => setPeriod({ month, year: Number(e.target.value) })}>
          {years.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <button className="btn btn-primary" onClick={load} disabled={loading || !user}>{loading ? 'Loading…' : 'Prepare pack'}</button>
        {data && <button className="btn btn-green" onClick={download} disabled={downloading}>{downloading ? 'Creating…' : 'Download Excel'}</button>}
      </div>

      {data && (
        <>
          <div className="grid">
            <div className="card"><div className="label">Sales (taxable)</div><div className="value">{inr(data.gst.outward.taxableValue)}</div><div className="sub">{activeInvoices(data.invoices).length} invoices</div></div>
            <div className="card"><div className="label">Output GST</div><div className="value">{inr(data.gst.outward.totalTax)}</div><div className="sub">{data.creditNotes.length} credit notes</div></div>
            <div className="card"><div className="label">Input credit</div><div className="value">{inr(data.gst.itc.total)}</div><div className="sub">{data.expenses.length} expenses</div></div>
            <div className="card"><div className="label">Net GST payable</div><div className="value" style={{ color: data.gst.net.total > 0 ? '#dc2626' : '#16a34a' }}>{inr(data.gst.net.total)}</div><div className="sub">Before any carried-forward credit</div></div>
          </div>
          {data.gst.warnings.map((w, i) => <div key={i} className="warn">{w.message}</div>)}
          <div className="contents">
            <b>In the file:</b> Summary · Sales Register ({data.invoices.length}) · Credit Notes ({data.creditNotes.length}) · Purchases &amp; Expenses ({data.expenses.length}) · Payments Received ({data.payments.length}) · Outstanding ({data.receivables.length})
            <br />Need the GSTR-1 JSON for upload? Get it from <a href="/gstr1" style={{ color: '#2563eb' }}>GST Filing</a>.
          </div>
        </>
      )}
    </AppShell>
  );
}

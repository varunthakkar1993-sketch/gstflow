'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../../../lib/firebase';
import { doc, getDoc, updateDoc, deleteDoc, collection, query, where, getDocs } from 'firebase/firestore';
import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import posthog from 'posthog-js';
import { paymentStatus, balanceDue } from '../../../lib/recurring';
import { isProUser, drawBrandFooter } from '../../../lib/branding';
import { isCancelled, deleteBlocker } from '../../../lib/invoice-cancel';
import { openWhatsApp, unlockDoc, type DocAction } from '../../../lib/doc-pay';
import { PAYMENT_MODES, PaymentEntry, round2, todayISO, effectiveDueDate, daysOverdue, formatDate, whatsAppLink, toWhatsAppNumber } from '../../../lib/payments';

export default function InvoiceDetail() {
  const params = useParams();
  const id = params?.id as string;

  const [invoice, setInvoice] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isPro, setIsPro] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [showMenu, setShowMenu] = useState(false);
  const [clientPhone, setClientPhone] = useState('');
  const [payForm, setPayForm] = useState<{ amount: string; date: string; mode: string; note: string } | null>(null);
  // Cancel / delete panel.
  const [manage, setManage] = useState<'cancel' | 'delete' | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [creditNoteCount, setCreditNoteCount] = useState(0);

  useEffect(() => {
    if (!id) return;
    onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) { window.location.href = '/login'; return; }
      setUser(currentUser);
      try {
        const [invSnap, profileSnap] = await Promise.all([
          getDoc(doc(db, 'invoices', id)),
          getDoc(doc(db, 'profiles', currentUser.uid)),
        ]);
        if (invSnap.exists()) {
          const inv: any = { id: invSnap.id, ...invSnap.data() };
          setInvoice(inv);
          // Use the phone saved on the invoice, else fall back to the client record.
          if (inv.clientPhone) setClientPhone(inv.clientPhone);
          else if (inv.clientName) {
            const cs = await getDocs(query(collection(db, 'clients'), where('userId', '==', currentUser.uid)));
            const match = cs.docs.map(d => d.data() as any)
              .find(c => (c.name || '').trim().toLowerCase() === inv.clientName.trim().toLowerCase());
            if (match?.phone) setClientPhone(match.phone);
          }
        }
        if (profileSnap.exists()) setProfile(profileSnap.data());
        try {
          const cn = await getDocs(query(collection(db, 'creditNotes'), where('userId', '==', currentUser.uid)));
          setCreditNoteCount(cn.docs.filter(d => (d.data() as any).invoiceId === id).length);
        } catch (e) {}
        setIsPro(await isProUser(db, currentUser.uid));
      } catch (err) {
        console.error(err);
      }
      setLoading(false);
    });
  }, [id]);

  const buildPDF = async () => {
    const doc2 = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc2.internal.pageSize.getWidth();
    doc2.setFontSize(20); doc2.setFont('helvetica', 'bold');
    doc2.text(profile?.businessName || 'Your Business', 20, 22);
    doc2.setFontSize(9); doc2.setFont('helvetica', 'normal');
    if (profile?.address) doc2.text(`${profile.address}, ${profile.city}, ${profile.state} - ${profile.pincode}`, 20, 29);
    if (profile?.gstin) doc2.text(`GSTIN: ${profile.gstin}`, 20, 35);
    if (profile?.phone) doc2.text(`Phone: ${profile.phone}`, 20, 41);
    doc2.setFontSize(22); doc2.setFont('helvetica', 'bold');
    doc2.text('INVOICE', pageWidth - 20, 22, { align: 'right' });
    doc2.setFontSize(9); doc2.setFont('helvetica', 'normal');
    doc2.text(`Invoice #: ${invoice.invoiceNumber}`, pageWidth - 20, 30, { align: 'right' });
    doc2.text(`Date: ${formatDate(invoice.date)}`, pageWidth - 20, 36, { align: 'right' });
    if (invoice.dueDate) doc2.text(`Due: ${formatDate(invoice.dueDate)}`, pageWidth - 20, 42, { align: 'right' });
    doc2.setLineWidth(0.8); doc2.line(20, 50, pageWidth - 20, 50);
    let y = 60;
    doc2.setFontSize(10); doc2.setFont('helvetica', 'bold');
    doc2.text('Bill To:', 20, y); y += 7;
    doc2.setFont('helvetica', 'normal');
    doc2.text(invoice.clientName || 'Client Name', 20, y); y += 6;
    if (invoice.clientEmail) { doc2.text(invoice.clientEmail, 20, y); y += 6; }
    if (invoice.clientAddress) { doc2.text(invoice.clientAddress, 20, y); y += 6; }
    if (invoice.clientGSTIN) { doc2.text(`GSTIN: ${invoice.clientGSTIN}`, 20, y); y += 6; }
    y += 8;
    doc2.setFont('helvetica', 'bold'); doc2.setFontSize(10);
    doc2.text('Description', 20, y);
    doc2.text('Amount (Rs.)', pageWidth - 20, y, { align: 'right' });
    y += 5; doc2.setLineWidth(0.3); doc2.line(20, y, pageWidth - 20, y); y += 7;
    doc2.setFont('helvetica', 'normal');
    const lineItems = Array.isArray(invoice.items) && invoice.items.length
      ? invoice.items
      : [{ description: invoice.description || '', amount: invoice.amount || 0 }];
    lineItems.forEach((it: any) => {
      const lines = doc2.splitTextToSize(it.description || '-', pageWidth - 75);
      doc2.text(lines, 20, y);
      doc2.text((Number(it.amount) || 0).toLocaleString('en-IN'), pageWidth - 20, y, { align: 'right' });
      y += Math.max(8, lines.length * 5 + 3);
    });
    if (lineItems.length > 1) {
      doc2.setFont('helvetica', 'bold');
      doc2.text('Subtotal', 20, y);
      doc2.text((invoice.amount || 0).toLocaleString('en-IN'), pageWidth - 20, y, { align: 'right' });
      doc2.setFont('helvetica', 'normal');
      y += 8;
    }
    y += 2;
    const taxAmount = (invoice.amount || 0) * (parseFloat(invoice.gstRate) / 100);
    doc2.line(20, y, pageWidth - 20, y); y += 7;
    doc2.setFont('helvetica', 'bold');
    if (invoice.isIntraState) {
      doc2.text(`CGST (${parseFloat(invoice.gstRate) / 2}%)`, 20, y);
      doc2.text((taxAmount/2).toFixed(2), pageWidth - 20, y, { align: 'right' }); y += 7;
      doc2.text(`SGST (${parseFloat(invoice.gstRate) / 2}%)`, 20, y);
      doc2.text((taxAmount/2).toFixed(2), pageWidth - 20, y, { align: 'right' }); y += 7;
    } else {
      doc2.text(`IGST (${invoice.gstRate}%)`, 20, y);
      doc2.text(taxAmount.toFixed(2), pageWidth - 20, y, { align: 'right' }); y += 7;
    }
    doc2.setLineWidth(0.8); doc2.line(20, y, pageWidth - 20, y); y += 8;
    doc2.setFontSize(12);
    doc2.text('Total', 20, y);
    doc2.text(`Rs. ${(invoice.total || 0).toLocaleString('en-IN')}`, pageWidth - 20, y, { align: 'right' }); y += 16;
    if (profile?.bankName) {
      doc2.setFontSize(10); doc2.setFont('helvetica', 'bold');
      doc2.text('Bank Details:', 20, y); y += 7;
      doc2.setFont('helvetica', 'normal');
      doc2.text(`Bank: ${profile.bankName}`, 20, y); y += 6;
      doc2.text(`Account Holder: ${profile.accountHolder}`, 20, y); y += 6;
      doc2.text(`Account No: ${profile.accountNumber}`, 20, y); y += 6;
      doc2.text(`IFSC: ${profile.ifscCode}`, 20, y); y += 10;
    }
    if (profile?.upiId) {
      doc2.setFont('helvetica', 'bold'); doc2.setFontSize(10);
      doc2.text('Pay via UPI:', 20, y); y += 7;
      const upiLink = `upi://pay?pa=${profile.upiId}&pn=${encodeURIComponent(profile.businessName || '')}&am=${(invoice.total || 0).toFixed(2)}&cu=INR`;
      const qrDataUrl = await QRCode.toDataURL(upiLink, { width: 200, margin: 1 });
      doc2.addImage(qrDataUrl, 'PNG', 20, y, 40, 40);
      doc2.setFont('helvetica', 'normal');
      doc2.text(profile.upiId, 65, y + 20); y += 48;
    }
    doc2.setFontSize(9); doc2.setFont('helvetica', 'normal');
    doc2.setTextColor(60, 70, 90);
    doc2.text('Thank you for your business!', 20, y);
    if (isCancelled(invoice)) {
      doc2.setFontSize(64); doc2.setFont('helvetica', 'bold');
      doc2.setTextColor(220, 38, 38);
      doc2.text('CANCELLED', pageWidth / 2, 160, { align: 'center', angle: 30 });
      doc2.setFontSize(9); doc2.setFont('helvetica', 'normal');
      doc2.setTextColor(60, 70, 90);
    }
    drawBrandFooter(doc2, !isPro);
    return doc2;
  };

  const docMeta = () => ({
    type: 'invoice' as const, id, number: invoice.invoiceNumber || '', seller: profile?.businessName || '',
    party: invoice.clientName || '', date: invoice.date || '', total: Number(invoice.total) || 0,
  });
  const unlock = (action: DocAction) => unlockDoc(docMeta(), action, 'invoice_page');

  const handleDownload = async () => {
    setDownloading(true);
    try {
      if (!(await unlock('download'))) return;
      const doc2 = await buildPDF();
      doc2.save(`Paavti-${invoice.invoiceNumber}.pdf`);
    } finally {
      setDownloading(false);
    }
  };

  const handleEmail = async () => {
    if (!invoice.clientEmail) { alert('No client email on this invoice.'); return; }
    if (!(await unlock('email'))) return;
    setSending(true);
    const doc2 = await buildPDF();
    const base64 = doc2.output('datauristring').split(',')[1];
    const idToken = await auth.currentUser?.getIdToken();
    const res = await fetch('/api/send-invoice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({
        to: invoice.clientEmail,
        invoiceNumber: invoice.invoiceNumber,
        clientName: invoice.clientName,
        businessName: profile?.businessName || 'Paavti',
        total: (invoice.total || 0).toLocaleString('en-IN'),
        date: invoice.date,
        pdfBase64: base64,
        doc: docMeta(),
      }),
    });
    if (res.ok) alert('✅ Invoice emailed successfully!');
    else alert('Failed to send email.');
    setSending(false);
  };

  const handleWhatsApp = async () => {
    if (!(await unlock('share'))) return;
    const msg = encodeURIComponent(`Hi ${invoice.clientName}, please find your invoice ${invoice.invoiceNumber} for Rs. ${(invoice.total || 0).toLocaleString('en-IN')} from ${profile?.businessName || 'Paavti'} dated ${formatDate(invoice.date)}. Thank you for your business!`);
    openWhatsApp(`https://wa.me/${toWhatsAppNumber(clientPhone)}?text=${msg}`);
  };

  // Open the record-payment form, pre-filled with the balance.
  const openPayForm = () => {
    const outstanding = balanceDue(invoice.total || 0, invoice.amountPaid || 0);
    setPayForm({ amount: String(outstanding), date: todayISO(), mode: 'UPI', note: '' });
  };

  // Record a full or partial payment against this invoice and log it.
  const savePayment = async () => {
    if (!payForm) return;
    const amt = round2(parseFloat(payForm.amount));
    if (isNaN(amt) || amt <= 0) { alert('Enter a valid amount.'); return; }
    const entry: PaymentEntry = {
      amount: amt,
      date: payForm.date || todayISO(),
      mode: payForm.mode,
      note: payForm.note.trim(),
      recordedAt: new Date().toISOString(),
    };
    const payments: PaymentEntry[] = [...(invoice.payments || []), entry];
    const newPaid = round2((Number(invoice.amountPaid) || 0) + amt);
    const newStatus = paymentStatus(invoice.total || 0, newPaid);
    setSaving(true);
    try {
      await updateDoc(doc(db, 'invoices', id), { amountPaid: newPaid, status: newStatus, payments, lastPaymentDate: entry.date });
      setInvoice((prev: any) => ({ ...prev, amountPaid: newPaid, status: newStatus, payments, lastPaymentDate: entry.date }));
      setPayForm(null);
      posthog.capture('payment_recorded', { invoice_number: invoice.invoiceNumber, amount: amt, mode: entry.mode, new_status: newStatus });
    } catch {
      alert('Could not record the payment.');
    } finally {
      setSaving(false);
    }
  };

  // Remove a logged payment (e.g. entered by mistake).
  const removePayment = async (index: number) => {
    const list: PaymentEntry[] = invoice.payments || [];
    const p = list[index];
    if (!p || !confirm(`Remove the payment of Rs. ${Number(p.amount).toLocaleString('en-IN')} on ${formatDate(p.date)}?`)) return;
    const payments = list.filter((_, i) => i !== index);
    const newPaid = Math.max(0, round2((Number(invoice.amountPaid) || 0) - (Number(p.amount) || 0)));
    const newStatus = paymentStatus(invoice.total || 0, newPaid);
    setSaving(true);
    try {
      await updateDoc(doc(db, 'invoices', id), { amountPaid: newPaid, status: newStatus, payments });
      setInvoice((prev: any) => ({ ...prev, amountPaid: newPaid, status: newStatus, payments }));
      posthog.capture('payment_removed', { invoice_number: invoice.invoiceNumber, amount: p.amount });
    } catch {
      alert('Could not remove the payment.');
    } finally {
      setSaving(false);
    }
  };

  const cancelInvoice = async () => {
    // A credit note against a cancelled invoice would cut the GST a second time
    // in GSTR-1, since the cancelled invoice is already left out.
    const blocker = (Number(invoice.amountPaid) || 0) > 0
      ? 'This invoice has payments recorded. Remove them first, or issue a credit note instead of cancelling.'
      : creditNoteCount > 0
        ? 'A credit note is already issued against this invoice, so it can\u2019t be cancelled as well. Credit the rest of it instead.'
        : null;
    if (blocker) { alert(blocker); return; }
    setSaving(true);
    try {
      const patch = { cancelled: true, cancelledAt: new Date().toISOString(), cancelReason: cancelReason.trim() };
      await updateDoc(doc(db, 'invoices', id), patch);
      setInvoice((prev: any) => ({ ...prev, ...patch }));
      setManage(null);
      posthog.capture('invoice_cancelled', { invoice_number: invoice.invoiceNumber, invoice_total: invoice.total, has_reason: !!patch.cancelReason });
    } catch (err) {
      console.error(err);
      alert('Could not cancel the invoice. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const restoreInvoice = async () => {
    setSaving(true);
    try {
      await updateDoc(doc(db, 'invoices', id), { cancelled: false, cancelledAt: null, cancelReason: '' });
      setInvoice((prev: any) => ({ ...prev, cancelled: false, cancelledAt: null, cancelReason: '' }));
      posthog.capture('invoice_restored', { invoice_number: invoice.invoiceNumber });
    } catch (err) {
      console.error(err);
      alert('Could not restore the invoice. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const deleteInvoice = async () => {
    const blocker = deleteBlocker(invoice, creditNoteCount);
    if (blocker) { alert(blocker); return; }
    setSaving(true);
    try {
      await deleteDoc(doc(db, 'invoices', id));
      posthog.capture('invoice_deleted', { invoice_number: invoice.invoiceNumber, invoice_total: invoice.total, was_cancelled: isCancelled(invoice) });
      window.location.href = '/dashboard';
    } catch (err) {
      console.error(err);
      alert('Could not delete the invoice. Please try again.');
      setSaving(false);
    }
  };

  const reminderText = () => {
    const bal = balanceDue(invoice.total || 0, invoice.amountPaid || 0);
    const due = effectiveDueDate(invoice);
    const late = daysOverdue(invoice);
    const dueText = late > 0 ? `was due on ${formatDate(due)}` : late === 0 ? 'is due today' : `is due on ${formatDate(due)}`;
    const upi = profile?.upiId ? ` You can pay by UPI to ${profile.upiId}.` : '';
    return `Hi ${invoice.clientName}, a gentle reminder that invoice ${invoice.invoiceNumber} from ${profile?.businessName || 'us'} for Rs. ${bal.toLocaleString('en-IN')} ${dueText}.${upi} Please ignore if already paid. Thank you!`;
  };

  const remindWhatsApp = () => {
    posthog.capture('reminder_whatsapped', { invoice_number: invoice.invoiceNumber, has_phone: !!toWhatsAppNumber(clientPhone) });
    window.open(whatsAppLink(clientPhone, reminderText()), '_blank');
  };

  const remindEmail = async () => {
    if (!invoice.clientEmail) { alert('No client email on this invoice.'); return; }
    // The reminder carries the invoice PDF.
    if (!(await unlock('email'))) return;
    setSending(true);
    try {
      const doc2 = await buildPDF();
      const base64 = doc2.output('datauristring').split(',')[1];
      const idToken = await auth.currentUser?.getIdToken();
      const bal = balanceDue(invoice.total || 0, invoice.amountPaid || 0);
      const res = await fetch('/api/send-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          to: invoice.clientEmail,
          subject: `Payment reminder: invoice ${invoice.invoiceNumber}`,
          invoiceNumber: invoice.invoiceNumber,
          clientName: invoice.clientName,
          businessName: profile?.businessName || 'Paavti',
          total: bal.toLocaleString('en-IN'),
          date: invoice.date,
          pdfBase64: base64,
          docType: 'reminder',
          doc: docMeta(),
        }),
      });
      if (res.ok) {
        posthog.capture('reminder_emailed', { invoice_number: invoice.invoiceNumber, balance: bal });
        alert('✅ Reminder sent.');
      } else alert('Failed to send reminder.');
    } catch {
      alert('Failed to send reminder.');
    } finally {
      setSending(false);
    }
  };

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f0f4ff' }}>
      <div style={{ width: 40, height: 40, border: '3px solid #2563eb', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }
        .field label { font-size: 13.5px; }
        .field input, .field textarea, .field select { font-size: 15px; }
        th { font-size: 12px; }
        td { font-size: 14px; }

        
        .menu-toggle { display: none; background: none; border: none; color: #ffffff; font-size: 30px; cursor: pointer; padding: 4px 8px; }
        @media (max-width: 768px) {
          .editor-root, .root { flex-direction: column; }
          .editor-root, .root { flex-direction: column; min-height: auto; }
          .sidebar { width: 100% !important; min-height: auto !important; position: relative !important; flex-direction: row !important; flex-wrap: wrap !important; align-items: center; top: auto !important; bottom: auto !important; left: auto !important; height: auto !important; z-index: auto !important; }
          .sidebar-logo { padding: 14px 16px; border-bottom: none; }
          .sidebar-logo h1 { font-size: 18px; }
          .sidebar-logo p { display: none; }
          .sidebar-logo { display: flex !important; align-items: center; width: 100%; gap: 12px; padding: 12px 16px !important; }
          .sidebar-logo p { display: none; }
          .sidebar-logo img { height: 42px !important; }
          .menu-toggle { display: block !important; margin-left: auto; font-size: 32px; color: #ffffff !important; }
          .sidebar-nav { display: none !important; flex-direction: column; padding: 0 12px 12px; gap: 2px; width: 100%; }
          .sidebar-nav.nav-open { display: flex !important; }
          .nav-label { display: none; }
          .nav-item { padding: 12px 14px; font-size: 15px; white-space: nowrap; gap: 10px; }
          .nav-item svg { width: 14px; height: 14px; }
          .sidebar-footer { display: none; }
          .main { margin-left: 0 !important; padding: 16px !important; width: 100% !important; }
          .page-header { margin-bottom: 16px; }
          .page-header h2 { font-size: 22px; }
          .page-header p { font-size: 13px; }
          .editor-grid { grid-template-columns: 1fr; }
          .form-row { grid-template-columns: 1fr; }
          .summary-card { position: static; }
          .summary-grid { grid-template-columns: repeat(2, 1fr); gap: 10px; }
          .stats-grid { grid-template-columns: 1fr; gap: 10px; }
          .content-grid { grid-template-columns: 1fr; }
          .controls { flex-direction: column; align-items: stretch; }
          .controls select, .controls button { width: 100%; }
          .card-body { padding: 16px; }
          .card-header { padding: 12px 16px; }
          table { font-size: 12px; }
          th { font-size: 10px; padding: 8px 10px; }
          td { font-size: 12.5px; padding: 10px; }
          .action-btns { gap: 8px; }
          .modal { width: 95vw; max-height: 90vh; overflow-y: auto; }
        }
      `}</style>
    </div>
  );

  if (!invoice) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <p>Invoice not found. <a href="/dashboard">Go back</a></p>
    </div>
  );

  const taxAmount = (invoice.amount || 0) * (parseFloat(invoice.gstRate) / 100);
  const cancelled = isCancelled(invoice);
  const outstanding = cancelled ? 0 : balanceDue(invoice.total || 0, invoice.amountPaid || 0);
  const hasPayments = (Number(invoice.amountPaid) || 0) > 0;
  const delBlocker = deleteBlocker(invoice, creditNoteCount);
  const derivedStatus = paymentStatus(invoice.total || 0, invoice.amountPaid || 0);
  const lateDays = daysOverdue(invoice);
  const paymentLog: PaymentEntry[] = invoice.payments || [];

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Lora:wght@400;500;600&family=DM+Sans:wght@300;400;500;600&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #f0f4ff; font-family: 'DM Sans', sans-serif; }
        .sidebar { width: 240px; background: #0f1f5c; min-height: 100vh; display: flex; flex-direction: column; position: fixed; left: 0; top: 0; bottom: 0; z-index: 10; }
        .sidebar-logo { padding: 28px 24px 24px; border-bottom: 1px solid rgba(255,255,255,0.08); }
        .sidebar-logo h1 { font-family: 'Lora', serif; font-size: 22px; color: #fff; font-weight: 600; }
        .sidebar-logo p { font-size: 11px; color: rgba(255,255,255,0.4); margin-top: 2px; letter-spacing: 0.5px; text-transform: uppercase; }
        .sidebar-nav { padding: 20px 12px; flex: 1; }
        .nav-label { font-size: 10px; color: rgba(255,255,255,0.3); letter-spacing: 1px; text-transform: uppercase; padding: 0 12px; margin-bottom: 8px; margin-top: 16px; }
        .nav-item { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 8px; color: rgba(255,255,255,0.6); font-size: 13.5px; text-decoration: none; transition: all 0.15s; }
        .nav-item:hover { background: rgba(255,255,255,0.08); color: #fff; }
        .main { margin-left: 240px; padding: 36px 40px; max-width: 900px; }
        .back-btn { display: inline-flex; align-items: center; gap: 6px; color: #6b7280; font-size: 13.5px; text-decoration: none; margin-bottom: 24px; transition: color 0.15s; }
        .back-btn:hover { color: #2563eb; }
        .inv-card { background: #fff; border-radius: 12px; border: 1px solid #e5e9f5; overflow: hidden; }
        .inv-card-header { padding: 24px 32px; border-bottom: 1px solid #f0f4ff; display: flex; justify-content: space-between; align-items: center; }
        .inv-title { font-family: 'Lora', serif; font-size: 22px; font-weight: 600; color: #0f1f5c; }
        .inv-meta { font-size: 13px; color: #9ca3af; margin-top: 4px; }
        .status-badge { padding: 5px 14px; border-radius: 20px; font-size: 12.5px; font-weight: 500; }
        .inv-body { padding: 32px; }
        .inv-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; margin-bottom: 32px; }
        .inv-section-label { font-size: 11px; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.7px; font-weight: 600; margin-bottom: 12px; }
        .inv-field-value { font-size: 14px; color: #111827; font-weight: 500; }
        .inv-field-sub { font-size: 12.5px; color: #9ca3af; margin-top: 3px; }
        .inv-table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
        .inv-table th { font-size: 11px; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.7px; padding: 10px 0; border-bottom: 1px solid #f0f4ff; text-align: left; }
        .inv-table th:last-child { text-align: right; }
        .inv-table td { padding: 12px 0; font-size: 14px; color: #374151; border-bottom: 1px solid #f9fafb; }
        .inv-table td:last-child { text-align: right; font-weight: 500; }
        .inv-total-row { display: flex; justify-content: space-between; padding: 16px 0 0; border-top: 2px solid #0f1f5c; }
        .inv-total-label { font-size: 15px; font-weight: 600; color: #0f1f5c; }
        .inv-total-value { font-family: 'Lora', serif; font-size: 22px; font-weight: 700; color: #2563eb; }
        .action-bar { padding: 20px 32px; background: #f8faff; border-top: 1px solid #f0f4ff; display: flex; gap: 12px; flex-wrap: wrap; }
        .btn { padding: 10px 20px; border-radius: 8px; font-size: 13.5px; font-weight: 500; font-family: 'DM Sans', sans-serif; cursor: pointer; border: none; display: inline-flex; align-items: center; gap: 7px; transition: all 0.15s; text-decoration: none; }
        .btn-primary { background: #2563eb; color: #fff; }
        .btn-primary:hover { background: #1d4ed8; }
        .btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
        .btn-green { background: #16a34a; color: #fff; }
        .btn-green:hover { background: #15803d; }
        .btn-outline { background: #fff; color: #374151; border: 1.5px solid #e5e9f5; }
        .btn-outline:hover { border-color: #2563eb; color: #2563eb; }
        .pay-row { display: flex; justify-content: space-between; align-items: center; padding: 10px 0; border-bottom: 1px solid #f3f4f6; font-size: 14px; }
        .pay-remove { background: none; border: none; color: #9ca3af; font-size: 12px; cursor: pointer; font-family: inherit; }
        .pay-remove:hover { color: #dc2626; }
        .cancel-banner { margin: 0 32px; padding: 14px 18px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; font-size: 13.5px; color: #4b5563; line-height: 1.55; display: flex; gap: 16px; align-items: center; justify-content: space-between; flex-wrap: wrap; }
        .cancel-banner b { color: #111827; }
        .manage-bar { padding: 12px 32px 20px; display: flex; gap: 20px; background: #f8faff; }
        .link-btn { background: none; border: none; padding: 0; font-family: inherit; font-size: 13px; color: #6b7280; cursor: pointer; text-decoration: underline; }
        .link-btn:hover { color: #374151; }
        .link-btn.danger:hover { color: #dc2626; }
        .manage-panel { margin: 0 32px 24px; padding: 18px; border: 1px solid #fecaca; background: #fff7f7; border-radius: 10px; font-size: 13.5px; color: #4b5563; line-height: 1.55; }
        .manage-panel h4 { font-size: 15px; color: #111827; margin-bottom: 6px; }
        .manage-panel .pay-input { width: 100%; margin-top: 12px; padding: 9px 12px; border: 1.5px solid #e5e9f5; border-radius: 8px; font-family: inherit; font-size: 14px; }
        .manage-actions { display: flex; gap: 10px; margin-top: 14px; flex-wrap: wrap; }
        .btn-danger { background: #dc2626; color: #fff; border: none; }
        .btn-danger:hover { background: #b91c1c; }
        .btn-danger:disabled { opacity: 0.6; }
        .pay-form { margin-top: 24px; padding: 18px; background: #f8faff; border: 1px solid #e5e9f5; border-radius: 10px; }
        .pay-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .pay-grid label { display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; color: #374151; font-weight: 500; }
        .pay-grid input, .pay-grid select { padding: 9px 11px; border: 1.5px solid #e5e9f5; border-radius: 8px; font-size: 14px; font-family: inherit; background: #fff; }
        @media (max-width: 768px) { .pay-grid { grid-template-columns: 1fr; } }
      
        .field label { font-size: 13.5px; }
        .field input, .field textarea, .field select { font-size: 15px; }
        th { font-size: 12px; }
        td { font-size: 14px; }

        @media (max-width: 768px) {
          .editor-root, .root { flex-direction: column; }
          .editor-root, .root { flex-direction: column; min-height: auto; }
          .sidebar { width: 100% !important; min-height: auto !important; position: relative !important; flex-direction: row !important; flex-wrap: wrap !important; align-items: center; top: auto !important; bottom: auto !important; left: auto !important; height: auto !important; z-index: auto !important; }
          .sidebar-logo { padding: 14px 16px; border-bottom: none; }
          .sidebar-logo h1 { font-size: 18px; }
          .sidebar-logo p { display: none; }
          .sidebar-logo { display: flex !important; align-items: center; width: 100%; gap: 12px; padding: 12px 16px !important; }
          .sidebar-logo p { display: none; }
          .sidebar-logo img { height: 42px !important; }
          .menu-toggle { display: block !important; margin-left: auto; font-size: 32px; color: #ffffff !important; }
          .sidebar-nav { display: none !important; flex-direction: column; padding: 0 12px 12px; gap: 2px; width: 100%; }
          .sidebar-nav.nav-open { display: flex !important; }
          .nav-label { display: none; }
          .nav-item { padding: 12px 14px; font-size: 15px; white-space: nowrap; gap: 10px; }
          .nav-item svg { width: 14px; height: 14px; }
          .sidebar-footer { display: none; }
          .main { margin-left: 0 !important; padding: 16px !important; width: 100% !important; }
          .page-header { margin-bottom: 16px; }
          .page-header h2 { font-size: 22px; }
          .page-header p { font-size: 13px; }
          .editor-grid { grid-template-columns: 1fr; }
          .form-row { grid-template-columns: 1fr; }
          .summary-card { position: static; }
          .summary-grid { grid-template-columns: repeat(2, 1fr); gap: 10px; }
          .stats-grid { grid-template-columns: 1fr; gap: 10px; }
          .content-grid { grid-template-columns: 1fr; }
          .controls { flex-direction: column; align-items: stretch; }
          .controls select, .controls button { width: 100%; }
          .card-body { padding: 16px; }
          .card-header { padding: 12px 16px; }
          table { font-size: 12px; }
          th { font-size: 10px; padding: 8px 10px; }
          td { font-size: 12.5px; padding: 10px; }
          .action-btns { gap: 8px; }
          .modal { width: 95vw; max-height: 90vh; overflow-y: auto; }
        }
      `}</style>

      <div style={{ display: 'flex', minHeight: '100vh' }}>
        <aside className="sidebar">
          <div className="sidebar-logo">
            <img src="/logo-white.svg" alt="Paavti" style={{ height: '38px' }} />
            <p>Business Manager</p>
            <button className="menu-toggle" onClick={() => setShowMenu(!showMenu)}>&#9776;</button>
          </div>
          <nav className={`sidebar-nav ${showMenu ? "nav-open" : ""}`}>
            <div className="nav-label">Main</div>
            <a href="/dashboard" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>Dashboard</a>
            <a href="/editor" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>New Invoice</a>
            <a href="/quote-editor" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/></svg>New Quote</a>
            <a href="/receipt-editor" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>New Receipt</a>
            <a href="/reports" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="15" y2="17"/></svg>Reports</a>
            <a href="/gstr1" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>GST Filing</a>
            <a href="/ca-pack" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>CA Monthly Pack</a>
            <div className="nav-label">Documents</div>
            <a href="/dashboard" className="nav-item active"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>Invoices</a>
            <a href="/quotes" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>Quotes</a>
            <a href="/expenses" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>Expenses</a>
            <a href="/receivables" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>Who Owes Me</a>
            <a href="/clients" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>Clients</a>
            <div className="nav-label">Settings</div>
            <a href="/profile" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>Business Profile</a>
            <a href="/templates" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>Templates</a>
          </nav>
        </aside>

        <main className="main">
          <a href="/dashboard" className="back-btn">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6"/></svg>
            Back to Dashboard
          </a>

          <div className="inv-card">
            <div className="inv-card-header">
              <div>
                <div className="inv-title">{invoice.invoiceNumber}</div>
                <div className="inv-meta">{formatDate(invoice.date)} · {invoice.clientName || '—'}</div>
                {!cancelled && <div className="inv-meta" style={{ color: outstanding > 0 && lateDays > 0 ? '#dc2626' : '#9ca3af' }}>
                  Due {formatDate(effectiveDueDate(invoice))}
                  {outstanding > 0 && lateDays > 0 && ` · ${lateDays} day${lateDays !== 1 ? 's' : ''} overdue`}
                  {outstanding > 0 && lateDays === 0 && ' · due today'}
                </div>}
              </div>
              {cancelled ? (
                <span className="status-badge" style={{ background: '#f3f4f6', color: '#6b7280' }}>✕ Cancelled</span>
              ) : <span className="status-badge" style={
                derivedStatus === 'paid' ? { background: '#dcfce7', color: '#16a34a' } :
                derivedStatus === 'partial' ? { background: '#fff7ed', color: '#d97706' } :
                { background: '#fee2e2', color: '#dc2626' }
              }>
                {derivedStatus === 'paid' ? '✓ Paid' : derivedStatus === 'partial' ? '◑ Part paid' : '⚠ Unpaid'}
              </span>}
            </div>

            {cancelled && (
              <div className="cancel-banner">
                <div>
                  <b>This invoice is cancelled.</b> Its number stays in your series and it shows as cancelled in GSTR-1 (Documents issued). It is left out of sales, GST, Who Owes Me and the CA pack.
                  {invoice.cancelReason ? <> Reason: {invoice.cancelReason}.</> : null}
                  {invoice.cancelledAt ? <> Cancelled on {formatDate(String(invoice.cancelledAt).slice(0, 10))}.</> : null}
                </div>
                <button className="btn btn-outline" onClick={restoreInvoice} disabled={saving}>Undo cancel</button>
              </div>
            )}

            <div className="inv-body">
              <div className="inv-grid">
                <div>
                  <div className="inv-section-label">From</div>
                  <div className="inv-field-value">{profile?.businessName || '—'}</div>
                  <div className="inv-field-sub">{profile?.gstin ? `GSTIN: ${profile.gstin}` : ''}</div>
                  <div className="inv-field-sub">{profile?.city}, {profile?.state}</div>
                </div>
                <div>
                  <div className="inv-section-label">Bill To</div>
                  <div className="inv-field-value">{invoice.clientName || '—'}</div>
                  <div className="inv-field-sub">{invoice.clientEmail || ''}</div>
                  <div className="inv-field-sub">{invoice.clientAddress || ''}</div>
                  <div className="inv-field-sub">{invoice.clientGSTIN ? `GSTIN: ${invoice.clientGSTIN}` : ''}</div>
                </div>
              </div>

              <table className="inv-table">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(Array.isArray(invoice.items) && invoice.items.length
                    ? invoice.items
                    : [{ description: invoice.description, amount: invoice.amount }]
                  ).map((it: any, i: number) => (
                    <tr key={i}>
                      <td>{it.description || '—'}</td>
                      <td>Rs. {(Number(it.amount) || 0).toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                  {Array.isArray(invoice.items) && invoice.items.length > 1 && (
                    <tr>
                      <td style={{ fontWeight: 600 }}>Subtotal</td>
                      <td style={{ fontWeight: 600 }}>Rs. {(invoice.amount || 0).toLocaleString('en-IN')}</td>
                    </tr>
                  )}
                  {invoice.isIntraState ? (
                    <>
                      <tr>
                        <td style={{ color: '#9ca3af' }}>CGST ({parseFloat(invoice.gstRate) / 2}%)</td>
                        <td style={{ color: '#9ca3af' }}>Rs. {(taxAmount / 2).toFixed(2)}</td>
                      </tr>
                      <tr>
                        <td style={{ color: '#9ca3af' }}>SGST ({parseFloat(invoice.gstRate) / 2}%)</td>
                        <td style={{ color: '#9ca3af' }}>Rs. {(taxAmount / 2).toFixed(2)}</td>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <td style={{ color: '#9ca3af' }}>IGST ({invoice.gstRate}%)</td>
                      <td style={{ color: '#9ca3af' }}>Rs. {taxAmount.toFixed(2)}</td>
                    </tr>
                  )}
                </tbody>
              </table>

              <div className="inv-total-row">
                <div className="inv-total-label">Total</div>
                <div className="inv-total-value">Rs. {(invoice.total || 0).toLocaleString('en-IN')}</div>
              </div>

              {(invoice.amountPaid || 0) > 0 && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #f0f4ff' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, color: '#16a34a', marginBottom: 6 }}>
                    <span>Received</span><span>Rs. {(invoice.amountPaid || 0).toLocaleString('en-IN')}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, fontWeight: 600, color: outstanding > 0 ? '#d97706' : '#16a34a' }}>
                    <span>Balance due</span><span>Rs. {outstanding.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              )}

              {paymentLog.length > 0 && (
                <div style={{ marginTop: 24 }}>
                  <div className="inv-section-label">Payments received</div>
                  {paymentLog.map((p, i) => (
                    <div key={i} className="pay-row">
                      <div>
                        <div style={{ fontWeight: 500, color: '#111827' }}>Rs. {Number(p.amount).toLocaleString('en-IN')}</div>
                        <div className="inv-field-sub">{formatDate(p.date)}{p.mode ? ` · ${p.mode}` : ''}{p.note ? ` · ${p.note}` : ''}</div>
                      </div>
                      <button className="pay-remove" onClick={() => removePayment(i)} disabled={saving} title="Remove this payment">Remove</button>
                    </div>
                  ))}
                </div>
              )}

              {payForm && (
                <div className="pay-form">
                  <div className="inv-section-label">Record a payment</div>
                  <div className="pay-grid">
                    <label>Amount (Rs.)<input type="number" value={payForm.amount} onChange={e => setPayForm({ ...payForm, amount: e.target.value })} /></label>
                    <label>Date<input type="date" value={payForm.date} onChange={e => setPayForm({ ...payForm, date: e.target.value })} /></label>
                    <label>Mode<select value={payForm.mode} onChange={e => setPayForm({ ...payForm, mode: e.target.value })}>
                      {PAYMENT_MODES.map(m => <option key={m} value={m}>{m}</option>)}
                    </select></label>
                    <label>Note (optional)<input value={payForm.note} onChange={e => setPayForm({ ...payForm, note: e.target.value })} placeholder="UTR / cheque no." /></label>
                  </div>
                  <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                    <button className="btn btn-green" onClick={savePayment} disabled={saving}>{saving ? 'Saving…' : 'Save payment'}</button>
                    <button className="btn btn-outline" onClick={() => setPayForm(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </div>

            <div className="action-bar">
              <button onClick={handleDownload} disabled={downloading} className="btn btn-primary">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                {downloading ? 'Generating…' : 'Download PDF'}
              </button>
              {!cancelled && <>
              <button onClick={handleEmail} disabled={sending} className="btn btn-primary">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
                {sending ? 'Sending…' : 'Email to Client'}
              </button>
              <button onClick={handleWhatsApp} className="btn btn-green">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                WhatsApp
              </button>
              </>}
              {outstanding > 0 && (
                <>
                  <button onClick={openPayForm} disabled={saving} className="btn btn-green">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 1v22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                    {saving ? 'Saving…' : 'Record Payment'}
                  </button>
                  <button onClick={remindEmail} disabled={sending} className="btn btn-outline">Send Reminder</button>
                  <button onClick={remindWhatsApp} className="btn btn-outline">Remind on WhatsApp</button>
                </>
              )}
              {!cancelled && <>
                <a href={`/editor?edit=${invoice.id}`} className="btn btn-outline">Edit</a>
                <a href={`/credit-note-editor?invoice=${invoice.id}`} className="btn btn-outline">Credit Note</a>
              </>}
              <a href="/dashboard" className="btn btn-outline">← Back</a>
            </div>

            <div className="manage-bar">
              {!cancelled && (
                <button className="link-btn" onClick={() => setManage(manage === 'cancel' ? null : 'cancel')}>Cancel invoice</button>
              )}
              <button className="link-btn danger" onClick={() => setManage(manage === 'delete' ? null : 'delete')}>Delete invoice</button>
            </div>

            {manage === 'cancel' && (
              <div className="manage-panel">
                <h4>Cancel {invoice.invoiceNumber}?</h4>
                {hasPayments ? (
                  <p>This invoice has payments recorded, so it can&apos;t be cancelled. Remove the payments first, or issue a credit note for the amount you want to reverse.</p>
                ) : creditNoteCount > 0 ? (
                  <p>A credit note is already issued against this invoice, so it can&apos;t be cancelled as well (GST would be reduced twice). Issue a credit note for the rest instead.</p>
                ) : (
                  <>
                    <p>Use this if the invoice was sent to the client or already reported. The number stays used, the invoice is marked cancelled, and it is left out of sales, GST and receivables. You can undo it later.</p>
                    <input className="pay-input" placeholder="Reason (optional), e.g. wrong amount, order cancelled" value={cancelReason} onChange={e => setCancelReason(e.target.value)} maxLength={120} />
                    <div className="manage-actions">
                      <button className="btn btn-danger" onClick={cancelInvoice} disabled={saving}>{saving ? 'Cancelling…' : 'Cancel invoice'}</button>
                      <button className="btn btn-outline" onClick={() => setManage(null)}>Keep it</button>
                    </div>
                  </>
                )}
              </div>
            )}

            {manage === 'delete' && (
              <div className="manage-panel">
                <h4>Delete {invoice.invoiceNumber} for good?</h4>
                {delBlocker ? (
                  <p>{delBlocker}</p>
                ) : (
                  <>
                    <p>Only delete test invoices or ones you never sent. Deleting removes it everywhere and can&apos;t be undone. If the client has seen it or you&apos;ve filed it in GSTR-1, cancel it instead so your invoice numbers have no gaps.</p>
                    <div className="manage-actions">
                      <button className="btn btn-danger" onClick={deleteInvoice} disabled={saving}>{saving ? 'Deleting…' : 'Delete permanently'}</button>
                      {!cancelled && <button className="btn btn-outline" onClick={() => setManage('cancel')}>Cancel it instead</button>}
                      <button className="btn btn-outline" onClick={() => setManage(null)}>Keep it</button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </main>
      </div>
    </>
  );
}

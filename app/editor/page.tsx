'use client';

import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, db } from '../../lib/firebase';
import { collection, addDoc, updateDoc, serverTimestamp, doc, getDoc, setDoc, query, where, getCountFromServer } from 'firebase/firestore';
import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import posthog from 'posthog-js';
import { validateEmail, validateGSTIN, validateHSN, normalizeGSTIN } from '../../lib/validators';
import { nextDueDate, FREQUENCY_LABELS, Frequency } from '../../lib/recurring';
import { PAYMENT_TERMS, addDays, formatDate, round2 } from '../../lib/payments';
import { isProUser, drawBrandFooter } from '../../lib/branding';
import { readReceiptHandoff, clearReceiptHandoff, beforeGst, type ReceiptHandoff } from '../../lib/receipt-handoff';
import { readInvoiceHandoff, clearInvoiceHandoff, type InvoiceHandoff } from '../../lib/invoice-handoff';
import { GST_RATES } from '../../lib/gst';

// Same shape the profile page saves.
const EMPTY_PROFILE = {
  businessName: '', ownerName: '', gstin: '', address: '',
  city: '', state: '', pincode: '', phone: '', email: '',
  upiId: '', bankName: '', accountNumber: '', ifscCode: '', accountHolder: '',
  logoBase64: '',
};

export default function InvoiceEditor() {
  const [user, setUser] = useState<any>(null);
  const [showMenu, setShowMenu] = useState(false);
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const [invoiceSaved, setInvoiceSaved] = useState(false);
  const [pdfBase64, setPdfBase64] = useState('');
  const [sending, setSending] = useState(false);
  const [editId, setEditId] = useState('');
  // Set once a new invoice is saved, so "Download Again" updates it instead of adding a copy.
  const [savedId, setSavedId] = useState('');
  const [isPro, setIsPro] = useState(false);
  const [isFirstInvoice, setIsFirstInvoice] = useState(false);
  // Set when the editor was opened from a receipt the user just made.
  const [receipt, setReceipt] = useState<ReceiptHandoff | null>(null);
  // Set when the editor was opened from the free GST invoice generator.
  const [draft, setDraft] = useState<InvoiceHandoff | null>(null);
  const [needsProfile, setNeedsProfile] = useState(false);

  const [invoiceData, setInvoiceData] = useState({
    invoiceNumber: '',
    date: new Date().toISOString().split('T')[0],
    clientName: '',
    clientEmail: '',
    clientAddress: '',
    clientGSTIN: '',
    isIntraState: 'true',
    gstRate: '18',
    hsn: '',
    unit: 'OTH',
    recurring: 'none',
    paymentTerms: '15',
    clientPhone: '',
  });
  const [items, setItems] = useState<{ description: string; amount: string }[]>([{ description: '', amount: '' }]);

  useEffect(() => {
    onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) { window.location.href = '/login'; return; }
      setUser(currentUser);
      const profileSnap = await getDoc(doc(db, 'profiles', currentUser.uid));
      const savedProfile: any = profileSnap.exists() ? profileSnap.data() : null;
      if (savedProfile) setProfile(savedProfile);
      setIsPro(await isProUser(db, currentUser.uid));

      // Edit mode: load the existing invoice instead of starting a new one.
      const editParam = typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('edit') : null;
      if (editParam) {
        const snap = await getDoc(doc(db, 'invoices', editParam));
        if (snap.exists()) {
          const inv: any = snap.data();
          setEditId(editParam);
          setInvoiceData({
            invoiceNumber: inv.invoiceNumber || '',
            date: inv.date || new Date().toISOString().split('T')[0],
            clientName: inv.clientName || '',
            clientEmail: inv.clientEmail || '',
            clientAddress: inv.clientAddress || '',
            clientGSTIN: inv.clientGSTIN || '',
            isIntraState: inv.isIntraState === false ? 'false' : 'true',
            gstRate: String(inv.gstRate ?? '18'),
            hsn: inv.hsn || '',
            unit: inv.unit || 'OTH',
            recurring: inv.recurring || 'none',
            // Invoices saved before payment terms existed are treated as due on the invoice date.
            paymentTerms: String(inv.paymentTerms ?? 0),
            clientPhone: inv.clientPhone || '',
          });
          setItems(
            Array.isArray(inv.items) && inv.items.length
              ? inv.items.map((it: any) => ({ description: it.description || '', amount: String(it.amount ?? '') }))
              : [{ description: inv.description || '', amount: String(inv.amount ?? '') }]
          );
        }
        return;
      }

      const handoff = new URLSearchParams(window.location.search).get('from_receipt') === '1'
        ? readReceiptHandoff(currentUser.uid) : null;
      if (handoff) {
        // Only a GST-registered seller can charge GST, so without a GSTIN start at 0%.
        const gstRate = handoff.gstin || savedProfile?.gstin ? '18' : '0';
        setInvoiceData(prev => ({ ...prev, clientName: handoff.payer, gstRate }));
        setItems([{ description: handoff.description, amount: beforeGst(handoff.amount, gstRate) }]);
        setReceipt(handoff);
        if (!savedProfile && handoff.businessName) {
          // Put their business name on this invoice; saved as their profile when they generate it.
          setProfile({ ...EMPTY_PROFILE, businessName: handoff.businessName, gstin: handoff.gstin });
          setNeedsProfile(true);
        }
        posthog.capture('invoice_prefilled', {
          source: handoff.source,
          has_payer: !!handoff.payer,
          has_gstin: gstRate !== '0',
        });
      }

      const typed = new URLSearchParams(window.location.search).get('from_invoice') === '1'
        ? readInvoiceHandoff(currentUser.uid) : null;
      if (typed) {
        setInvoiceData(prev => ({
          ...prev,
          date: typed.date || prev.date,
          clientName: typed.client.name,
          clientAddress: typed.client.address,
          clientGSTIN: typed.client.gstin,
          isIntraState: String(typed.isIntraState),
          gstRate: typed.gstRate,
          hsn: typed.hsn,
        }));
        if (typed.items.length) setItems(typed.items);
        setDraft(typed);
        if (!savedProfile && typed.seller.name) {
          setProfile({
            ...EMPTY_PROFILE, businessName: typed.seller.name, gstin: typed.seller.gstin,
            address: typed.seller.address, state: typed.seller.state, upiId: typed.seller.upi,
          });
          setNeedsProfile(true);
        }
        posthog.capture('invoice_prefilled', {
          source: 'gst_invoice_generator',
          has_payer: !!typed.client.name,
          has_gstin: !!typed.seller.gstin,
          line_items: typed.items.length,
          lines_left_out: typed.leftOut,
        });
      }

      const q = query(collection(db, 'invoices'), where('userId', '==', currentUser.uid));
      const countSnap = await getCountFromServer(q);
      const count = countSnap.data().count + 1;
      setIsFirstInvoice(count === 1);
      const invoiceNumber = `INV-${String(count).padStart(3, '0')}`;
      setInvoiceData(prev => ({ ...prev, invoiceNumber }));
    });
  }, []);

  // Pre-fill from quote - fetch from Firestore using from_quote param
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const fromQuote = params.get('from_quote');
    const clientName = params.get('clientName') || '';
    const clientEmail = params.get('clientEmail') || '';
    const clientAddress = params.get('clientAddress') || '';
    const clientPhone = params.get('clientPhone') || '';
    const clientGSTIN = params.get('clientGSTIN') || '';
    const amount = params.get('amount') || '';

    const description = params.get('description') || '';

    if (fromQuote) {
      // Fetch quote from Firestore and pre-fill, carrying its line items across.
      import('firebase/firestore').then(({ doc, getDoc }) => {
        getDoc(doc(db, 'quotes', fromQuote)).then(snap => {
          if (snap.exists()) {
            const q: any = snap.data();
            setInvoiceData(prev => ({
              ...prev,
              clientName: q.clientName || '',
              clientEmail: q.clientEmail || '',
              clientAddress: q.clientAddress || '',
              clientGSTIN: q.clientGSTIN || '',
              clientPhone: q.clientPhone || '',
            }));
            if (Array.isArray(q.items) && q.items.length) {
              setItems(q.items.map((it: any) => ({ description: it.description || '', amount: String(it.amount ?? '') })));
            } else if (q.total) {
              setItems([{ description: q.description || 'Services', amount: String(q.total) }]);
            }
          }
        });
      });
    } else {
      if (clientName || clientEmail || clientAddress || clientPhone || clientGSTIN) {
        setInvoiceData(prev => ({
          ...prev,
          ...(clientName && { clientName }),
          ...(clientEmail && { clientEmail }),
          ...(clientAddress && { clientAddress }),
          ...(clientPhone && { clientPhone }),
          ...(clientGSTIN && { clientGSTIN }),
        }));
      }
      if (description || amount) {
        setItems([{ description, amount }]);
      }
    }
  }, []);

  const [errors, setErrors] = useState<{ clientEmail?: string; clientGSTIN?: string; hsn?: string }>({});

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setInvoiceData({ ...invoiceData, [name]: value });
    // Keep the receipt's total steady when the GST rate changes, unless the amount was edited.
    if (name === 'gstRate' && receipt && items.length === 1 && items[0].amount === beforeGst(receipt.amount, invoiceData.gstRate)) {
      setItems([{ ...items[0], amount: beforeGst(receipt.amount, value) }]);
    }
    if (name === 'clientEmail') setErrors(p => ({ ...p, clientEmail: validateEmail(value) }));
    if (name === 'clientGSTIN') setErrors(p => ({ ...p, clientGSTIN: validateGSTIN(value) }));
    if (name === 'hsn') setErrors(p => ({ ...p, hsn: validateHSN(value) }));
  };

  const updateItem = (i: number, field: 'description' | 'amount', value: string) => {
    setItems(prev => prev.map((it, idx) => idx === i ? { ...it, [field]: value } : it));
  };
  const addItem = () => setItems(prev => [...prev, { description: '', amount: '' }]);
  const removeItem = (i: number) => setItems(prev => prev.length === 1 ? prev : prev.filter((_, idx) => idx !== i));

  const dueDate = addDays(invoiceData.date, parseInt(invoiceData.paymentTerms, 10) || 0) || invoiceData.date;

  const filledItems = items.filter(it => it.description.trim() || it.amount);
  const subtotal = items.reduce((sum, it) => sum + (parseFloat(it.amount) || 0), 0);
  const rate = parseFloat(invoiceData.gstRate) / 100 || 0;
  const taxAmount = round2(subtotal * rate);
  const isIntra = invoiceData.isIntraState === 'true';
  const total = round2(subtotal + taxAmount);

  const buildPDF = async () => {
    const doc2 = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc2.internal.pageSize.getWidth();
    const pageHeight = doc2.internal.pageSize.getHeight();

    // Dark header band
    doc2.setFillColor(15, 31, 92);
    doc2.rect(0, 0, pageWidth, 42, 'F');

    // Logo in header
    if (profile?.logoBase64) {
      try {
        const ext = profile.logoBase64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
        doc2.addImage(profile.logoBase64, ext, 12, 8, 0, 26);
      } catch (e) {}
    }

    // INVOICE label in header top-right
    doc2.setFontSize(22); doc2.setFont('helvetica', 'bold');
    doc2.setTextColor(255, 255, 255);
    doc2.text('INVOICE', pageWidth - 14, 24, { align: 'right' });
    doc2.setFontSize(8); doc2.setFont('helvetica', 'normal');
    doc2.setTextColor(180, 195, 230);
    doc2.text(`${invoiceData.invoiceNumber}  ·  ${invoiceData.date}`, pageWidth - 14, 32, { align: 'right' });

    // Business info below header
    let y = 54;
    doc2.setFontSize(13); doc2.setFont('helvetica', 'bold');
    doc2.setTextColor(15, 31, 92);
    doc2.text(profile?.businessName || 'Your Business', 14, y); y += 6;
    doc2.setFontSize(8); doc2.setFont('helvetica', 'normal');
    doc2.setTextColor(100, 110, 130);
    const sellerAddress = [profile?.address, profile?.city, [profile?.state, profile?.pincode].filter(Boolean).join(' - ')].filter(Boolean).join(', ');
    if (profile?.address) { doc2.text(sellerAddress, 14, y); y += 5; }
    if (profile?.gstin) { doc2.text(`GSTIN: ${profile.gstin}`, 14, y); y += 5; }
    if (profile?.phone) { doc2.text(`Phone: ${profile.phone}`, 14, y); y += 5; }

    // Blue accent line
    y += 3;
    doc2.setDrawColor(37, 99, 235);
    doc2.setLineWidth(0.5);
    doc2.line(14, y, pageWidth - 14, y);
    y += 8;

    // Bill To / Invoice Details two columns
    doc2.setFontSize(7.5); doc2.setFont('helvetica', 'bold');
    doc2.setTextColor(100, 110, 130);
    doc2.text('BILL TO', 14, y);
    doc2.text('INVOICE DETAILS', pageWidth / 2, y);
    y += 5;

    doc2.setFont('helvetica', 'bold'); doc2.setFontSize(9.5);
    doc2.setTextColor(15, 31, 92);
    doc2.text(invoiceData.clientName || 'Client', 14, y);
    doc2.setFont('helvetica', 'normal'); doc2.setFontSize(8.5);
    doc2.setTextColor(60, 70, 90);
    doc2.text(`Invoice #: ${invoiceData.invoiceNumber}`, pageWidth / 2, y); y += 5;
    doc2.setTextColor(100, 110, 130); doc2.setFontSize(8);
    if (invoiceData.clientEmail) { doc2.text(invoiceData.clientEmail, 14, y); }
    doc2.setTextColor(60, 70, 90);
    doc2.text(`Date: ${invoiceData.date}`, pageWidth / 2, y); y += 5;
    doc2.text(`Due: ${dueDate}`, pageWidth / 2, y);
    doc2.setTextColor(100, 110, 130);
    if (invoiceData.clientAddress) { doc2.text(invoiceData.clientAddress, 14, y); y += 5; }
    if (invoiceData.clientGSTIN) { doc2.text(`GSTIN: ${invoiceData.clientGSTIN}`, 14, y); y += 5; }

    // Items table header
    y += 5;
    doc2.setFillColor(240, 244, 255);
    doc2.rect(14, y - 4, pageWidth - 28, 10, 'F');
    doc2.setFontSize(8); doc2.setFont('helvetica', 'bold');
    doc2.setTextColor(15, 31, 92);
    doc2.text('DESCRIPTION', 18, y + 2);
    doc2.text('AMOUNT (Rs.)', pageWidth - 18, y + 2, { align: 'right' });
    y += 12;

    // Item rows
    doc2.setFont('helvetica', 'normal'); doc2.setFontSize(9);
    doc2.setTextColor(30, 40, 60);
    (filledItems.length ? filledItems : [{ description: '', amount: '0' }]).forEach(item => {
      if (y > pageHeight - 60) { doc2.addPage(); y = 20; }
      const lines = doc2.splitTextToSize(item.description || '-', pageWidth - 70);
      doc2.text(lines, 18, y);
      doc2.text((parseFloat(item.amount) || 0).toLocaleString('en-IN'), pageWidth - 18, y, { align: 'right' });
      y += Math.max(8, lines.length * 5 + 3);
    });

    // Subtotal row when there is more than one line
    if (filledItems.length > 1) {
      doc2.setDrawColor(220, 225, 235); doc2.setLineWidth(0.3);
      doc2.line(14, y - 2, pageWidth - 14, y - 2); y += 4;
      doc2.setFont('helvetica', 'bold'); doc2.setFontSize(8.5);
      doc2.setTextColor(15, 31, 92);
      doc2.text('Subtotal', 18, y);
      doc2.text(subtotal.toLocaleString('en-IN'), pageWidth - 18, y, { align: 'right' });
      doc2.setFont('helvetica', 'normal');
      y += 6;
    }

    // Tax rows
    doc2.setDrawColor(220, 225, 235);
    doc2.setLineWidth(0.3);
    doc2.line(14, y, pageWidth - 14, y); y += 6;
    doc2.setFontSize(8.5); doc2.setTextColor(100, 110, 130);
    if (isIntra) {
      doc2.text(`CGST (${parseFloat(invoiceData.gstRate) / 2}%)`, 18, y);
      doc2.text(`Rs. ${(taxAmount / 2).toFixed(2)}`, pageWidth - 18, y, { align: 'right' }); y += 6;
      doc2.text(`SGST (${parseFloat(invoiceData.gstRate) / 2}%)`, 18, y);
      doc2.text(`Rs. ${(taxAmount / 2).toFixed(2)}`, pageWidth - 18, y, { align: 'right' }); y += 6;
    } else {
      doc2.text(`IGST (${invoiceData.gstRate}%)`, 18, y);
      doc2.text(`Rs. ${taxAmount.toFixed(2)}`, pageWidth - 18, y, { align: 'right' }); y += 6;
    }

    // Total band
    y += 2;
    doc2.setFillColor(15, 31, 92);
    doc2.rect(14, y, pageWidth - 28, 12, 'F');
    doc2.setFontSize(11); doc2.setFont('helvetica', 'bold');
    doc2.setTextColor(255, 255, 255);
    doc2.text('TOTAL', 18, y + 8);
    doc2.text(`Rs. ${total.toLocaleString('en-IN')}`, pageWidth - 18, y + 8, { align: 'right' });
    y += 20;

    // Bank details
    if (profile?.bankName) {
      doc2.setFontSize(7.5); doc2.setFont('helvetica', 'bold');
      doc2.setTextColor(100, 110, 130);
      doc2.text('BANK DETAILS', 14, y); y += 5;
      doc2.setFont('helvetica', 'normal'); doc2.setFontSize(8.5);
      doc2.setTextColor(30, 40, 60);
      doc2.text(`${profile.bankName}  ·  A/C: ${profile.accountNumber}  ·  IFSC: ${profile.ifscCode}  ·  ${profile.accountHolder}`, 14, y); y += 10;
    }

    // UPI QR
    if (profile?.upiId) {
      doc2.setFontSize(7.5); doc2.setFont('helvetica', 'bold');
      doc2.setTextColor(100, 110, 130);
      doc2.text('PAY VIA UPI', 14, y); y += 5;
      const upiLink = `upi://pay?pa=${profile.upiId}&pn=${encodeURIComponent(profile.businessName || '')}&am=${total.toFixed(2)}&cu=INR`;
      const qrDataUrl = await QRCode.toDataURL(upiLink, { width: 200, margin: 1 });
      doc2.addImage(qrDataUrl, 'PNG', 14, y, 32, 32);
      doc2.setFontSize(8.5); doc2.setFont('helvetica', 'normal');
      doc2.setTextColor(30, 40, 60);
      doc2.text(profile.upiId, 50, y + 16); y += 38;
    }

    // Footer band
    doc2.setFillColor(240, 244, 255);
    doc2.rect(0, pageHeight - 14, pageWidth, 14, 'F');
    doc2.setFontSize(8); doc2.setFont('helvetica', 'normal');
    doc2.setTextColor(100, 110, 130);
    doc2.text('Thank you for your business!', 14, pageHeight - 6);
    drawBrandFooter(doc2, !isPro);

    return doc2;
  };

  const generateAndSavePDF = async () => {
    const newErrors = {
      clientEmail: validateEmail(invoiceData.clientEmail),
      clientGSTIN: validateGSTIN(invoiceData.clientGSTIN),
      hsn: validateHSN(invoiceData.hsn),
    };
    setErrors(newErrors);
    if (Object.values(newErrors).some(Boolean)) return;
    if (filledItems.length === 0) { alert('Add at least one line item.'); return; }

    setLoading(true);
    try {
      const doc2 = await buildPDF();
      doc2.save(`Paavti-${invoiceData.invoiceNumber}.pdf`);
      const base64 = doc2.output('datauristring').split(',')[1];
      setPdfBase64(base64);

      const payload: any = {
        userId: user.uid,
        invoiceNumber: invoiceData.invoiceNumber,
        date: invoiceData.date,
        clientName: invoiceData.clientName,
        clientEmail: invoiceData.clientEmail,
        clientAddress: invoiceData.clientAddress,
        clientGSTIN: normalizeGSTIN(invoiceData.clientGSTIN),
        items: filledItems.map(it => ({ description: it.description, amount: parseFloat(it.amount) || 0 })),
        // description kept as a joined summary so older screens and lists still read fine
        description: filledItems.map(it => it.description).filter(Boolean).join(', '),
        amount: subtotal,
        gstRate: invoiceData.gstRate,
        isIntraState: isIntra,
        total: total,
        hsn: invoiceData.hsn || '',
        unit: invoiceData.unit || 'OTH',
        recurring: invoiceData.recurring || 'none',
        nextDue: nextDueDate(invoiceData.date, invoiceData.recurring),
        paymentTerms: parseInt(invoiceData.paymentTerms, 10) || 0,
        dueDate,
        clientPhone: invoiceData.clientPhone.trim(),
      };

      const existingId = editId || savedId;
      if (existingId) {
        await updateDoc(doc(db, 'invoices', existingId), payload);
      } else {
        const ref = await addDoc(collection(db, 'invoices'), {
          ...payload,
          amountPaid: 0,
          status: 'unpaid',
          createdAt: serverTimestamp(),
        });
        setSavedId(ref.id);
      }

      if (needsProfile) {
        // Best effort: the invoice is already saved, so a failure here must not look like one.
        try {
          await setDoc(doc(db, 'profiles', user.uid), profile);
          setNeedsProfile(false);
        } catch (err) {
          posthog.captureException(err);
        }
      }
      clearReceiptHandoff();
      if (draft) clearInvoiceHandoff();

      posthog.capture(existingId ? 'invoice_updated' : 'invoice_generated', {
        invoice_number: invoiceData.invoiceNumber,
        total,
        subtotal,
        line_items: filledItems.length,
        gst_rate: invoiceData.gstRate,
        is_intra_state: isIntra,
        recurring: invoiceData.recurring,
        has_client_email: !!invoiceData.clientEmail,
        has_gstin: !!invoiceData.clientGSTIN,
        from_receipt: !!receipt,
        from_generator: !!draft,
        is_first_invoice: isFirstInvoice && !existingId,
      });
      setInvoiceSaved(true);
    } catch (error) {
      console.error(error);
      posthog.captureException(error);
      alert('Failed to generate invoice.');
    } finally {
      setLoading(false);
    }
  };

  const sendEmail = async () => {
    if (!invoiceData.clientEmail) { alert('Please enter client email first.'); return; }
    setSending(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/send-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          to: invoiceData.clientEmail,
          invoiceNumber: invoiceData.invoiceNumber,
          clientName: invoiceData.clientName,
          businessName: profile?.businessName || 'Paavti',
          total: total.toLocaleString('en-IN'),
          date: invoiceData.date,
          pdfBase64,
        }),
      });
      if (res.ok) {
        posthog.capture('invoice_emailed', { invoice_number: invoiceData.invoiceNumber, total });
        alert('✅ Invoice emailed successfully!');
      } else {
        alert('Failed to send email.');
      }
    } catch { alert('Failed to send email.'); }
    finally { setSending(false); }
  };

  const sendWhatsApp = () => {
    const msg = encodeURIComponent(`Hi ${invoiceData.clientName}, please find your invoice ${invoiceData.invoiceNumber} for Rs. ${total.toLocaleString('en-IN')} from ${profile?.businessName || 'Paavti'} dated ${invoiceData.date}. Thank you for your business!`);
    posthog.capture('invoice_whatsapped', { invoice_number: invoiceData.invoiceNumber, total });
    window.open(`https://wa.me/?text=${msg}`, '_blank');
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Lora:wght@400;500;600&family=DM+Sans:wght@300;400;500;600&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #f0f4ff; }
        .editor-root { display: flex; min-height: 100vh; font-family: 'DM Sans', sans-serif; }
        .sidebar { width: 240px; background: #0f1f5c; min-height: 100vh; display: flex; flex-direction: column; position: fixed; left: 0; top: 0; bottom: 0; z-index: 10; }
        .sidebar-logo { padding: 28px 24px 24px; border-bottom: 1px solid rgba(255,255,255,0.08); }
        .sidebar-logo h1 { font-family: 'Lora', serif; font-size: 22px; color: #fff; font-weight: 600; }
        .sidebar-logo p { font-size: 11px; color: rgba(255,255,255,0.4); margin-top: 2px; letter-spacing: 0.5px; text-transform: uppercase; }
        .sidebar-nav { padding: 20px 12px; flex: 1; }
        .nav-label { font-size: 10px; color: rgba(255,255,255,0.3); letter-spacing: 1px; text-transform: uppercase; padding: 0 12px; margin-bottom: 8px; margin-top: 16px; }
        .nav-item { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 8px; color: rgba(255,255,255,0.6); font-size: 13.5px; text-decoration: none; transition: all 0.15s; }
        .nav-item:hover { background: rgba(255,255,255,0.08); color: #fff; }
        .nav-item.active { background: rgba(99,130,255,0.2); color: #fff; font-weight: 500; }
        .sidebar-footer { padding: 16px 12px; border-top: 1px solid rgba(255,255,255,0.08); }
        .user-chip { display: flex; align-items: center; gap: 10px; padding: 8px 12px; }
        .user-avatar { width: 32px; height: 32px; background: linear-gradient(135deg, #6382ff, #3b5bdb); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 13px; font-weight: 600; flex-shrink: 0; }
        .user-email { font-size: 11.5px; color: rgba(255,255,255,0.5); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .main { margin-left: 240px; flex: 1; padding: 36px 40px; }
        .page-header { margin-bottom: 28px; }
        .page-header h2 { font-family: 'Lora', serif; font-size: 26px; color: #0f1f5c; font-weight: 600; }
        .page-header p { color: #6b7280; font-size: 14px; margin-top: 4px; }
        .editor-grid { display: grid; grid-template-columns: 1fr 360px; gap: 24px; align-items: start; }
        .card { background: #fff; border-radius: 12px; border: 1px solid #e5e9f5; overflow: hidden; margin-bottom: 20px; }
        .card-header { padding: 16px 24px; border-bottom: 1px solid #f0f4ff; display: flex; align-items: center; gap: 10px; }
        .card-header h3 { font-size: 14px; font-weight: 600; color: #0f1f5c; }
        .card-icon { width: 28px; height: 28px; border-radius: 7px; display: flex; align-items: center; justify-content: center; }
        .card-body { padding: 20px 24px; }
        .form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        .form-row.single { grid-template-columns: 1fr; }
        .field { margin-bottom: 16px; }
        .field label { display: block; font-size: 12.5px; font-weight: 500; color: #374151; margin-bottom: 6px; }
        .field input, .field textarea, .field select { width: 100%; padding: 10px 14px; border: 1.5px solid #e5e9f5; border-radius: 8px; font-size: 14px; font-family: 'DM Sans', sans-serif; color: #111827; background: #fff; transition: border-color 0.15s; outline: none; }
        .field input:focus, .field textarea:focus, .field select:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,0.08); }
        .field input.invalid { border-color: #dc2626; }
        .field-error { color: #dc2626; font-size: 12px; margin-top: 5px; }
        .item-row { display: grid; grid-template-columns: 1fr 150px 38px; gap: 10px; align-items: center; margin-bottom: 10px; }
        .item-row input { width: 100%; padding: 10px 14px; border: 1.5px solid #e5e9f5; border-radius: 8px; font-size: 14px; font-family: 'DM Sans', sans-serif; color: #111827; outline: none; }
        .item-row input:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,0.08); }
        .item-remove { height: 40px; background: #fef2f2; color: #dc2626; border: none; border-radius: 8px; cursor: pointer; font-size: 18px; line-height: 1; }
        .item-remove:hover { background: #fee2e2; }
        .item-remove:disabled { opacity: 0.4; cursor: not-allowed; }
        .add-item { width: 100%; background: #f0f4ff; color: #2563eb; border: 1.5px dashed #bcd0f5; padding: 10px; border-radius: 8px; cursor: pointer; font-weight: 500; font-size: 13.5px; font-family: 'DM Sans', sans-serif; }
        .add-item:hover { background: #e5edff; }
        @media (max-width: 768px) { .item-row { grid-template-columns: 1fr 100px 34px; gap: 6px; } }
        .field input.readonly { background: #f8faff; color: #6b7280; }
        .field textarea { resize: vertical; min-height: 80px; }
        .summary-card { background: #fff; border-radius: 12px; border: 1px solid #e5e9f5; position: sticky; top: 24px; }
        .summary-header { padding: 16px 24px; border-bottom: 1px solid #f0f4ff; }
        .summary-header h3 { font-family: 'Lora', serif; font-size: 16px; color: #0f1f5c; font-weight: 600; }
        .summary-body { padding: 20px 24px; }
        .summary-business { margin-bottom: 20px; padding-bottom: 20px; border-bottom: 1px solid #f0f4ff; }
        .summary-business-name { font-size: 15px; font-weight: 600; color: #0f1f5c; }
        .summary-business-detail { font-size: 12px; color: #9ca3af; margin-top: 3px; }
        .summary-inv-row { display: flex; justify-content: space-between; font-size: 13px; color: #374151; margin-bottom: 10px; }
        .summary-inv-row.bold { font-weight: 600; color: #0f1f5c; }
        .summary-divider { border: none; border-top: 1px solid #f0f4ff; margin: 12px 0; }
        .summary-total { display: flex; justify-content: space-between; align-items: center; padding: 14px 0 0; }
        .summary-total-label { font-size: 14px; font-weight: 600; color: #0f1f5c; }
        .summary-total-value { font-family: 'Lora', serif; font-size: 22px; font-weight: 600; color: #2563eb; }
        .btn-primary { width: 100%; background: #2563eb; color: #fff; border: none; padding: 13px; border-radius: 9px; font-size: 14px; font-weight: 600; font-family: 'DM Sans', sans-serif; cursor: pointer; transition: background 0.15s; margin-top: 20px; }
        .btn-primary:hover { background: #1d4ed8; }
        .btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
        .success-box { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 9px; padding: 14px; text-align: center; color: #16a34a; font-size: 13.5px; font-weight: 500; margin-top: 20px; }
        .action-btns { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }
        .btn-email { background: #2563eb; color: #fff; border: none; padding: 11px; border-radius: 9px; font-size: 13.5px; font-weight: 500; font-family: 'DM Sans', sans-serif; cursor: pointer; transition: background 0.15s; display: flex; align-items: center; justify-content: center; gap: 8px; }
        .btn-email:hover { background: #1d4ed8; }
        .btn-whatsapp { background: #16a34a; color: #fff; border: none; padding: 11px; border-radius: 9px; font-size: 13.5px; font-weight: 500; font-family: 'DM Sans', sans-serif; cursor: pointer; transition: background 0.15s; display: flex; align-items: center; justify-content: center; gap: 8px; }
        .btn-whatsapp:hover { background: #15803d; }
        .btn-secondary { background: #f8faff; color: #374151; border: 1.5px solid #e5e9f5; padding: 11px; border-radius: 9px; font-size: 13.5px; font-weight: 500; font-family: 'DM Sans', sans-serif; cursor: pointer; transition: all 0.15s; display: flex; align-items: center; justify-content: center; gap: 8px; }
        .btn-secondary:hover { border-color: #2563eb; color: #2563eb; }
        .profile-missing { background: #fffbeb; border: 1px solid #fde68a; border-radius: 9px; padding: 12px 16px; font-size: 13px; color: #92400e; margin-bottom: 20px; }
        .receipt-note { background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 9px; padding: 12px 16px; font-size: 13px; line-height: 1.55; color: #1e3a8a; margin-bottom: 20px; }
        .profile-missing a { color: #2563eb; font-weight: 500; }
      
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

      <div className="editor-root">
        <aside className="sidebar">
          <div className="sidebar-logo">
            <img src="/logo-white.svg" alt="Paavti" style={{ height: '38px' }} />
            <p>Business Manager</p>
            <button className="menu-toggle" onClick={() => setShowMenu(!showMenu)}>&#9776;</button>
          </div>
          <nav className={`sidebar-nav ${showMenu ? "nav-open" : ""}`}>
            <div className="nav-label">Main</div>
            <a href="/dashboard" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>Dashboard</a>
            <a href="/editor" className="nav-item active"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>New Invoice</a>
            <a href="/quote-editor" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/></svg>New Quote</a>
            <a href="/receipt-editor" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>New Receipt</a>
            <a href="/reports" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="15" y2="17"/></svg>Reports</a>
            <a href="/gstr1" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>GST Filing</a>
            <a href="/ca-pack" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>CA Monthly Pack</a>
            <div className="nav-label">Documents</div>
            <a href="/dashboard" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>Invoices</a>
            <a href="/quotes" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>Quotes</a>
            <a href="/expenses" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>Expenses</a>
            <a href="/receivables" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>Who Owes Me</a>
            <a href="/clients" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>Clients</a>
            <div className="nav-label">Settings</div>
            <a href="/profile" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>Business Profile</a>
            <a href="/templates" className="nav-item"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>Templates</a>
          </nav>
          <div className="sidebar-footer">
            <div className="user-chip">
              <div className="user-avatar">{user?.email?.[0]?.toUpperCase()}</div>
              <div className="user-email">{user?.email}</div>
            </div>
          </div>
        </aside>

        <main className="main">
          <div className="page-header">
            <h2>{editId ? `Edit ${invoiceData.invoiceNumber}` : 'New Invoice'}</h2>
            <p>{editId ? 'Update this invoice and download the corrected PDF.' : 'Fill in the details below to generate a GST-compliant invoice.'}</p>
          </div>

          {!profile && (
            <div className="profile-missing">
              ⚠️ Business profile incomplete. <a href="/profile">Set it up here</a> so your invoices include your details.
            </div>
          )}

          {receipt && !invoiceSaved && (
            <div className="receipt-note">
              Filled in from your receipt{receipt.amount > 0 ? ` for Rs. ${receipt.amount.toLocaleString('en-IN')}` : ''}. Add what you sold, check the details, then generate the PDF.
              {invoiceData.gstRate === '0' && !receipt.gstin && !profile?.gstin
                ? ' GST is set to 0% because we have no GSTIN for your business. If you are registered, add it in your profile and pick your rate.'
                : receipt.amount > 0 && invoiceData.gstRate !== '0' ? ` The line amount is before ${invoiceData.gstRate}% GST, worked back from what you received.` : ''}
              {needsProfile && ` ${profile?.businessName} will be saved as your business name.`}
            </div>
          )}

          {draft && !invoiceSaved && (
            <div className="receipt-note">
              This is the invoice you just typed, now numbered {invoiceData.invoiceNumber || 'in your own series'}. Check it, then generate the PDF to save it.
              {draft.leftOut > 0 && ` ${draft.leftOut === 1 ? 'One item has' : `${draft.leftOut} items have`} a different GST rate and ${draft.leftOut === 1 ? 'is' : 'are'} not included, because each invoice here uses one rate. Make a second invoice for ${draft.leftOut === 1 ? 'it' : 'them'}.`}
              {needsProfile && ` ${profile?.businessName} will be saved as your business name.`}
            </div>
          )}

          <div className="editor-grid">
            <div>
              <div className="card">
                <div className="card-header">
                  <div className="card-icon" style={{ background: '#eff6ff' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2563eb" strokeWidth="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                  </div>
                  <h3>Invoice Details</h3>
                </div>
                <div className="card-body">
                  <div className="form-row">
                    <div className="field">
                      <label>Invoice Number</label>
                      <input name="invoiceNumber" value={invoiceData.invoiceNumber} onChange={handleChange} className="readonly" readOnly />
                    </div>
                    <div className="field">
                      <label>Date</label>
                      <input type="date" name="date" value={invoiceData.date} onChange={handleChange} />
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="field">
                      <label>Payment Terms</label>
                      <select name="paymentTerms" value={invoiceData.paymentTerms} onChange={handleChange}>
                        {PAYMENT_TERMS.map(t => (
                          <option key={t.days} value={String(t.days)}>{t.label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>Due Date</label>
                      <input value={formatDate(dueDate)} className="readonly" readOnly />
                    </div>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div className="card-icon" style={{ background: '#f5f3ff' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#7c3aed" strokeWidth="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                  </div>
                  <h3>Client Details</h3>
                </div>
                <div className="card-body">
                  <div className="form-row">
                    <div className="field">
                      <label>Client Name</label>
                      <input name="clientName" value={invoiceData.clientName} onChange={handleChange} placeholder="Acme Corp" />
                    </div>
                    <div className="field">
                      <label>Client Email</label>
                      <input type="email" name="clientEmail" value={invoiceData.clientEmail} onChange={handleChange} placeholder="client@company.com" className={errors.clientEmail ? 'invalid' : ''} />
                      {errors.clientEmail && <div className="field-error">{errors.clientEmail}</div>}
                    </div>
                  </div>
                  <div className="form-row single">
                    <div className="field">
                      <label>Client Address</label>
                      <input name="clientAddress" value={invoiceData.clientAddress} onChange={handleChange} placeholder="Street, City, State, Pincode" />
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="field">
                      <label>Client GSTIN (optional)</label>
                      <input name="clientGSTIN" value={invoiceData.clientGSTIN} onChange={handleChange} placeholder="29AAABC1234D1Z5" className={errors.clientGSTIN ? 'invalid' : ''} />
                      {errors.clientGSTIN && <div className="field-error">{errors.clientGSTIN}</div>}
                    </div>
                    <div className="field">
                      <label>Client WhatsApp (for reminders)</label>
                      <input type="tel" name="clientPhone" value={invoiceData.clientPhone} onChange={handleChange} placeholder="98765 43210" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <div className="card-icon" style={{ background: '#fff7ed' }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ea580c" strokeWidth="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                  </div>
                  <h3>Billing Details</h3>
                </div>
                <div className="card-body">
                  <label style={{ display: 'block', fontSize: 12.5, fontWeight: 500, color: '#374151', marginBottom: 8 }}>Line Items</label>
                  {items.map((item, i) => (
                    <div className="item-row" key={i}>
                      <input value={item.description} onChange={e => updateItem(i, 'description', e.target.value)} placeholder="Description of item or service" />
                      <input type="number" value={item.amount} onChange={e => updateItem(i, 'amount', e.target.value)} placeholder="Amount" />
                      <button type="button" className="item-remove" onClick={() => removeItem(i)} disabled={items.length === 1} title="Remove">×</button>
                    </div>
                  ))}
                  <button type="button" className="add-item" onClick={addItem}>+ Add line item</button>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, fontWeight: 600, color: '#0f1f5c', margin: '14px 2px 18px' }}>
                    <span>Subtotal</span><span>Rs. {subtotal.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="form-row">
                    <div className="field">
                      <label>HSN / SAC Code</label>
                      <input name="hsn" value={invoiceData.hsn} onChange={handleChange} placeholder="e.g. 9983 (services) or 6109 (goods)" className={errors.hsn ? 'invalid' : ''} />
                      {errors.hsn && <div className="field-error">{errors.hsn}</div>}
                    </div>
                    <div className="field">
                      <label>Unit (UQC)</label>
                      <select name="unit" value={invoiceData.unit} onChange={handleChange}>
                        <option value="OTH">OTH — Others / Services</option>
                        <option value="NOS">NOS — Numbers</option>
                        <option value="PCS">PCS — Pieces</option>
                        <option value="KGS">KGS — Kilograms</option>
                        <option value="MTR">MTR — Metres</option>
                        <option value="BOX">BOX — Box</option>
                        <option value="SET">SET — Set</option>
                        <option value="LTR">LTR — Litre</option>
                        <option value="HRS">HRS — Hours</option>
                      </select>
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="field">
                      <label>GST Rate</label>
                      <select name="gstRate" value={invoiceData.gstRate} onChange={handleChange}>
                        {/* Older invoices can be at 12% or 28%, withdrawn in September 2025. */}
                        {(GST_RATES.includes(Number(invoiceData.gstRate)) ? GST_RATES : [...GST_RATES, Number(invoiceData.gstRate)].sort((a, b) => a - b)).map(r => (
                          <option key={r} value={String(r)}>{r}%{r === 0 ? ' — Exempt' : r === 18 ? ' — Standard' : ''}</option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>GST Type</label>
                      <select name="isIntraState" value={invoiceData.isIntraState} onChange={handleChange}>
                        <option value="true">Intra-State — CGST + SGST</option>
                        <option value="false">Inter-State — IGST</option>
                      </select>
                    </div>
                  </div>
                  <div className="form-row single">
                    <div className="field">
                      <label>Repeat this invoice</label>
                      <select name="recurring" value={invoiceData.recurring} onChange={handleChange}>
                        {(Object.keys(FREQUENCY_LABELS) as Frequency[]).map(f => (
                          <option key={f} value={f}>{FREQUENCY_LABELS[f]}</option>
                        ))}
                      </select>
                      {invoiceData.recurring !== 'none' && (
                        <div style={{ fontSize: 12, color: '#6b7280', marginTop: 5 }}>
                          Next one due {nextDueDate(invoiceData.date, invoiceData.recurring)}. Your dashboard will remind you.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <div className="summary-card">
                <div className="summary-header">
                  <h3>Invoice Summary</h3>
                </div>
                <div className="summary-body">
                  {profile && (
                    <div className="summary-business">
                      <div className="summary-business-name">{profile.businessName}</div>
                      <div className="summary-business-detail">{profile.gstin ? `GSTIN: ${profile.gstin}` : 'No GSTIN set'}</div>
                      <div className="summary-business-detail">{[profile.city, profile.state].filter(Boolean).join(', ')}</div>
                    </div>
                  )}

                  <div className="summary-inv-row">
                    <span>Invoice</span>
                    <span style={{ fontWeight: 600 }}>{invoiceData.invoiceNumber}</span>
                  </div>
                  <div className="summary-inv-row">
                    <span>Date</span>
                    <span>{invoiceData.date}</span>
                  </div>
                  <div className="summary-inv-row">
                    <span>Due</span>
                    <span>{formatDate(dueDate)}</span>
                  </div>
                  <div className="summary-inv-row">
                    <span>Client</span>
                    <span>{invoiceData.clientName || '—'}</span>
                  </div>

                  <hr className="summary-divider" />

                  <div className="summary-inv-row">
                    <span>Subtotal</span>
                    <span>Rs. {subtotal.toLocaleString('en-IN')}</span>
                  </div>
                  {isIntra ? (
                    <>
                      <div className="summary-inv-row">
                        <span>CGST ({parseFloat(invoiceData.gstRate) / 2}%)</span>
                        <span>Rs. {(taxAmount / 2).toFixed(2)}</span>
                      </div>
                      <div className="summary-inv-row">
                        <span>SGST ({parseFloat(invoiceData.gstRate) / 2}%)</span>
                        <span>Rs. {(taxAmount / 2).toFixed(2)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="summary-inv-row">
                      <span>IGST ({invoiceData.gstRate}%)</span>
                      <span>Rs. {taxAmount.toFixed(2)}</span>
                    </div>
                  )}

                  <hr className="summary-divider" />

                  <div className="summary-total">
                    <div className="summary-total-label">Total</div>
                    <div className="summary-total-value">Rs. {total.toLocaleString('en-IN')}</div>
                  </div>

                  {!isPro && (
                    <div style={{ marginTop: 16, background: '#f8faff', border: '1px solid #e5e9f5', borderRadius: 9, padding: '11px 14px', fontSize: 12.5, color: '#6b7280', lineHeight: 1.5 }}>
                      Your PDF carries a small &ldquo;Made with Paavti&rdquo; line at the bottom.{' '}
                      <a href="/pricing" style={{ color: '#2563eb', fontWeight: 500, textDecoration: 'none' }}>Upgrade to remove it</a>.
                    </div>
                  )}

                  {!invoiceSaved ? (
                    <button onClick={generateAndSavePDF} disabled={loading} className="btn-primary">
                      {loading ? 'Generating…' : editId ? '↓ Save Changes & Download' : '↓ Generate & Download PDF'}
                    </button>
                  ) : (
                    <>
                      <div className="success-box">{editId ? '✅ Invoice updated successfully!' : '✅ Invoice saved successfully!'}</div>
                      <div className="action-btns">
                        <button onClick={generateAndSavePDF} disabled={loading} className="btn-secondary">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                          Download Again
                        </button>
                        <button onClick={sendEmail} disabled={sending} className="btn-email">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
                          {sending ? 'Sending…' : 'Email to Client'}
                        </button>
                        <button onClick={sendWhatsApp} className="btn-whatsapp">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                          Send via WhatsApp
                        </button>
                        <button onClick={() => window.location.href = '/dashboard'} className="btn-secondary">
                          ← Back to Dashboard
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </>
  );
}

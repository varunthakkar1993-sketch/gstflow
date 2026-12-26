// Draws an invoice PDF. Shared by the invoice editor and the one-tap invoice
// offered after a receipt download, so both produce the same document.

import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import { drawBrandFooter } from './branding';
import { formatDate } from './payments';

export type InvoicePdfInput = {
  invoiceNumber: string;
  date: string;
  dueDate: string;
  clientName: string;
  clientEmail: string;
  clientAddress: string;
  clientGSTIN: string;
  gstRate: string;
};

export type InvoiceTotals = { subtotal: number; taxAmount: number; total: number; isIntra: boolean };

export async function buildInvoicePdf(
  inv: InvoicePdfInput,
  filledItems: { description: string; amount: string }[],
  { subtotal, taxAmount, total, isIntra }: InvoiceTotals,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  profile: any,
  isPro: boolean,
) {
  const dueDate = inv.dueDate;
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
    } catch {}
  }

  // INVOICE label in header top-right
  doc2.setFontSize(22); doc2.setFont('helvetica', 'bold');
  doc2.setTextColor(255, 255, 255);
  doc2.text('INVOICE', pageWidth - 14, 24, { align: 'right' });
  doc2.setFontSize(8); doc2.setFont('helvetica', 'normal');
  doc2.setTextColor(180, 195, 230);
  doc2.text(`${inv.invoiceNumber}  ·  ${formatDate(inv.date)}`, pageWidth - 14, 32, { align: 'right' });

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
  doc2.text(inv.clientName || 'Client', 14, y);
  doc2.setFont('helvetica', 'normal'); doc2.setFontSize(8.5);
  doc2.setTextColor(60, 70, 90);
  doc2.text(`Invoice #: ${inv.invoiceNumber}`, pageWidth / 2, y); y += 5;
  doc2.setTextColor(100, 110, 130); doc2.setFontSize(8);
  if (inv.clientEmail) { doc2.text(inv.clientEmail, 14, y); }
  doc2.setTextColor(60, 70, 90);
  doc2.text(`Date: ${formatDate(inv.date)}`, pageWidth / 2, y); y += 5;
  doc2.text(`Due: ${formatDate(dueDate)}`, pageWidth / 2, y);
  doc2.setTextColor(100, 110, 130);
  if (inv.clientAddress) { doc2.text(inv.clientAddress, 14, y); y += 5; }
  if (inv.clientGSTIN) { doc2.text(`GSTIN: ${inv.clientGSTIN}`, 14, y); y += 5; }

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
    doc2.text(`CGST (${parseFloat(inv.gstRate) / 2}%)`, 18, y);
    doc2.text(`Rs. ${(taxAmount / 2).toFixed(2)}`, pageWidth - 18, y, { align: 'right' }); y += 6;
    doc2.text(`SGST (${parseFloat(inv.gstRate) / 2}%)`, 18, y);
    doc2.text(`Rs. ${(taxAmount / 2).toFixed(2)}`, pageWidth - 18, y, { align: 'right' }); y += 6;
  } else {
    doc2.text(`IGST (${inv.gstRate}%)`, 18, y);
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
}

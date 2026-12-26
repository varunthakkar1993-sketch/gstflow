"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import posthog from "posthog-js";
import { GST_RATES, GST_STATES, amountInWords, stateByCode } from "../../lib/gst";
import { formatDate, round2, todayISO } from "../../lib/payments";
import { GSTIN_RE, normalizeGSTIN, validateGSTIN, validateHSN } from "../../lib/validators";
import { INVOICE_FROM_DRAFT_HREF, saveInvoiceHandoff } from "../../lib/invoice-handoff";
import { openWhatsApp, readPayDraft, savePayDraft, unlockDoc, type DocAction } from "../../lib/doc-pay";
import PreviewMark from "../components/PreviewMark";

/**
 * GST Invoice Generator. Anyone can fill in and preview an invoice; downloading
 * or sharing it goes through the pay step (lib/doc-pay), with no login needed.
 * "Save this invoice" keeps what was typed (lib/invoice-handoff) and
 * opens it in the account's invoice editor after signup, so the first saved
 * invoice is the one they just made. FunnelTracker's generic save prompt is
 * suppressed on this page for that reason.
 */

type Item = { id: number; desc: string; hsn: string; qty: string; rate: string; gst: number };
type Errors = Partial<Record<"name" | "gstin" | "client" | "clientGstin" | "number" | "items" | "hsn" | "tax", string>>;

const PAGE_URL = "https://paavti.com/gst-invoice-generator";
const SOURCE = "gst_invoice_generator";
const SIGNUP_HREF = `/signup?from=gst_invoice&next=${encodeURIComponent(INVOICE_FROM_DRAFT_HREF)}`;

const fmt = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inr = (n: number) => "₹" + fmt(n);
// jsPDF's built-in fonts don't render the ₹ glyph reliably, so PDFs use "Rs.".
const rs = (n: number) => "Rs. " + fmt(n);
const lineAmount = (it: Item) => round2((Number(it.qty) || 0) * (Number(it.rate) || 0));
const stateName = (code: string) => stateByCode(code)?.name || "";

export default function InvoiceGenerator() {
  const [from, setFrom] = useState({ name: "", gstin: "", address: "", state: "27", upi: "" });
  const [to, setTo] = useState({ name: "", gstin: "", address: "", state: "27" });
  const [meta, setMeta] = useState({ number: "INV-001", date: "" });
  const [items, setItems] = useState<Item[]>([{ id: 1, desc: "", hsn: "", qty: "1", rate: "", gst: 18 }]);
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [done, setDone] = useState<null | "download" | "share">(null);
  const idRef = useRef(2);

  // Set today's date on the client to avoid a hydration mismatch.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMeta((m) => (m.date ? m : { ...m, date: todayISO() }));
  }, []);

  // Paying can reload the page on a phone: bring back what was typed.
  useEffect(() => {
    const d = readPayDraft<{ from: typeof from; to: typeof to; meta: typeof meta; items: Item[] }>("invoice");
    if (!d) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setFrom(d.from);
    setTo(d.to);
    setMeta(d.meta);
    setItems(d.items);
    /* eslint-enable react-hooks/set-state-in-effect */
    idRef.current = Math.max(0, ...d.items.map((it) => it.id)) + 1;
  }, []);

  const lines = useMemo(() => items.filter((it) => it.desc.trim() || Number(it.rate)), [items]);
  const intra = from.state === to.state;
  const { subtotal, taxRows, tax, total } = useMemo(() => {
    const byRate = new Map<number, number>();
    for (const it of lines) byRate.set(it.gst, (byRate.get(it.gst) || 0) + lineAmount(it));
    const localTax = stateByCode(from.state)?.ut ? "UTGST" : "SGST";
    const taxRows: { label: string; amount: number }[] = [];
    for (const [rate, value] of [...byRate].sort((a, b) => a[0] - b[0])) {
      if (!rate) continue;
      if (intra) {
        const half = round2((value * rate) / 200);
        taxRows.push({ label: `CGST ${rate / 2}%`, amount: half }, { label: `${localTax} ${rate / 2}%`, amount: half });
      } else {
        taxRows.push({ label: `IGST ${rate}%`, amount: round2((value * rate) / 100) });
      }
    }
    const subtotal = round2(lines.reduce((s, it) => s + lineAmount(it), 0));
    const tax = round2(taxRows.reduce((s, r) => s + r.amount, 0));
    return { subtotal, taxRows, tax, total: round2(subtotal + tax) };
  }, [lines, intra, from.state]);

  // A registered seller charging no GST issues a bill of supply, not a tax invoice.
  const title = tax > 0 ? "TAX INVOICE" : from.gstin.trim() && lines.length ? "BILL OF SUPPLY" : lines.length ? "INVOICE" : "TAX INVOICE";

  // Generate the UPI QR whenever the payee or amount changes.
  useEffect(() => {
    let active = true;
    (async () => {
      if (!from.upi.trim() || total <= 0) {
        setQr("");
        return;
      }
      const upiUrl =
        `upi://pay?pa=${encodeURIComponent(from.upi.trim())}` +
        `&pn=${encodeURIComponent(from.name)}` +
        `&am=${total.toFixed(2)}&cu=INR`;
      try {
        const QRCode = (await import("qrcode")).default;
        const url = await QRCode.toDataURL(upiUrl, { margin: 1, width: 220 });
        if (active) setQr(url);
      } catch {
        if (active) setQr("");
      }
    })();
    return () => {
      active = false;
    };
  }, [from.upi, from.name, total]);

  // The first two digits of a GSTIN are the state, so fill it in for them.
  const withGstin = <T extends { gstin: string; state: string }>(party: T, value: string): T => {
    const gstin = value.toUpperCase();
    const state = GSTIN_RE.test(normalizeGSTIN(gstin)) && stateByCode(gstin.trim().slice(0, 2));
    return { ...party, gstin, ...(state ? { state: state.code } : {}) };
  };

  const updateItem = (id: number, patch: Partial<Item>) =>
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  const addItem = () =>
    setItems((prev) => [
      ...prev,
      { id: idRef.current++, desc: "", hsn: "", qty: "1", rate: "", gst: prev[prev.length - 1]?.gst ?? 18 },
    ]);
  const removeItem = (id: number) =>
    setItems((prev) => (prev.length === 1 ? prev : prev.filter((it) => it.id !== id)));

  function check(): boolean {
    const e: Errors = {};
    if (!from.name.trim()) e.name = "Add your business name.";
    if (validateGSTIN(from.gstin)) e.gstin = validateGSTIN(from.gstin);
    if (!to.name.trim()) e.client = "Add your client's name.";
    if (validateGSTIN(to.gstin)) e.clientGstin = validateGSTIN(to.gstin);
    if (!/^[A-Za-z0-9/-]{1,16}$/.test(meta.number.trim()))
      e.number = "Up to 16 characters: letters, numbers, - and / only.";
    if (!lines.length || lines.some((it) => !it.desc.trim() || lineAmount(it) <= 0))
      e.items = "Give every item a description, quantity and rate.";
    if (lines.some((it) => validateHSN(it.hsn))) e.hsn = validateHSN(lines.find((it) => validateHSN(it.hsn))!.hsn);
    if (tax > 0 && !from.gstin.trim())
      e.tax = "Only GST-registered businesses can charge GST. Add your GSTIN, or set GST to 0%.";
    setErrors(e);
    const failed = Object.keys(e);
    if (failed.length) posthog.capture("invoice_validation_failed", { source: SOURCE, fields: failed });
    return !failed.length;
  }

  async function buildPdf() {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const W = 595;
    const M = 42;
    const R = W - M - 8;
    const BOTTOM = 780;
    const navy: [number, number, number] = [15, 31, 92];
    const grey: [number, number, number] = [110, 114, 128];
    let y = 0;
    const room = (need: number) => {
      if (y + need > BOTTOM) {
        doc.addPage();
        y = 50;
      }
    };
    const text = (s: string | string[], x: number, yy: number, size: number, color = navy, bold = false, right = false) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(size);
      doc.setTextColor(...color);
      doc.text(s, x, yy, right ? { align: "right" } : undefined);
    };
    const wrap = (s: string, width: number, size: number): string[] => {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(size);
      return doc.splitTextToSize(s, width);
    };

    // Seller and invoice details
    doc.setFont("helvetica", "bold");
    doc.setFontSize(17);
    const nameLines: string[] = doc.splitTextToSize(from.name.trim(), 340);
    const sellerLines = [
      ...(from.address.trim() ? wrap(from.address.trim(), 340, 9) : []),
      `State: ${stateName(from.state)} (${from.state})`,
      ...(from.gstin.trim() ? [`GSTIN: ${normalizeGSTIN(from.gstin)}`] : []),
    ];
    const band = Math.max(92, 30 + nameLines.length * 19 + sellerLines.length * 12 + 8);
    doc.setFillColor(...navy);
    doc.rect(0, 0, W, band, "F");
    const white: [number, number, number] = [255, 255, 255];
    text(nameLines, M, 38, 17, white, true);
    text(sellerLines, M, 38 + (nameLines.length - 1) * 19 + 17, 9, white);
    text(title, W - M, 36, 11, white, true, true);
    text(`No: ${meta.number.trim()}`, W - M, 54, 10, white, false, true);
    text(`Date: ${formatDate(meta.date)}`, W - M, 69, 10, white, false, true);

    // Buyer and place of supply
    y = band + 30;
    text("BILL TO", M, y, 8, grey, true);
    text("PLACE OF SUPPLY", W - M, y, 8, grey, true, true);
    text(`${stateName(to.state)} (${to.state})`, W - M, y + 15, 10, navy, false, true);
    text(intra ? "Intra-state supply" : "Inter-state supply", W - M, y + 29, 9, grey, false, true);
    text("Reverse charge: No", W - M, y + 42, 9, grey, false, true);
    const buyerName = wrap(to.name.trim(), 300, 11);
    text(buyerName, M, y + 15, 11, navy, true);
    const buyer = [
      ...(to.address.trim() ? wrap(to.address.trim(), 300, 9) : []),
      `State: ${stateName(to.state)} (${to.state})`,
      ...(to.gstin.trim() ? [`GSTIN: ${normalizeGSTIN(to.gstin)}`] : []),
    ];
    text(buyer, M, y + 15 + buyerName.length * 13, 9, grey);
    y += Math.max(62, 30 + buyerName.length * 13 + buyer.length * 11);

    // Items
    const head = () => {
      doc.setFillColor(241, 245, 255);
      doc.rect(M, y, W - 2 * M, 22, "F");
      text("ITEM", M + 8, y + 14, 8, grey, true);
      for (const [s, x] of [["HSN/SAC", 290], ["QTY", 335], ["RATE", 415], ["GST", 455], ["TAXABLE VALUE", R]] as const)
        text(s, x, y + 14, 8, grey, true, true);
      y += 22;
    };
    head();
    for (const it of lines) {
      const desc = wrap(it.desc.trim(), 185, 9.5);
      const h = desc.length * 12 + 12;
      if (y + h > BOTTOM) {
        doc.addPage();
        y = 50;
        head();
      }
      text(desc, M + 8, y + 16, 9.5);
      text(it.hsn.trim() || "-", 290, y + 16, 9.5, navy, false, true);
      text(String(Number(it.qty)), 335, y + 16, 9.5, navy, false, true);
      text(fmt(Number(it.rate)), 415, y + 16, 9.5, navy, false, true);
      text(`${it.gst}%`, 455, y + 16, 9.5, navy, false, true);
      text(fmt(lineAmount(it)), R, y + 16, 9.5, navy, false, true);
      y += h;
      doc.setDrawColor(230, 234, 242);
      doc.line(M, y, W - M, y);
    }

    // Totals, with the UPI QR beside them
    room(Math.max(190, taxRows.length * 16 + 150));
    const top = y;
    y += 22;
    for (const r of [{ label: "Taxable value", amount: subtotal }, ...taxRows]) {
      text(r.label, 350, y, 10);
      text(rs(r.amount), R, y, 10, navy, false, true);
      y += 16;
    }
    doc.setDrawColor(...navy);
    doc.line(350, y - 6, R, y - 6);
    y += 11;
    text("Total", 350, y, 13, [37, 99, 235], true);
    text(rs(total), R, y, 13, [37, 99, 235], true, true);
    if (qr) {
      doc.addImage(qr, "PNG", M, top + 14, 74, 74);
      text("Scan to pay by UPI", M + 84, top + 46, 10, navy, true);
      text(wrap(from.upi.trim(), 180, 9), M + 84, top + 60, 9, grey);
    }
    y = Math.max(y, top + 88) + 24;
    text(wrap(`Amount in words: ${amountInWords(total)}`, W - 2 * M, 9), M, y, 9, grey);
    y += 34;
    text(wrap(`For ${from.name.trim()}`, 220, 9.5)[0], W - M, y, 9.5, navy, true, true);
    text("Authorised signatory", W - M, y + 44, 9, grey, false, true);

    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      const foot = "Made with Paavti  |  GST invoice generator at paavti.com";
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(150, 154, 165);
      doc.textWithLink(foot, (W - doc.getTextWidth(foot)) / 2, 816, { url: PAGE_URL });
    }
    return doc;
  }

  const fileName = `${meta.number.trim().replace(/\//g, "-") || "invoice"}.pdf`;
  const eventProps = () => ({
    source: SOURCE,
    place_of_supply: intra ? "intra_state" : "inter_state",
    total,
    item_count: lines.length,
    has_gstin: !!from.gstin.trim(),
    has_client_gstin: !!to.gstin.trim(),
  });

  function unlock(action: DocAction) {
    savePayDraft("invoice", { from, to, meta, items });
    return unlockDoc(
      { type: "invoice", number: meta.number, seller: from.name, party: to.name, date: meta.date, total },
      action,
      SOURCE,
    );
  }

  async function downloadPdf() {
    if (!check()) return;
    setBusy(true);
    try {
      if (!(await unlock("download"))) return;
      (await buildPdf()).save(fileName);
      setDone("download");
      posthog.capture("invoice_pdf_downloaded", eventProps());
    } finally {
      setBusy(false);
    }
  }

  async function shareInvoice() {
    if (!check() || !(await unlock("share"))) return;
    const probe = new File([""], fileName, { type: "application/pdf" });
    if (navigator.canShare?.({ files: [probe] })) {
      setBusy(true);
      try {
        const file = new File([(await buildPdf()).output("blob")], fileName, { type: "application/pdf" });
        await navigator.share({ files: [file], title: `Invoice ${meta.number}` });
        setDone("share");
        posthog.capture("invoice_shared", { ...eventProps(), via: "file" });
      } catch {
        // Share sheet dismissed.
      } finally {
        setBusy(false);
      }
      return;
    }
    const message = [
      `*Invoice ${meta.number}* from ${from.name.trim()}`,
      `For: ${to.name.trim()}`,
      ...lines.map((it) => `• ${it.desc.trim()}: ${rs(lineAmount(it))} + ${it.gst}% GST`),
      `*Total: ${rs(total)}*`,
      from.upi.trim() ? `Pay by UPI: ${from.upi.trim()}` : "",
      `\nMade with Paavti: ${PAGE_URL}`,
    ].filter(Boolean);
    openWhatsApp(`https://wa.me/?text=${encodeURIComponent(message.join("\n"))}`);
    setDone("share");
    posthog.capture("invoice_shared", { ...eventProps(), via: "whatsapp_text" });
  }

  // Keep what was typed, then open it in the account's editor (signing up first if needed).
  async function saveToAccount(cta: string) {
    const typed = !!(from.name.trim() || to.name.trim() || lines.length);
    if (typed) {
      // The editor applies one GST rate per invoice, so carry the lines at the
      // rate with the most value and say how many were left out.
      const value = new Map<number, number>();
      for (const it of lines) value.set(it.gst, (value.get(it.gst) || 0) + lineAmount(it));
      const gst = [...value].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 18;
      const kept = lines.filter((it) => it.gst === gst);
      const codes = new Set(kept.map((it) => it.hsn.trim()));
      saveInvoiceHandoff({
        seller: {
          name: from.name.trim(),
          gstin: validateGSTIN(from.gstin) ? "" : normalizeGSTIN(from.gstin),
          address: from.address.trim(),
          state: stateName(from.state),
          upi: from.upi.trim(),
        },
        client: {
          name: to.name.trim(),
          gstin: validateGSTIN(to.gstin) ? "" : normalizeGSTIN(to.gstin),
          address: [to.address.trim(), stateName(to.state)].filter(Boolean).join(", "),
        },
        date: meta.date,
        isIntraState: intra,
        gstRate: String(gst),
        hsn: codes.size === 1 ? [...codes][0] : "",
        items: kept.map((it) => ({
          description: Number(it.qty) === 1 ? it.desc.trim() : `${it.desc.trim()} (${Number(it.qty)} x Rs. ${fmt(Number(it.rate) || 0)})`,
          amount: lineAmount(it) ? String(lineAmount(it)) : "",
        })),
        leftOut: lines.length - kept.length,
      });
    }
    posthog.capture("signup_cta_clicked", { source: SOURCE, cta, has_draft: typed });
    let signedIn = false;
    try {
      const { auth } = await import("../../lib/firebase");
      await auth.authStateReady();
      signedIn = !!auth.currentUser;
    } catch {
      // Treat as signed out.
    }
    window.location.href = signedIn ? INVOICE_FROM_DRAFT_HREF : SIGNUP_HREF;
  }

  const field =
    "w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal normal-case text-[#0f1f5c] focus:border-[#2563eb] focus:outline-none";
  const label = "mb-1 mt-2.5 block text-[13px] font-semibold text-slate-600";
  const h3 = "mb-1 text-sm font-semibold uppercase tracking-wide text-slate-500";
  const err = (msg?: string) => (msg ? <p className="mt-1 text-[12.5px] text-red-600">{msg}</p> : null);
  const stateOptions = GST_STATES.map((s) => (
    <option key={s.code} value={s.code}>{s.name} ({s.code})</option>
  ));

  return (
    <div className="my-8 grid gap-6 lg:grid-cols-2">
      {/* ---------- FORM ---------- */}
      <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className={h3}>1. Your business</h2>
        <div className="grid gap-x-2.5 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="inv-name">Business name</label>
            <input id="inv-name" className={field} value={from.name} placeholder="Sharma Traders"
              onChange={(e) => setFrom({ ...from, name: e.target.value })} />
            {err(errors.name)}
          </div>
          <div>
            <label className={label} htmlFor="inv-gstin">Your GSTIN</label>
            <input id="inv-gstin" className={field} value={from.gstin} placeholder="27ABCDE1234F1Z5" maxLength={15}
              onChange={(e) => setFrom(withGstin(from, e.target.value))} />
            {err(errors.gstin)}
          </div>
          <div>
            <label className={label} htmlFor="inv-state">Your state</label>
            <select id="inv-state" className={field} value={from.state}
              onChange={(e) => setFrom({ ...from, state: e.target.value })}>{stateOptions}</select>
          </div>
          <div>
            <label className={label} htmlFor="inv-upi">UPI ID (optional, adds a QR)</label>
            <input id="inv-upi" className={field} value={from.upi} placeholder="name@bank"
              onChange={(e) => setFrom({ ...from, upi: e.target.value })} />
          </div>
        </div>
        <label className={label} htmlFor="inv-address">Your address</label>
        <input id="inv-address" className={field} value={from.address} placeholder="14, MG Road, Pune 411001"
          onChange={(e) => setFrom({ ...from, address: e.target.value })} />

        <h2 className={`mt-6 ${h3}`}>2. Client and invoice</h2>
        <div className="grid gap-x-2.5 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="inv-client">Client name</label>
            <input id="inv-client" className={field} value={to.name} placeholder="Verma Enterprises"
              onChange={(e) => setTo({ ...to, name: e.target.value })} />
            {err(errors.client)}
          </div>
          <div>
            <label className={label} htmlFor="inv-client-gstin">Client GSTIN (if registered)</label>
            <input id="inv-client-gstin" className={field} value={to.gstin} placeholder="29FGHIJ5678K1Z3" maxLength={15}
              onChange={(e) => setTo(withGstin(to, e.target.value))} />
            {err(errors.clientGstin)}
          </div>
        </div>
        <label className={label} htmlFor="inv-client-address">Client address</label>
        <input id="inv-client-address" className={field} value={to.address} placeholder="22, FC Road, Pune 411004"
          onChange={(e) => setTo({ ...to, address: e.target.value })} />
        <label className={label} htmlFor="inv-client-state">Client state (place of supply)</label>
        <select id="inv-client-state" className={field} value={to.state}
          onChange={(e) => setTo({ ...to, state: e.target.value })}>{stateOptions}</select>
        <div className="grid gap-x-2.5 sm:grid-cols-2">
          <div>
            <label className={label} htmlFor="inv-number">Invoice number</label>
            <input id="inv-number" className={field} value={meta.number} maxLength={16}
              onChange={(e) => setMeta({ ...meta, number: e.target.value })} />
            {err(errors.number)}
          </div>
          <div>
            <label className={label} htmlFor="inv-date">Invoice date</label>
            <input id="inv-date" type="date" className={field} value={meta.date}
              onChange={(e) => setMeta({ ...meta, date: e.target.value })} />
          </div>
        </div>

        <h2 className={`mb-2 mt-6 ${h3}`}>3. Items</h2>
        <div className="space-y-3">
          {items.map((it, i) => (
            <div key={it.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex gap-2">
                <input aria-label={`Item ${i + 1} description`} className={field} value={it.desc} placeholder="Item or service"
                  onChange={(e) => updateItem(it.id, { desc: e.target.value })} />
                <button type="button" aria-label={`Remove item ${i + 1}`} onClick={() => removeItem(it.id)} disabled={items.length === 1}
                  className="h-9 w-9 shrink-0 rounded-md bg-red-100 text-red-700 hover:bg-red-200 disabled:opacity-40">×</button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <label className="text-[11px] font-semibold uppercase text-slate-500">HSN/SAC
                  <input className={field} inputMode="numeric" value={it.hsn} placeholder="9403"
                    onChange={(e) => updateItem(it.id, { hsn: e.target.value })} />
                </label>
                <label className="text-[11px] font-semibold uppercase text-slate-500">Qty
                  <input className={field} type="number" min="0" step="any" value={it.qty}
                    onChange={(e) => updateItem(it.id, { qty: e.target.value })} />
                </label>
                <label className="text-[11px] font-semibold uppercase text-slate-500">Rate ₹
                  <input className={field} type="number" min="0" step="any" value={it.rate} placeholder="0"
                    onChange={(e) => updateItem(it.id, { rate: e.target.value })} />
                </label>
                <label className="text-[11px] font-semibold uppercase text-slate-500">GST
                  <select className={field} value={it.gst} onChange={(e) => updateItem(it.id, { gst: Number(e.target.value) })}>
                    {GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}
                  </select>
                </label>
              </div>
            </div>
          ))}
        </div>
        {err(errors.items)}
        {err(errors.hsn)}
        <button type="button" onClick={addItem}
          className="mt-2.5 w-full rounded-lg border border-dashed border-[#2563eb] bg-[#eff4ff] py-2 text-sm font-semibold text-[#1d4ed8] hover:bg-[#dbe6ff]">
          + Add line item
        </button>
        <p className="mt-3 text-[12.5px] text-slate-500">
          Not sure of the code or rate? Use the{" "}
          <a className="text-[#2563eb] underline" href="/gst-rate-finder" target="_blank" rel="noopener">GST rate finder</a>.
        </p>
      </div>

      {/* ---------- LIVE PREVIEW ---------- */}
      <div className="min-w-0">
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 text-[13px]">
          <PreviewMark />
          <div className="flex items-start justify-between gap-4 bg-[#0f1f5c] px-5 py-4 text-white">
            <div className="min-w-0 break-words">
              <div className="text-xl font-bold">{from.name || "Your business name"}</div>
              {from.address ? <div className="text-xs opacity-80">{from.address}</div> : null}
              <div className="text-xs opacity-80">{stateName(from.state)}</div>
              <div className="text-xs opacity-80">GSTIN: {from.gstin || "-"}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-xs font-semibold">{title}</div>
              <div className="font-bold">{meta.number}</div>
              <div className="text-xs opacity-80">{meta.date ? formatDate(meta.date) : ""}</div>
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="mb-3 flex justify-between gap-4 text-[12.5px] text-slate-700">
              <div className="min-w-0 break-words">
                <div className="text-[11px] uppercase text-slate-500">Bill to</div>
                <div className="font-semibold">{to.name || "Your client"}</div>
                {to.address ? <div>{to.address}</div> : null}
                {to.gstin ? <div>GSTIN: {to.gstin}</div> : null}
              </div>
              <div className="text-right">
                <div className="text-[11px] uppercase text-slate-500">Place of supply</div>
                {stateName(to.state)}<br />{intra ? "Intra-state" : "Inter-state"}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-slate-50 text-[11px] uppercase text-slate-500">
                    <th className="border-b border-slate-200 px-2 py-1.5 text-left">Item</th>
                    {["HSN", "Qty", "Rate", "GST", "Value"].map((h) => (
                      <th key={h} className="border-b border-slate-200 px-2 py-1.5 text-right">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(lines.length ? lines : items).map((it) => (
                    <tr key={it.id}>
                      <td className="border-b border-slate-100 px-2 py-1.5">{it.desc || "Item or service"}</td>
                      {[it.hsn || "-", it.qty || "0", inr(Number(it.rate) || 0), `${it.gst}%`, inr(lineAmount(it))].map((v, i) => (
                        <td key={i} className="whitespace-nowrap border-b border-slate-100 px-2 py-1.5 text-right">{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ml-auto mt-3 w-64 max-w-full text-[13px]">
              <div className="flex justify-between py-1"><span>Taxable value</span><span>{inr(subtotal)}</span></div>
              {taxRows.map((r) => (
                <div key={r.label} className="flex justify-between py-1"><span>{r.label}</span><span>{inr(r.amount)}</span></div>
              ))}
              <div className="mt-1.5 flex justify-between border-t-2 border-[#0f1f5c] pt-2 text-base font-extrabold text-[#2563eb]">
                <span>Total</span><span>{inr(total)}</span>
              </div>
            </div>
            {qr ? (
              <div className="mt-4 flex items-center gap-3 rounded-xl bg-[#eff4ff] p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr} alt="UPI QR code" className="h-16 w-16 rounded" />
                <div className="min-w-0 break-words">
                  <b className="text-[#1d4ed8]">Scan to pay by UPI</b>
                  <div className="text-xs text-slate-500">{inr(total)} to {from.name || from.upi}</div>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button type="button" onClick={downloadPdf} disabled={busy}
            className="rounded-lg bg-[#2563eb] px-5 py-2.5 font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-60">
            {busy ? "Preparing…" : "⬇ Download PDF"}
          </button>
          <button type="button" onClick={shareInvoice} disabled={busy}
            className="rounded-lg border-[1.5px] border-[#15803d] bg-white px-5 py-2.5 font-semibold text-[#15803d] hover:bg-green-50 disabled:opacity-60">
            Share on WhatsApp
          </button>
        </div>
        {Object.keys(errors).length ? (
          <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">
            {Object.values(errors).map((m) => <p key={m}>{m}</p>)}
          </div>
        ) : null}
        <p className="mt-2 text-[12.5px] text-slate-500">
          ₹10 for this invoice, or 20 downloads for ₹100. Pay by UPI, no login needed.
        </p>

        <div className="mt-4 rounded-xl border border-[#bfd3ff] bg-[#eff4ff] p-4" role="status">
          <p className="font-semibold text-[#0f1f5c]">
            {done ? "Invoice ready. Want to know when it's paid?" : "Keep this invoice in your account"}
          </p>
          <p className="mt-1 text-[13px] text-slate-600">
            We&apos;ll carry over what you&apos;ve typed. Paavti numbers your invoices, tracks who has paid and
            prepares your GSTR-1 figures. Saving costs nothing.
          </p>
          <button type="button" onClick={() => saveToAccount(done ? `after_${done}` : "save_invoice")}
            className="mt-3 rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1d4ed8]">
            Save this invoice →
          </button>
        </div>
      </div>
    </div>
  );
}

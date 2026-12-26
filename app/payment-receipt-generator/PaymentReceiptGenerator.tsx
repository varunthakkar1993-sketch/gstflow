"use client";

import { useEffect, useState } from "react";
import posthog from "posthog-js";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth } from "../../lib/firebase";
import { BRAND_LINE } from "../../lib/branding";
import { INVOICE_FROM_RECEIPT_HREF, saveReceiptHandoff, validGstin } from "../../lib/receipt-handoff";
import { formatDate, todayISO } from "../../lib/payments";
import { readPayDraft, savePayDraft, unlockDoc } from "../../lib/doc-pay";
import PreviewMark from "../components/PreviewMark";
import QuickInvoiceOffer from "./QuickInvoiceOffer";

/**
 * Payment Receipt Generator. Anyone can fill in and preview a receipt.
 * Downloading or sharing the PDF then depends on the page:
 * - paid (the general receipt pages): it goes through the pay step, no account needed.
 * - not paid (the GPay, PhonePe and Paytm pages): it needs an account and is not
 *   charged, so that Paavti never takes money for something that could be passed
 *   off as a payment app's proof. The draft is kept in localStorage and the
 *   visitor comes back to ?resume=1 with the receipt restored.
 * Every receipt carries a "for genuine payments only" notice and the
 * Paavti credit line.
 * Uses your existing `jspdf` (dynamically imported).
 */

const DRAFT_KEY = "paavti_receipt_draft";
const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const GENUINE_NOTICE =
  "For genuine payments only. Issued by the recipient to acknowledge money actually received.";

// What the form shows before anyone types. Never carried into an invoice.
const SAMPLE = {
  name: "Sharma Traders",
  gstin: "27ABCDE1234F1Z5",
  payer: "Verma Enterprises",
  amount: 25960,
  notes: "Payment received in full against the above invoice.",
};

type Draft = {
  from: { name: string; gstin: string };
  payer: string;
  meta: { number: string; date: string };
  amount: number;
  mode: string;
  reference: string;
  against: string;
  notes: string;
  savedAt: number;
};

const MODES = ["UPI", "Google Pay (GPay)", "PhonePe", "Paytm", "Cash", "Bank transfer", "Cheque", "Card"];

const rs = (n: number) =>
  "Rs. " + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Indian-system number to words (rupees), whole + paise.
function inWords(num: number): string {
  if (!isFinite(num) || num <= 0) return "Zero rupees only";
  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "");
  };
  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return (h ? ones[h] + " Hundred" + (r ? " " : "") : "") + (r ? twoDigits(r) : "");
  };
  const rupees = Math.floor(num);
  const paise = Math.round((num - rupees) * 100);
  let n = rupees;
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  const hundred = n;
  if (crore) parts.push(threeDigits(crore) + " Crore");
  if (lakh) parts.push(twoDigits(lakh) + " Lakh");
  if (thousand) parts.push(twoDigits(thousand) + " Thousand");
  if (hundred) parts.push(threeDigits(hundred));
  let words = parts.join(" ").trim() || "Zero";
  words += " rupees";
  if (paise) words += " and " + twoDigits(paise) + " paise";
  return words + " only";
}

export default function PaymentReceiptGenerator({
  defaultMode = "UPI",
  source = "payment_receipt_generator",
  paid = true,
}: { defaultMode?: string; source?: string; paid?: boolean } = {}) {
  const [from, setFrom] = useState({ name: SAMPLE.name, gstin: SAMPLE.gstin });
  const [payer, setPayer] = useState(SAMPLE.payer);
  const [meta, setMeta] = useState({ number: "RCP-2026-014", date: "" });
  const [amount, setAmount] = useState(SAMPLE.amount);
  const [mode, setMode] = useState(defaultMode);
  const [reference, setReference] = useState("");
  const [against, setAgainst] = useState("INV-2026-014");
  const [notes, setNotes] = useState(SAMPLE.notes);
  const [busy, setBusy] = useState<"" | "download" | "share">("");
  const [downloaded, setDownloaded] = useState(false);
  // undefined = still checking, null = signed out
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [gate, setGate] = useState<"" | "download" | "share">("");
  const [resumed, setResumed] = useState(false);
  const [canShareFiles, setCanShareFiles] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u)), []);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    if (!meta.date) {
      setMeta((m) => ({ ...m, date: todayISO() }));
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [meta.date]);

  // Coming back from signup/login: restore the receipt the visitor was making.
  useEffect(() => {
    const url = new URL(window.location.href);
    try {
      const probe = new File([""], "x.pdf", { type: "application/pdf" });
      setCanShareFiles(!!navigator.canShare?.({ files: [probe] }));
    } catch {
      setCanShareFiles(false);
    }
    const resume = url.searchParams.get("resume") === "1";
    if (resume) {
      url.searchParams.delete("resume");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    } else if (!paid) return;
    try {
      const d = resume
        ? (JSON.parse(localStorage.getItem(DRAFT_KEY) || "null") as Draft | null)
        : readPayDraft<Draft>(source);
      if (!d || Date.now() - (d.savedAt || 0) > DRAFT_MAX_AGE_MS) return;
      /* eslint-disable react-hooks/set-state-in-effect */
      setFrom(d.from);
      setPayer(d.payer);
      setMeta(d.meta);
      setAmount(d.amount);
      setMode(d.mode);
      setReference(d.reference || "");
      setAgainst(d.against);
      setNotes(d.notes);
      setResumed(resume);
      /* eslint-enable react-hooks/set-state-in-effect */
      if (resume) posthog.capture("receipt_draft_resumed", { source });
    } catch {
      // Storage blocked or bad JSON: start from the defaults.
    }
  }, [source, paid]);

  const words = inWords(amount || 0);

  function saveDraft() {
    const d: Draft = { from, payer, meta, amount, mode, reference, against, notes, savedAt: Date.now() };
    if (paid) {
      savePayDraft(source, d);
      return;
    }
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch {
      // Private mode etc. The visitor will just re-enter the details.
    }
  }

  function authHref(path: "/signup" | "/login") {
    const next = `${window.location.pathname}?resume=1`;
    return `${path}?from=${encodeURIComponent(source)}&next=${encodeURIComponent(next)}`;
  }

  async function buildPdf() {
    const { jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const W = 595;
    const M = 42;
    const navy: [number, number, number] = [15, 31, 92];
    const blue: [number, number, number] = [37, 99, 235];

    doc.setFillColor(...navy);
    doc.rect(0, 0, W, 92, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text(from.name || "Your Business", M, 42);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`GSTIN: ${from.gstin || "-"}`, M, 60);
    doc.setFontSize(9);
    doc.text("PAYMENT RECEIPT", W - M, 34, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(`#${meta.number}`, W - M, 52, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text(formatDate(meta.date), W - M, 68, { align: "right" });

    // Amount box
    let y = 132;
    doc.setFillColor(239, 244, 255);
    doc.rect(M, y, W - 2 * M, 56, "F");
    doc.setTextColor(120, 120, 130);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("AMOUNT RECEIVED", M + 14, y + 22);
    doc.setTextColor(...blue);
    doc.setFontSize(22);
    doc.text(rs(amount || 0), M + 14, y + 44);
    doc.setTextColor(120, 120, 130);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text("MODE", W - M - 14, y + 22, { align: "right" });
    doc.setTextColor(...navy);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(mode, W - M - 14, y + 42, { align: "right" });

    y += 90;
    const bodyLine = (label: string, val: string) => {
      doc.setTextColor(120, 120, 130);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text(label, M, y);
      doc.setTextColor(30, 30, 40);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(11);
      doc.text(doc.splitTextToSize(val || "-", W - 2 * M), M, y + 15);
      y += 40;
    };
    bodyLine("RECEIVED WITH THANKS FROM", payer);
    bodyLine("AMOUNT IN WORDS", words);
    if (reference) bodyLine("PAYMENT REFERENCE (UTR / TRANSACTION ID)", reference);
    if (against) bodyLine("AGAINST INVOICE", against);
    if (notes) bodyLine("TOWARDS", notes);

    // Signature
    y = Math.max(y, 640);
    doc.setDrawColor(200, 204, 214);
    doc.line(W - M - 150, y, W - M, y);
    doc.setTextColor(120, 120, 130);
    doc.setFontSize(9);
    doc.text(`For ${from.name || "Your Business"}`, W - M, y + 16, { align: "right" });
    doc.text("Authorised signatory", W - M, y + 30, { align: "right" });

    // Genuine-use notice and Paavti credit, on every receipt.
    doc.setDrawColor(226, 230, 240);
    doc.line(M, 772, W - M, 772);
    doc.setTextColor(110, 116, 130);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text(GENUINE_NOTICE, W / 2, 788, { align: "center" });
    doc.setTextColor(150, 158, 172);
    doc.setFontSize(8);
    doc.text(BRAND_LINE, W / 2, 808, { align: "center" });
    return doc;
  }

  // Real details only: anything still on its sample value is left out.
  const invoicePayer = payer.trim() === SAMPLE.payer ? "" : payer.trim();
  const invoiceAmount = amount === SAMPLE.amount && !invoicePayer ? 0 : amount;
  const sellerGstin = from.gstin.trim().toUpperCase() === SAMPLE.gstin ? "" : validGstin(from.gstin);

  // After a successful download or share: keep the details for the invoice
  // editor and offer the invoice.
  function finished() {
    const businessName = from.name.trim() === SAMPLE.name ? "" : from.name.trim();
    if (user && (invoicePayer || invoiceAmount > 0 || businessName)) {
      saveReceiptHandoff({
        uid: user.uid,
        payer: invoicePayer,
        amount: invoiceAmount,
        description: notes.trim() === SAMPLE.notes ? "" : notes.trim(),
        businessName,
        gstin: sellerGstin,
        source,
        date: meta.date,
        mode,
        reference: reference.trim(),
        receiptNumber: meta.number.trim(),
      });
    }
    if (!downloaded) {
      posthog.capture("invoice_prompt_shown", { source, has_payer: !!invoicePayer, has_gstin: !!sellerGstin, one_tap: invoiceAmount > 0 });
    }
    setDownloaded(true);
  }

  const fileName = `${meta.number || "payment-receipt"}.pdf`;

  async function doDownload() {
    setBusy("download");
    try {
      const doc = await buildPdf();
      doc.save(fileName);
      finished();
      posthog.capture("receipt_pdf_downloaded", { source, amount, mode, has_reference: !!reference });
    } finally {
      setBusy("");
    }
  }

  async function doShare() {
    setBusy("share");
    try {
      const doc = await buildPdf();
      const file = new File([doc.output("blob")], fileName, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `Payment receipt ${meta.number}` });
          finished();
          posthog.capture("receipt_pdf_shared", { source, amount, mode, has_reference: !!reference });
        } catch {
          // Share sheet dismissed.
        }
      } else {
        doc.save(fileName);
        finished();
        posthog.capture("receipt_pdf_downloaded", { source, amount, mode, has_reference: !!reference, via: "share_fallback" });
      }
    } finally {
      setBusy("");
    }
  }

  async function requestAction(action: "download" | "share") {
    if (paid) {
      saveDraft();
      const ok = await unlockDoc(
        { type: "receipt", number: meta.number, seller: from.name, party: payer, date: meta.date, total: amount || 0 },
        action,
        source,
      );
      if (!ok) return;
    }
    if (paid || user) {
      if (action === "download") doDownload();
      else doShare();
      return;
    }
    saveDraft();
    setGate(action);
    posthog.capture("receipt_download_gated", { source, action, amount, mode });
  }

  const field =
    "w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#2563eb] focus:outline-none";
  const label = "mb-1 mt-2.5 block text-[13px] font-semibold text-slate-600";
  const checking = !paid && user === undefined;

  return (
    <div className="my-8 grid gap-6 lg:grid-cols-2">
      {/* FORM */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className={label}>Your business name</label>
            <input className={field} value={from.name} onChange={(e) => setFrom({ ...from, name: e.target.value })} />
          </div>
          <div>
            <label className={label}>Your GSTIN (optional)</label>
            <input className={field} value={from.gstin} onChange={(e) => setFrom({ ...from, gstin: e.target.value })} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className={label}>Receipt number</label>
            <input className={field} value={meta.number} onChange={(e) => setMeta({ ...meta, number: e.target.value })} />
          </div>
          <div>
            <label className={label}>Date</label>
            <input type="date" className={field} value={meta.date} onChange={(e) => setMeta({ ...meta, date: e.target.value })} />
          </div>
        </div>
        <label className={label}>Received from</label>
        <input className={field} value={payer} onChange={(e) => setPayer(e.target.value)} />
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className={label}>Amount received (₹)</label>
            <input type="number" inputMode="decimal" className={field} value={amount} onChange={(e) => setAmount(Number(e.target.value) || 0)} />
          </div>
          <div>
            <label className={label}>Payment mode</label>
            <select className={field} value={mode} onChange={(e) => setMode(e.target.value)}>
              {MODES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>
        <label className={label}>UPI reference / UTR (recommended)</label>
        <input className={field} value={reference} placeholder="12-digit UTR or transaction ID" onChange={(e) => setReference(e.target.value)} />
        <label className={label}>Against invoice (optional)</label>
        <input className={field} value={against} onChange={(e) => setAgainst(e.target.value)} />
        <label className={label}>Towards / notes</label>
        <textarea className={field + " h-20 resize-none"} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      {/* PREVIEW */}
      <div>
        {resumed && user ? (
          <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[13px] text-emerald-800">
            You&apos;re signed in and your receipt is restored. Download or share it below.
          </div>
        ) : null}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 text-[13px]">
          {paid ? <PreviewMark /> : null}
          <div className="flex items-start justify-between bg-[#0f1f5c] px-5 py-4 text-white">
            <div>
              <h4 className="text-xl font-bold">{from.name || "Your Business"}</h4>
              <div className="text-xs opacity-80">GSTIN: {from.gstin || "-"}</div>
            </div>
            <div className="text-right">
              <div className="text-xs opacity-80">PAYMENT RECEIPT</div>
              <div className="font-bold">#{meta.number}</div>
              <div className="text-xs opacity-80">{meta.date ? formatDate(meta.date) : ""}</div>
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="flex items-center justify-between rounded-xl bg-[#eff4ff] px-4 py-3">
              <div>
                <div className="text-[10.5px] font-semibold uppercase text-slate-400">Amount received</div>
                <div className="text-2xl font-extrabold text-[#2563eb]">{rs(amount || 0)}</div>
              </div>
              <div className="text-right">
                <div className="text-[10.5px] font-semibold uppercase text-slate-400">Mode</div>
                <div className="text-base font-bold text-[#0f1f5c]">{mode}</div>
              </div>
            </div>
            <div className="mt-4 space-y-3 text-[12.5px]">
              <div>
                <div className="text-[10.5px] font-semibold uppercase text-slate-400">Received with thanks from</div>
                <div className="text-slate-700">{payer || "-"}</div>
              </div>
              <div>
                <div className="text-[10.5px] font-semibold uppercase text-slate-400">Amount in words</div>
                <div className="text-slate-700">{words}</div>
              </div>
              {reference ? (
                <div>
                  <div className="text-[10.5px] font-semibold uppercase text-slate-400">Payment reference (UTR / transaction ID)</div>
                  <div className="text-slate-700">{reference}</div>
                </div>
              ) : null}
              {against ? (
                <div>
                  <div className="text-[10.5px] font-semibold uppercase text-slate-400">Against invoice</div>
                  <div className="text-slate-700">{against}</div>
                </div>
              ) : null}
              {notes ? (
                <div>
                  <div className="text-[10.5px] font-semibold uppercase text-slate-400">Towards</div>
                  <div className="text-slate-700">{notes}</div>
                </div>
              ) : null}
            </div>
            <div className="mt-6 flex justify-end">
              <div className="text-right text-[12px] text-slate-500">
                <div className="mb-5">For {from.name || "Your Business"}</div>
                <div className="border-t border-slate-300 pt-1">Authorised signatory</div>
              </div>
            </div>
            <div className="mt-5 border-t border-slate-100 pt-3 text-center text-[10.5px] text-slate-500">
              <div>{GENUINE_NOTICE}</div>
              <div className="mt-1 text-slate-400">{BRAND_LINE}</div>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button onClick={() => requestAction("download")} disabled={checking || !!busy} className="rounded-lg bg-[#2563eb] px-5 py-2.5 font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-60">
            {busy === "download" ? "Preparing…" : "⬇ Download PDF"}
          </button>
          <button onClick={() => requestAction("share")} disabled={checking || !!busy} className="rounded-lg border-[1.5px] border-[#2563eb] bg-white px-5 py-2.5 font-semibold text-[#2563eb] hover:bg-[#eff4ff] disabled:opacity-60">
            {busy === "share" ? "Preparing…" : canShareFiles ? "Share on WhatsApp / more" : "Share PDF"}
          </button>
        </div>
        <p className="mt-2 text-[12.5px] text-slate-500">
          {paid
            ? "₹10 for this receipt, or 20 downloads for ₹100. Pay by UPI, no account needed."
            : user
              ? "No charge for receipts on this page."
              : "Downloading and sharing need an account, which takes 30 seconds. No charge for receipts on this page."}
        </p>

        {gate && !user ? (
          <div className="mt-4 rounded-xl border-[1.5px] border-[#2563eb] bg-[#eff4ff] p-4" role="dialog" aria-label="Create an account to download">
            <p className="text-sm font-bold text-[#0f1f5c]">
              Your receipt is ready. Create an account to {gate === "share" ? "share" : "download"} it.
            </p>
            <p className="mt-1 text-[13px] text-slate-600">
              We&apos;ve kept everything you typed. After signing up you come straight back here with the receipt
              filled in. Your account also numbers receipts in one series and tracks which invoices are paid.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <a href={authHref("/signup")} onClick={() => posthog.capture("signup_cta_clicked", { source, cta: "download_gate" })}
                className="inline-block rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1d4ed8]">
                Create account →
              </a>
              <a href={authHref("/login")} onClick={() => posthog.capture("login_cta_clicked", { source, cta: "download_gate" })}
                className="text-sm font-semibold text-[#2563eb] hover:underline">
                I already have an account
              </a>
              <button onClick={() => setGate("")} className="text-sm text-slate-500 hover:underline">Keep editing</button>
            </div>
          </div>
        ) : null}

        {downloaded && user && invoiceAmount > 0 && meta.date ? (
          <QuickInvoiceOffer
            // A new receipt gets a fresh offer, not the "done" state of the last one.
            key={`${meta.number}|${invoicePayer}|${invoiceAmount}|${meta.date}`}
            user={user}
            payer={invoicePayer}
            amount={invoiceAmount}
            date={meta.date}
            description={notes.trim() === SAMPLE.notes ? "" : notes.trim()}
            mode={mode}
            reference={reference.trim()}
            receiptNumber={meta.number.trim()}
            businessName={from.name.trim() === SAMPLE.name ? "" : from.name.trim()}
            sellerGstin={sellerGstin}
            source={source}
          />
        ) : downloaded && user ? (
          <div className="mt-4 rounded-xl border border-[#bfd3ff] bg-[#eff4ff] p-4">
            <p className="text-sm font-bold text-[#0f1f5c]">
              {sellerGstin ? "Receipt done. Make your next bill a GST invoice" : "Receipt done. Make your next bill a proper invoice"}
            </p>
            <p className="mt-1 text-[13px] text-slate-600">
              {invoicePayer
                ? `We'll fill in ${invoicePayer}${invoiceAmount > 0 ? ` and ${rs(invoiceAmount)}` : ""} from this receipt. Check it, then download the invoice. `
                : "Add your customer and the amount, then download the invoice. "}
              Paavti numbers it and tracks whether it&apos;s paid.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <a href={INVOICE_FROM_RECEIPT_HREF}
                onClick={() => posthog.capture("invoice_prompt_clicked", { source, has_payer: !!invoicePayer, has_gstin: !!sellerGstin })}
                className="inline-block rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1d4ed8]">
                Create the invoice →
              </a>
              <a href="/receipt-editor" onClick={() => posthog.capture("receipt_editor_cta_clicked", { source, cta: "post_download" })}
                className="text-sm font-semibold text-[#2563eb] hover:underline">
                Make another receipt
              </a>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

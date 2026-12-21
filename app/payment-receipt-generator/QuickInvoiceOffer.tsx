"use client";

import { useEffect, useRef, useState } from "react";
import posthog from "posthog-js";
import type { User } from "firebase/auth";
import { GST_RATES } from "../../lib/gst";
import { INVOICE_FROM_RECEIPT_HREF } from "../../lib/receipt-handoff";

/**
 * Shown after a signed-in user downloads or shares a receipt: the invoice for
 * the same payment, already filled in, made in one tap. It is saved to their
 * account as paid and the PDF downloads straight away.
 */

const rs = (n: number) =>
  "Rs. " + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function QuickInvoiceOffer(props: {
  user: User;
  payer: string;
  amount: number;
  date: string;
  description: string;
  mode: string;
  reference: string;
  receiptNumber: string;
  businessName: string;
  sellerGstin: string;
  source: string;
}) {
  const { user, amount, date, source } = props;
  const [payer, setPayer] = useState(props.payer);
  const [description, setDescription] = useState(props.description);
  // The GSTIN in their business profile counts too, so a registered seller who
  // left it off the receipt still gets GST on the invoice (same rule as the editor).
  const [profileGstin, setProfileGstin] = useState("");
  const [gstChecked, setGstChecked] = useState(!!props.sellerGstin);
  const [limitHit, setLimitHit] = useState(false);
  const sellerGstin = props.sellerGstin || profileGstin;
  // Only a GST-registered seller can charge GST.
  const [gstRate, setGstRate] = useState(props.sellerGstin ? "18" : "0");

  // Over the free limit already: say so now rather than after the tap.
  useEffect(() => {
    let live = true;
    import("../../lib/invoice-limit")
      .then((m) => m.getInvoiceQuota(user.uid))
      .then((q) => {
        if (!live || !q.atLimit) return;
        setLimitHit(true);
        posthog.capture("invoice_limit_hit", { source, path: "one_tap_offer" });
      })
      .catch(() => {});
    return () => { live = false; };
  }, [user.uid, source]);

  useEffect(() => {
    if (props.sellerGstin) return;
    let live = true;
    import("../../lib/quick-invoice")
      .then((m) => m.profileGstin(user.uid))
      .then((g) => {
        if (!live || !g) return;
        setProfileGstin(g);
        setGstRate("18");
      })
      .catch(() => {})
      .finally(() => { if (live) setGstChecked(true); });
    return () => { live = false; };
  }, [props.sellerGstin, user.uid]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ id: string; invoiceNumber: string } | null>(null);

  // Bring the offer into view: on phones it lands below the receipt preview.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  const track = { source, has_payer: !!props.payer, has_gstin: !!sellerGstin };

  async function makeInvoice() {
    if (!payer.trim()) {
      setError("Add the customer's name first.");
      return;
    }
    setError("");
    setBusy(true);
    posthog.capture("invoice_prompt_clicked", { ...track, one_tap: true });
    try {
      const { createInvoiceFromReceipt } = await import("../../lib/quick-invoice");
      const res = await createInvoiceFromReceipt(user, {
        payer: payer.trim(),
        amount,
        date,
        description: description.trim(),
        mode: props.mode,
        reference: props.reference,
        receiptNumber: props.receiptNumber,
        businessName: props.businessName,
        gstin: sellerGstin,
        gstRate,
      });
      setDone(res);
      posthog.capture("invoice_generated", {
        invoice_number: res.invoiceNumber,
        total: res.total,
        line_items: 1,
        gst_rate: gstRate,
        is_intra_state: true,
        from_receipt: true,
        one_tap: true,
        is_first_invoice: res.isFirst,
        source,
      });
    } catch (err) {
      const { isInvoiceLimitError } = await import("../../lib/invoice-limit");
      if (isInvoiceLimitError(err)) {
        setLimitHit(true);
        posthog.capture("invoice_limit_hit", { source, path: "one_tap" });
        return;
      }
      posthog.captureException(err);
      setError("Couldn't make the invoice. Try again, or open it in the editor.");
    } finally {
      setBusy(false);
    }
  }

  if (limitHit) {
    return (
      <div className="mt-4 rounded-xl border border-[#fed7aa] bg-[#fff7ed] p-4">
        <p className="text-sm font-bold text-[#7c2d12]">You&apos;ve used your 5 free invoices this month</p>
        <p className="mt-1 text-[13px] text-slate-600">
          Your receipt is downloaded. Upgrade to Pro for unlimited invoices, or make this invoice next month.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <a href="/pricing" onClick={() => posthog.capture("upgrade_cta_clicked", { source, cta: "invoice_limit_one_tap" })}
            className="inline-block rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1d4ed8]">
            Upgrade to Pro →
          </a>
          <a href="/receipt-editor" className="text-sm font-semibold text-[#2563eb] hover:underline">Make another receipt</a>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="mt-4 rounded-xl border border-[#bbf7d0] bg-[#f0fdf4] p-4">
        <p className="text-sm font-bold text-[#14532d]">Invoice {done.invoiceNumber} downloaded</p>
        <p className="mt-1 text-[13px] text-slate-600">
          It&apos;s saved in your account and marked paid, so your books match the receipt.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <a href={`/invoice/${done.id}`}
            onClick={() => posthog.capture("quick_invoice_viewed", { source })}
            className="inline-block rounded-lg bg-[#16a34a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#15803d]">
            View or send the invoice →
          </a>
          <a href={`/editor?edit=${done.id}`} className="text-sm font-semibold text-[#2563eb] hover:underline">Edit it</a>
          <a href="/receipt-editor" onClick={() => posthog.capture("receipt_editor_cta_clicked", { source, cta: "post_invoice" })}
            className="text-sm font-semibold text-[#2563eb] hover:underline">
            Make another receipt
          </a>
        </div>
      </div>
    );
  }

  const field = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#2563eb] focus:outline-none";

  return (
    <div ref={box} className="mt-4 rounded-xl border-[1.5px] border-[#2563eb] bg-[#eff4ff] p-4" aria-label="Invoice for this payment">
      <p className="text-sm font-bold text-[#0f1f5c]">
        Receipt done. Need {sellerGstin ? "a GST invoice" : "an invoice"} for this payment too?
      </p>
      <p className="mt-1 text-[13px] text-slate-600">
        We&apos;ve filled it in from your receipt: {rs(amount)} received on {date}
        {sellerGstin ? ", GST included" : ""}. One tap downloads it and saves it as paid.
      </p>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <label className="block text-[12.5px] font-semibold text-slate-600">
          Bill to
          <input value={payer} onChange={(e) => setPayer(e.target.value)} placeholder="Customer name" className={`${field} mt-1`} />
        </label>
        <label className="block text-[12.5px] font-semibold text-slate-600">
          For
          <input value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder={`Against receipt ${props.receiptNumber}`} className={`${field} mt-1`} />
        </label>
        {sellerGstin ? (
          <label className="block text-[12.5px] font-semibold text-slate-600">
            GST rate
            <select value={gstRate} onChange={(e) => setGstRate(e.target.value)} className={`${field} mt-1`}>
              {GST_RATES.map((r) => <option key={r} value={String(r)}>{r}%</option>)}
            </select>
          </label>
        ) : null}
      </div>

      {error ? <p className="mt-2 text-[13px] font-semibold text-red-600">{error}</p> : null}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button onClick={makeInvoice} disabled={busy || !gstChecked}
          className="rounded-lg bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-60">
          {busy ? "Making invoice…" : "⬇ Download invoice"}
        </button>
        <a href={INVOICE_FROM_RECEIPT_HREF}
          onClick={() => posthog.capture("invoice_prompt_clicked", { ...track, one_tap: false })}
          className="text-sm font-semibold text-[#2563eb] hover:underline">
          Add more details first
        </a>
      </div>
    </div>
  );
}

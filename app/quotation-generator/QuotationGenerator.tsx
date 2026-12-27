"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import posthog from "posthog-js";
import { GST_RATES } from "../../lib/gst";
import { formatDate, todayISO } from "../../lib/payments";
import { openWhatsApp, readPayDraft, savePayDraft, unlockDoc, type DocAction } from "../../lib/doc-pay";
import PreviewMark from "../components/PreviewMark";
import { CELL_LABEL, FIELD, FormErrors, LABEL, MakeAnother, MoreDetails } from "../components/ToolForm";
import { nextDocNumber, rememberDocNumber } from "../../lib/doc-number";

/**
 * Quotation / Estimate Generator. Anyone can fill in and preview a quotation.
 * Downloading or sharing it goes through the pay step (lib/doc-pay), with no
 * login, because "without login" is one of the queries this page ranks for.
 * Every PDF and share carries a "Made with Paavti" line. After a download, an
 * inline card (not a popup) offers an account: save clients, convert to invoice.
 * FunnelTracker's generic save prompt is suppressed on this page for that reason.
 */

type Item = { id: number; desc: string; qty: string; rate: string; gst: number };
const FIRST_NUMBER = "QTN-001";
// GST starts at 0: a shop without a GSTIN must not charge it.
const blankItem = (id: number, gst = 0): Item => ({ id, desc: "", qty: "1", rate: "", gst });
const VALID_DAYS = 15;
const PAGE_URL = "https://paavti.com/quotation-generator";

const inr = (n: number) =>
  "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rs = (n: number) =>
  "Rs. " + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function QuotationGenerator() {
  const [from, setFrom] = useState({ name: "", gstin: "", phone: "" });
  const [to, setTo] = useState({ name: "", address: "" });
  const [meta, setMeta] = useState({ number: FIRST_NUMBER, date: "", valid: "" });
  const [items, setItems] = useState<Item[]>([blankItem(1)]);
  const [notes, setNotes] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [done, setDone] = useState<null | "download" | "share">(null);
  const [more, setMore] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const idRef = useRef(2);

  // client-only dates to avoid hydration mismatch
  useEffect(() => {
    if (!meta.date) {
      const today = new Date();
      const valid = new Date(today.getTime() + VALID_DAYS * 864e5);
      setMeta((m) => ({
        ...m,
        number: nextDocNumber("quotation", m.number),
        date: todayISO(today),
        valid: todayISO(valid),
      }));
    }
  }, [meta.date]);

  // Paying can reload the page on a phone: bring back what was typed.
  useEffect(() => {
    const d = readPayDraft<{ from: typeof from; to: typeof to; meta: typeof meta; items: Item[]; notes: string }>("quotation");
    if (!d) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setFrom(d.from);
    setTo(d.to);
    setMeta(d.meta);
    setItems(d.items);
    setNotes(d.notes);
    /* eslint-enable react-hooks/set-state-in-effect */
    idRef.current = Math.max(0, ...d.items.map((it) => it.id)) + 1;
  }, []);

  const lines = useMemo(
    () => items.map((it) => ({ ...it, qty: Number(it.qty) || 0, rate: Number(it.rate) || 0 })).filter((it) => it.desc.trim() || it.rate),
    [items],
  );
  const { subtotal, tax, total } = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    for (const it of lines) {
      const amt = it.qty * it.rate;
      subtotal += amt;
      tax += (amt * it.gst) / 100;
    }
    return { subtotal, tax, total: subtotal + tax };
  }, [lines]);

  const updateItem = (id: number, key: keyof Item, value: string) =>
    setItems((prev) =>
      prev.map((it) =>
        it.id === id ? { ...it, [key]: key === "gst" ? Number(value) || 0 : value } : it
      )
    );
  const addItem = () =>
    setItems((prev) => [...prev, blankItem(idRef.current++, prev[prev.length - 1]?.gst)]);
  const removeItem = (id: number) =>
    setItems((prev) => (prev.length === 1 ? prev : prev.filter((it) => it.id !== id)));

  function check(): boolean {
    const e: string[] = [];
    if (!from.name.trim()) e.push("Add your business name.");
    if (!to.name.trim()) e.push("Add the customer's name.");
    if (!lines.length || lines.some((it) => !it.desc.trim() || it.qty * it.rate <= 0))
      e.push("Give every item a name, quantity and rate.");
    if (!meta.number.trim()) {
      e.push("Add a quotation number.");
      setMore(true);
    }
    setErrors(e);
    if (e.length) posthog.capture("quotation_validation_failed", { source: "quotation_generator", count: e.length });
    return !e.length;
  }

  function makeAnother() {
    setTo({ name: "", address: "" });
    setItems([blankItem(idRef.current++, items[0]?.gst)]);
    setMeta({ number: nextDocNumber("quotation", FIRST_NUMBER), date: "", valid: "" });
    setDone(null);
    savePayDraft("quotation", null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function unlock(action: DocAction) {
    savePayDraft("quotation", { from, to, meta, items, notes });
    return unlockDoc(
      { type: "quotation", number: meta.number, seller: from.name, party: to.name, date: meta.date, total },
      action,
      "quotation_generator",
    );
  }

  async function downloadPdf() {
    if (!check()) return;
    setDownloading(true);
    try {
      if (!(await unlock("download"))) return;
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
      doc.text(from.name || "Your Business", M, 40);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      const sub = [from.gstin ? `GSTIN: ${from.gstin}` : "", from.phone ? `Ph: ${from.phone}` : ""]
        .filter(Boolean)
        .join("   ");
      if (sub) doc.text(sub, M, 60);
      doc.setFontSize(9);
      doc.text("QUOTATION", W - M, 34, { align: "right" });
      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.text(`#${meta.number}`, W - M, 52, { align: "right" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.text(formatDate(meta.date), W - M, 68, { align: "right" });

      let y = 130;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(120, 120, 130);
      doc.text("QUOTATION FOR", M, y);
      doc.text("VALID UNTIL", W - M, y, { align: "right" });
      doc.setTextColor(...navy);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(11);
      doc.text(to.name || "Client", M, y + 16);
      doc.text(meta.valid ? formatDate(meta.valid) : "-", W - M, y + 16, { align: "right" });
      if (to.address) {
        doc.setFontSize(9);
        doc.setTextColor(90, 90, 100);
        const addr = doc.splitTextToSize(to.address, 300).slice(0, 3);
        doc.text(addr, M, y + 30);
        y += addr.length * 11;
      }

      y += 50;
      doc.setFillColor(248, 250, 252);
      doc.rect(M, y, W - 2 * M, 24, "F");
      doc.setFontSize(9);
      doc.setTextColor(120, 120, 130);
      doc.text("ITEM", M + 8, y + 16);
      doc.text("QTY", 350, y + 16, { align: "right" });
      doc.text("RATE", 420, y + 16, { align: "right" });
      doc.text("GST", 464, y + 16, { align: "right" });
      doc.text("AMOUNT", W - M - 8, y + 16, { align: "right" });
      y += 24;

      doc.setTextColor(...navy);
      doc.setFontSize(10);
      for (const it of lines) {
        const amt = it.qty * it.rate;
        y += 22;
        doc.text(String(it.desc).slice(0, 42), M + 8, y);
        doc.text(String(it.qty), 350, y, { align: "right" });
        doc.text(rs(it.rate), 420, y, { align: "right" });
        doc.text(`${it.gst}%`, 464, y, { align: "right" });
        doc.text(rs(amt), W - M - 8, y, { align: "right" });
        doc.setDrawColor(240, 242, 246);
        doc.line(M, y + 8, W - M, y + 8);
      }

      y += 34;
      const lx = 360;
      const rx = W - M - 8;
      doc.setFontSize(10);
      const line = (label: string, val: string) => {
        doc.setFont("helvetica", "normal");
        doc.text(label, lx, y);
        doc.text(val, rx, y, { align: "right" });
        y += 18;
      };
      line("Subtotal", rs(subtotal));
      line("GST", rs(tax));
      doc.setDrawColor(...navy);
      doc.line(lx, y - 6, rx, y - 6);
      y += 11;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(...blue);
      doc.text("Total", lx, y);
      doc.text(rs(total), rx, y, { align: "right" });

      if (notes) {
        y += 34;
        doc.setTextColor(120, 120, 130);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.text("NOTES & TERMS", M, y);
        doc.setTextColor(60, 60, 70);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        doc.text(doc.splitTextToSize(notes, W - 2 * M), M, y + 15);
      }

      // "Made with Paavti" footer, linked
      doc.setDrawColor(230, 232, 238);
      doc.line(M, 796, W - M, 796);
      doc.setTextColor(150, 154, 165);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      const foot = "Made with Paavti  |  Quotation maker at paavti.com";
      doc.textWithLink(foot, (W - doc.getTextWidth(foot)) / 2, 812, { url: PAGE_URL });

      doc.save(`${meta.number || "quotation"}.pdf`);
      setDone("download");
      rememberDocNumber("quotation", meta.number);
      posthog.capture("quotation_pdf_downloaded", {
        source: "quotation_generator",
        total,
        item_count: lines.length,
      });
    } finally {
      setDownloading(false);
    }
  }

  async function shareWhatsApp() {
    if (!check() || !(await unlock("share"))) return;
    const message = [
      `*Quotation ${meta.number}* from ${from.name || "us"}`,
      `For: ${to.name || "-"}`,
      ...lines.map((it) => `• ${it.desc}: ${it.qty} x ${rs(it.rate)}${it.gst ? ` + ${it.gst}% GST` : ""}`),
      `*Total: ${rs(total)}*`,
      meta.valid ? `Valid until ${formatDate(meta.valid)}` : "",
      notes ? `\n${notes}` : "",
      `\nMade with Paavti: ${PAGE_URL}`,
    ].filter(Boolean);
    openWhatsApp(`https://wa.me/?text=${encodeURIComponent(message.join("\n"))}`);
    setDone((d) => d ?? "share");
    rememberDocNumber("quotation", meta.number);
    posthog.capture("quotation_whatsapp_shared", { source: "quotation_generator", total, item_count: lines.length });
  }

  return (
    <div className="my-8 grid gap-6 lg:grid-cols-2">
      {/* FORM */}
      <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="grid gap-x-2.5 sm:grid-cols-2">
          <div>
            <label className={LABEL} htmlFor="qt-name">Your business name</label>
            <input id="qt-name" className={FIELD} value={from.name} placeholder="Rao Traders" autoComplete="organization"
              onChange={(e) => setFrom({ ...from, name: e.target.value })} />
          </div>
          <div>
            <label className={LABEL} htmlFor="qt-client">Customer name</label>
            <input id="qt-client" className={FIELD} value={to.name} placeholder="Suresh Kumar"
              onChange={(e) => setTo({ ...to, name: e.target.value })} />
          </div>
        </div>

        <h3 className="mb-2 mt-5 text-sm font-semibold text-slate-700">Items</h3>
        <div className="space-y-2.5">
          {items.map((it, i) => (
            <div key={it.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex gap-2">
                <input aria-label={`Item ${i + 1} name`} className={FIELD} value={it.desc} placeholder="Item or work"
                  onChange={(e) => updateItem(it.id, "desc", e.target.value)} />
                {items.length > 1 ? (
                  <button type="button" aria-label={`Remove item ${i + 1}`} onClick={() => removeItem(it.id)}
                    className="h-11 w-11 shrink-0 rounded-md bg-red-100 text-red-700 hover:bg-red-200 sm:h-9 sm:w-9">×</button>
                ) : null}
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <label className={CELL_LABEL}>Qty
                  <input className={FIELD} type="number" inputMode="decimal" min="0" step="any" value={it.qty} onFocus={(e) => e.target.select()}
                    onChange={(e) => updateItem(it.id, "qty", e.target.value)} />
                </label>
                <label className={CELL_LABEL}>Rate ₹
                  <input className={FIELD} type="number" inputMode="decimal" min="0" step="any" value={it.rate} placeholder="500"
                    onChange={(e) => updateItem(it.id, "rate", e.target.value)} />
                </label>
                <label className={CELL_LABEL}>GST
                  <select className={FIELD} value={it.gst} onChange={(e) => updateItem(it.id, "gst", e.target.value)}>
                    {GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}
                  </select>
                </label>
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={addItem} className="mt-2.5 w-full rounded-lg border border-dashed border-[#2563eb] bg-[#eff4ff] py-2.5 text-sm font-semibold text-[#1d4ed8] hover:bg-[#e2e8ff]">
          + Add item
        </button>

        <MoreDetails open={more} onToggle={setMore} what="Phone, GSTIN, address, quotation number, valid until, terms">
          <div className="grid gap-x-2.5 sm:grid-cols-2">
            <div>
              <label className={LABEL} htmlFor="qt-phone">Your phone</label>
              <input id="qt-phone" className={FIELD} inputMode="tel" placeholder="98XXXXXXXX" value={from.phone}
                onChange={(e) => setFrom({ ...from, phone: e.target.value })} />
            </div>
            <div>
              <label className={LABEL} htmlFor="qt-gstin">Your GSTIN</label>
              <input id="qt-gstin" className={FIELD} value={from.gstin} maxLength={15} placeholder="27ABCDE1234F1Z5"
                onChange={(e) => setFrom({ ...from, gstin: e.target.value.toUpperCase() })} />
            </div>
            <div>
              <label className={LABEL} htmlFor="qt-number">Quotation number</label>
              <input id="qt-number" className={FIELD} value={meta.number} onChange={(e) => setMeta({ ...meta, number: e.target.value })} />
            </div>
            <div>
              <label className={LABEL} htmlFor="qt-valid">Valid until</label>
              <input id="qt-valid" type="date" className={FIELD} value={meta.valid} onChange={(e) => setMeta({ ...meta, valid: e.target.value })} />
            </div>
          </div>
          <label className={LABEL} htmlFor="qt-address">Customer address</label>
          <input id="qt-address" className={FIELD} value={to.address} onChange={(e) => setTo({ ...to, address: e.target.value })} />
          <label className={LABEL} htmlFor="qt-notes">Notes and terms</label>
          <textarea id="qt-notes" className={FIELD + " h-20 resize-none"} value={notes} placeholder="50% advance, balance on delivery"
            onChange={(e) => setNotes(e.target.value)} />
        </MoreDetails>
      </div>

      {/* PREVIEW */}
      <div>
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 text-[13px]">
          <PreviewMark />
          <div className="flex items-start justify-between bg-[#0f1f5c] px-5 py-4 text-white">
            <div>
              <h4 className="text-xl font-bold">{from.name || "Your Business"}</h4>
              {from.gstin ? <div className="text-xs opacity-80">GSTIN: {from.gstin}</div> : null}
              {from.phone ? <div className="text-xs opacity-80">Ph: {from.phone}</div> : null}
            </div>
            <div className="text-right">
              <div className="text-xs opacity-80">QUOTATION</div>
              <div className="font-bold">#{meta.number}</div>
              <div className="text-xs opacity-80">{meta.date ? formatDate(meta.date) : ""}</div>
            </div>
          </div>
          <div className="px-5 py-4">
            <div className="mb-3 flex justify-between gap-4">
              <div className="text-[12.5px] text-slate-700">
                <div className="text-[11px] uppercase text-slate-400">Quotation for</div>
                {to.name || "Customer"}
                {to.address ? <div className="text-[11.5px] text-slate-500">{to.address}</div> : null}
              </div>
              <div className="text-right text-[12.5px] text-slate-700">
                <div className="text-[11px] uppercase text-slate-400">Valid until</div>
                {meta.valid ? formatDate(meta.valid) : "-"}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[12.5px]">
                <thead>
                  <tr className="bg-slate-50 text-[11px] uppercase text-slate-400">
                    <th className="border-b border-slate-200 px-2 py-1.5 text-left">Item</th>
                    <th className="border-b border-slate-200 px-2 py-1.5 text-right">Qty</th>
                    <th className="border-b border-slate-200 px-2 py-1.5 text-right">Rate</th>
                    <th className="border-b border-slate-200 px-2 py-1.5 text-right">GST</th>
                    <th className="border-b border-slate-200 px-2 py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(lines.length ? lines : [{ id: 0, desc: "", qty: 1, rate: 0, gst: 0 }]).map((it) => (
                    <tr key={it.id}>
                      <td className="border-b border-slate-100 px-2 py-1.5">{it.desc || "Item or work"}</td>
                      <td className="border-b border-slate-100 px-2 py-1.5 text-right">{it.qty}</td>
                      <td className="border-b border-slate-100 px-2 py-1.5 text-right">{inr(it.rate)}</td>
                      <td className="border-b border-slate-100 px-2 py-1.5 text-right">{it.gst}%</td>
                      <td className="border-b border-slate-100 px-2 py-1.5 text-right">{inr(it.qty * it.rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ml-auto mt-3 w-60 max-w-full text-[13px]">
              <div className="flex justify-between py-1"><span>Subtotal</span><span>{inr(subtotal)}</span></div>
              <div className="flex justify-between py-1"><span>GST</span><span>{inr(tax)}</span></div>
              <div className="mt-1.5 flex justify-between border-t-2 border-[#0f1f5c] pt-2 text-base font-extrabold text-[#2563eb]">
                <span>Total</span><span>{inr(total)}</span>
              </div>
            </div>
            {notes ? (
              <div className="mt-4 rounded-lg bg-slate-50 p-3 text-[12px] text-slate-600">
                <div className="mb-1 text-[10.5px] font-semibold uppercase text-slate-400">Notes &amp; terms</div>
                {notes}
              </div>
            ) : null}
            <div className="mt-4 border-t border-slate-100 pt-2 text-center text-[10.5px] text-slate-400">
              Made with Paavti · Quotation maker at paavti.com
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button onClick={downloadPdf} disabled={downloading} className="rounded-lg bg-[#2563eb] px-5 py-2.5 font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-60">
            {downloading ? "Preparing…" : "⬇ Download PDF"}
          </button>
          <button onClick={shareWhatsApp} className="rounded-lg bg-[#25D366] px-5 py-2.5 font-semibold text-white hover:bg-[#1ebe5a]">
            Share on WhatsApp
          </button>
        </div>
        <FormErrors errors={errors} />
        <p className="mt-2 text-[13px] text-slate-500">
          ₹10 for this quotation, or 20 downloads for ₹100. Pay by UPI, no login needed.
        </p>
        {done ? <MakeAnother onClick={makeAnother} /> : null}

        {done ? (
          <div className="mt-4 rounded-xl border border-[#bfd3ff] bg-[#eff4ff] p-4" role="status">
            <div className="font-semibold text-[#0f1f5c]">
              {done === "download" ? "Quotation downloaded." : "Quotation shared."} When the client says yes, skip the retyping.
            </div>
            <p className="mt-1 text-[13px] text-slate-600">
              A Paavti account saves this client and turns the quotation into a GST invoice in one click,
              with a UPI QR so you get paid faster.
            </p>
            <a
              href="/signup?from=quotation"
              onClick={() => posthog.capture("signup_cta_clicked", { source: "quotation_generator", cta: `after_${done}` })}
              className="mt-3 inline-block rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1d4ed8]"
            >
              Create an account
            </a>
          </div>
        ) : (
          <a
            href="/signup?from=quotation"
            onClick={() => posthog.capture("signup_cta_clicked", { source: "quotation_generator", cta: "save_and_convert" })}
            className="mt-3 inline-block text-[13px] font-semibold text-[#2563eb] hover:underline"
          >
            Save clients and convert quotes to invoices with an account →
          </a>
        )}
      </div>
    </div>
  );
}

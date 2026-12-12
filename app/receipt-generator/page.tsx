import type { Metadata } from "next";
import PaymentReceiptGenerator from "../payment-receipt-generator/PaymentReceiptGenerator";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";
import ReceiptAppLinks from "../components/ReceiptAppLinks";

/**
 * /receipt-generator: generic "online receipt generator" landing page.
 * Targets the broad head term (online receipt generator / receipt maker),
 * reusing the payment receipt tool. Same signup gate and genuine-use notice.
 */

const URL = "https://paavti.com/receipt-generator";

export const metadata: Metadata = {
  title: "Free Online Receipt Generator (India) — Make a Receipt PDF | Paavti",
  description:
    "Free online receipt generator for Indian businesses. Make a cash, UPI, bank transfer or sales receipt with amount in words and a receipt number, then download the PDF.",
  keywords: [
    "online receipt generator",
    "receipt generator",
    "free receipt generator",
    "receipt maker online",
    "online receipt maker",
    "receipt generator india",
    "cash receipt generator",
    "money receipt generator",
    "sales receipt generator",
    "receipt format",
  ],
  alternates: { canonical: URL },
  openGraph: {
    title: "Free Online Receipt Generator | Paavti",
    description:
      "Make a professional receipt for cash, UPI, bank transfer or cheque payments in under a minute. Amount in words, receipt numbering, PDF download.",
    url: URL,
    siteName: "Paavti",
    locale: "en_IN",
    type: "website",
  },
};

const faqs = [
  {
    q: "What is an online receipt generator?",
    a: "It is a tool that turns a few details (who paid, how much, when and how) into a properly formatted receipt you can download as a PDF and send. You do not need a template, Word or Excel. Paavti's receipt generator adds the amount in words, a receipt number and your business details automatically.",
  },
  {
    q: "Is this receipt generator free?",
    a: "Yes. Filling in and previewing a receipt is free with no signup. To download or share the PDF you create a free account, which takes about 30 seconds and needs no card. The account keeps your receipts in one numbered series.",
  },
  {
    q: "What types of receipts can I make?",
    a: "Any receipt that acknowledges money you have received: cash receipts, UPI receipts (GPay, PhonePe, Paytm), bank transfer and NEFT/IMPS receipts, cheque receipts, advance and deposit receipts, and sales receipts. For rent receipts used in HRA claims there is a separate rent receipt generator.",
  },
  {
    q: "What is the difference between a receipt and an invoice?",
    a: "An invoice asks for payment and is sent before you are paid. A receipt confirms that payment has been received and is sent after the money arrives. Many businesses send both: the invoice to bill, the receipt to close it.",
  },
  {
    q: "What should a receipt include?",
    a: "Your business name and GSTIN if registered, a unique receipt number and date, the payer's name, the amount in figures and words, the payment mode and transaction reference, what the payment was for, and an authorised signature.",
  },
  {
    q: "Can I add my GSTIN to the receipt?",
    a: "Yes. Add your GSTIN in your business details and it is printed on the receipt. If you need a full tax invoice with CGST, SGST or IGST, use the GST invoice generator instead.",
  },
  {
    q: "Does it work on mobile?",
    a: "Yes. The receipt generator works in any phone browser. Fill it in, download the PDF and share it straight to WhatsApp or email.",
  },
  {
    q: "Why does every receipt say \"for genuine payments only\"?",
    a: "A receipt is the recipient's acknowledgement that money actually arrived. The line makes that clear to anyone who reads it. Only issue a receipt for a payment you have really received.",
  },
];

const types = [
  { title: "Cash receipt", body: "For cash payments, where there is no bank record. Issue one every time." },
  { title: "UPI receipt", body: "For GPay, PhonePe, Paytm and BHIM payments. Add the 12-digit UTR so the payment can be traced." },
  { title: "Bank transfer receipt", body: "For NEFT, IMPS and RTGS. Record the bank reference number." },
  { title: "Cheque receipt", body: "Note the cheque number and bank, and the date it cleared." },
  { title: "Advance or deposit receipt", body: "For token amounts and advances against a future job or order." },
  { title: "Sales receipt", body: "For a shop or service sale. Put what was sold in the Towards field and link the bill number." },
];

export default function Page() {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
  const appSchema = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "Paavti Online Receipt Generator",
    alternateName: ["Paavti Receipt Maker", "Free Receipt Generator"],
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: URL,
    inLanguage: "en-IN",
    offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  };
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Paavti", item: "https://paavti.com" },
      { "@type": "ListItem", position: 2, name: "Free tools", item: "https://paavti.com/tools" },
      { "@type": "ListItem", position: 3, name: "Online Receipt Generator", item: URL },
    ],
  };

  return (
    <>
      <SiteHeader />
      <main className="text-[#0f1f5c]">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(appSchema) }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />

        <section className="bg-gradient-to-b from-[#eff4ff] to-white">
          <div className="mx-auto max-w-6xl px-5 pt-12 pb-6 text-center">
            <span className="inline-block rounded-full bg-[#e0eaff] px-3.5 py-1.5 text-[13px] font-semibold text-[#1d4ed8]">
              Free · Preview without signing up
            </span>
            <h1 className="mx-auto mt-4 max-w-3xl text-4xl font-extrabold tracking-tight sm:text-5xl">
              Free Online Receipt Generator
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-500">
              Make a professional receipt in under a minute. Enter who paid, how much and how, and get a
              numbered PDF receipt with the amount in words. For cash, UPI, bank transfer, cheque and card
              payments.
            </p>
            <ReceiptAppLinks current="/receipt-generator" />
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-5">
          <PaymentReceiptGenerator source="receipt_generator" defaultMode="Cash" />
        </div>

        <section className="border-t border-slate-200">
          <div className="mx-auto max-w-3xl px-5 py-12 text-slate-700">
            <h2 className="text-2xl font-bold tracking-tight text-[#0f1f5c] sm:text-3xl">
              How to make a receipt online
            </h2>
            <ol className="mt-3 list-decimal space-y-1 pl-6">
              <li>Add your business name, GSTIN (optional), a receipt number and the date</li>
              <li>Enter who paid you and the amount received</li>
              <li>Choose the payment mode and add the transaction or cheque reference</li>
              <li>Add what the payment was for, and the invoice it settles if there is one</li>
              <li>Download the receipt as a PDF, or share it to WhatsApp</li>
            </ol>
            <p className="mt-3">
              The amount is written out in words in the Indian system (lakh, crore) automatically, which
              is what most clients and accountants expect on a receipt.
            </p>

            <h2 className="mt-10 text-2xl font-bold tracking-tight text-[#0f1f5c] sm:text-3xl">
              Receipts you can make
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {types.map((t) => (
                <div key={t.title} className="rounded-xl border border-slate-200 p-4">
                  <h3 className="font-semibold text-[#0f1f5c]">{t.title}</h3>
                  <p className="mt-1 text-sm text-slate-500">{t.body}</p>
                </div>
              ))}
            </div>
            <p className="mt-4">
              Paid through an app? There are versions pre-set for each, with help finding the transaction
              ID:{" "}
              <a className="text-[#2563eb] underline" href="/payment-receipt-generator">UPI payment receipt</a>,{" "}
              <a className="text-[#2563eb] underline" href="/gpay-receipt-generator">GPay receipt</a>,{" "}
              <a className="text-[#2563eb] underline" href="/phonepe-receipt-generator">PhonePe receipt</a> and{" "}
              <a className="text-[#2563eb] underline" href="/paytm-receipt-generator">Paytm receipt</a>. For
              HRA claims use the{" "}
              <a className="text-[#2563eb] underline" href="/rent-receipt-generator">rent receipt generator</a>.
            </p>

            <h2 className="mt-10 text-2xl font-bold tracking-tight text-[#0f1f5c] sm:text-3xl">
              Receipt format: what to include
            </h2>
            <ul className="mt-3 list-disc space-y-1 pl-6">
              <li>Your business name, contact details and GSTIN if you have one</li>
              <li>A unique receipt number and the date of receipt</li>
              <li>The name of the person or business who paid</li>
              <li>The amount received in figures and in words</li>
              <li>The payment mode and its reference (UTR, cheque number, bank ref)</li>
              <li>What the payment was for, and the invoice it settles</li>
              <li>An authorised signature</li>
            </ul>

            <h2 className="mt-10 text-2xl font-bold tracking-tight text-[#0f1f5c] sm:text-3xl">
              Receipt vs invoice vs bill
            </h2>
            <p className="mt-3">
              An <strong>invoice</strong> (or bill) asks for payment and is sent first. A{" "}
              <strong>receipt</strong> confirms the money arrived and is sent after. If you are registered
              under GST and need to charge tax, you need a tax invoice: make one with the{" "}
              <a className="text-[#2563eb] underline" href="/gst-invoice-generator">GST invoice generator</a>.
              If you are quoting before the job, use the{" "}
              <a className="text-[#2563eb] underline" href="/quotation-generator">quotation generator</a>.
            </p>

            <h2 className="mt-10 text-2xl font-bold tracking-tight text-[#0f1f5c] sm:text-3xl">
              Keep receipt numbers in one series
            </h2>
            <p className="mt-3">
              Number receipts in one unbroken series, such as RCP-001, RCP-002, with no gaps or duplicates.
              Issue a separate receipt for each part payment against the same invoice, so the balance due
              can always be proved from the receipts. A free Paavti account does the numbering for you.
            </p>
            <p className="mt-3">
              Only issue a receipt for money you have actually received. Every receipt made here carries a
              &ldquo;for genuine payments only&rdquo; line.
            </p>
          </div>
        </section>

        <section className="border-t border-slate-200">
          <div className="mx-auto max-w-3xl px-5 py-12">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Receipt generator FAQ</h2>
            <div className="mt-5 space-y-2.5">
              {faqs.map((f) => (
                <details key={f.q} className="group rounded-xl border border-slate-200 p-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
                    {f.q}
                    <span className="text-xl text-[#2563eb] group-open:hidden">+</span>
                    <span className="hidden text-xl text-[#2563eb] group-open:inline">−</span>
                  </summary>
                  <p className="mt-2.5 text-slate-500">{f.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-5">
          <div className="my-9 rounded-2xl bg-[#0f1f5c] px-5 py-11 text-center text-white">
            <h2 className="text-2xl font-bold">Every receipt, numbered and matched to its invoice</h2>
            <p className="mx-auto mt-2 max-w-xl opacity-90">
              A free account keeps your receipts in one series, shows which invoices are still unpaid, and
              lets you send a receipt the moment you are paid.
            </p>
            <a href="/signup?from=receipt_generator" className="mt-5 inline-block rounded-lg bg-white px-5 py-3 text-base font-semibold text-[#2563eb] hover:bg-slate-100">
              Create your free account
            </a>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

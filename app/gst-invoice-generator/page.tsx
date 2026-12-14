import type { Metadata } from "next";
import InvoiceGenerator from "./InvoiceGenerator";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";

/**
 * /gst-invoice-generator: free GST invoice generator.
 * Server Component (SEO + JSON-LD) wrapping a client-side tool. Client-side only, no DB.
 * Copy targets: gst invoice generator, gst bill generator, gst invoice maker,
 * tax invoice generator, create gst invoice online, "without login", and
 * Hinglish "gst invoice kaise banaye". /gst-invoice-format owns the Rule 46
 * field-by-field reference, so this page links there instead of repeating it.
 */

const PAGE_URL = "https://paavti.com/gst-invoice-generator";

export const metadata: Metadata = {
  title: "GST Invoice Generator: Free GST Bill Maker, No Login | Paavti",
  description:
    "Free GST invoice generator for Indian businesses. Add GSTIN, HSN and items, get CGST, SGST or IGST worked out, and download the PDF. Current GST rates, no login.",
  keywords: [
    "gst invoice generator",
    "free gst invoice generator",
    "gst bill generator",
    "gst invoice maker",
    "gst bill maker online free",
    "tax invoice generator",
    "invoice generator india",
    "create gst invoice online",
    "gst invoice generator without login",
    "gst invoice pdf",
  ],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: "Free GST Invoice Generator, No Login | Paavti",
    description:
      "Make a GST invoice online in two minutes. CGST, SGST and IGST worked out for you, with a UPI QR and PDF download.",
    url: PAGE_URL,
    siteName: "Paavti",
    locale: "en_IN",
    type: "website",
  },
};

const faqs = [
  {
    q: "Is this GST invoice generator really free?",
    a: "Yes. You can create and download as many GST invoices as you like without paying or logging in. The PDF carries a small \"Made with Paavti\" line at the bottom. A free account adds saved invoices, payment tracking and GSTR-1 figures, and includes 5 invoices a month.",
  },
  {
    q: "Can I make a GST invoice without login?",
    a: "Yes. Fill in the form, then download the PDF or share it on WhatsApp. You only need an account if you want to save the invoice and track whether it has been paid.",
  },
  {
    q: "GST invoice kaise banaye?",
    a: "Apna business name aur GSTIN daaliye, client ka naam, GSTIN aur state bhariye, phir har item ka HSN code, quantity, rate aur GST % likhiye. Tool CGST, SGST ya IGST khud calculate karta hai. Ab PDF download kijiye ya WhatsApp par bhejiye.",
  },
  {
    q: "How does it decide between CGST, SGST and IGST?",
    a: "It compares your state with the place of supply, which this tool takes from your client's state. Same state means the tax is split equally into CGST and SGST (UTGST in some union territories). Different states means the full rate is charged as IGST. Some supplies follow special place of supply rules, such as work on a property, so check those cases with your CA.",
  },
  {
    q: "Which GST rates can I use?",
    a: "The rates in force since 22 September 2025: 0%, 5%, 18% and 40%, plus the special rates of 0.25%, 1.5% and 3% for diamonds, precious stones, gold and silver. The old 12% and 28% slabs were withdrawn. You can use a different rate on each line.",
  },
  {
    q: "Can I make a GST invoice if I am not registered for GST?",
    a: "You can make an ordinary invoice, but you cannot charge GST without a GSTIN. Leave the GSTIN blank and set GST to 0%. The PDF is then titled Invoice instead of Tax Invoice.",
  },
  {
    q: "Do I need my client's GSTIN on the invoice?",
    a: "Yes, if your client is registered. They need their GSTIN on the invoice to claim input tax credit. For an unregistered customer, leave it blank and enter their name, address and state.",
  },
  {
    q: "Is the HSN or SAC code compulsory?",
    a: "With annual turnover above ₹5 crore you need a 6-digit code. Up to ₹5 crore, a 4-digit code is needed on invoices to registered businesses and is generally optional for other customers. HSN codes are for goods and SAC codes are for services.",
  },
  {
    q: "What invoice number should I use?",
    a: "Use one running series for the financial year, with no repeats. It can have up to 16 characters: letters, numbers, hyphens and slashes, for example INV-001 or 2026-27/001.",
  },
  {
    q: "Is this the same as an e-invoice?",
    a: "No. An e-invoice is reported to the government's Invoice Registration Portal, which returns an IRN and a signed QR code. It is compulsory for B2B invoices once your turnover has crossed ₹5 crore. This tool makes a regular GST invoice and does not generate an IRN. The QR on it is for UPI payment.",
  },
  {
    q: "Can I save the invoice and edit it later?",
    a: "Yes, with a free account. Tap Save this invoice and what you typed opens in your account, so you do not have to enter it again.",
  },
];

const steps = [
  { name: "Add your business", text: "Enter your business name, address and GSTIN. Your state is filled in from the GSTIN." },
  { name: "Add your client", text: "Enter the client's name and address, their GSTIN if they are registered, and their state." },
  { name: "List the items", text: "Add each item or service with its HSN or SAC code, quantity, rate and GST percentage." },
  { name: "Check the tax", text: "The tool works out CGST and SGST for the same state, or IGST for another state, and totals the invoice." },
  { name: "Download or share", text: "Download the GST invoice as a PDF, or share it with your client on WhatsApp." },
];

const trades = [
  {
    t: "Shops and traders",
    d: "Use one line per product with its own HSN code and GST rate. Lines at 5% and 18% can sit on the same invoice and the tax is shown separately for each rate.",
  },
  {
    t: "Freelancers and consultants",
    d: "Use the SAC code for your service. Most professional services are at 18%. For a client in another state the invoice switches to IGST.",
  },
  {
    t: "Contractors and repair work",
    d: "List material and labour on separate lines so the client can see both. Check the place of supply, because work on a property follows the property's location.",
  },
  {
    t: "Wholesalers and manufacturers",
    d: "Add the buyer's GSTIN every time, since they will claim input tax credit. Issue the invoice before or when the goods leave.",
  },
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
    name: "Paavti GST Invoice Generator",
    alternateName: ["Paavti GST Bill Generator", "Paavti GST Invoice Maker"],
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: PAGE_URL,
    offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  };
  const howToSchema = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: "How to make a GST invoice online",
    step: steps.map((s) => ({ "@type": "HowToStep", name: s.name, text: s.text })),
  };
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Free tools", item: "https://paavti.com/tools" },
      { "@type": "ListItem", position: 2, name: "GST invoice generator", item: PAGE_URL },
    ],
  };

  const h2 = "text-2xl font-bold tracking-tight text-[#0f1f5c] sm:text-3xl";
  const link = "text-[#2563eb] underline";
  const cell = "px-3 py-1.5";

  return (
    <>
      <SiteHeader />
      <main className="text-[#0f1f5c]">
        {[faqSchema, appSchema, howToSchema, breadcrumbSchema].map((s, i) => (
          <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(s) }} />
        ))}

        <section className="bg-gradient-to-b from-[#eff4ff] to-white">
          <div className="mx-auto max-w-6xl px-5 pt-12 pb-6 text-center">
            <span className="inline-block rounded-full bg-[#e0eaff] px-3.5 py-1.5 text-[13px] font-semibold text-[#1d4ed8]">
              Free · No login · Current GST rates
            </span>
            <h1 className="mx-auto mt-4 max-w-3xl text-4xl font-extrabold tracking-tight sm:text-5xl">
              Free GST Invoice Generator
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-500">
              Make a GST bill online in about two minutes. Enter your GSTIN, client and items, and
              the CGST, SGST or IGST is worked out for you. Download the PDF or share it on
              WhatsApp, with a UPI QR so your client can pay.
            </p>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-5">
          <InvoiceGenerator />
        </div>

        <section className="border-t border-slate-200">
          <div className="mx-auto max-w-3xl px-5 py-12 text-slate-700">
            <h2 className={h2}>How to make a GST invoice online</h2>
            <ol className="mt-4 list-decimal space-y-2 pl-6">
              {steps.map((s) => (
                <li key={s.name}><strong className="text-[#0f1f5c]">{s.name}.</strong> {s.text}</li>
              ))}
            </ol>

            <h2 className={`mt-10 ${h2}`}>Sample GST invoice</h2>
            <p className="mt-3">
              This is a sale from Pune to a client in Bengaluru, so it carries IGST. If the client
              were also in Maharashtra, the same ₹3,960 would be split into ₹1,980 CGST and ₹1,980
              SGST.
            </p>
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 text-[13px]">
              <table className="w-full min-w-[520px] border-collapse">
                <tbody>
                  <tr className="bg-slate-50">
                    <td className="px-3 py-2" colSpan={3}><b>Sharma Traders</b><br />14, MG Road, Pune, Maharashtra (27)<br />GSTIN 27ABCDE1234F1Z5</td>
                    <td className="px-3 py-2 text-right" colSpan={3}><b>TAX INVOICE</b><br />No: INV-014<br />14 Dec 2026</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2" colSpan={3}>Bill to: <b>Nimbus Interiors</b><br />8, Residency Road, Bengaluru<br />GSTIN 29FGHIJ5678K1Z3</td>
                    <td className="px-3 py-2 text-right" colSpan={3}>Place of supply: Karnataka (29)<br />Reverse charge: No</td>
                  </tr>
                  <tr className="border-t border-slate-200 text-[11px] uppercase text-slate-500">
                    <td className={cell}>Item</td><td className={`${cell} text-right`}>HSN</td><td className={`${cell} text-right`}>Qty</td><td className={`${cell} text-right`}>Rate</td><td className={`${cell} text-right`}>GST</td><td className={`${cell} text-right`}>Taxable value</td>
                  </tr>
                  <tr className="border-t border-slate-100">
                    <td className={cell}>Office chair</td><td className={`${cell} text-right`}>9401</td><td className={`${cell} text-right`}>4</td><td className={`${cell} text-right`}>₹3,000</td><td className={`${cell} text-right`}>18%</td><td className={`${cell} text-right`}>₹12,000</td>
                  </tr>
                  <tr className="border-t border-slate-100">
                    <td className={cell}>Study desk</td><td className={`${cell} text-right`}>9403</td><td className={`${cell} text-right`}>2</td><td className={`${cell} text-right`}>₹5,000</td><td className={`${cell} text-right`}>18%</td><td className={`${cell} text-right`}>₹10,000</td>
                  </tr>
                  <tr className="border-t border-slate-200"><td className={`${cell} text-right`} colSpan={5}>Taxable value</td><td className={`${cell} text-right`}>₹22,000</td></tr>
                  <tr><td className={`${cell} text-right`} colSpan={5}>IGST 18%</td><td className={`${cell} text-right`}>₹3,960</td></tr>
                  <tr className="font-bold text-[#2563eb]"><td className={`${cell} text-right`} colSpan={5}>Total</td><td className={`${cell} text-right`}>₹25,960</td></tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3">
              For what each field means and which ones are compulsory under Rule 46, see the{" "}
              <a className={link} href="/gst-invoice-format">GST invoice format guide</a>.
            </p>

            <h2 className={`mt-10 ${h2}`}>CGST and SGST, or IGST?</h2>
            <p className="mt-3">
              It depends on your state and the place of supply. Getting it wrong means the tax goes
              to the wrong government and has to be paid again under the right head.
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-6">
              <li><strong>Same state:</strong> CGST plus SGST, each at half the rate. On ₹10,000 at 18% that is ₹900 and ₹900.</li>
              <li><strong>Different state:</strong> IGST at the full rate. On ₹10,000 at 18% that is ₹1,800.</li>
              <li><strong>Union territories such as Chandigarh and Ladakh:</strong> UTGST takes the place of SGST.</li>
            </ul>

            <h2 className={`mt-10 ${h2}`}>GST rates to use now</h2>
            <p className="mt-3">
              The 12% and 28% slabs were withdrawn on 22 September 2025. If you copy an old invoice
              or Excel template, check the rate before you send it.
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-6">
              <li><strong>0%:</strong> essentials such as fresh milk and loose grains</li>
              <li><strong>5%:</strong> most daily-use goods and packaged food</li>
              <li><strong>18%:</strong> the standard rate, including most services</li>
              <li><strong>40%:</strong> luxury and &ldquo;sin&rdquo; goods such as large cars and aerated drinks</li>
              <li><strong>3%:</strong> gold and silver</li>
            </ul>
            <p className="mt-3">
              Look up your product in the <a className={link} href="/gst-rate-finder">GST rate finder</a>{" "}
              to get its rate and HSN code.
            </p>

            <h2 className={`mt-10 ${h2}`}>GST bills for different businesses</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {trades.map((b) => (
                <div key={b.t} className="rounded-xl border border-slate-200 p-4">
                  <h3 className="font-semibold text-[#0f1f5c]">{b.t}</h3>
                  <p className="mt-1 text-[14px] text-slate-600">{b.d}</p>
                </div>
              ))}
            </div>

            <h2 className={`mt-10 ${h2}`}>Tax invoice, bill of supply or plain invoice?</h2>
            <p className="mt-3">
              The generator picks the title from what you enter. If you have a GSTIN and charge GST,
              you get a <strong>tax invoice</strong>. If you have a GSTIN but every item is at 0%,
              you get a <strong>bill of supply</strong>. Without a GSTIN you cannot charge GST, so
              you get a plain <strong>invoice</strong>.
            </p>

            <h2 className={`mt-10 ${h2}`}>When to issue the invoice</h2>
            <p className="mt-3">
              For goods, issue it before or at the time they are sent or handed over. For services,
              you generally have 30 days from the date of supply. Sending it the same day usually gets you
              paid sooner, and the UPI QR lets the client pay from the invoice itself.
            </p>
          </div>
        </section>

        <section className="border-t border-slate-200">
          <div className="mx-auto max-w-3xl px-5 py-12">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Frequently asked questions</h2>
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

        <section className="border-t border-slate-200">
          <div className="mx-auto max-w-3xl px-5 py-12 text-slate-700">
            <h2 className={h2}>Before and after the invoice</h2>
            <ul className="mt-3 list-disc space-y-1 pl-6">
              <li><a className={link} href="/quotation-generator">Quotation generator</a>, to agree the price first</li>
              <li><a className={link} href="/gstin-validator">GSTIN validator</a>, to check your client&apos;s GST number</li>
              <li><a className={link} href="/gst-calculator">GST calculator</a>, to add or remove GST from any amount</li>
              <li><a className={link} href="/receipt-generator">Receipt generator</a>, for when the client pays you</li>
              <li><a className={link} href="/payment-receipt-generator">Payment receipt generator</a>, for UPI payments</li>
            </ul>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-5">
          <div className="my-9 rounded-2xl bg-[#0f1f5c] px-5 py-11 text-center text-white">
            <h2 className="text-2xl font-bold">Know which invoices are still unpaid</h2>
            <p className="mx-auto mt-2 max-w-xl opacity-90">
              A free account saves your invoices and clients, shows who owes you, and prepares your
              GSTR-1 figures. 5 invoices a month are free.
            </p>
            <a href="/signup?from=gst_invoice&next=%2Feditor"
              className="mt-5 inline-block rounded-lg bg-white px-5 py-3 text-base font-semibold text-[#2563eb] hover:bg-slate-100">
              Create your free account
            </a>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

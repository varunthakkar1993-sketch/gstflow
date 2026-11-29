import type { Metadata } from "next";
import QuotationGenerator from "./QuotationGenerator";
import SiteHeader from "../components/SiteHeader";
import SiteFooter from "../components/SiteFooter";

/**
 * /quotation-generator: free quotation / estimate generator.
 * Server Component (SEO + JSON-LD) wrapping a client-side tool. Client-side only, no DB.
 * Copy targets the Search Console queries this page shows for: quotation generator,
 * online quotation maker, free quotation maker, quotation creator, create/make
 * quotation online, online quote generator, quotation format, "without login".
 */

const PAGE_URL = "https://paavti.com/quotation-generator";

export const metadata: Metadata = {
  title: "Quotation Generator: Free Online Quotation Maker, No Login | Paavti",
  description:
    "Free quotation generator for Indian businesses. Make a quotation online with GST, validity and terms, then download the PDF or send it on WhatsApp. No login, no watermark.",
  keywords: [
    "quotation generator",
    "quotation maker",
    "online quotation maker",
    "free quotation maker",
    "quotation maker online free",
    "quotation maker online free without login",
    "online quote generator",
    "quote generator",
    "create quotation online",
    "make quotation online",
    "quotation creator",
    "quotation format",
    "quotation format in word",
    "estimate generator",
  ],
  alternates: { canonical: PAGE_URL },
  openGraph: {
    title: "Free Quotation Generator, No Login | Paavti",
    description:
      "Make a GST quotation online in 60 seconds. Download the PDF or send it on WhatsApp. Free, no login.",
    url: PAGE_URL,
    siteName: "Paavti",
    locale: "en_IN",
    type: "website",
  },
};

const faqs = [
  {
    q: "Can I make a quotation online without login?",
    a: "Yes. This quotation generator works fully in your browser with no signup and no login. Fill in the details, download the PDF or share it on WhatsApp. An account is optional and only useful if you want to save clients and convert quotes into invoices later.",
  },
  {
    q: "Is this quotation maker really free?",
    a: "Yes. There is no charge, no watermark on your quotation and no limit on how many you create. The PDF carries a small \"Made with Paavti\" line at the bottom, nothing more.",
  },
  {
    q: "How do I make a quotation online?",
    a: "Enter your business and client details, add each item with its quantity, rate and GST, set a validity date and add your terms. The tool totals everything and gives you a clean PDF you can download or send on WhatsApp.",
  },
  {
    q: "What is the format of a quotation?",
    a: "A standard quotation format has a header with your business name, GSTIN and contact details, the word QUOTATION with a quotation number and date, the client's name and address, a table of items with quantity, rate, GST and amount, a subtotal, GST and grand total, a validity date, and your terms and conditions. The sample above follows exactly that layout.",
  },
  {
    q: "Is an online quotation maker better than a quotation format in Word or Excel?",
    a: "For most small businesses, yes. A Word or Excel quotation format needs you to fix the layout, retype formulas and check the GST maths every time. An online quotation generator does the totals for you, keeps the layout consistent and gives a PDF that opens the same on every phone.",
  },
  {
    q: "Can I send the quotation on WhatsApp?",
    a: "Yes. Tap Share on WhatsApp to send a neat text summary of the quotation, or download the PDF and attach it to the chat. Most Indian clients read quotations on their phone, so both work well.",
  },
  {
    q: "What is the difference between a quotation, an estimate and a proforma invoice?",
    a: "A quotation is a firm offer with fixed prices, valid for a stated period. An estimate is an approximate figure that may change once the work is scoped. A proforma invoice is a more formal document sent when the client has effectively agreed and needs something to raise a purchase order or release an advance. All three are sent before the work, unlike a tax invoice which follows it.",
  },
  {
    q: "Do I need to add GST to a quotation?",
    a: "If you are GST registered, show the GST on the quotation so the client sees the full payable amount. If you are not registered, set GST to 0% and leave the GSTIN blank. Either way, state clearly whether your prices include or exclude tax.",
  },
  {
    q: "How long should a quotation be valid?",
    a: "Fifteen to thirty days is normal. Set a shorter validity when your material costs move quickly, such as steel, cement or electronics, so you are not held to an old price.",
  },
  {
    q: "Can I convert a quotation into an invoice?",
    a: "Yes. With a free Paavti account, an accepted quotation converts into a GST invoice in one click, carrying the items, client and totals across so you do not retype anything.",
  },
];

const businessFormats = [
  {
    t: "Contractor and construction quotation",
    d: "Break the job into material and labour lines, such as cement bags, tiles per sq ft and labour per day. Keep validity short, 7 to 15 days, because material rates move.",
  },
  {
    t: "Interior design quotation",
    d: "List each room or element separately, like modular kitchen, wardrobe and false ceiling, with size and finish. Add a payment schedule tied to milestones.",
  },
  {
    t: "Freelancer and agency quotation",
    d: "Quote deliverables, not hours, where you can: logo design, 5-page website, monthly social media. State how many revisions are included.",
  },
  {
    t: "Shop and trader quotation",
    d: "One line per product with HSN, quantity, rate and GST slab. Mention whether transport and loading are included and how long stock is held.",
  },
  {
    t: "Event, catering and decoration quotation",
    d: "Quote per plate or per package, list what is included, and fix the advance needed to block the date.",
  },
  {
    t: "Repair and service quotation",
    d: "Separate spare parts from service charges, so the client sees what they are paying for, and add a warranty line if you give one.",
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
    name: "Paavti Quotation Generator",
    alternateName: ["Paavti Online Quotation Maker", "Paavti Quote Generator"],
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: PAGE_URL,
    offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  };
  const howToSchema = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: "How to make a quotation online",
    step: [
      { "@type": "HowToStep", name: "Add your details", text: "Enter your business name, GSTIN and phone, then the client's name and address." },
      { "@type": "HowToStep", name: "List the items", text: "Add each item or service with its quantity, rate and GST percentage." },
      { "@type": "HowToStep", name: "Set validity and terms", text: "Choose how long the quotation stays valid and add your payment and delivery terms." },
      { "@type": "HowToStep", name: "Download or share", text: "Download the quotation as a PDF or send it to your client on WhatsApp." },
    ],
  };
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Free tools", item: "https://paavti.com/tools" },
      { "@type": "ListItem", position: 2, name: "Quotation generator", item: PAGE_URL },
    ],
  };

  const h2 = "text-2xl font-bold tracking-tight text-[#0f1f5c] sm:text-3xl";
  const link = "text-[#2563eb] underline";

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
              Free · No login · No watermark
            </span>
            <h1 className="mx-auto mt-4 max-w-3xl text-4xl font-extrabold tracking-tight sm:text-5xl">
              Free Quotation Generator: Make a Quotation Online
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-500">
              Create a professional quotation, quote or estimate in 60 seconds. Add your items,
              GST and validity, then download a clean PDF or send it straight to your client on
              WhatsApp. Free online quotation maker for Indian shops, contractors, freelancers
              and small businesses, with no signup needed.
            </p>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-5">
          <QuotationGenerator />
        </div>

        <section className="border-t border-slate-200">
          <div className="mx-auto max-w-3xl px-5 py-12 text-slate-700">
            <h2 className={h2}>How to make a quotation online</h2>
            <p className="mt-3">
              A quotation is what you send a client before starting work, so they know exactly
              what it will cost. A clear quotation with fixed line items and a validity date gets
              approved faster and protects your price. A vague one invites bargaining and scope
              creep later.
            </p>
            <ol className="mt-4 list-decimal space-y-1 pl-6">
              <li>Type your business name, GSTIN (if registered) and phone number</li>
              <li>Add the client&apos;s name and address</li>
              <li>List each item or service with quantity, rate and GST slab</li>
              <li>Set a validity date and write your payment and delivery terms</li>
              <li>Download the quotation PDF, or tap Share on WhatsApp</li>
            </ol>
            <p className="mt-3">
              Nothing is uploaded: this quotation creator runs entirely in your browser, so your
              prices stay private. When the client says yes, you can turn the same quotation into
              a <a className={link} href="/gst-invoice-generator">GST invoice</a>.
            </p>

            <h2 className={`mt-10 ${h2}`}>Quotation format: what to include</h2>
            <p className="mt-3">
              Unlike a GST tax invoice, a quotation format is not fixed by law, but clients and
              their accounts teams expect a familiar layout. Missing pieces are the most common
              reason a quotation comes back with questions instead of an approval.
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-6">
              <li>Your business name, phone or email, and GSTIN if you have one</li>
              <li>The word &ldquo;Quotation&rdquo;, a unique quotation number and the date</li>
              <li>The client&apos;s name, address and GSTIN where applicable</li>
              <li>A line-by-line table: description, quantity, rate, GST % and amount</li>
              <li>Subtotal, GST and the grand total</li>
              <li>A validity date, so the price is not open forever</li>
              <li>Terms: advance payment, delivery time and what is not included</li>
            </ul>

            <h3 className="mt-6 text-lg font-bold text-[#0f1f5c]">Sample quotation format</h3>
            <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 text-[13px]">
              <table className="w-full border-collapse">
                <tbody>
                  <tr className="bg-slate-50"><td className="px-3 py-2 font-semibold" colSpan={2}>Sharma Interiors · GSTIN 27AAAPS1234C1Z9 · 98200 12345</td><td className="px-3 py-2 text-right font-semibold" colSpan={2}>QUOTATION #QTN-031 · 29 Nov 2026</td></tr>
                  <tr><td className="px-3 py-2" colSpan={2}>To: Mehta Residence, Andheri West, Mumbai</td><td className="px-3 py-2 text-right" colSpan={2}>Valid until: 14 Dec 2026</td></tr>
                  <tr className="border-t border-slate-200 text-[11px] uppercase text-slate-400"><td className="px-3 py-1.5">Item</td><td className="px-3 py-1.5 text-right">Qty</td><td className="px-3 py-1.5 text-right">Rate</td><td className="px-3 py-1.5 text-right">Amount</td></tr>
                  <tr className="border-t border-slate-100"><td className="px-3 py-1.5">Modular kitchen, laminate finish</td><td className="px-3 py-1.5 text-right">1</td><td className="px-3 py-1.5 text-right">₹1,20,000</td><td className="px-3 py-1.5 text-right">₹1,20,000</td></tr>
                  <tr className="border-t border-slate-100"><td className="px-3 py-1.5">Wardrobe, 7 ft sliding</td><td className="px-3 py-1.5 text-right">2</td><td className="px-3 py-1.5 text-right">₹45,000</td><td className="px-3 py-1.5 text-right">₹90,000</td></tr>
                  <tr className="border-t border-slate-200"><td className="px-3 py-1.5 text-right" colSpan={3}>Subtotal</td><td className="px-3 py-1.5 text-right">₹2,10,000</td></tr>
                  <tr><td className="px-3 py-1.5 text-right" colSpan={3}>GST @ 18%</td><td className="px-3 py-1.5 text-right">₹37,800</td></tr>
                  <tr className="font-bold text-[#2563eb]"><td className="px-3 py-1.5 text-right" colSpan={3}>Total</td><td className="px-3 py-1.5 text-right">₹2,47,800</td></tr>
                  <tr className="border-t border-slate-200 text-slate-500"><td className="px-3 py-2" colSpan={4}>Terms: 50% advance on confirmation, 40% on installation, 10% on handover. Delivery in 25 working days.</td></tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3">
              Use the generator above to get this exact quotation format filled with your own
              details, instead of editing a quotation format in Word or Excel by hand.
            </p>

            <h2 className={`mt-10 ${h2}`}>Quotation formats for different businesses</h2>
            <p className="mt-3">
              The same quotation maker works for any trade. What changes is how you break down
              the items and which terms matter most.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {businessFormats.map((b) => (
                <div key={b.t} className="rounded-xl border border-slate-200 p-4">
                  <h3 className="font-semibold text-[#0f1f5c]">{b.t}</h3>
                  <p className="mt-1 text-[14px] text-slate-600">{b.d}</p>
                </div>
              ))}
            </div>

            <h2 className={`mt-10 ${h2}`}>Online quotation maker vs Word or Excel</h2>
            <p className="mt-3">
              Many businesses still keep a quotation format in Word or an Excel sheet and edit it
              for every client. It works, but it is slow on a phone, totals break when a row is
              added, and GST is easy to get wrong. An online quote generator fixes all three: the
              maths is automatic, the layout never shifts, and the PDF looks the same on every
              device. It is also quicker to send, because you can share it on WhatsApp the moment
              it is ready.
            </p>

            <h2 className={`mt-10 ${h2}`}>Quotation, estimate or proforma invoice?</h2>
            <p className="mt-3">
              These three get used interchangeably and they are not the same thing. A{" "}
              <strong>quotation</strong> is a firm offer: the prices are fixed and hold until the
              validity date. An <strong>estimate</strong> is an approximation, useful when the
              scope is still loose. A <strong>proforma invoice</strong> is the most formal of the
              three, sent once the client has effectively agreed and needs a document to raise a
              purchase order or release an advance.
            </p>
            <p className="mt-3">
              None of them is a tax invoice. A tax invoice is issued after the supply and is what
              the client uses to claim input tax credit. See the{" "}
              <a className={link} href="/gst-invoice-format">GST invoice format</a> for what that
              document must contain.
            </p>

            <h2 className={`mt-10 ${h2}`}>Terms and conditions for a quotation</h2>
            <p className="mt-3">
              Most disputes come from what the quotation did not say. Copy any of these into the
              Notes &amp; terms box:
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-6">
              <li>&ldquo;This quotation is valid for 15 days from the date above.&rdquo;</li>
              <li>&ldquo;50% advance payable on confirmation, balance before delivery.&rdquo;</li>
              <li>&ldquo;Prices are exclusive of GST, which will be charged at the applicable rate.&rdquo;</li>
              <li>&ldquo;Delivery within 10 working days of receiving the advance and final inputs.&rdquo;</li>
              <li>&ldquo;Transport and loading charges extra at actuals.&rdquo;</li>
              <li>&ldquo;Two rounds of revisions are included. Further revisions billed separately.&rdquo;</li>
              <li>&ldquo;Anything not listed above is outside the scope of this quotation.&rdquo;</li>
            </ul>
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
            <h2 className={h2}>After the quotation: invoices and receipts</h2>
            <p className="mt-3">
              Once the client accepts, these free tools cover the rest of the job, all usable
              without an account:
            </p>
            <ul className="mt-3 list-disc space-y-1 pl-6">
              <li><a className={link} href="/gst-invoice-generator">GST invoice generator</a>, a compliant tax invoice with CGST, SGST or IGST split</li>
              <li><a className={link} href="/payment-receipt-generator">Payment receipt generator</a>, to acknowledge the advance by UPI, cash, cheque or bank transfer</li>
              <li><a className={link} href="/phonepe-receipt-generator">PhonePe</a>, <a className={link} href="/gpay-receipt-generator">GPay</a> and <a className={link} href="/paytm-receipt-generator">Paytm</a> receipt generators</li>
              <li><a className={link} href="/gstin-validator">GSTIN validator</a>, to check your client&apos;s GST number before you quote</li>
              <li><a className={link} href="/gst-rate-finder">GST rate finder</a>, HSN and SAC lookup with current rates</li>
              <li><a className={link} href="/gst-calculator">GST calculator</a>, to add or remove GST from any amount</li>
            </ul>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-5">
          <div className="my-9 rounded-2xl bg-[#0f1f5c] px-5 py-11 text-center text-white">
            <h2 className="text-2xl font-bold">Turn accepted quotes into invoices</h2>
            <p className="mx-auto mt-2 max-w-xl opacity-90">
              Create a free account to save your clients and convert any quotation into a GST
              invoice in one click.
            </p>
            <a href="/signup?from=quotation" className="mt-5 inline-block rounded-lg bg-white px-5 py-3 text-base font-semibold text-[#2563eb] hover:bg-slate-100">
              Create your free account
            </a>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

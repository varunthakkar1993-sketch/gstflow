import PaymentReceiptGenerator from "../payment-receipt-generator/PaymentReceiptGenerator";
import SiteHeader from "./SiteHeader";
import SiteFooter from "./SiteFooter";
import ReceiptAppLinks from "./ReceiptAppLinks";

/**
 * Shared landing page for app-specific receipt generators
 * (/gpay-receipt-generator, /phonepe-receipt-generator, /paytm-receipt-generator).
 * Server Component: SEO copy + JSON-LD around the same client-side receipt tool,
 * pre-set to that app's payment mode. Each page passes its own copy so the pages
 * are not near-duplicates of each other or of /payment-receipt-generator.
 */

export type AppReceiptConfig = {
  slug: string; // e.g. "gpay-receipt-generator"
  app: string; // display name, e.g. "GPay"
  mode: string; // must match a MODES entry in PaymentReceiptGenerator
  source: string; // analytics source, e.g. "gpay_receipt_generator"
  h1: string;
  intro: string;
  sections: { h: string; p: string[] }[];
  faqs: { q: string; a: string }[];
};

const APPS = [
  { href: "/gpay-receipt-generator", label: "GPay receipt generator" },
  { href: "/phonepe-receipt-generator", label: "PhonePe receipt generator" },
  { href: "/paytm-receipt-generator", label: "Paytm receipt generator" },
];

export default function AppReceiptLanding({ c }: { c: AppReceiptConfig }) {
  const url = `https://paavti.com/${c.slug}`;
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: c.faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
  const appSchema = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: `Paavti ${c.app} Receipt Generator`,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url,
    offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
  };
  const howToSchema = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: `How to make a receipt for a ${c.app} payment`,
    step: [
      { "@type": "HowToStep", name: "Add your details", text: "Enter your business name and GSTIN, and give the receipt a number." },
      { "@type": "HowToStep", name: "Enter the payment", text: `Add who paid you and how much. The payment mode is already set to ${c.mode}.` },
      { "@type": "HowToStep", name: "Add the reference", text: `Copy the UPI transaction ID from the ${c.app} payment history and add the invoice it settles.` },
      { "@type": "HowToStep", name: "Download and send", text: "Download the receipt as a PDF and send it to the payer." },
    ],
  };

  return (
    <>
      <SiteHeader />
      <main className="text-[#0f1f5c]">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(appSchema) }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(howToSchema) }} />

        <section className="bg-gradient-to-b from-[#eff4ff] to-white">
          <div className="mx-auto max-w-6xl px-5 pt-12 pb-6 text-center">
            <span className="inline-block rounded-full bg-[#e0eaff] px-3.5 py-1.5 text-[13px] font-semibold text-[#1d4ed8]">
              Free · Preview without signing up
            </span>
            <h1 className="mx-auto mt-4 max-w-3xl text-4xl font-extrabold tracking-tight sm:text-5xl">{c.h1}</h1>
            <p className="mx-auto mt-4 max-w-2xl text-lg text-slate-500">{c.intro}</p>
            <ReceiptAppLinks current={`/${c.slug}`} />
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-5">
          <PaymentReceiptGenerator defaultMode={c.mode} source={c.source} paid={false} />
        </div>

        <section className="border-t border-slate-200">
          <div className="mx-auto max-w-3xl px-5 py-12 text-slate-700">
            {c.sections.map((s, i) => (
              <div key={s.h}>
                <h2 className={`${i ? "mt-10 " : ""}text-2xl font-bold tracking-tight text-[#0f1f5c] sm:text-3xl`}>{s.h}</h2>
                {s.p.map((p) => (
                  <p key={p.slice(0, 40)} className="mt-3">{p}</p>
                ))}
              </div>
            ))}

            <h2 className="mt-10 text-2xl font-bold tracking-tight text-[#0f1f5c] sm:text-3xl">
              This is a receipt, not a copy of the {c.app} screen
            </h2>
            <p className="mt-3">
              Paavti makes the receipt that the person who <em>received</em> the money issues, on their own
              letterhead. It does not recreate the {c.app} payment screen, and it should only be used for money
              that has actually arrived in your account. Every receipt carries the line &ldquo;For genuine payments
              only&rdquo; and a small Made with Paavti credit, so anyone reading it knows what it is and where it
              came from.
            </p>
            <p className="mt-3 text-sm text-slate-500">
              Paavti is not affiliated with or endorsed by the makers of {c.app}. App names are used only to
              describe the payment mode.
            </p>
          </div>
        </section>

        <section className="border-t border-slate-200">
          <div className="mx-auto max-w-3xl px-5 py-12">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Frequently asked questions</h2>
            <div className="mt-5 space-y-2.5">
              {c.faqs.map((f) => (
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
            <h2 className="text-2xl font-bold tracking-tight text-[#0f1f5c] sm:text-3xl">Other receipt tools</h2>
            <ul className="mt-3 list-disc space-y-1 pl-6">
              <li><a className="text-[#2563eb] underline" href="/payment-receipt-generator">UPI payment receipt generator</a>, for any UPI app, cash, cheque or bank transfer</li>
              {APPS.filter((a) => a.href !== `/${c.slug}`).map((a) => (
                <li key={a.href}><a className="text-[#2563eb] underline" href={a.href}>{a.label}</a></li>
              ))}
              <li><a className="text-[#2563eb] underline" href="/rent-receipt-generator">Rent receipt generator</a>, HRA-ready rent receipts</li>
              <li><a className="text-[#2563eb] underline" href="/gst-invoice-generator">GST invoice generator</a>, for the invoice the payment settles</li>
              <li><a className="text-[#2563eb] underline" href="/quotation-generator">Quotation generator</a>, to send a quotation before the job</li>
            </ul>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-5">
          <div className="my-9 rounded-2xl bg-[#0f1f5c] px-5 py-11 text-center text-white">
            <h2 className="text-2xl font-bold">Stop chasing {c.app} screenshots</h2>
            <p className="mx-auto mt-2 max-w-xl opacity-90">
              A free account numbers every receipt for you, matches each {c.app} payment to its invoice, and shows
              what is still outstanding.
            </p>
            <a href={`/signup?from=${c.source}`} className="mt-5 inline-block rounded-lg bg-white px-5 py-3 text-base font-semibold text-[#2563eb] hover:bg-slate-100">
              Create your free account
            </a>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

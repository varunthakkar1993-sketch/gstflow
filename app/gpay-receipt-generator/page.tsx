import type { Metadata } from "next";
import AppReceiptLanding, { type AppReceiptConfig } from "../components/AppReceiptLanding";

export const metadata: Metadata = {
  title: "GPay Receipt Generator — Free, No Login (PDF) | Paavti",
  description:
    "Free GPay receipt generator. Got paid on Google Pay? Make a numbered payment receipt with the UPI transaction ID and download a PDF. No login, no watermark.",
  keywords: [
    "gpay receipt generator",
    "gpay receipt generator free",
    "google pay receipt generator",
    "gpay payment receipt",
    "google pay payment receipt",
    "gpay receipt maker",
  ],
  alternates: { canonical: "https://paavti.com/gpay-receipt-generator" },
  openGraph: {
    title: "Free GPay Receipt Generator | Paavti",
    description: "Make a receipt for a Google Pay payment in under a minute. Free, no login needed.",
    url: "https://paavti.com/gpay-receipt-generator",
    siteName: "Paavti",
    locale: "en_IN",
    type: "website",
  },
};

const c: AppReceiptConfig = {
  slug: "gpay-receipt-generator",
  app: "GPay",
  mode: "Google Pay (GPay)",
  source: "gpay_receipt_generator",
  h1: "GPay Receipt Generator",
  intro:
    "Got paid on Google Pay? Make a proper payment receipt for it in under a minute. Add the amount, payer and GPay transaction ID, then download a clean PDF. Free, with no login.",
  sections: [
    {
      h: "How to make a receipt for a GPay payment",
      p: [
        "Fill in your business name and a receipt number, then who paid you and how much. The payment mode is already set to Google Pay. Add the UPI transaction ID and the invoice the payment settles, then download the PDF and send it to the payer on WhatsApp or email.",
        "To find the transaction ID, open Google Pay, tap the payment in your history and look for \"UPI transaction ID\". It is a 12-digit number. Putting it on the receipt is what lets you or your client trace the payment against a bank statement later.",
      ],
    },
    {
      h: "Why send a receipt when GPay already shows the payment?",
      p: [
        "The GPay success screen belongs to the payer. It proves money left their account, but it carries no receipt number, no GSTIN and nothing from your side. When their accountant files the expense, or an auditor asks how an invoice was settled, they want a receipt issued by you.",
        "A numbered receipt also protects you. If a client later says they paid twice, or that a payment was for a different invoice, your receipt series shows exactly what came in and what it was against.",
      ],
    },
  ],
  faqs: [
    {
      q: "Is this GPay receipt generator free?",
      a: "Yes. Making and downloading receipts is free and unlimited, with no watermark and no login.",
    },
    {
      q: "Where do I find the GPay transaction ID?",
      a: "Open Google Pay, go to your transaction history, tap the payment and look for the UPI transaction ID. Copy that 12-digit number into the receipt.",
    },
    {
      q: "Can I put my GSTIN on the receipt?",
      a: "Yes. Add your GSTIN in the business details and it prints on the receipt. Leave it blank if you are not GST registered.",
    },
    {
      q: "Is a GPay receipt different from a UPI receipt?",
      a: "No. GPay runs on UPI, so the receipt is the same document. Naming Google Pay as the mode just records which app the client used.",
    },
    {
      q: "Can I make one receipt for several GPay payments?",
      a: "It is better to issue one receipt per payment. If a client pays an invoice in two parts, two receipts against the same invoice keep the outstanding balance easy to prove.",
    },
  ],
};

export default function Page() {
  return <AppReceiptLanding c={c} />;
}

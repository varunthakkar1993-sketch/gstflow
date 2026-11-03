import type { Metadata } from "next";
import AppReceiptLanding, { type AppReceiptConfig } from "../components/AppReceiptLanding";

export const metadata: Metadata = {
  title: "Paytm Receipt Generator — Free, No Login (PDF) | Paavti",
  description:
    "Free Paytm receipt generator. Make a payment receipt for money received on Paytm UPI, with the UPI reference number, and download a PDF. No login, no watermark.",
  keywords: [
    "paytm receipt generator",
    "paytm receipt generator free",
    "paytm payment receipt",
    "paytm payment receipt generator",
    "paytm receipt maker",
  ],
  alternates: { canonical: "https://paavti.com/paytm-receipt-generator" },
  openGraph: {
    title: "Free Paytm Receipt Generator | Paavti",
    description: "Make a receipt for a Paytm payment in under a minute. Free, no login needed.",
    url: "https://paavti.com/paytm-receipt-generator",
    siteName: "Paavti",
    locale: "en_IN",
    type: "website",
  },
};

const c: AppReceiptConfig = {
  slug: "paytm-receipt-generator",
  app: "Paytm",
  mode: "Paytm",
  source: "paytm_receipt_generator",
  h1: "Paytm Receipt Generator",
  intro:
    "Got paid on Paytm? Make a numbered payment receipt for it in under a minute. Add the amount, payer and UPI reference number, then download a clean PDF. Free, with no login.",
  sections: [
    {
      h: "How to make a receipt for a Paytm payment",
      p: [
        "Enter your business name and a receipt number, then who paid and how much. The payment mode is already set to Paytm. Add the UPI reference number and the invoice the payment settles, then download the PDF and send it.",
        "In Paytm, open Balance & History, tap the payment and look for the UPI Ref No. That 12-digit number is the same one that appears on the bank statement, so it is the reference to record.",
      ],
    },
    {
      h: "Paytm QR payments at a shop or counter",
      p: [
        "If customers pay you by scanning a Paytm QR code, many will still ask for a bill or receipt, especially for business expenses they need to claim. A receipt with your shop name, GSTIN and a receipt number is what their employer or accountant will accept.",
        "Record the amount in words as well as figures. The generator does this for you, and it is the line that stops a receipt being altered after you send it.",
      ],
    },
  ],
  faqs: [
    {
      q: "Is this Paytm receipt generator free?",
      a: "Yes. Making and downloading receipts is free and unlimited, with no watermark and no login.",
    },
    {
      q: "Where do I find the Paytm UPI reference number?",
      a: "Open Balance & History in Paytm, tap the payment, and copy the UPI Ref No. Paste it into the receipt so the payment can be traced later.",
    },
    {
      q: "Can I make a receipt for a Paytm wallet payment?",
      a: "Yes. The receipt format is the same. Pick Paytm as the mode and put the wallet transaction ID in the notes.",
    },
    {
      q: "Do I need GST registration to issue a receipt?",
      a: "No. Anyone can issue a payment receipt. Add your GSTIN only if you are registered.",
    },
    {
      q: "What is the difference between a Paytm receipt and an invoice?",
      a: "An invoice asks for payment before you are paid. A receipt confirms the money arrived, after the customer pays on Paytm.",
    },
  ],
};

export default function Page() {
  return <AppReceiptLanding c={c} />;
}

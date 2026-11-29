import type { Metadata } from "next";
import AppReceiptLanding, { type AppReceiptConfig } from "../components/AppReceiptLanding";

export const metadata: Metadata = {
  title: "Paytm Receipt Generator — Free Online (PDF) | Paavti",
  description:
    "Free Paytm receipt generator. Make a payment receipt for money received on Paytm UPI or a Paytm QR, with the UPI Ref No, and download a PDF for your customer.",
  keywords: [
    "paytm receipt generator",
    "paytm receipt generator free",
    "paytm payment receipt",
    "paytm payment receipt generator",
    "paytm receipt maker",
    "paytm receipt pdf",
    "paytm qr payment receipt",
  ],
  alternates: { canonical: "https://paavti.com/paytm-receipt-generator" },
  openGraph: {
    title: "Free Paytm Receipt Generator | Paavti",
    description: "Make a receipt for a payment you received on Paytm in under a minute.",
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
    "Got paid on Paytm? Turn it into a proper payment receipt from your business. Add the amount, payer and UPI Ref No, check the preview, then download a PDF to send your customer. Free.",
  sections: [
    {
      h: "How to make a receipt for a Paytm payment",
      p: [
        "Enter your business name and a receipt number, then who paid and how much. The payment mode is already set to Paytm. Add the UPI reference number and the invoice the payment settles, then download the PDF or share it on WhatsApp.",
        "In Paytm, open Balance & History, tap the payment and look for the UPI Ref No. That 12-digit number is the same one that appears on the bank statement, so it is the reference to record.",
      ],
    },
    {
      h: "Paytm QR and soundbox payments at a shop",
      p: [
        "If customers pay you by scanning a Paytm QR code, many will still ask for a bill or receipt, especially for business expenses they need to claim. A receipt with your shop name, GSTIN and a receipt number is what their employer or accountant will accept.",
        "The soundbox tells you the money arrived; the receipt tells your customer. Fill it in on your phone while they wait, tap Share and send it to their WhatsApp.",
      ],
    },
    {
      h: "Why the amount in words matters",
      p: [
        "Record the amount in words as well as figures. The generator does this for you, and it is the line that makes the amount on a receipt unambiguous for both sides.",
      ],
    },
    {
      h: "Paytm UPI or Paytm wallet?",
      p: [
        "Most Paytm payments today are UPI payments, which carry a 12-digit UPI Ref No. Wallet payments have a Paytm order or transaction ID instead. Either way, put the reference on the receipt so the payment can be found later.",
      ],
    },
  ],
  faqs: [
    {
      q: "Is this Paytm receipt generator free?",
      a: "Yes. Previewing is free with no signup. Downloading and sharing the PDF need a free account, which takes about 30 seconds and needs no card.",
    },
    {
      q: "Where do I find the Paytm UPI reference number?",
      a: "Open Balance & History in Paytm, tap the payment, and copy the UPI Ref No. Paste it into the receipt so the payment can be traced later.",
    },
    {
      q: "Can I send the receipt on WhatsApp?",
      a: "Yes. On a phone, tap Share and pick WhatsApp. The PDF goes straight into the chat with your customer.",
    },
    {
      q: "Can I make a receipt for a Paytm wallet payment?",
      a: "Yes. The receipt format is the same. Pick Paytm as the mode and put the wallet transaction ID in the reference field.",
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

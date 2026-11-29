import type { Metadata } from "next";
import AppReceiptLanding, { type AppReceiptConfig } from "../components/AppReceiptLanding";

export const metadata: Metadata = {
  title: "PhonePe Receipt Generator — Free Online (PDF) | Paavti",
  description:
    "Free PhonePe receipt generator. Make a payment receipt for money received on PhonePe, with the UTR and transaction ID, and download a PDF for your customer.",
  keywords: [
    "phonepe receipt generator",
    "phonepe receipt generator free",
    "phonepe payment receipt",
    "phonepe receipt maker",
    "phonepe payment receipt generator",
    "phonepe receipt pdf",
  ],
  alternates: { canonical: "https://paavti.com/phonepe-receipt-generator" },
  openGraph: {
    title: "Free PhonePe Receipt Generator | Paavti",
    description: "Make a receipt for a payment you received on PhonePe in under a minute.",
    url: "https://paavti.com/phonepe-receipt-generator",
    siteName: "Paavti",
    locale: "en_IN",
    type: "website",
  },
};

const c: AppReceiptConfig = {
  slug: "phonepe-receipt-generator",
  app: "PhonePe",
  mode: "PhonePe",
  source: "phonepe_receipt_generator",
  h1: "PhonePe Receipt Generator",
  intro:
    "Received money on PhonePe? Turn it into a proper payment receipt from your business. Enter the amount, payer and UTR, check the preview, then download a PDF to send your customer. Free.",
  sections: [
    {
      h: "How to make a receipt for a PhonePe payment",
      p: [
        "Add your business details and a receipt number, then the name of the person who paid and the amount. The mode is already set to PhonePe. Paste the reference from the app, add the invoice it settles, and download the PDF.",
        "In PhonePe, open History and tap the payment. You will see a PhonePe transaction ID and a UTR (the UPI reference). The UTR is the one your bank statement shows, so it is the more useful one to put on the receipt.",
      ],
    },
    {
      h: "Your business name, your receipt number",
      p: [
        "The receipt carries your business name, your GSTIN if you have one, a receipt number from your own series and the date the money arrived. The preview updates as you type, and nothing is uploaded while you fill it in.",
        "If you issue receipts often, keep the numbers in one series, such as RCP-001, RCP-002 and so on, with no gaps. A broken series is the first thing that looks wrong when someone reviews your books. A free account keeps the series for you.",
      ],
    },
    {
      h: "PhonePe payments at a shop counter",
      p: [
        "Customers who pay by scanning your PhonePe QR often ask for a bill for their own records or an expense claim. Send them a receipt on WhatsApp straight from your phone: fill it in, tap Share, and pick the chat.",
      ],
    },
  ],
  faqs: [
    {
      q: "Is this PhonePe receipt generator free?",
      a: "Yes. Previewing is free with no signup. Downloading and sharing the PDF need a free account, which takes about 30 seconds and needs no card.",
    },
    {
      q: "Can I send the receipt on WhatsApp?",
      a: "Yes. On a phone, tap Share and pick WhatsApp. The PDF goes straight into the chat with your customer.",
    },
    {
      q: "Which PhonePe number goes on the receipt, transaction ID or UTR?",
      a: "Use the UTR if you can. It is the UPI reference that appears on bank statements, so it matches the payment from both sides. The PhonePe transaction ID can go in the notes as well.",
    },
    {
      q: "Is a PhonePe screenshot enough as proof of payment?",
      a: "It is the payer's proof that they sent money. A receipt is your acknowledgement that it arrived, with your details and a receipt number. Accountants and auditors ask for the receipt.",
    },
    {
      q: "Can I use this for PhonePe payments to my shop?",
      a: "Yes. Shops, freelancers and service businesses all use the same receipt. Add your shop name as the business name and your GSTIN if you have one.",
    },
  ],
};

export default function Page() {
  return <AppReceiptLanding c={c} />;
}

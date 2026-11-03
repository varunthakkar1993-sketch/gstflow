import type { Metadata } from "next";
import AppReceiptLanding, { type AppReceiptConfig } from "../components/AppReceiptLanding";

export const metadata: Metadata = {
  title: "PhonePe Receipt Generator — Free Online, No Login | Paavti",
  description:
    "Free PhonePe receipt generator. Make a payment receipt for money received on PhonePe, with the transaction ID and UTR, and download a PDF. Edit freely, no login.",
  keywords: [
    "phonepe receipt generator",
    "phonepe receipt generator free",
    "phonepe payment receipt",
    "phonepe receipt editor online free",
    "phonepe receipt maker",
    "phonepe payment receipt generator",
  ],
  alternates: { canonical: "https://paavti.com/phonepe-receipt-generator" },
  openGraph: {
    title: "Free PhonePe Receipt Generator | Paavti",
    description: "Make a receipt for a PhonePe payment in under a minute. Free, no login needed.",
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
    "Received money on PhonePe? Turn it into a proper payment receipt. Enter the amount, payer and PhonePe transaction ID, edit anything you like, then download a PDF. Free, with no login.",
  sections: [
    {
      h: "How to make a receipt for a PhonePe payment",
      p: [
        "Add your business details and a receipt number, then the name of the person who paid and the amount. The mode is already set to PhonePe. Paste the reference from the app, add the invoice it settles, and download the PDF.",
        "In PhonePe, open History and tap the payment. You will see a PhonePe transaction ID and a UTR (the UPI reference). The UTR is the one your bank statement shows, so it is the more useful one to put on the receipt.",
      ],
    },
    {
      h: "Edit every field before you download",
      p: [
        "Every field on the receipt is editable: your business name, the receipt number, date, payer, amount, notes and the invoice it settles. The preview updates as you type, and nothing is uploaded. The receipt is built in your browser.",
        "If you issue receipts often, keep the numbers in one series, such as RCP-001, RCP-002 and so on, with no gaps. A broken series is the first thing that looks wrong when someone reviews your books.",
      ],
    },
  ],
  faqs: [
    {
      q: "Is this PhonePe receipt generator free?",
      a: "Yes. Creating and downloading receipts is free and unlimited, with no watermark and no login.",
    },
    {
      q: "Can I edit the receipt online?",
      a: "Yes. Every field is editable and the preview updates live. Change anything you need, then download the PDF.",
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

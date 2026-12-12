/**
 * Row of links between the receipt generator pages, shown just under each
 * page's intro so the app-specific pages get a prominent internal link from
 * /payment-receipt-generator (our strongest page) and from each other.
 */
const LINKS = [
  { href: "/receipt-generator", label: "Any receipt" },
  { href: "/payment-receipt-generator", label: "UPI" },
  { href: "/gpay-receipt-generator", label: "GPay" },
  { href: "/phonepe-receipt-generator", label: "PhonePe" },
  { href: "/paytm-receipt-generator", label: "Paytm" },
];

export default function ReceiptAppLinks({ current }: { current: string }) {
  return (
    <nav aria-label="Receipt generators by payment app" className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[13px]">
      <span className="text-slate-500">Receipt for a payment on:</span>
      {LINKS.map((l) =>
        l.href === current ? (
          <span key={l.href} aria-current="page" className="rounded-full bg-[#2563eb] px-3 py-1 font-semibold text-white">
            {l.label}
          </span>
        ) : (
          <a key={l.href} href={l.href} className="rounded-full border border-[#bfd3ff] bg-white px-3 py-1 font-semibold text-[#2563eb] hover:bg-[#eff4ff]">
            {l.label}
          </a>
        ),
      )}
    </nav>
  );
}

// Shared pieces for the public document tools: field styles, and a fold that
// keeps everything optional out of the way.

// 16px on phones: below that, iPhones zoom the page when a field is tapped.
export const FIELD =
  "w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-base font-normal normal-case text-[#0f1f5c] placeholder:text-slate-400 focus:border-[#2563eb] focus:outline-none sm:py-2 sm:text-sm";
export const LABEL = "mb-1 mt-3 block text-[13.5px] font-semibold text-slate-700";
export const CELL_LABEL = "text-[12px] font-semibold text-slate-600";

export function MoreDetails({ open, onToggle, what, children }: {
  open: boolean; onToggle: (open: boolean) => void; what: string; children: React.ReactNode;
}) {
  return (
    <details open={open} onToggle={(e) => onToggle(e.currentTarget.open)} className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4">
      <summary className="cursor-pointer py-3 text-sm font-semibold text-[#1d4ed8]">
        More details
        <span className="block text-[12.5px] font-normal text-slate-500">{what}</span>
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}

export function FormErrors({ errors }: { errors: string[] }) {
  if (!errors.length) return null;
  return (
    <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13.5px] text-red-700">
      {errors.map((m) => <p key={m}>{m}</p>)}
    </div>
  );
}

// After a download: keep the seller, clear the rest, move to the next number.
export function MakeAnother({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="mt-3 w-full rounded-lg border-[1.5px] border-[#2563eb] bg-white px-5 py-2.5 font-semibold text-[#2563eb] hover:bg-[#eff4ff] sm:w-auto">
      + Make another
    </button>
  );
}

// Laid over the on-screen preview in the tools, so a screenshot is not a
// substitute for the finished document. The parent needs position: relative.
export default function PreviewMark() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex select-none flex-col items-center justify-around overflow-hidden">
      {[0, 1, 2].map((i) => (
        <span key={i} className="-rotate-[24deg] whitespace-nowrap text-4xl font-extrabold tracking-[0.2em] text-slate-500/15">
          PREVIEW
        </span>
      ))}
    </div>
  );
}

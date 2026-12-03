/** Rule 9: sample data says so. No role can hide this, it cannot be dismissed, and it prints. */
export function Ribbon() {
  return (
    <div
      role="note"
      aria-label="Sample data notice"
      data-testid="sample-ribbon"
      className="sticky top-0 z-30 flex h-7 items-center gap-2.5 border-b border-rule bg-ribbon px-4 text-[12px] text-on-ribbon desk:px-6"
    >
      <span className="font-mono font-medium tracking-[0.06em] uppercase">Sample data</span>
      <span>These players are not real.</span>
    </div>
  );
}

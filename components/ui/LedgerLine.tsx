import type { ReactNode } from "react";

export interface Figure {
  value: ReactNode;
  label: string;
  testId?: string;
}

/**
 * The answer to a row of stat cards (DESIGN.md 6): one ruled strip of up to five figures in
 * mono, a label under each, hairlines between. No icons, no cards.
 */
export function LedgerLine({ figures, label }: { figures: readonly Figure[]; label: string }) {
  return (
    <dl aria-label={label} className="grid grid-cols-[repeat(auto-fit,minmax(min(140px,100%),1fr))] overflow-hidden rounded-panel border border-rule bg-sheet">
      {figures.map((f) => (
        <div key={f.label} className="flex flex-col-reverse gap-0.5 px-5 py-3.5 shadow-[1px_0_0_var(--rule),0_1px_0_var(--rule)]">
          <dt className="text-[12px] text-ink-2">{f.label}</dt>
          <dd className="font-mono text-[22px] leading-tight font-medium" data-testid={f.testId}>
            {f.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

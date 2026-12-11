import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/**
 * What is known about one thing, set as ruled lines: the name of each fact in the label face,
 * then the fact. Used inside a record card. A fact with nothing to say is left out.
 */
export function Facts({ rows, className }: { rows: Array<[string, ReactNode] | null | false>; className?: string }) {
  const shown = rows.filter((r): r is [string, ReactNode] => Array.isArray(r) && r[1] !== null && r[1] !== undefined && r[1] !== "" && r[1] !== false);
  return (
    <dl className={cx("-mt-1 flex flex-col", className)} data-testid="facts">
      {shown.map(([label, value]) => (
        <div key={label} className="grid gap-x-5 gap-y-0.5 border-b border-rule py-2.5 last:border-b-0 rail:grid-cols-[132px_minmax(0,1fr)]">
          <dt className="text-[12px] font-medium tracking-[0.04em] text-ink-3 uppercase rail:pt-[3px]">{label}</dt>
          <dd className="min-w-0 text-[14px] leading-[1.45] break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A sentence or two under the facts, saying what they mean: an inset note, like one written in the margin. */
export function FactsNote({ children }: { children: ReactNode }) {
  return <p className="rounded-panel bg-sheet-2 px-3.5 py-3 text-[13px] leading-[1.5] text-ink-2">{children}</p>;
}

import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** A panel with a title, a count, a one-line description and a list. The Desk has two. */
export function Tray({
  title,
  count,
  description,
  tone,
  children,
  testId,
}: {
  title: string;
  count: string;
  description: string;
  /** Keep's title rule is ochre, Protect's is clay. Other trays have a plain rule. */
  tone?: "keep" | "protect";
  children: ReactNode;
  testId?: string;
}) {
  return (
    <section
      aria-label={title}
      data-testid={testId}
      className={cx(
        "overflow-hidden rounded-panel border border-rule bg-sheet",
        tone === "keep" && "border-t-[3px] border-t-ochre",
        tone === "protect" && "border-t-[3px] border-t-clay",
      )}
    >
      <div className="flex flex-col gap-0.5 border-b border-rule px-5 pt-4 pb-3.5">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <span className="font-mono text-[13px] text-ink-2">{count}</span>
        </div>
        <p className="text-[13px] text-ink-2">{description}</p>
      </div>
      {children}
    </section>
  );
}

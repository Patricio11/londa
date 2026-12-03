import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** Empty: one sentence saying what will appear here, and the one action that makes it appear. */
export function EmptyState({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex flex-wrap items-center justify-between gap-x-6 gap-y-3", className)}>
      <p className="max-w-[640px] text-ink-2">{children}</p>
      {action}
    </div>
  );
}

/** Blocked: names the rule that stopped it and the next step. */
export function BlockedState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="flex flex-col items-start gap-3 rounded-panel border border-rule bg-sheet p-5">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      <p className="max-w-[640px] text-ink-2">{children}</p>
      {action}
    </section>
  );
}

/** A skeleton line that matches the height of what it stands in for. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx("rounded-tag bg-sheet-2", className)} />;
}

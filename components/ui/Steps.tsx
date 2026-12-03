import { Check } from "lucide-react";
import { cx } from "@/lib/cx";

/** A numbered run of steps. One is current. Those before it are done. */
export function Steps({ steps, current, stopped }: { steps: readonly string[]; current: number; stopped?: boolean }) {
  return (
    <ol aria-label="Steps" className="flex flex-wrap gap-x-6 gap-y-2 rounded-panel border border-rule bg-sheet px-5 py-3">
      {steps.map((step, i) => {
        const done = i < current;
        const here = i === current;
        return (
          <li
            key={step}
            aria-current={here ? "step" : undefined}
            className={cx("flex items-center gap-2 text-[13px]", here ? "font-semibold text-ink" : done ? "text-ink-2" : "text-ink-3")}
          >
            <span
              className={cx(
                "flex h-6 w-6 items-center justify-center rounded-full border font-mono text-[12px]",
                here && !stopped && "border-action bg-action text-on-action",
                here && stopped && "border-ink bg-sheet text-ink",
                done && "border-rule-strong bg-sheet-2 text-ink-2",
                !here && !done && "border-rule-strong text-ink-3",
              )}
            >
              {done ? <Check size={13} strokeWidth={2} aria-hidden="true" /> : i + 1}
            </span>
            {step}
            {done ? <span className="sr-only">, done</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

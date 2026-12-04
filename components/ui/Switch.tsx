"use client";

import { cx } from "@/lib/cx";

/**
 * Londa's on and off switch. The word beside it says the state, so it never rests on colour or
 * on the position of the thumb alone.
 */
export function Switch({
  label,
  checked,
  onChange,
  disabled,
  testId,
}: {
  /** Read by screen readers: what is being switched. */
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      data-testid={testId}
      onClick={() => onChange(!checked)}
      className="group inline-flex h-10 shrink-0 items-center gap-2 rounded-panel px-1 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-60"
    >
      <span
        aria-hidden="true"
        className={cx(
          "relative h-6 w-11 rounded-full border transition-colors duration-[120ms]",
          checked ? "border-action bg-action" : "border-rule-strong bg-sheet-2 group-hover:border-ink-3 group-disabled:group-hover:border-rule-strong",
        )}
      >
        <span
          className={cx(
            "absolute top-[3px] h-4 w-4 rounded-full transition-[left] duration-[120ms]",
            checked ? "left-[23px] bg-on-action" : "left-[3px] bg-ink-3",
          )}
        />
      </span>
      <span className={cx("w-6 text-left", checked ? "text-ink" : "text-ink-2")}>{checked ? "On" : "Off"}</span>
    </button>
  );
}

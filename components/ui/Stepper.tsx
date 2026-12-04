"use client";

import { Minus, Plus } from "lucide-react";
import type { KeyboardEvent } from "react";
import { cx } from "@/lib/cx";

/**
 * Londa's number control for a value that moves in fixed steps inside a range. Two buttons and
 * the value between them, which also takes the arrow keys, Home and End.
 */
export function Stepper({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  disabled,
  changed,
  testId,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** The value in words: "3 times", "40%". */
  format: (value: number) => string;
  onChange: (next: number) => void;
  disabled?: boolean;
  /** Marks a value that differs from the saved one. */
  changed?: boolean;
  testId?: string;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v * 1000) / 1000));
  const atMin = value <= min + 1e-9;
  const atMax = value >= max - 1e-9;
  const onKey = (e: KeyboardEvent) => {
    const next =
      e.key === "ArrowUp" || e.key === "ArrowRight" ? clamp(value + step)
      : e.key === "ArrowDown" || e.key === "ArrowLeft" ? clamp(value - step)
      : e.key === "Home" ? min
      : e.key === "End" ? max
      : null;
    if (next === null || disabled) return;
    e.preventDefault();
    if (next !== value) onChange(next);
  };
  const side =
    "inline-flex h-10 w-10 shrink-0 items-center justify-center text-ink-2 transition-colors duration-[120ms] hover:bg-sheet-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";
  return (
    <div
      data-testid={testId}
      data-changed={changed ? "true" : "false"}
      className={cx("inline-flex items-stretch overflow-hidden rounded-panel border bg-sheet", changed ? "border-blue" : "border-rule-strong", disabled && "opacity-60")}
    >
      <button type="button" aria-label={`Lower: ${label}`} disabled={disabled || atMin} onClick={() => onChange(clamp(value - step))} className={cx(side, "border-r border-rule")}>
        <Minus size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <span
        role="spinbutton"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuetext={format(value)}
        aria-disabled={disabled}
        onKeyDown={onKey}
        className="flex min-w-[92px] items-center justify-center px-2 font-mono text-[13px] whitespace-nowrap"
      >
        {format(value)}
      </span>
      <button type="button" aria-label={`Raise: ${label}`} disabled={disabled || atMax} onClick={() => onChange(clamp(value + step))} className={cx(side, "border-l border-rule")}>
        <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  );
}

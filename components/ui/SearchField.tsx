"use client";

import { Search } from "lucide-react";
import { useEffect, useId, useRef, type InputHTMLAttributes } from "react";
import { cx } from "@/lib/cx";

interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Read out, never shown: the placeholder says the same in sight. */
  label: string;
  /** Pressing "/" anywhere outside a field moves focus here (DESIGN.md 5.2). */
  slashFocuses?: boolean;
}

/** Londa's search box. It sits inside a form that goes somewhere: it never filters by itself. */
export function SearchField({ label, slashFocuses, className, id, ...rest }: SearchFieldProps) {
  const auto = useId();
  const fieldId = id ?? auto;
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!slashFocuses) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const el = event.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      event.preventDefault();
      ref.current?.focus();
      ref.current?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slashFocuses]);

  return (
    <div className={cx("relative min-w-0 print:hidden", className)}>
      <label htmlFor={fieldId} className="sr-only">
        {label}
      </label>
      <Search size={15} strokeWidth={1.75} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
      <input
        ref={ref}
        id={fieldId}
        type="search"
        autoComplete="off"
        spellCheck={false}
        className={cx(
          "h-10 w-full rounded-panel border border-rule-strong bg-sheet pl-9 text-[14px] text-ink",
          "transition-colors duration-[120ms] placeholder:text-ink-3 hover:border-ink-3",
          slashFocuses ? "pr-8" : "pr-3",
        )}
        {...rest}
      />
      {slashFocuses ? (
        <kbd
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded-tag border border-rule px-1.5 font-mono text-[11px] leading-[18px] text-ink-3"
        >
          /
        </kbd>
      ) : null}
    </div>
  );
}

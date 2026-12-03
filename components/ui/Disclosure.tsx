"use client";

import { ChevronRight } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cx } from "@/lib/cx";

/** A line that opens to show more. Londa's own: the browser's details element is not used. */
export function Disclosure({ summary, children, testId }: { summary: ReactNode; children: ReactNode; testId?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div data-testid={testId}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((was) => !was)}
        className="-ml-1.5 inline-flex min-h-10 items-center gap-1 rounded-tag px-1.5 text-[13px] font-medium text-blue hover:text-blue-press"
      >
        <ChevronRight size={14} strokeWidth={2} aria-hidden="true" className={cx("transition-transform duration-[120ms]", open && "rotate-90")} />
        {summary}
      </button>
      <div id={id} hidden={!open} className="pb-1 text-[13px] text-ink-2">
        {children}
      </div>
    </div>
  );
}

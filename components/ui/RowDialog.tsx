"use client";

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Dialog";

/**
 * A line in a ledger that opens to say more about itself. The whole line is the button: it
 * lifts on hover and carries an arrow at its end, so it reads as something to press.
 */
export function RowDialog({
  margin,
  row,
  title,
  description,
  children,
  testId,
}: {
  /** What sits in the margin column: the list's mark. */
  margin: ReactNode;
  /** The line itself. */
  row: ReactNode;
  title: string;
  description?: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          data-testid={testId}
          aria-haspopup="dialog"
          className="group flex w-full cursor-pointer items-stretch text-left transition-colors duration-[120ms] hover:bg-sheet-2/70"
        >
          <span className="flex w-7 shrink-0 justify-center bg-sheet-2 pt-3.5" aria-hidden="true">
            {margin}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 px-4 py-2.5">{row}</span>
          <span className="flex shrink-0 items-center gap-1 pr-4 text-[12px] font-medium text-ink-3 group-hover:text-blue" aria-hidden="true">
            <span className="hidden rail:inline">The rule</span>
            <ChevronRight size={16} strokeWidth={1.75} />
          </span>
        </button>
      </DialogTrigger>
      <DialogContent title={title} description={description}>
        {children}
      </DialogContent>
    </Dialog>
  );
}

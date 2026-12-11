"use client";

import { ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type HTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { Dialog, DialogTrigger, RecordContent, type RecordTone } from "@/components/ui/Dialog";
import { cx } from "@/lib/cx";

// Rows of a table that can be pressed. The whole row answers a click, lifts under the pointer
// and ends in an arrow, so it reads as something to open. A link or a button inside the row
// keeps its own job: a click on one is left to it.

const ROW = "cursor-pointer transition-colors duration-[120ms] hover:bg-sheet-2/70";

/** True when the click landed on the row itself and not on a link, a button or a field inside it, or in a dialog it opened. */
function onTheRow(e: MouseEvent<HTMLTableRowElement>): boolean {
  const target = e.target as Element;
  if (!e.currentTarget.contains(target)) return false;
  return target.closest("a, button, input, select, textarea, label, [role='menu'], [role='dialog']") === null;
}

/**
 * A row that opens a dialog saying everything about it. It adds a last cell holding the button
 * that opens it, so the table's head needs one more column: use DetailHead.
 */
export function DetailRow({
  kind,
  title,
  mono,
  description,
  tone,
  stamp,
  foot,
  detail,
  opens,
  children,
  className,
  ...rest
}: {
  /** The kind of record: "Audit entry". */
  kind: string;
  title: string;
  mono?: boolean;
  description?: string;
  tone?: RecordTone;
  stamp?: ReactNode;
  /** Where the record leads, along the card's foot. */
  foot?: ReactNode;
  /** What the card shows. */
  detail: ReactNode;
  /** What the button says to a screen reader: "Details of the entry of Thu 3 Dec, 08:00". */
  opens: string;
  children: ReactNode;
} & HTMLAttributes<HTMLTableRowElement>) {
  const [open, setOpen] = useState(false);
  return (
    <tr
      {...rest}
      className={cx(ROW, className)}
      onClick={(e) => {
        if (onTheRow(e)) setOpen(true);
      }}
    >
      {children}
      <td data-opener className="w-px whitespace-nowrap">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <button
              type="button"
              aria-label={opens}
              data-testid="row-details"
              className="-my-1.5 inline-flex min-h-10 items-center gap-1 rounded-tag px-1.5 text-[13px] font-medium text-blue hover:text-blue-press"
            >
              Details
              <ChevronRight size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          </DialogTrigger>
          <RecordContent kind={kind} title={title} mono={mono} description={description} tone={tone} stamp={stamp} foot={foot}>
            {detail}
          </RecordContent>
        </Dialog>
      </td>
    </tr>
  );
}

/** The head of the column DetailRow adds. */
export function DetailHead() {
  return (
    <th scope="col">
      <span className="sr-only">Details</span>
    </th>
  );
}

/** A row that goes where its first link goes, wherever on the row the click lands. */
export function GoRow({ href, children, className, ...rest }: { href: string; children: ReactNode } & HTMLAttributes<HTMLTableRowElement>) {
  const router = useRouter();
  return (
    <tr
      {...rest}
      className={cx(ROW, className)}
      onClick={(e) => {
        if (onTheRow(e)) router.push(href);
      }}
    >
      {children}
    </tr>
  );
}

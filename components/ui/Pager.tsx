import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { cx } from "@/lib/cx";
import { formatCount } from "@/lib/format";

/** Pages of a long table. A step that cannot be taken is plain text, never a dead button. */
export function Pager({
  page,
  pageSize,
  total,
  hrefFor,
  noun,
  nounOne,
}: {
  page: number;
  pageSize: number;
  total: number;
  hrefFor: (page: number) => string;
  /** What is being counted, plural: "players". */
  noun: string;
  /** The same for exactly one: "player". */
  nounOne: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  const step = (to: number, label: string, icon: "prev" | "next") => {
    const inner = (
      <>
        {icon === "prev" ? <ChevronLeft size={15} strokeWidth={1.75} aria-hidden /> : null}
        {label}
        {icon === "next" ? <ChevronRight size={15} strokeWidth={1.75} aria-hidden /> : null}
      </>
    );
    return to < 1 || to > pages ? (
      <span className={cx(buttonClass("quiet", "sm"), "cursor-default text-ink-3 hover:bg-transparent hover:text-ink-3")} aria-disabled="true">
        {inner}
      </span>
    ) : (
      <Link href={hrefFor(to)} className={buttonClass("secondary", "sm")} rel={icon}>
        {inner}
      </Link>
    );
  };
  return (
    <nav aria-label={`Pages of ${noun}`} className="flex flex-wrap print:hidden items-center justify-between gap-3">
      <p className="text-[13px] text-ink-2" data-testid="pager-range">
        <span className="font-mono">{formatCount(first)}</span> to <span className="font-mono">{formatCount(last)}</span> of{" "}
        <span className="font-mono">{formatCount(total)}</span> {total === 1 ? nounOne : noun}
      </p>
      <div className="flex items-center gap-2">
        {step(page - 1, "Previous", "prev")}
        <span className="px-1 text-[13px] text-ink-2">
          Page <span className="font-mono">{formatCount(page)}</span> of <span className="font-mono">{formatCount(pages)}</span>
        </span>
        {step(page + 1, "Next", "next")}
      </div>
    </nav>
  );
}

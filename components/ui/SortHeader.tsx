import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { cx } from "@/lib/cx";

/** A column heading that sorts on click (DESIGN.md 6, Table). The arrow shows only on the sorted column. */
export function SortHeader({
  label,
  href,
  direction,
  numeric,
}: {
  label: string;
  /** Where a click goes: the same table, sorted by this column. */
  href: string;
  /** Set when the table is sorted by this column now. */
  direction?: "asc" | "desc";
  numeric?: boolean;
}) {
  const Arrow = direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <th scope="col" className={numeric ? "num" : undefined} aria-sort={direction ? (direction === "asc" ? "ascending" : "descending") : "none"}>
      <Link href={href} className={cx("inline-flex items-center gap-1 hover:text-ink", direction && "text-ink")}>
        {label}
        {direction ? <Arrow size={12} strokeWidth={2} aria-hidden /> : null}
      </Link>
    </th>
  );
}

import Link from "next/link";
import { cx } from "@/lib/cx";

export interface Segment {
  label: string;
  href: string;
  current: boolean;
}

/**
 * A short row of choices where one is always chosen. Each is a link, so the choice lives in the address.
 * On a narrow screen a row too long for it scrolls inside itself, and never pushes the page wide.
 */
export function Segmented({ label, segments, testId }: { label: string; segments: readonly Segment[]; testId?: string }) {
  return (
    <nav aria-label={label} data-testid={testId} className="inline-flex max-w-full overflow-x-auto overflow-y-hidden print:hidden rounded-panel border border-rule-strong bg-sheet">
      {segments.map((s) => (
        <Link
          key={s.href}
          href={s.href}
          scroll={false}
          aria-current={s.current ? "true" : undefined}
          className={cx(
            "flex h-10 items-center border-l border-rule px-3 text-[13px] font-medium whitespace-nowrap first:border-l-0",
            s.current ? "bg-blue-soft text-blue" : "text-ink-2 hover:bg-sheet-2 hover:text-ink",
          )}
        >
          {s.label}
        </Link>
      ))}
    </nav>
  );
}

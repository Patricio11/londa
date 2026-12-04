import Link from "next/link";
import { Clock } from "lucide-react";
import type { ReactNode } from "react";
import { LockTag } from "@/components/ui/LockTag";
import { cx } from "@/lib/cx";
import type { RowView } from "@/lib/work/view";

/**
 * The core unit (DESIGN.md 6). From the left: the margin with its marks, the player code, the
 * reason line, the level word, last active, and what can be done. The whole row opens the
 * player page, except for someone who may not open one: for them it is plain text.
 */
export function PlayerRow({
  row,
  href,
  owner,
  action,
}: {
  row: RowView;
  /** Where the row leads. Null for a role that may not open player pages. */
  href: string | null;
  owner?: ReactNode;
  action?: ReactNode;
}) {
  const first = row.reasons[0];
  const more = row.reasons.length - 1;
  const tone = row.list === "keep" ? "bg-ochre" : "bg-clay";
  const code = <span className="font-mono text-[13px] font-medium">{row.code}</span>;
  return (
    <li
      data-testid="player-row"
      data-code={row.code}
      data-level={row.level}
      data-comparison={row.comparison ? "true" : undefined}
      className={cx("@container relative flex min-h-11 items-stretch border-b border-rule last:border-b-0", href && "hover:bg-sheet-2/60", row.comparison && "text-ink-3")}
    >
      {/* The margin: one mark for each step of the level. */}
      <div className="flex w-7 shrink-0 flex-col items-center gap-1 bg-sheet-2 pt-3.5" aria-hidden="true">
        <span className="flex gap-[3px]">
          {Array.from({ length: row.ticks }, (_, i) => (
            <span key={i} className={cx("h-3 w-[3px] rounded-full", row.comparison ? "bg-rule-strong" : tone)} />
          ))}
        </span>
        {row.clock?.state === "overdue" || row.clock?.state === "due_today" ? (
          <Clock size={12} strokeWidth={2} className={row.overdue ? "text-clay" : "text-ink-2"} />
        ) : null}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-1 px-4 py-2.5 @[960px]:flex-row @[960px]:items-center">
        <div className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-0.5 @[960px]:flex-row @[960px]:items-baseline">
          <div className="flex shrink-0 items-center gap-2 @[960px]:w-[88px]">
            {href ? (
              // The link is stretched over the row. Buttons sit above it.
              <Link href={href} prefetch={false} className="after:absolute after:inset-0 hover:text-blue">
                {code}
              </Link>
            ) : (
              code
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="leading-[1.45]" data-testid="reason-line">
              {first ? (
                <>
                  {first.text}
                  {more > 0 ? <span className="ml-2 text-[12px] whitespace-nowrap text-ink-3">+{more} more</span> : null}
                </>
              ) : row.list === "protect" ? (
                <span className="text-ink-3">The reasons are for the protection officer.</span>
              ) : null}
            </p>
            {/* The deadline for a first action, under the reason it is about. */}
            {row.clock ? (
              <span
                data-testid="row-clock"
                data-state={row.clock.state}
                className={cx(
                  "text-[13px]",
                  row.clock.state === "overdue" ? "font-semibold text-clay" : row.clock.state === "due_today" ? "font-semibold text-ink" : "text-ink-3",
                )}
              >
                {row.clock.words}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
          <span className="font-medium @[960px]:w-[78px]" data-testid="level-word">
            {row.levelLabel}
          </span>
          {row.lockReason ? <span className="relative z-10"><LockTag reason={row.lockReason} /></span> : null}
          {row.lastActive ? <span className="text-ink-3 @[960px]:w-[150px]">Last active {row.lastActive}</span> : null}
          {owner ? <span className="relative z-10">{owner}</span> : null}
          {action ? <span className="relative z-10 flex items-center @[960px]:min-w-[132px] @[960px]:justify-end">{action}</span> : null}
        </div>
      </div>
    </li>
  );
}

export function RowList({ children, label }: { children: ReactNode; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-col">
      {children}
    </ul>
  );
}

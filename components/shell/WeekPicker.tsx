"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { ICON_BUTTON_CLASS } from "@/components/ui/IconButton";
import { weekLabel } from "@/lib/format";
import { parseWeekId, shiftWeek, type Week } from "@/lib/week";

/** Moves every screen to an earlier run. The week lives in the address, so it can be shared. */
export function WeekPicker({ currentWeekId }: { currentWeekId: string }) {
  const pathname = usePathname();
  const asked = useSearchParams().get("week");
  const current = parseWeekId(currentWeekId);
  if (!current) return null;
  const parsed = parseWeekId(asked);
  const week: Week = parsed && parsed.monday <= current.monday ? parsed : current;
  const label = weekLabel(week);
  const previous = shiftWeek(week, -1);
  const next = shiftWeek(week, 1);
  const atCurrent = week.monday >= current.monday;
  const hrefFor = (w: Week) => (w.id === current.id ? pathname : `${pathname}?week=${w.id}`);

  return (
    <div className="flex items-center gap-1" data-testid="week-picker">
      <Link href={hrefFor(previous)} aria-label="Previous week" className={ICON_BUTTON_CLASS} scroll={false}>
        <ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true" />
      </Link>
      <div className="text-[14px] font-medium whitespace-nowrap" aria-live="polite" data-testid="week-label">
        {label.week} <span className="font-normal text-ink-2">· {label.range}</span>
      </div>
      {atCurrent ? (
        <span
          role="link"
          aria-disabled="true"
          aria-label="Next week. This is the current week."
          className={ICON_BUTTON_CLASS + " cursor-not-allowed opacity-40 hover:bg-transparent"}
        >
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
        </span>
      ) : (
        <Link href={hrefFor(next)} aria-label="Next week" className={ICON_BUTTON_CLASS} scroll={false}>
          <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

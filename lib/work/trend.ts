// The Desk's line of weeks: how many players each scored week put on Keep and on Protect, read
// from the stored runs. A week never scored is a gap, not a zero.

import { sql } from "@/db/client";
import type { RunStats } from "@/lib/run/run";
import { shiftWeek, type Week } from "@/lib/week";

export interface WeekCount {
  week: Week;
  keep: number | null;
  protect: number | null;
}

/** The `count` weeks up to and including `newest`, oldest first. */
export async function weeklyCounts(orgId: string, newest: Week, count: number): Promise<WeekCount[]> {
  const weeks = Array.from({ length: count }, (_, i) => shiftWeek(newest, i - count + 1));
  const rows = await sql<Array<{ week_id: string; stats: RunStats }>>`
    select week_id, stats from runs where org_id = ${orgId} and week_id = any(${weeks.map((w) => w.id)})`;
  const byWeek = new Map(rows.map((r) => [r.week_id, r.stats]));
  const out = weeks.map((week) => {
    const stats = byWeek.get(week.id);
    return {
      week,
      keep: stats ? stats.keep.likely + stats.keep.very_likely : null,
      protect: stats ? stats.protect.watch + stats.protect.concern + stats.protect.act_now : null,
    };
  });
  // Leading weeks from before the data began say nothing: they are left off.
  const first = out.findIndex((w) => w.keep !== null);
  return first < 0 ? [] : out.slice(first);
}

// Active players (ROADMAP.md Phase 15): how many of an operator's players placed a bet in the 30
// days to a month's end. Counted in the operator's own scope, from its own files, and kept as a
// number. A plan goes by the average of the newest three months.

import { sql } from "@/db/client";
import { ACTIVE_DAYS, AVERAGE_OVER } from "@/lib/billing/words";
import { monthBefore, type Month } from "@/lib/pack/month";
import { localDayOf, startOfLocalDay } from "@/lib/week";

/** A month's count is taken again each day for this many days after it ends, for files that arrive late. */
export const RECOUNT_DAYS = 10;

async function countMonth(orgId: string, month: Month): Promise<number | null> {
  const from = startOfLocalDay(month.last - ACTIVE_DAYS + 1).toISOString();
  const to = startOfLocalDay(month.last + 1).toISOString();
  const [row] = await sql<Array<{ n: number; any: boolean }>>`
    select (select count(distinct player_code)::int from bets where org_id = ${orgId} and placed_at >= ${from}::timestamptz and placed_at < ${to}::timestamptz) as n,
           exists (select 1 from bets where org_id = ${orgId} and placed_at < ${to}::timestamptz) as any`;
  // Before the operator's first bet there is nothing to count, and a nought would pull the average down.
  return row?.any ? row.n : null;
}

/**
 * Counts the months that have ended and are not counted yet (the newest three), and counts the
 * month just ended again once a day while late files may still arrive. Returns how many it counted.
 */
export async function countUsage(orgId: string, now: Date): Promise<number> {
  const today = localDayOf(now);
  const months: Month[] = [];
  let day = today;
  for (let i = 0; i < AVERAGE_OVER; i++) {
    const m = monthBefore(day);
    months.push(m);
    day = m.first;
  }
  const held = await sql<Array<{ month: string; counted_at: string }>>`select month, counted_at from usage_months where org_id = ${orgId} and month = any(${months.map((m) => m.id)})`;
  let counted = 0;
  for (const month of months) {
    const row = held.find((h) => h.month === month.id);
    const stale = row && today - month.last <= RECOUNT_DAYS && now.getTime() - new Date(row.counted_at).getTime() >= 24 * 3600_000;
    if (row && !stale) continue;
    const n = await countMonth(orgId, month);
    if (n === null) continue;
    await sql`
      insert into usage_months (org_id, month, active_players, counted_at) values (${orgId}, ${month.id}, ${n}, ${now.toISOString()}::timestamptz)
      on conflict (org_id, month) do update set active_players = excluded.active_players, counted_at = excluded.counted_at`;
    counted += 1;
  }
  return counted;
}

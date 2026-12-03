// Protect results: counts of actions and the time to the first one, and nothing else. There is
// no comparison group here and no claim about what an action did (Rule 5).

import { sql } from "@/db/client";
import { median } from "@/lib/results/compare";
import { scoredWeeks } from "@/lib/results/keep";
import type { Week } from "@/lib/week";

export interface ProtectWeekResult {
  week: Week;
  players: number;
  byLevel: { watch: number; concern: number; act_now: number };
  /** Players with at least one action recorded for the week. */
  actedOn: number;
  actions: number;
  byAction: Record<string, number>;
  /** From the Monday the list was ready to the first action about a player, in milliseconds. */
  medianToFirstMs: number | null;
  longestToFirstMs: number | null;
}

export async function protectResults(orgId: string, weeks: number): Promise<ProtectWeekResult[]> {
  const scored = await scoredWeeks(orgId, weeks);
  const out: ProtectWeekResult[] = [];
  for (const { week, run } of scored) {
    const [levels, actions] = await Promise.all([
      sql<Array<{ protect_level: string; n: number }>>`
        select protect_level, count(*)::int as n from run_players
        where org_id = ${orgId} and run_id = ${run.id} and protect_level <> 'none' group by protect_level`,
      sql<Array<{ player_code: string; action: string; at: string }>>`
        select a.player_code, a.action, a.at from actions a
        join run_players rp on rp.org_id = a.org_id and rp.run_id = ${run.id} and rp.player_code = a.player_code and rp.protect_level <> 'none'
        where a.org_id = ${orgId} and a.week_id = ${week.id} order by a.at`,
    ]);
    const byLevel = { watch: 0, concern: 0, act_now: 0 };
    for (const l of levels) if (l.protect_level in byLevel) byLevel[l.protect_level as keyof typeof byLevel] = l.n;
    const first = new Map<string, number>();
    const byAction: Record<string, number> = {};
    for (const a of actions) {
      byAction[a.action] = (byAction[a.action] ?? 0) + 1;
      if (!first.has(a.player_code)) first.set(a.player_code, Math.max(0, new Date(a.at).getTime() - week.start.getTime()));
    }
    const waits = [...first.values()];
    out.push({
      week,
      players: byLevel.watch + byLevel.concern + byLevel.act_now,
      byLevel,
      actedOn: first.size,
      actions: actions.length,
      byAction,
      medianToFirstMs: median(waits),
      longestToFirstMs: waits.length === 0 ? null : Math.max(...waits),
    });
  }
  return out;
}

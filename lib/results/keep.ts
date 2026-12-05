// Keep results, read from stored records every time: who was on Keep in each scored week, which
// of them were open to contact and which were in the comparison group, who was contacted, and
// who placed a bet in the days from the week's Monday that count as kept: 14 unless something
// else was agreed with the operator (Phase 13). Nothing here is a stored figure.

import { sql } from "@/db/client";
import type { RunRecord } from "@/db/queries/work";
import { loadStandings, refusals, standingOf } from "@/lib/guard/standing";
import { OUTCOME_DAYS, type WeekCounts } from "@/lib/results/compare";
import { dayFromIso, isoOfDay, type LocalDay, parseWeekId, type Week } from "@/lib/week";

export interface KeepWeekResult extends WeekCounts {
  week: Week;
  /** The days from the week's Monday in which a bet counts as kept, as agreed with the operator. */
  days: number;
  /** The last of those days. */
  endsOn: LocalDay;
  /** True when the data reaches the last of those days. Until then the outcome is not known. */
  complete: boolean;
}

/** What "kept" means for this operator: a bet within this many days. 14 unless the platform owner recorded another agreement. */
export async function keptDaysOf(orgId: string): Promise<number> {
  const [row] = await sql<Array<{ kept_days: number }>>`select kept_days from orgs where id = ${orgId}`;
  return row?.kept_days ?? OUTCOME_DAYS;
}

/** Scored weeks, newest first. */
export async function scoredWeeks(orgId: string, limit: number): Promise<Array<{ week: Week; run: RunRecord }>> {
  const rows = await sql<Array<{ id: string; week_id: string; as_of: string; rule_set_version: number; players_scored: number; first_scored_at: string; ran_at: string }>>`
    select id, week_id, as_of::text as as_of, rule_set_version, players_scored, first_scored_at, ran_at from runs
    where org_id = ${orgId} order by as_of desc limit ${limit}`;
  const out: Array<{ week: Week; run: RunRecord }> = [];
  for (const r of rows) {
    const week = parseWeekId(r.week_id);
    if (week) out.push({ week, run: { id: r.id, weekId: r.week_id, asOf: r.as_of, ruleSetVersion: r.rule_set_version, playersScored: r.players_scored, firstScoredAt: new Date(r.first_scored_at), ranAt: new Date(r.ran_at), reopenedUntil: null } });
  }
  return out;
}

/** The last day the files hold anything for. Null with no data. */
export async function newestDataDay(orgId: string): Promise<string | null> {
  const [row] = await sql<Array<{ newest: string | null }>>`select max(day)::text as newest from player_days where org_id = ${orgId}`;
  return row?.newest ?? null;
}

export async function keepWeekResult(orgId: string, week: Week, run: RunRecord, dataTo: LocalDay | null, now: Date, keptDays?: number): Promise<KeepWeekResult> {
  const days = keptDays ?? (await keptDaysOf(orgId));
  const endsOn = week.monday + days - 1;
  const [onKeep, contacted, betAgain, deposited, standings] = await Promise.all([
    sql<Array<{ player_code: string }>>`
      select player_code from run_players where org_id = ${orgId} and run_id = ${run.id} and keep_level <> 'none'`,
    sql<Array<{ player_code: string }>>`
      select distinct player_code from contacts where org_id = ${orgId} and week_id = ${week.id}`,
    sql<Array<{ player_code: string }>>`
      select distinct player_code from player_days
      where org_id = ${orgId} and bet_count > 0 and day >= ${isoOfDay(week.monday)}::date and day <= ${isoOfDay(endsOn)}::date`,
    sql<Array<{ player_code: string; cents: number }>>`
      select player_code, sum(dep_cents)::bigint as cents from player_days
      where org_id = ${orgId} and dep_cents > 0 and day >= ${isoOfDay(week.monday)}::date and day <= ${isoOfDay(endsOn)}::date
      group by player_code`,
    loadStandings(orgId, { week, runId: run.id, now }),
  ]);
  const wasContacted = new Set(contacted.map((r) => r.player_code));
  const bet = new Set(betAgain.map((r) => r.player_code));
  const deposits = new Map(deposited.map((r) => [r.player_code, Number(r.cents)]));
  const result: KeepWeekResult = {
    week, days, endsOn, complete: dataTo !== null && dataTo >= endsOn,
    open: { players: 0, betAgain: 0, contacted: 0, deposits: [] },
    comparison: { players: 0, betAgain: 0, deposits: [] },
  };
  for (const { player_code: code } of onKeep) {
    const refused = refusals(standingOf(standings, code));
    if (refused.length === 0) {
      result.open.players += 1;
      if (bet.has(code)) result.open.betAgain += 1;
      if (wasContacted.has(code)) result.open.contacted += 1;
      result.open.deposits!.push(deposits.get(code) ?? 0);
    } else if (refused.length === 1 && refused[0] === "comparison_group") {
      result.comparison.players += 1;
      if (bet.has(code)) result.comparison.betAgain += 1;
      result.comparison.deposits!.push(deposits.get(code) ?? 0);
    }
    // Everyone else on Keep is locked or has no consent: in neither group.
  }
  return result;
}

/** Every scored week's result, newest first. */
export async function keepResults(orgId: string, now: Date, weeks: number): Promise<{ weeks: KeepWeekResult[]; dataTo: LocalDay | null; days: number }> {
  const [scored, newest, days] = await Promise.all([scoredWeeks(orgId, weeks), newestDataDay(orgId), keptDaysOf(orgId)]);
  const dataTo = newest ? dayFromIso(newest) : null;
  const out: KeepWeekResult[] = [];
  for (const { week, run } of scored) out.push(await keepWeekResult(orgId, week, run, dataTo, now, days));
  return { weeks: out, dataTo, days };
}

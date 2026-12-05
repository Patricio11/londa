// A protection officer's verdicts on Protect flags (ROADMAP.md Phase 13): right, noise, or not
// sure. An entry is never edited. A changed mind is a new entry, and the newest one for a flag
// is the one that counts. The pilot's tuning rests on these.

import { sql } from "@/db/client";
import type { Tally, Verdict } from "@/lib/pilot/words";

export interface VerdictRecord {
  verdict: Verdict;
  note: string | null;
  by: string;
  at: Date;
}

export const flagKey = (code: string, signalId: string): string => `${code}\n${signalId}`;

/** The newest verdict on each flag of one week, by player code and signal. */
export async function verdictsOfWeek(orgId: string, weekId: string): Promise<Map<string, VerdictRecord>> {
  const rows = await sql<Array<{ player_code: string; signal_id: string; verdict: Verdict; note: string | null; by_label: string; at: string }>>`
    select distinct on (player_code, signal_id) player_code, signal_id, verdict, note, by_label, at from verdicts
    where org_id = ${orgId} and week_id = ${weekId} order by player_code, signal_id, id desc`;
  return new Map(rows.map((r) => [flagKey(r.player_code, r.signal_id), { verdict: r.verdict, note: r.note, by: r.by_label, at: new Date(r.at) }]));
}

/** The rule set version a Protect flag was raised with. Null when that player has no such flag that week. */
export async function flagVersion(orgId: string, weekId: string, code: string, signalId: string): Promise<number | null> {
  const [row] = await sql<Array<{ version: number }>>`
    select r.rule_set_version as version from flags f join runs r on r.id = f.run_id
    where f.org_id = ${orgId} and r.week_id = ${weekId} and f.player_code = ${code} and f.signal_id = ${signalId} and f.list = 'protect' and not f.silenced`;
  return row?.version ?? null;
}

export async function saveVerdict(o: { orgId: string; weekId: string; code: string; signalId: string; verdict: Verdict; note: string | null; version: number; member: { id: string; displayName: string }; now: Date }): Promise<void> {
  await sql`
    insert into verdicts (org_id, week_id, player_code, signal_id, verdict, note, rule_set_version, by_member_id, by_label, at)
    values (${o.orgId}, ${o.weekId}, ${o.code}, ${o.signalId}, ${o.verdict}, ${o.note}, ${o.version}, ${o.member.id}, ${o.member.displayName}, ${o.now.toISOString()}::timestamptz)`;
}

/**
 * Every Protect flag still on record, by signal and by the version of the rules that raised it,
 * with how its newest verdict fell. A verdict on a flag that a later scoring took away is not counted.
 */
export async function judgedTallies(orgId: string): Promise<{ tallies: Tally[]; weeks: number }> {
  const rows = await sql<Array<{ signal_id: string; version: number; flagged: number; right_n: number; noise_n: number; unsure_n: number }>>`
    with latest as (
      select distinct on (week_id, player_code, signal_id) week_id, player_code, signal_id, verdict from verdicts
      where org_id = ${orgId} order by week_id, player_code, signal_id, id desc)
    select f.signal_id, r.rule_set_version as version, count(*)::int as flagged,
      count(*) filter (where l.verdict = 'right')::int as right_n,
      count(*) filter (where l.verdict = 'noise')::int as noise_n,
      count(*) filter (where l.verdict = 'unsure')::int as unsure_n
    from flags f join runs r on r.id = f.run_id
    left join latest l on l.week_id = r.week_id and l.player_code = f.player_code and l.signal_id = f.signal_id
    where f.org_id = ${orgId} and f.list = 'protect' and not f.silenced
    group by f.signal_id, r.rule_set_version order by f.signal_id, r.rule_set_version`;
  const [weeks] = await sql<Array<{ n: number }>>`
    select count(distinct v.week_id)::int as n from verdicts v
    where v.org_id = ${orgId} and exists (
      select 1 from flags f join runs r on r.id = f.run_id
      where f.org_id = v.org_id and r.week_id = v.week_id and f.player_code = v.player_code and f.signal_id = v.signal_id and f.list = 'protect' and not f.silenced)`;
  return {
    tallies: rows.map((r) => ({ signalId: r.signal_id, version: r.version, flagged: r.flagged, right: r.right_n, noise: r.noise_n, unsure: r.unsure_n })),
    weeks: weeks?.n ?? 0,
  };
}

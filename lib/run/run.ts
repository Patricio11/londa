// The weekly run (ROADMAP.md Phase 3): for one week, score every active player and store the
// flags with the rule set version. A week's lists are built from the data up to the Sunday
// before it. Running a week again replaces what was stored for it, until the week is frozen
// (lib/run/frozen.ts): after that it is left exactly as it stands.

import type { TransactionSql } from "postgres";
import { sql } from "@/db/client";
import { DEFAULT_RULE_SET, type RuleSet, upgradeRuleSet } from "@/lib/engine/rules";
import { scorePlayer, skippedSignals } from "@/lib/engine/score";
import type { SignalId } from "@/lib/engine/types";
import { writeBaselines } from "@/lib/model/rebuild";
import { loadFacts } from "@/lib/run/facts";
import { isFrozen } from "@/lib/run/frozen";
import { dayFromIso, isoOfDay, type LocalDay, parseWeekId, shiftWeek, type Week, weekOfDay } from "@/lib/week";

/** Weeks scored behind the newest one: enough to cover the 90 days quiet after harm looks back. */
export const BACKFILL_WEEKS = 13;

export interface RunStats {
  flaggedBySignal: Partial<Record<SignalId, number>>;
  keep: { likely: number; very_likely: number };
  protect: { watch: number; concern: number; act_now: number };
  /** Players with a Keep signal that quiet after harm silenced (Rule 5). */
  silencedPlayers: number;
  skipped: Array<{ signalId: SignalId; why: string }>;
}

export interface RunSummary {
  runId: string;
  weekId: string;
  asOf: string;
  ruleSetVersion: number;
  playersScored: number;
  stats: RunStats;
  /** Players this run locked for the first time, or again after a release. */
  newLocks: number;
  /** True when the week was frozen and so was left as it stood: nothing was scored or written. */
  frozen: boolean;
}

/** The newest rule set of the operator. The shipped defaults are stored as version 1 the first time. */
export async function currentRuleSet(tx: typeof sql, orgId: string, now: Date): Promise<{ id: string; rules: RuleSet }> {
  const [found] = await tx<Array<{ id: string; document: RuleSet }>>`
    select id, document from rule_sets where org_id = ${orgId} order by version desc limit 1`;
  if (found) {
    // A rule set stored before Londa knew every game gets the new signals as its next version.
    const upgraded = upgradeRuleSet(found.document);
    if (!upgraded) return { id: found.id, rules: found.document };
    const version = found.document.version + 1;
    const rules = { ...upgraded.rules, version };
    const [made] = await tx<Array<{ id: string }>>`
      insert into rule_sets (org_id, version, document, note, created_at)
      values (${orgId}, ${version}, ${JSON.stringify(rules)}::jsonb, 'Londa added the every-game signals.', ${now.toISOString()}::timestamptz)
      returning id`;
    await tx`
      insert into audit_log (org_id, actor_member_id, actor_label, action, subject_type, subject_id, reason, meta, at)
      values (${orgId}, null, 'Londa', 'rules.changed', 'rule_set', ${`version ${version}`}, 'Londa added the every-game signals.',
        ${JSON.stringify({ version, from: found.document.version, changes: upgraded.added })}::jsonb, ${now.toISOString()}::timestamptz)`;
    return { id: made!.id, rules };
  }
  const [made] = await tx<Array<{ id: string }>>`
    insert into rule_sets (org_id, version, document, note, created_at)
    values (${orgId}, ${DEFAULT_RULE_SET.version}, ${JSON.stringify(DEFAULT_RULE_SET)}::jsonb, 'The defaults shipped with Londa.', ${now.toISOString()}::timestamptz)
    returning id`;
  return { id: made!.id, rules: DEFAULT_RULE_SET };
}

/** The day a week's lists are built from: the Sunday before its Monday. */
export function asOfFor(week: Week): LocalDay {
  return week.monday - 1;
}

export interface PlayerRow { player_code: string; keep_level: string; protect_level: string; keep_silenced: boolean }
export interface FlagRow { player_code: string; list: string; signal_id: string; values: string; observed_on: string; silenced: boolean }
export interface ScoredWeek { playersScored: number; stats: RunStats; playerRows: PlayerRow[]; flagRows: FlagRow[] }

/**
 * Scores one week under a rule set and writes nothing. The weekly run stores what this returns.
 * The Rules screen calls it with a rule set that has not been saved, to show what would change.
 */
export async function scoreWeek(tx: TransactionSql, orgId: string, week: Week, rules: RuleSet): Promise<ScoredWeek> {
  const asOf = asOfFor(week);
  const asOfIso = isoOfDay(asOf);
  const loaded = await loadFacts(tx, orgId, asOf, rules.quietAfterHarmDays);

  // Harm in earlier runs: at Concern or Act now in any week inside the quiet-after-harm period.
  const harmed = new Set(
    (
      await tx<Array<{ player_code: string }>>`
        select distinct rp.player_code
        from run_players rp join runs r on r.id = rp.run_id
        where rp.org_id = ${orgId} and rp.protect_level in ('concern', 'act_now')
          and r.as_of < ${asOfIso}::date and r.as_of > ${asOfIso}::date - ${rules.quietAfterHarmDays}::int`
    ).map((r) => r.player_code),
  );

  // A lock that was open at any time inside the period counts as harm in the recent past too,
  // however long ago the flags were: an unreleased lock keeps the player off Keep.
  for (const r of await tx<Array<{ player_code: string }>>`
    select distinct player_code from locks
    where org_id = ${orgId} and since <= ${asOfIso}::date
      and (ended_at is null or ended_at > (${asOfIso}::date - ${rules.quietAfterHarmDays}::int))`) {
    harmed.add(r.player_code);
  }

  const stats: RunStats = {
    flaggedBySignal: {},
    keep: { likely: 0, very_likely: 0 },
    protect: { watch: 0, concern: 0, act_now: 0 },
    silencedPlayers: 0,
    skipped: skippedSignals(rules, loaded.hasLimitsFile, loaded.hasSessionsFile),
  };
  const playerRows: PlayerRow[] = [];
  const flagRows: FlagRow[] = [];

  for (const [code, facts] of loaded.facts) {
    const withinPeriod = harmed.has(code) || (loaded.snapshots.get(code)?.lockedWithin ?? false);
    const score = scorePlayer(facts, rules, loaded.context, { withinPeriod });
    if (score.keep.length + score.protect.length + score.silenced.length === 0) continue;
    playerRows.push({ player_code: code, keep_level: score.keepLevel, protect_level: score.protectLevel, keep_silenced: score.silenced.length > 0 });
    if (score.keepLevel !== "none") stats.keep[score.keepLevel] += 1;
    if (score.protectLevel !== "none") stats.protect[score.protectLevel] += 1;
    if (score.silenced.length > 0) stats.silencedPlayers += 1;
    const add = (list: string, silenced: boolean) => (r: (typeof score.keep)[number]) => {
      flagRows.push({ player_code: code, list, signal_id: r.signalId, values: JSON.stringify(r.values), observed_on: isoOfDay(r.observedOn), silenced });
      if (!silenced) stats.flaggedBySignal[r.signalId] = (stats.flaggedBySignal[r.signalId] ?? 0) + 1;
    };
    score.keep.forEach(add("keep", false));
    score.protect.forEach(add("protect", false));
    score.silenced.forEach(add("keep", true));
  }
  return { playersScored: loaded.facts.size, stats, playerRows, flagRows };
}

export async function runWeek(orgId: string, week: Week, now: Date): Promise<RunSummary> {
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`londa.run.${orgId}`}))`;
    const { id: ruleSetId, rules } = await currentRuleSet(tx as unknown as typeof sql, orgId, now);
    const asOf = asOfFor(week);
    const asOfIso = isoOfDay(asOf);

    // A frozen week is not scored again: its lists, its reasons and its rule set stay as staff saw them.
    const [stored] = await tx<Array<{ id: string; as_of: string; rule_set_version: number; players_scored: number; stats: RunStats; first_scored_at: string; reopened_until: string | null }>>`
      select id, as_of::text as as_of, rule_set_version, players_scored, stats, first_scored_at, reopened_until from runs where org_id = ${orgId} and week_id = ${week.id}`;
    if (stored && isFrozen(new Date(stored.first_scored_at), now, stored.reopened_until ? new Date(stored.reopened_until) : null)) {
      return { runId: stored.id, weekId: week.id, asOf: stored.as_of, ruleSetVersion: stored.rule_set_version, playersScored: stored.players_scored, stats: stored.stats, newLocks: 0, frozen: true };
    }

    const [have] = await tx<Array<{ n: number }>>`select count(*)::int as n from player_baselines where org_id = ${orgId} and as_of = ${asOfIso}::date`;
    if (!have || have.n === 0) await writeBaselines(tx, orgId, asOfIso);

    const { playersScored, stats, playerRows, flagRows } = await scoreWeek(tx, orgId, week, rules);

    const [run] = await tx<Array<{ id: string }>>`
      insert into runs (org_id, week_id, as_of, rule_set_id, rule_set_version, players_scored, stats, ran_at, first_scored_at)
      values (${orgId}, ${week.id}, ${asOfIso}::date, ${ruleSetId}, ${rules.version}, ${playersScored}, ${JSON.stringify(stats)}::jsonb, ${now.toISOString()}::timestamptz, ${now.toISOString()}::timestamptz)
      on conflict (org_id, week_id) do update set
        as_of = excluded.as_of, rule_set_id = excluded.rule_set_id, rule_set_version = excluded.rule_set_version,
        players_scored = excluded.players_scored, stats = excluded.stats, ran_at = excluded.ran_at
      returning id`;
    const runId = run!.id;
    await tx`delete from flags where run_id = ${runId}`;
    await tx`delete from run_players where run_id = ${runId}`;

    for (let i = 0; i < playerRows.length; i += 2000) {
      const batch = playerRows.slice(i, i + 2000).map((r) => ({ ...r, org_id: orgId, run_id: runId }));
      await tx`insert into run_players ${tx(batch, "org_id", "run_id", "player_code", "keep_level", "protect_level", "keep_silenced")}`;
    }
    for (let i = 0; i < flagRows.length; i += 2000) {
      const batch = flagRows.slice(i, i + 2000).map((r) => ({ ...r, org_id: orgId, run_id: runId }));
      await tx`insert into flags ${tx(batch, "org_id", "run_id", "player_code", "list", "signal_id", "values", "observed_on", "silenced")}`;
    }

    // The lock (Phase 5): a player at Concern or Act now is locked, and stays locked until a protection
    // officer releases it. An open lock is carried forward. A new one is made only for harm newer than
    // anything an earlier lock already covered, so scoring an old week again never undoes a release.
    await tx`
      update locks l set
        last_harm_as_of = greatest(l.last_harm_as_of, ${asOfIso}::date),
        since = least(l.since, ${asOfIso}::date),
        level = case when l.level = 'act_now' or rp.protect_level = 'act_now' then 'act_now' else 'concern' end
      from run_players rp
      where rp.run_id = ${runId} and rp.protect_level in ('concern', 'act_now')
        and l.org_id = ${orgId} and l.player_code = rp.player_code and l.kind = 'protect' and l.ended_at is null`;
    const locked = await tx<Array<{ player_code: string; level: string }>>`
      insert into locks (org_id, player_code, kind, level, since, last_harm_as_of, created_at)
      select ${orgId}::uuid, rp.player_code, 'protect', rp.protect_level, ${asOfIso}::date, ${asOfIso}::date, ${now.toISOString()}::timestamptz
      from run_players rp
      where rp.run_id = ${runId} and rp.protect_level in ('concern', 'act_now')
        and not exists (
          select 1 from locks l where l.org_id = ${orgId} and l.player_code = rp.player_code and l.kind = 'protect'
            and (l.ended_at is null or l.last_harm_as_of >= ${asOfIso}::date)
        )
      returning player_code, level`;
    // Nobody presses a button to lock a player at Concern: the rules do it. The audit log says so, by name.
    if (locked.length > 0) {
      const rows = locked.map((l) => ({
        org_id: orgId, actor_label: "Londa", action: "lock.placed", subject_type: "player", subject_id: l.player_code,
        reason: `Locked by the rules: at ${l.level === "act_now" ? "Act now" : "Concern"} in the lists for Week ${week.week}, rule set version ${rules.version}.`,
        at: now.toISOString(),
      }));
      await tx`insert into audit_log ${tx(rows, "org_id", "actor_label", "action", "subject_type", "subject_id", "reason", "at")}`;
    }

    return { runId, weekId: week.id, asOf: asOfIso, ruleSetVersion: rules.version, playersScored, stats, newLocks: locked.length, frozen: false };
  }) as Promise<RunSummary>;
}

/** The newest week that can be scored: the one whose Sunday-before the data has reached. Null with no data. */
export async function newestRunnableWeek(orgId: string): Promise<Week | null> {
  const [row] = await sql<Array<{ newest: string | null }>>`select max(day)::text as newest from player_days where org_id = ${orgId}`;
  if (!row?.newest) return null;
  return weekOfDay(dayFromIso(row.newest) + 1);
}

/**
 * Scores the newest week and the weeks behind it, oldest first, so each week can see the harm
 * recorded in the weeks before it. Weeks from before the data begins are left out.
 */
export async function runRecentWeeks(orgId: string, now: Date, weeks = BACKFILL_WEEKS, onWeek?: (done: number, total: number) => void): Promise<RunSummary[]> {
  const newest = await newestRunnableWeek(orgId);
  if (!newest) return [];
  const [row] = await sql<Array<{ oldest: string }>>`select min(day)::text as oldest from player_days where org_id = ${orgId}`;
  const oldest = dayFromIso(row!.oldest);
  const due: Week[] = [];
  for (let back = weeks; back >= 0; back--) {
    const week = shiftWeek(newest, -back);
    if (asOfFor(week) >= oldest) due.push(week);
  }
  // Each week is its own transaction. Stopped part way, the weeks already scored stand, and
  // scoring them again from the start gives the same lists.
  const out: RunSummary[] = [];
  for (const week of due) {
    onWeek?.(out.length, due.length);
    out.push(await runWeek(orgId, week, now));
  }
  return out;
}

export function weekFromId(id: string): Week {
  const week = parseWeekId(id);
  if (!week) throw new Error(`"${id}" is not a week. Write it like 2026-W49.`);
  return week;
}

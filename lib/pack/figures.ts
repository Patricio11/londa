// Every figure in the evidence pack, worked out from stored records at the moment it is asked
// for (ROADMAP.md Phase 7). Nothing here reads a stored total. The pack holds counts only: no
// player code is in it.

import { sql } from "@/db/client";
import { listExclusions } from "@/db/queries/standing";
import { getRun } from "@/db/queries/work";
import { groupOf, PRODUCT_GROUPS, type ProductGroup } from "@/lib/engine/products";
import { LOCK_REASONS, type LockReason } from "@/lib/guard/promotable";
import { getPromo } from "@/lib/guard/promo-store";
import { promoted } from "@/lib/guard/promoted";
import { loadStandings, lockReasons } from "@/lib/guard/standing";
import { type Month, weeksIn } from "@/lib/pack/month";
import { median } from "@/lib/results/compare";
import { checkSends, type SendBreachKind } from "@/lib/sends/check";
import type { RunStats } from "@/lib/run/run";
import { clockFor } from "@/lib/work/clocks";
import { PROTECT_ACTIONS } from "@/lib/work/kinds";
import { isoOfDay, localDayOf, startOfLocalDay } from "@/lib/week";

type Level = "watch" | "concern" | "act_now";
const LEVELS: readonly Level[] = ["act_now", "concern", "watch"];

export interface Response {
  /** Players on Protect, counted once for each week they were on it. */
  flagged: number;
  actedOn: number;
  /** Flags whose first action came by the level's deadline (lib/work/clocks.ts). */
  onTime: number;
  medianMs: number | null;
  longestMs: number | null;
}

export interface PackWeek {
  weekId: string;
  week: number;
  monday: string;
  sunday: string;
  /** The last day of data the week's lists were built from. Null when the week was never scored. */
  asOf: string | null;
  ruleSetVersion: number | null;
  byLevel: Record<Level, number>;
  /** Keep players the quiet-after-harm rule kept off the Keep list. */
  silenced: number;
  /** Players locked out of every promotion that week, by reason. A player with two locks is under both. */
  locked: Partial<Record<LockReason, number>>;
  lockedPlayers: number;
}

export interface PackDocument {
  operator: { name: string; licenceNumber: string | null; licensingBoard: string | null; isSample: boolean };
  month: { id: string; label: string; from: string; to: string };
  /** The first and last day the imported files hold anything for, inside the month. Null with no data. */
  dataFrom: string | null;
  dataTo: string | null;
  coversMonth: boolean;
  weeks: PackWeek[];
  /** Different players flagged in the month, by the highest level each reached. */
  players: Record<Level, number> & { total: number };
  response: Response & { byLevel: Record<Level, Response> };
  actions: Array<{ action: string; count: number }>;
  actionsTotal: number;
  exclusions: { requested: number; sameDay: number; late: number; longestLateDays: number; notApplied: number };
  breaks: number;
  lists: { built: number; heldBack: Partial<Record<LockReason, number>>; exports: number; droppedAtExport: number };
  ruleSets: Array<{ version: number; createdAt: string; note: string; weeks: number[] }>;
  skipped: Array<{ signalId: string; why: string }>;
  imports: Array<{ fileName: string; kind: string; dataFrom: string | null; dataTo: string | null; rows: number; committedAt: string; by: string }>;
  /**
   * The sent-campaign check for the month: what the operator's own tool sent, and how many of
   * those messages reached a player held back. Null when no file of messages sent covers the month.
   * Absent in packs made before Phase 9.
   */
  sends?: { messages: number; reached: number; byKind: Record<SendBreachKind, number> } | null;
  /** Every game (Phase 10A). Absent in packs made before it. */
  games?: PackGames;
}

export interface PackGames {
  /** Different players on Protect in the month, by the kind of game they play. A player who plays two kinds is under both. */
  protectByGroup: Record<ProductGroup, number>;
  /** Sittings of four hours or longer that ended in the month. Null when no game sessions file has been imported. */
  longSittings: { sittings: number; players: number } | null;
  /** Times someone asked for a promotional list for a product Londa does not promote (a casino game, virtual sports) and was refused. */
  productRefusals: number;
  /** Places on the month's promotional lists withheld because the player plays nothing the operator promotes. */
  notPromotedHeldBack: number;
  /** The products the operator promoted when the pack was made (Phase 10A.6). Absent in older packs: sports, racing and numbers. */
  promoted?: string[];
}

/** Four hours: where the research on long sittings starts to count (ROADMAP.md Phase 10A.5). */
export const LONG_SITTING_MINUTES = 240;

const response = (waits: readonly number[], flagged: number, onTime: number): Response => ({
  flagged, actedOn: waits.length, onTime, medianMs: median(waits), longestMs: waits.length === 0 ? null : Math.max(...waits),
});

export async function buildPack(orgId: string, month: Month, now: Date): Promise<PackDocument> {
  const from = startOfLocalDay(month.first).toISOString();
  const to = startOfLocalDay(month.last + 1).toISOString();
  const [org] = await sql<Array<{ name: string; licence_number: string | null; licensing_board: string | null; is_sample: boolean }>>`
    select name, licence_number, licensing_board, is_sample from orgs where id = ${orgId}`;
  if (!org) throw new Error("buildPack: no such operator");

  const [span] = await sql<Array<{ first: string | null; last: string | null }>>`
    select min(day)::text as first, max(day)::text as last from player_days
    where org_id = ${orgId} and day >= ${isoOfDay(month.first)}::date and day <= ${isoOfDay(month.last)}::date`;

  const weeks: PackWeek[] = [];
  const highest = new Map<string, Level>();
  const waits: Record<Level, number[]> = { act_now: [], concern: [], watch: [] };
  const flagged: Record<Level, number> = { act_now: 0, concern: 0, watch: 0 };
  const onTime: Record<Level, number> = { act_now: 0, concern: 0, watch: 0 };
  const actionCounts = new Map<string, number>();
  const versions = new Map<number, number[]>();
  const skipped = new Map<string, string>();

  for (const week of weeksIn(month)) {
    const run = await getRun(orgId, week.id);
    const row: PackWeek = {
      weekId: week.id, week: week.week, monday: isoOfDay(week.monday), sunday: isoOfDay(week.sunday),
      asOf: run?.asOf ?? null, ruleSetVersion: run?.ruleSetVersion ?? null,
      byLevel: { act_now: 0, concern: 0, watch: 0 }, silenced: 0, locked: {}, lockedPlayers: 0,
    };
    weeks.push(row);
    if (!run) continue;
    versions.set(run.ruleSetVersion, [...(versions.get(run.ruleSetVersion) ?? []), week.week]);

    const [onProtect, actions, stats, standings] = await Promise.all([
      sql<Array<{ player_code: string; protect_level: Level }>>`
        select player_code, protect_level from run_players where org_id = ${orgId} and run_id = ${run.id} and protect_level <> 'none'`,
      sql<Array<{ player_code: string; action: string; at: string }>>`
        select player_code, action, at from actions where org_id = ${orgId} and week_id = ${week.id} order by at`,
      sql<Array<{ stats: RunStats }>>`select stats from runs where id = ${run.id}`,
      loadStandings(orgId, { week, runId: run.id, now }),
    ]);

    const levelOf = new Map(onProtect.map((p) => [p.player_code, p.protect_level]));
    for (const p of onProtect) {
      row.byLevel[p.protect_level] += 1;
      flagged[p.protect_level] += 1;
      const best = highest.get(p.player_code);
      if (!best || LEVELS.indexOf(p.protect_level) < LEVELS.indexOf(best)) highest.set(p.player_code, p.protect_level);
    }
    const seen = new Set<string>();
    for (const a of actions) {
      const level = levelOf.get(a.player_code);
      if (!level) continue;
      actionCounts.set(a.action, (actionCounts.get(a.action) ?? 0) + 1);
      if (seen.has(a.player_code)) continue;
      seen.add(a.player_code);
      // From the start of the Monday the list was for, to the first action about the player.
      waits[level].push(Math.max(0, new Date(a.at).getTime() - week.start.getTime()));
      if (clockFor({ level, monday: week.monday, firstAction: new Date(a.at), now })?.state === "on_time") onTime[level] += 1;
    }

    row.silenced = stats[0]?.stats.silencedPlayers ?? 0;
    for (const s of stats[0]?.stats.skipped ?? []) skipped.set(s.signalId, s.why);
    for (const standing of standings.values()) {
      const why = lockReasons(standing);
      if (why.length === 0) continue;
      row.lockedPlayers += 1;
      for (const reason of why) row.locked[reason] = (row.locked[reason] ?? 0) + 1;
    }
  }

  const players = { act_now: 0, concern: 0, watch: 0, total: highest.size };
  for (const level of highest.values()) players[level] += 1;
  const all = [...waits.act_now, ...waits.concern, ...waits.watch];

  // Self-exclusions asked for in the month, and whether each was applied the same day.
  const exclusions = { requested: 0, sameDay: 0, late: 0, longestLateDays: 0, notApplied: 0 };
  let breaks = 0;
  for (const e of await listExclusions(orgId)) {
    if (e.kind === "break") {
      // The file carries only the day a break runs to: it counts when it reached into the month.
      if (e.until && localDayOf(e.until) >= month.first) breaks += 1;
      continue;
    }
    if (!e.requestedAt) continue;
    const asked = localDayOf(e.requestedAt);
    if (asked < month.first || asked > month.last) continue;
    exclusions.requested += 1;
    if (!e.appliedAt) exclusions.notApplied += 1;
    else {
      const gap = localDayOf(e.appliedAt) - asked;
      if (gap <= 0) exclusions.sameDay += 1;
      else {
        exclusions.late += 1;
        exclusions.longestLateDays = Math.max(exclusions.longestLateDays, gap);
      }
    }
  }

  const lists = await sql<Array<{ held_back: Record<string, number> }>>`
    select held_back from promo_lists where org_id = ${orgId} and built_at >= ${from}::timestamptz and built_at < ${to}::timestamptz`;
  const heldBack: Partial<Record<LockReason, number>> = {};
  for (const l of lists) for (const reason of LOCK_REASONS) if (l.held_back[reason]) heldBack[reason] = (heldBack[reason] ?? 0) + l.held_back[reason]!;
  const [exported] = await sql<Array<{ n: number; dropped: number }>>`
    select count(*)::int as n, coalesce(sum((meta->>'droppedSinceBuilt')::int), 0)::int as dropped from audit_log
    where org_id = ${orgId} and action = 'list.exported' and at >= ${from}::timestamptz and at < ${to}::timestamptz`;

  const ruleRows = versions.size === 0 ? [] : await sql<Array<{ version: number; created_at: string; note: string }>>`
    select version, created_at, note from rule_sets where org_id = ${orgId} order by version`;
  const imports = await sql<Array<{ file_name: string; kind: string; data_from: string | null; data_to: string | null; rows: number; committed_at: string; by: string | null }>>`
    select i.file_name, i.kind, i.data_from, i.data_to, (i.rows_added + i.rows_updated)::int as rows, i.committed_at, m.display_name as by
    from imports i left join org_members m on m.id = i.imported_by
    where i.org_id = ${orgId} and i.status = 'committed'
      and (i.data_from is null or i.data_from < ${to}::timestamptz) and (i.data_to is null or i.data_to >= ${from}::timestamptz)
    order by i.committed_at, i.file_name`;
  const sendCheck = imports.some((i) => i.kind === "sends") ? await checkSends(orgId, new Date(from), new Date(to)) : null;
  const games = await gamesFigures(orgId, [...highest.keys()], from, to, heldBack.not_promoted ?? 0);
  const dayOf = (v: string | null) => (v ? isoOfDay(localDayOf(new Date(v))) : null);

  return {
    operator: { name: org.name, licenceNumber: org.licence_number, licensingBoard: org.licensing_board, isSample: org.is_sample },
    month: { id: month.id, label: month.label, from: isoOfDay(month.first), to: isoOfDay(month.last) },
    dataFrom: span?.first ?? null,
    dataTo: span?.last ?? null,
    coversMonth: span?.first === isoOfDay(month.first) && span?.last === isoOfDay(month.last),
    weeks,
    players,
    response: {
      ...response(all, flagged.act_now + flagged.concern + flagged.watch, onTime.act_now + onTime.concern + onTime.watch),
      byLevel: {
        act_now: response(waits.act_now, flagged.act_now, onTime.act_now),
        concern: response(waits.concern, flagged.concern, onTime.concern),
        watch: response(waits.watch, flagged.watch, onTime.watch),
      },
    },
    actions: PROTECT_ACTIONS.map((action) => ({ action, count: actionCounts.get(action) ?? 0 })),
    actionsTotal: [...actionCounts.values()].reduce((a, b) => a + b, 0),
    exclusions,
    breaks,
    lists: { built: lists.length, heldBack, exports: exported?.n ?? 0, droppedAtExport: exported?.dropped ?? 0 },
    ruleSets: ruleRows.filter((r) => versions.has(r.version)).map((r) => ({ version: r.version, createdAt: new Date(r.created_at).toISOString(), note: r.note, weeks: versions.get(r.version)! })),
    skipped: [...skipped].map(([signalId, why]) => ({ signalId, why })).sort((a, b) => a.signalId.localeCompare(b.signalId)),
    games,
    sends: sendCheck ? { messages: sendCheck.messages, reached: sendCheck.breaches.length, byKind: sendCheck.byKind } : null,
    imports: imports.map((i) => ({
      fileName: i.file_name, kind: i.kind, dataFrom: dayOf(i.data_from), dataTo: dayOf(i.data_to), rows: i.rows,
      committedAt: new Date(i.committed_at).toISOString(), by: i.by ?? "",
    })),
  };
}

/** The every-game section: who on Protect plays what, long sittings, and promotions refused for a product. */
async function gamesFigures(orgId: string, flagged: string[], from: string, to: string, notPromotedHeldBack: number): Promise<PackGames> {
  const protectByGroup = Object.fromEntries(PRODUCT_GROUPS.map((g) => [g, 0])) as Record<ProductGroup, number>;
  const [facts, hasSessions, refusals] = await Promise.all([
    flagged.length === 0
      ? Promise.resolve([])
      : sql<Array<{ products: string[] }>>`select products from player_facts where org_id = ${orgId} and player_code = any(${flagged})`,
    sql<Array<{ has: boolean }>>`select exists (select 1 from imports where org_id = ${orgId} and kind = 'sessions' and status = 'committed') as has`,
    sql<Array<{ at: string }>>`
      select at from audit_log
      where org_id = ${orgId} and action = 'access.refused' and meta->>'refused' = 'promo_product'
        and at >= ${from}::timestamptz and at < ${to}::timestamptz`,
  ]);
  for (const f of facts) for (const g of new Set(f.products.map((p) => groupOf(p)))) protectByGroup[g] += 1;

  let longSittings: PackGames["longSittings"] = null;
  if (hasSessions[0]?.has) {
    // Sessions joined into sittings as lib/engine/sittings.ts joins them: a break under 15 minutes keeps the chair.
    const [row] = await sql<Array<{ sittings: number; players: number }>>`
      with s as (
        select player_code, started_at, ended_at,
          max(ended_at) over (partition by player_code order by started_at, ended_at rows between unbounded preceding and 1 preceding) as before
        from game_sessions
        where org_id = ${orgId} and ended_at > ${from}::timestamptz - interval '2 days' and started_at < ${to}::timestamptz
      ), k as (
        select *, sum(case when before is not null and started_at - before < interval '15 minutes' then 0 else 1 end)
          over (partition by player_code order by started_at, ended_at) as sitting
        from s
      ), t as (
        select player_code, min(started_at) as a, max(ended_at) as b from k group by player_code, sitting
      )
      select count(*)::int as sittings, count(distinct player_code)::int as players from t
      where b >= ${from}::timestamptz and b < ${to}::timestamptz and b - a >= make_interval(mins => ${LONG_SITTING_MINUTES})`;
    longSittings = { sittings: row?.sittings ?? 0, players: row?.players ?? 0 };
  }
  return { protectByGroup, longSittings, productRefusals: refusals.length, notPromotedHeldBack, promoted: promoted(await getPromo(orgId)) };
}

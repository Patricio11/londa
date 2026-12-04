import { sql } from "@/db/client";
import type { RunRecord } from "@/db/queries/work";
import type { RuleSet } from "@/lib/engine/rules";
import type { Values } from "@/lib/engine/types";
import type { TraceEvent } from "@/lib/work/trace";

export interface PlayerHead {
  playerCode: string;
  registeredAt: Date;
  status: string;
  marketingOptIn: boolean;
  optInChannel: string;
  optInAt: Date | null;
  selfExcluded: boolean;
  exclusionAppliedAt: Date | null;
  exclusionEndsAt: Date | null;
  breakUntil: Date | null;
  lastActiveDay: string | null;
  products: string[];
}

export async function getPlayerHead(orgId: string, code: string, now: Date): Promise<PlayerHead | null> {
  const at = now.toISOString();
  const [r] = await sql<
    Array<{
      player_code: string; registered_at: string; status: string; marketing_opt_in: boolean; opt_in_channel: string; opt_in_at: string | null;
      self_excluded: boolean; exclusion_applied_at: string | null; exclusion_ends_at: string | null; break_until: string | null;
      last_active_day: string | null; products: string[] | null;
    }>
  >`
    select p.player_code, p.registered_at, p.status, p.marketing_opt_in, p.opt_in_channel, p.opt_in_at,
      (p.self_excluded and (p.exclusion_ends_at is null or p.exclusion_ends_at > ${at}::timestamptz)) as self_excluded,
      p.exclusion_applied_at, p.exclusion_ends_at,
      case when p.break_until > ${at}::timestamptz then p.break_until end as break_until,
      f.last_active_day::text as last_active_day, f.products
    from players p left join player_facts f on f.org_id = p.org_id and f.player_code = p.player_code
    where p.org_id = ${orgId} and p.player_code = ${code}`;
  if (!r) return null;
  const date = (v: string | null) => (v ? new Date(v) : null);
  return {
    playerCode: r.player_code,
    registeredAt: new Date(r.registered_at),
    status: r.status,
    marketingOptIn: r.marketing_opt_in,
    optInChannel: r.opt_in_channel,
    optInAt: date(r.opt_in_at),
    selfExcluded: r.self_excluded,
    exclusionAppliedAt: date(r.exclusion_applied_at),
    exclusionEndsAt: date(r.exclusion_ends_at),
    breakUntil: date(r.break_until),
    lastActiveDay: r.last_active_day,
    products: r.products ?? [],
  };
}

export interface PlayerFlag {
  list: "keep" | "protect";
  signalId: string;
  values: Values;
  observedOn: string;
  silenced: boolean;
}

export interface PlayerScore {
  keepLevel: string;
  protectLevel: string;
  flags: PlayerFlag[];
  /** The rule set the run used, as it was stored. */
  rules: RuleSet | null;
}

/** Where one run left one player. Levels are "none" when the run raised nothing. */
export async function getPlayerScore(orgId: string, run: RunRecord, code: string): Promise<PlayerScore> {
  const [level] = await sql<Array<{ keep_level: string; protect_level: string }>>`
    select keep_level, protect_level from run_players where org_id = ${orgId} and run_id = ${run.id} and player_code = ${code}`;
  const flags = await sql<Array<{ list: "keep" | "protect"; signal_id: string; values: Values; observed_on: string; silenced: boolean }>>`
    select list, signal_id, values, observed_on::text as observed_on, silenced
    from flags where org_id = ${orgId} and run_id = ${run.id} and player_code = ${code} order by signal_id`;
  const [rules] = await sql<Array<{ document: RuleSet }>>`
    select rs.document from runs r join rule_sets rs on rs.id = r.rule_set_id where r.id = ${run.id}`;
  return {
    keepLevel: level?.keep_level ?? "none",
    protectLevel: level?.protect_level ?? "none",
    flags: flags.map((f) => ({ list: f.list, signalId: f.signal_id, values: f.values, observedOn: f.observed_on, silenced: f.silenced })),
    rules: rules?.document ?? null,
  };
}

/** Everything that happened to one player between two instants, as plain rows for the trace. */
export async function getTraceEvents(orgId: string, code: string, from: Date, to: Date): Promise<TraceEvent[]> {
  const a = from.toISOString();
  const b = to.toISOString();
  const rows = await sql<
    Array<{ at: number; kind: TraceEvent["kind"]; a: string | null; b: string | null; cents: number | null; cents2: number | null; started: number | null; rounds: number | null }>
  >`
    select (extract(epoch from at) * 1000)::float8 as at, kind, a, b, cents::float8 as cents, cents2::float8 as cents2,
      (extract(epoch from started) * 1000)::float8 as started, rounds from (
      select at, 'deposit' as kind, method as a, status as b, amount_cents as cents, null::bigint as cents2, null::timestamptz as started, null::int as rounds
        from deposits where org_id = ${orgId} and player_code = ${code} and at >= ${a}::timestamptz and at < ${b}::timestamptz
      union all
      select placed_at, 'bet', product, market_group, stake_cents, case when settled_at < ${b}::timestamptz then payout_cents end, null, null
        from bets where org_id = ${orgId} and player_code = ${code} and placed_at >= ${a}::timestamptz and placed_at < ${b}::timestamptz
      union all
      select settled_at, 'payout', product, market_group, payout_cents, null, null, null
        from bets where org_id = ${orgId} and player_code = ${code} and payout_cents > 0 and settled_at >= ${a}::timestamptz and settled_at < ${b}::timestamptz
      union all
      select requested_at, 'withdrawal', null, null, amount_cents, null, null, null
        from withdrawals where org_id = ${orgId} and player_code = ${code} and requested_at >= ${a}::timestamptz and requested_at < ${b}::timestamptz
      union all
      select completed_at, case status when 'paid' then 'wd_paid' when 'cancelled_by_player' then 'wd_cancelled' else 'wd_rejected' end, null, null, amount_cents, null, null, null
        from withdrawals where org_id = ${orgId} and player_code = ${code} and status in ('paid', 'cancelled_by_player', 'rejected')
          and completed_at >= ${a}::timestamptz and completed_at < ${b}::timestamptz
      union all
      select granted_at, 'bonus', kind, null, amount_cents, null, null, null
        from bonuses where org_id = ${orgId} and player_code = ${code} and granted_at >= ${a}::timestamptz and granted_at < ${b}::timestamptz
      union all
      select wagering_met_at, 'bonus_met', kind, null, amount_cents, null, null, null
        from bonuses where org_id = ${orgId} and player_code = ${code} and wagering_met_at >= ${a}::timestamptz and wagering_met_at < ${b}::timestamptz
      union all
      select at, 'limit', kind, null, old_value, new_value, null, null
        from limit_changes where org_id = ${orgId} and player_code = ${code} and at >= ${a}::timestamptz and at < ${b}::timestamptz
      union all
      -- A game session sits where it ended: what it won or lost reaches the balance then.
      select s.ended_at, 'session', coalesce(g.game_name, s.game_id), coalesce(s.product, g.product, 'other'), s.staked_cents, s.won_cents, s.started_at, s.rounds
        from game_sessions s left join games g on g.org_id = s.org_id and g.game_id = s.game_id
        where s.org_id = ${orgId} and s.player_code = ${code} and s.ended_at >= ${a}::timestamptz and s.ended_at < ${b}::timestamptz
    ) e order by at`;
  return rows.map((r) => ({ at: r.at, kind: r.kind, a: r.a, b: r.b, cents: r.cents, cents2: r.cents2, startedAt: r.started, rounds: r.rounds }));
}

/** The estimated balance at the end of the day before `fromDay`. Zero before the first row seen. */
export async function getBalanceBefore(orgId: string, code: string, fromDay: string): Promise<number> {
  const [r] = await sql<Array<{ cents: number }>>`
    select balance_est_cents::float8 as cents from player_days
    where org_id = ${orgId} and player_code = ${code} and day < ${fromDay}::date order by day desc limit 1`;
  return r?.cents ?? 0;
}

/** Successful deposits by day, and the window the player's own normal was measured over as of `asOf`. */
export async function getDepositDays(
  orgId: string, code: string, fromDay: string, toDay: string, asOf: string,
): Promise<{ days: Array<{ day: string; cents: number }>; window: { from: string; to: string } | null }> {
  const days = await sql<Array<{ day: string; cents: number }>>`
    select day::text as day, dep_cents::float8 as cents from player_days
    where org_id = ${orgId} and player_code = ${code} and day >= ${fromDay}::date and day <= ${toDay}::date and dep_cents > 0 order by day`;
  const [w] = await sql<Array<{ window_from: string; window_to: string }>>`
    select window_from::text as window_from, window_to::text as window_to from player_baselines
    where org_id = ${orgId} and player_code = ${code} and as_of = ${asOf}::date`;
  return { days: days.map((d) => ({ day: d.day, cents: d.cents })), window: w ? { from: w.window_from, to: w.window_to } : null };
}

export interface LogEntry {
  kind: "action" | "contact";
  weekId: string;
  /** The action, or the channel of a contact. */
  what: string;
  /** The note of an action, or the offer of a contact. */
  note: string;
  by: string;
  at: Date;
}

/** What staff did about a player, newest first. Entries are never edited. */
export async function getPlayerLog(orgId: string, code: string, o: { actions: boolean; contacts: boolean }): Promise<LogEntry[]> {
  const rows = await sql<Array<{ kind: "action" | "contact"; week_id: string; what: string; note: string; by_label: string; at: string }>>`
    select * from (
      select 'action' as kind, week_id, action as what, note, by_label, at from actions
        where org_id = ${orgId} and player_code = ${code} and ${o.actions}
      union all
      select 'contact', week_id, channel, offer, by_label, at from contacts
        where org_id = ${orgId} and player_code = ${code} and ${o.contacts}
    ) e order by at desc, kind`;
  return rows.map((r) => ({ kind: r.kind, weekId: r.week_id, what: r.what, note: r.note, by: r.by_label, at: new Date(r.at) }));
}

export interface PastLock {
  kind: "protect" | "under_review";
  since: string;
  placedBy: string | null;
  placeNote: string | null;
  endedAt: Date;
  endedBy: string;
  endNote: string;
}

/** Locks on this player that were released or ended, newest first. */
export async function getPastLocks(orgId: string, code: string): Promise<PastLock[]> {
  const rows = await sql<
    Array<{ kind: "protect" | "under_review"; since: string; placed_by_label: string | null; place_note: string | null; ended_at: string; ended_by_label: string | null; end_note: string | null }>
  >`
    select kind, since::text as since, placed_by_label, place_note, ended_at, ended_by_label, end_note
    from locks where org_id = ${orgId} and player_code = ${code} and ended_at is not null order by ended_at desc`;
  return rows.map((r) => ({
    kind: r.kind, since: r.since, placedBy: r.placed_by_label, placeNote: r.place_note,
    endedAt: new Date(r.ended_at), endedBy: r.ended_by_label ?? "", endNote: r.end_note ?? "",
  }));
}

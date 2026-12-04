// Reads what the engine needs about every active player for one date, in a handful of
// set-based queries. Nothing later than the end of `asOf` is handed over: a bet that settled
// after it is unsettled, a withdrawal completed after it is still pending.

import type { TransactionSql } from "postgres";
import { groupOf, type ProductGroup } from "@/lib/engine/products";
import type { Baseline, BetFact, BonusFact, DayFacts, DepositFact, Facts, LimitFact, RunContext, SessionFact, WithdrawalFact } from "@/lib/engine/types";
import { MARKET_DAY_MIN_PLAYERS } from "@/lib/model/rebuild";
import { dayFromIso, isoOfDay, type LocalDay, ZONE } from "@/lib/week";

/** A player is scored when the last eight weeks hold anything for them. Older than that, no signal can fire. */
export const ACTIVE_WITHIN_DAYS = 56;

export interface PlayerSnapshot {
  /** Locked by the operator's own record (self-excluded or on a break) inside the quiet-after-harm period. */
  lockedWithin: boolean;
}

export interface LoadedFacts {
  facts: Map<string, Facts>;
  snapshots: Map<string, PlayerSnapshot>;
  context: RunContext;
  hasLimitsFile: boolean;
  hasSessionsFile: boolean;
}

const DAY_MS = 86_400_000;
const OFFSET_MS = 2 * 60 * 60 * 1000;
const endOf = (day: LocalDay) => (day + 1) * DAY_MS - OFFSET_MS;

function push<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export async function loadFacts(tx: TransactionSql, orgId: string, asOf: LocalDay, quietAfterHarmDays: number): Promise<LoadedFacts> {
  const day = isoOfDay(asOf);
  const end = endOf(asOf);
  const start14 = endOf(asOf - 14);
  const start30 = endOf(asOf - 30);
  const ts = (ms: number) => new Date(ms).toISOString();

  const totals = await tx<
    Array<{ player_code: string; last_bet: string | null; deposits: number; first_deposit: string | null; opening: string | null; recent: boolean }>
  >`
    select player_code,
      (max(day) filter (where bet_count > 0 or session_count > 0))::text as last_bet,
      sum(dep_count)::int as deposits,
      (min(day) filter (where dep_count > 0))::text as first_deposit,
      ((array_agg(balance_est_cents order by day desc) filter (where day <= ${day}::date - 14))[1])::text as opening,
      bool_or(day > ${day}::date - ${ACTIVE_WITHIN_DAYS}::int) as recent
    from player_days
    where org_id = ${orgId} and day <= ${day}::date
    group by player_code`;

  const players = await tx<
    Array<{ player_code: string; registered: string; open: boolean; locked_within: boolean }>
  >`
    select player_code, (registered_at at time zone ${ZONE})::date::text as registered, status = 'active' as open,
      ((self_excluded and (exclusion_ends_at is null or exclusion_ends_at > ${ts(endOf(asOf - quietAfterHarmDays))}::timestamptz))
        or coalesce(break_until > ${ts(endOf(asOf - quietAfterHarmDays))}::timestamptz, false)) as locked_within
    from players where org_id = ${orgId}`;
  const registered = new Map(players.map((p) => [p.player_code, dayFromIso(p.registered)]));
  const open = new Map(players.map((p) => [p.player_code, p.open]));
  const snapshots = new Map(players.map((p) => [p.player_code, { lockedWithin: p.locked_within }]));

  const days = new Map<string, DayFacts[]>();
  for (const r of await tx<
    Array<{
      player_code: string; day: string; dep_count: number; dep_cents: string; bet_count: number; night: number; markets: string[];
      stake: string; payout: string; by_product: Record<string, { stake?: number }>; minutes: number; night_minutes: number;
    }>
  >`
    select player_code, day::text as day, dep_count, dep_cents::text as dep_cents, bet_count,
      coalesce((bets_by_band ->> 'night')::int, 0) as night,
      array(select jsonb_object_keys(bets_by_market)) as markets,
      stake_cents::text as stake, settled_payout_cents::text as payout, bets_by_product as by_product,
      play_minutes as minutes, night_minutes
    from player_days
    where org_id = ${orgId} and day > ${day}::date - 56 and day <= ${day}::date
    order by day`) {
    const stakeByGroup: Partial<Record<ProductGroup, number>> = {};
    for (const [product, totals] of Object.entries(r.by_product)) {
      const group = groupOf(product);
      stakeByGroup[group] = (stakeByGroup[group] ?? 0) + Number(totals.stake ?? 0);
    }
    push(days, r.player_code, {
      day: dayFromIso(r.day), depCount: r.dep_count, depCents: Number(r.dep_cents), betCount: r.bet_count, nightBets: r.night, markets: r.markets,
      stakeCents: Number(r.stake), payoutCents: Number(r.payout), stakeByGroup, minutes: r.minutes, nightMinutes: r.night_minutes,
    });
  }

  const deposits = new Map<string, DepositFact[]>();
  for (const r of await tx<Array<{ player_code: string; at: number; cents: string; method: string; status: string }>>`
    select player_code, (extract(epoch from at) * 1000)::float8 as at, amount_cents::text as cents, method, status
    from deposits
    where org_id = ${orgId} and at >= ${ts(start30)}::timestamptz and at < ${ts(end)}::timestamptz
    order by at`) {
    push(deposits, r.player_code, { at: r.at, cents: Number(r.cents), method: r.method, status: r.status });
  }

  const bets = new Map<string, BetFact[]>();
  for (const r of await tx<Array<{ player_code: string; at: number; stake: string; payout: string; settled: number | null; product: string }>>`
    select player_code, (extract(epoch from placed_at) * 1000)::float8 as at, stake_cents::text as stake, payout_cents::text as payout,
      (extract(epoch from settled_at) * 1000)::float8 as settled, product
    from bets
    where org_id = ${orgId} and placed_at < ${ts(end)}::timestamptz
      and (placed_at >= ${ts(start14)}::timestamptz or settled_at >= ${ts(start14)}::timestamptz)
    order by placed_at`) {
    const known = r.settled !== null && r.settled < end;
    push(bets, r.player_code, { at: r.at, stakeCents: Number(r.stake), payoutCents: known ? Number(r.payout) : 0, settledAt: known ? r.settled : null, product: r.product });
  }

  // Game sessions (Phase 10A) that ended in the last 15 days: a sitting that began the day before
  // the 14-day window still counts whole. A session still running at the end of asOf is cut there.
  const [sessionsFile] = await tx<Array<{ has: boolean }>>`
    select exists (select 1 from imports where org_id = ${orgId} and kind = 'sessions' and status = 'committed') as has`;
  const hasSessionsFile = sessionsFile?.has ?? false;
  const sessions = new Map<string, SessionFact[]>();
  if (hasSessionsFile) {
    for (const r of await tx<Array<{ player_code: string; started: number; ended: number; rounds: number; staked: string; won: string; product: string }>>`
      select s.player_code, (extract(epoch from s.started_at) * 1000)::float8 as started, (extract(epoch from s.ended_at) * 1000)::float8 as ended,
        s.rounds, s.staked_cents::text as staked, s.won_cents::text as won, coalesce(s.product, g.product, 'other') as product
      from game_sessions s left join games g on g.org_id = s.org_id and g.game_id = s.game_id
      where s.org_id = ${orgId} and s.started_at < ${ts(end)}::timestamptz and s.ended_at >= ${ts(endOf(asOf - 15))}::timestamptz
        and s.ended_at < ${ts(end)}::timestamptz
      order by s.started_at`) {
      push(sessions, r.player_code, { startedAt: r.started, endedAt: r.ended, rounds: r.rounds, stakedCents: Number(r.staked), wonCents: Number(r.won), product: r.product });
    }
  }

  const withdrawals = new Map<string, WithdrawalFact[]>();
  for (const r of await tx<Array<{ player_code: string; at: number; cents: string; status: string; completed: number | null }>>`
    select player_code, (extract(epoch from requested_at) * 1000)::float8 as at, amount_cents::text as cents, status,
      (extract(epoch from completed_at) * 1000)::float8 as completed
    from withdrawals
    where org_id = ${orgId} and requested_at < ${ts(end)}::timestamptz
      and (requested_at >= ${ts(start14)}::timestamptz or completed_at >= ${ts(start14)}::timestamptz)
    order by requested_at`) {
    const known = r.completed !== null && r.completed < end;
    push(withdrawals, r.player_code, { requestedAt: r.at, cents: Number(r.cents), status: known ? r.status : "pending", completedAt: known ? r.completed : null });
  }

  const bonuses = new Map<string, BonusFact[]>();
  for (const r of await tx<Array<{ player_code: string; at: number; cents: string; met: number | null }>>`
    select player_code, (extract(epoch from granted_at) * 1000)::float8 as at, amount_cents::text as cents,
      (extract(epoch from wagering_met_at) * 1000)::float8 as met
    from bonuses
    where org_id = ${orgId} and granted_at < ${ts(end)}::timestamptz
      and (granted_at >= ${ts(start30)}::timestamptz or wagering_met_at >= ${ts(start30)}::timestamptz)
    order by granted_at`) {
    push(bonuses, r.player_code, { grantedAt: r.at, cents: Number(r.cents), wageringMetAt: r.met !== null && r.met < end ? r.met : null });
  }

  const [limitsFile] = await tx<Array<{ has: boolean }>>`
    select exists (select 1 from imports where org_id = ${orgId} and kind = 'limits' and status = 'committed') as has`;
  const hasLimitsFile = limitsFile?.has ?? false;
  const limits = new Map<string, LimitFact[]>();
  for (const r of await tx<Array<{ player_code: string; at: number; kind: string; old_value: string | null; new_value: string | null }>>`
    select player_code, (extract(epoch from at) * 1000)::float8 as at, kind, old_value::text as old_value, new_value::text as new_value
    from limit_changes
    where org_id = ${orgId} and at >= ${ts(start30)}::timestamptz and at < ${ts(end)}::timestamptz
    order by at`) {
    push(limits, r.player_code, { at: r.at, kind: r.kind, oldValue: r.old_value === null ? null : Number(r.old_value), newValue: r.new_value === null ? null : Number(r.new_value) });
  }

  const baselines = new Map<string, Baseline>();
  for (const r of await tx<
    Array<{
      player_code: string; bet_days: number; bet_count: number; usual_gap_days: number | null; longest_gap_days: number | null; median_stake_cents: string | null;
      dep_count: number; dep_days: number; usual_deposit_cents: string | null; market_weekdays: Record<string, Record<string, number>>;
      by_product: Record<string, { median: number; count: number }>;
    }>
  >`
    select player_code, bet_days, bet_count, usual_gap_days, longest_gap_days, median_stake_cents::text as median_stake_cents, dep_count, dep_days,
      usual_deposit_cents::text as usual_deposit_cents, market_weekdays, median_stake_by_product as by_product
    from player_baselines where org_id = ${orgId} and as_of = ${day}::date`) {
    const marketWeekdays: Record<string, number[]> = {};
    for (const [market, byDay] of Object.entries(r.market_weekdays)) {
      marketWeekdays[market] = Array.from({ length: 7 }, (_, weekday) => byDay[String(weekday)] ?? 0);
    }
    baselines.set(r.player_code, {
      betDays: r.bet_days,
      betCount: r.bet_count,
      usualGapDays: r.usual_gap_days,
      longestGapDays: r.longest_gap_days,
      medianStakeCents: r.median_stake_cents === null ? null : Number(r.median_stake_cents),
      stakeByProduct: Object.fromEntries(Object.entries(r.by_product).map(([p, v]) => [p, { median: Number(v.median), count: Number(v.count) }])),
      depCount: r.dep_count,
      depDays: r.dep_days,
      usualDepositCents: r.usual_deposit_cents === null ? null : Number(r.usual_deposit_cents),
      marketWeekdays,
    });
  }

  const roundDays: Record<string, LocalDay[]> = {};
  for (const r of await tx<Array<{ market_group: string; day: string }>>`
    select market_group, day::text as day from market_days
    where org_id = ${orgId} and day > ${day}::date - 14 and day <= ${day}::date and players >= ${MARKET_DAY_MIN_PLAYERS}`) {
    (roundDays[r.market_group] ??= []).push(dayFromIso(r.day));
  }

  const facts = new Map<string, Facts>();
  for (const t of totals) {
    const registeredDay = registered.get(t.player_code);
    // A code with activity but no row in the players file cannot be scored: nothing is known about its standing.
    if (!t.recent || registeredDay === undefined) continue;
    facts.set(t.player_code, {
      asOf,
      registeredDay,
      accountOpen: open.get(t.player_code) ?? false,
      lastBetDay: t.last_bet ? dayFromIso(t.last_bet) : null,
      depositsEver: t.deposits,
      firstDepositDay: t.first_deposit ? dayFromIso(t.first_deposit) : null,
      days: days.get(t.player_code) ?? [],
      deposits: deposits.get(t.player_code) ?? [],
      bets: bets.get(t.player_code) ?? [],
      sessions: sessions.get(t.player_code) ?? [],
      withdrawals: withdrawals.get(t.player_code) ?? [],
      bonuses: bonuses.get(t.player_code) ?? [],
      limitChanges: hasLimitsFile ? (limits.get(t.player_code) ?? []) : null,
      openingBalanceCents: t.opening ? Number(t.opening) : 0,
      baseline: baselines.get(t.player_code) ?? null,
    });
  }
  return { facts, snapshots, context: { roundDays }, hasLimitsFile, hasSessionsFile };
}

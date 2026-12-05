// The player model (ROADMAP.md Phase 2): raw rows become the per-player facts the rules need.
// All of it is arithmetic in the database, in one transaction, and all of it can be thrown away
// and built again from the raw rows. Only the player days an import touched are rebuilt.

import type { TransactionSql } from "postgres";
import { sql } from "@/db/client";
import { SCHEDULED } from "@/lib/engine/products";
import { ZONE } from "@/lib/week";

/** Products with a fixture, a race or a draw: the market calendar and K6's habits read only these. */
const SCHEDULED_LIST = [...SCHEDULED];

/** The baseline leaves out this many days before its date, so recent behaviour is not its own yardstick. */
export const BASELINE_SKIP_DAYS = 14;
/** The baseline window: six weeks, the span Appendix B compares against (K2, P7). */
export const BASELINE_WINDOW_DAYS = 42;
/**
 * A day counts as a round or draw of a market group when at least this many players bet on it.
 * A starting point, like every threshold: Phase 13 corrects it on real data.
 */
export const MARKET_DAY_MIN_PLAYERS = 5;

export interface RebuildResult {
  /** Player days rebuilt. Zero means nothing was waiting. */
  playerDays: number;
  players: number;
  marketDays: number;
  baselines: number;
  /** The newest day of data, which the baselines are measured back from. */
  asOf: string | null;
}

const NOTHING: RebuildResult = { playerDays: 0, players: 0, marketDays: 0, baselines: 0, asOf: null };

/** Shifts a yyyy-mm-dd day. Plain calendar arithmetic, no clock involved. */
export function shiftDay(day: string, by: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const moved = Date.UTC(y, m - 1, d) + by * 86_400_000;
  const p = (n: number) => String(n).padStart(2, "0");
  const u = new Date(moved);
  return `${u.getUTCFullYear()}-${p(u.getUTCMonth() + 1)}-${p(u.getUTCDate())}`;
}

/** The window a baseline dated `asOf` is measured over. */
export function baselineWindow(asOf: string): { from: string; to: string } {
  const to = shiftDay(asOf, -BASELINE_SKIP_DAYS);
  return { from: shiftDay(to, -(BASELINE_WINDOW_DAYS - 1)), to };
}

/**
 * Brings the model up to date with everything imported so far.
 * `full` rebuilds every player day from the raw rows, whether or not an import touched it.
 */
export async function rebuildModel(orgId: string, opts: { full?: boolean } = {}): Promise<RebuildResult> {
  return sql.begin(async (tx) => {
    // One rebuild per operator at a time. A second caller waits, then finds nothing left to do.
    await tx`select pg_advisory_xact_lock(hashtext(${`londa.model.${orgId}`}))`;

    if (opts.full) {
      await tx`
        insert into rollup_dirty (org_id, player_code, day)
        select ${orgId}::uuid, player_code, null::date from (
          select player_code from deposits where org_id = ${orgId}
          union select player_code from withdrawals where org_id = ${orgId}
          union select player_code from bets where org_id = ${orgId}
          union select player_code from game_sessions where org_id = ${orgId}
          union select player_code from bonuses where org_id = ${orgId}
          union select player_code from limit_changes where org_id = ${orgId}
          union select player_code from player_days where org_id = ${orgId}
        ) everyone
        on conflict do nothing`;
    }

    await tx`
      create temp table _taken on commit drop as
      with gone as (delete from rollup_dirty where org_id = ${orgId} returning player_code, day)
      select player_code, day from gone`;
    const [taken] = await tx<Array<{ n: number }>>`select count(*)::int as n from _taken`;
    if (!taken || taken.n === 0) return NOTHING;

    // The player days to rebuild. A player marked whole brings every day they have a row on.
    await tx`create temp table _whole on commit drop as select distinct player_code from _taken where day is null`;
    await tx`
      create temp table _pd on commit drop as
      select player_code, day from _taken where day is not null
      union select player_code, day from player_days where org_id = ${orgId} and player_code in (select player_code from _whole)
      union select player_code, (at at time zone ${ZONE})::date from deposits where org_id = ${orgId} and player_code in (select player_code from _whole)
      union select player_code, (requested_at at time zone ${ZONE})::date from withdrawals where org_id = ${orgId} and player_code in (select player_code from _whole)
      union select player_code, (completed_at at time zone ${ZONE})::date from withdrawals
        where org_id = ${orgId} and completed_at is not null and player_code in (select player_code from _whole)
      union select player_code, (placed_at at time zone ${ZONE})::date from bets where org_id = ${orgId} and player_code in (select player_code from _whole)
      union select player_code, (settled_at at time zone ${ZONE})::date from bets
        where org_id = ${orgId} and settled_at is not null and player_code in (select player_code from _whole)
      union select player_code, d::date from game_sessions,
          generate_series((started_at at time zone ${ZONE})::date, (ended_at at time zone ${ZONE})::date, interval '1 day') d
        where org_id = ${orgId} and player_code in (select player_code from _whole)
      union select player_code, (granted_at at time zone ${ZONE})::date from bonuses where org_id = ${orgId} and player_code in (select player_code from _whole)
      union select player_code, (at at time zone ${ZONE})::date from limit_changes where org_id = ${orgId} and player_code in (select player_code from _whole)`;
    // Raw rows past the agreed period have been pruned (lib/retention). A day from before then is
    // left as it stands: rebuilt from rows that are gone it would come out empty.
    await tx`delete from _pd where day < (select pruned_before from orgs where id = ${orgId})`;
    await tx`create unique index on _pd (player_code, day)`;
    await tx`create temp table _aff on commit drop as select distinct player_code from _pd`;
    await tx`create unique index on _aff (player_code)`;
    await tx`analyze _pd`;
    await tx`analyze _aff`;

    const [span] = await tx<Array<{ lo: string; hi: string; days: number; players: number }>>`
      select min(day)::text as lo, max(day)::text as hi, count(*)::int as days, (select count(*)::int from _aff) as players from _pd`;
    if (!span || span.days === 0) return NOTHING;
    const { lo, hi } = span;

    // Raw rows are read only inside the span of days being rebuilt, and only for the players in it.
    await tx`
      create temp table _new on commit drop as
      with
      d as materialized (
        select player_code, (at at time zone ${ZONE})::date as day, amount_cents, method, status
        from deposits
        where org_id = ${orgId} and player_code in (select player_code from _aff)
          and at >= (${lo}::date::timestamp at time zone ${ZONE}) and at < ((${hi}::date + 1)::timestamp at time zone ${ZONE})
      ),
      dep as (
        select player_code, day,
          count(*) filter (where status = 'success') as n,
          coalesce(sum(amount_cents) filter (where status = 'success'), 0) as c,
          count(*) filter (where status <> 'success') as f
        from d group by 1, 2
      ),
      depm as (
        select player_code, day, jsonb_object_agg(method, jsonb_build_object('count', n, 'cents', c)) as j
        from (select player_code, day, method, count(*) as n, sum(amount_cents) as c from d where status = 'success' group by 1, 2, 3) x
        group by 1, 2
      ),
      b as materialized (
        select player_code, (placed_at at time zone ${ZONE})::date as day,
          extract(hour from placed_at at time zone ${ZONE})::int as hour,
          product, market_group, stake_cents, payout_cents
        from bets
        where org_id = ${orgId} and player_code in (select player_code from _aff)
          and placed_at >= (${lo}::date::timestamp at time zone ${ZONE}) and placed_at < ((${hi}::date + 1)::timestamp at time zone ${ZONE})
      ),
      bet as (select player_code, day, count(*) as n, sum(stake_cents) as s, sum(payout_cents) as p from b group by 1, 2),
      -- Game sessions (Phase 10A), for the days the span touches. A session's product is its own
      -- when the file gives one, else the game list's.
      gs as materialized (
        select s.player_code, s.started_at, s.ended_at, s.rounds, s.staked_cents, s.won_cents,
          coalesce(s.product, g.product, 'other') as product
        from game_sessions s
        left join games g on g.org_id = s.org_id and g.game_id = s.game_id
        where s.org_id = ${orgId} and s.player_code in (select player_code from _aff)
          and s.ended_at >= (${lo}::date::timestamp at time zone ${ZONE}) and s.started_at < ((${hi}::date + 1)::timestamp at time zone ${ZONE})
      ),
      -- Stakes on the day a session started; what it won on the day it ended, like a bet that settles.
      gsd as (
        select player_code, (started_at at time zone ${ZONE})::date as day, count(*) as n, sum(rounds) as r, sum(staked_cents) as s, sum(won_cents) as w
        from gs group by 1, 2
      ),
      gse as (select player_code, (ended_at at time zone ${ZONE})::date as day, sum(won_cents) as w from gs group by 1, 2),
      -- Minutes played each day: every session joined, so two games at once count once.
      pm as (
        select player_code, day,
          coalesce((select sum(extract(epoch from upper(x) - lower(x))) from unnest(m) x), 0) / 60 as mins,
          coalesce((select sum(extract(epoch from upper(x) - lower(x))) from unnest(
            m * tstzmultirange(tstzrange((day::timestamp at time zone ${ZONE}), ((day::timestamp + interval '5 hours') at time zone ${ZONE})))
          ) x), 0) / 60 as night
        from (
          select player_code, d::date as day,
            range_agg(tstzrange(started_at, ended_at) * tstzrange((d::date::timestamp at time zone ${ZONE}), ((d::date + 1)::timestamp at time zone ${ZONE}))) as m
          from gs, generate_series((started_at at time zone ${ZONE})::date, (ended_at at time zone ${ZONE})::date, interval '1 day') d
          group by 1, 2
        ) joined
      ),
      betp as (
        select player_code, day, jsonb_object_agg(product, jsonb_strip_nulls(jsonb_build_object('count', n, 'stake', s, 'payout', p, 'rounds', r))) as j
        from (
          select player_code, day, product, sum(n) as n, sum(s) as s, sum(p) as p, sum(r) as r
          from (
            select player_code, day, product, count(*) as n, sum(stake_cents) as s, sum(payout_cents) as p, null::bigint as r from b group by 1, 2, 3
            union all
            select player_code, (started_at at time zone ${ZONE})::date, product, count(*), sum(staked_cents), sum(won_cents), sum(rounds) from gs group by 1, 2, 3
          ) both_kinds
          group by 1, 2, 3
        ) x
        group by 1, 2
      ),
      betb as (
        select player_code, day, jsonb_object_agg(band, n) as j
        from (
          select player_code, day,
            case when hour < 5 then 'night' when hour < 12 then 'morning' when hour < 18 then 'afternoon' else 'evening' end as band,
            count(*) as n
          from b group by 1, 2, 3
        ) x
        group by 1, 2
      ),
      betm as (
        select player_code, day, jsonb_object_agg(market_group, n) as j
        from (select player_code, day, market_group, count(*) as n from b where product = any(${SCHEDULED_LIST}) group by 1, 2, 3) x
        group by 1, 2
      ),
      setl as (
        select player_code, (settled_at at time zone ${ZONE})::date as day, sum(payout_cents) as p
        from bets
        where org_id = ${orgId} and player_code in (select player_code from _aff)
          and settled_at >= (${lo}::date::timestamp at time zone ${ZONE}) and settled_at < ((${hi}::date + 1)::timestamp at time zone ${ZONE})
        group by 1, 2
      ),
      wdr as (
        select player_code, (requested_at at time zone ${ZONE})::date as day, count(*) as n, sum(amount_cents) as c
        from withdrawals
        where org_id = ${orgId} and player_code in (select player_code from _aff)
          and requested_at >= (${lo}::date::timestamp at time zone ${ZONE}) and requested_at < ((${hi}::date + 1)::timestamp at time zone ${ZONE})
        group by 1, 2
      ),
      wdc as (
        select player_code, (completed_at at time zone ${ZONE})::date as day,
          count(*) filter (where status = 'paid') as paid_n,
          coalesce(sum(amount_cents) filter (where status = 'paid'), 0) as paid_c,
          count(*) filter (where status = 'cancelled_by_player') as cancelled_n,
          coalesce(sum(amount_cents) filter (where status in ('cancelled_by_player', 'rejected')), 0) as returned_c
        from withdrawals
        where org_id = ${orgId} and player_code in (select player_code from _aff)
          and completed_at >= (${lo}::date::timestamp at time zone ${ZONE}) and completed_at < ((${hi}::date + 1)::timestamp at time zone ${ZONE})
        group by 1, 2
      ),
      bon as (
        select player_code, (granted_at at time zone ${ZONE})::date as day, count(*) as n, sum(amount_cents) as c
        from bonuses
        where org_id = ${orgId} and player_code in (select player_code from _aff)
          and granted_at >= (${lo}::date::timestamp at time zone ${ZONE}) and granted_at < ((${hi}::date + 1)::timestamp at time zone ${ZONE})
        group by 1, 2
      ),
      lim as (
        select player_code, (at at time zone ${ZONE})::date as day, count(*) as n,
          count(*) filter (
            where kind in ('deposit_daily', 'deposit_monthly')
              and ((new_value is null and old_value is not null) or new_value > old_value)
          ) as raises
        from limit_changes
        where org_id = ${orgId} and player_code in (select player_code from _aff)
          and at >= (${lo}::date::timestamp at time zone ${ZONE}) and at < ((${hi}::date + 1)::timestamp at time zone ${ZONE})
        group by 1, 2
      )
      select
        p.player_code, p.day,
        coalesce(dep.n, 0)::int as dep_count, coalesce(dep.c, 0)::bigint as dep_cents, coalesce(dep.f, 0)::int as dep_failed_count,
        coalesce(depm.j, '{}'::jsonb) as dep_by_method,
        coalesce(bet.n, 0)::int as bet_count,
        (coalesce(bet.s, 0) + coalesce(gsd.s, 0))::bigint as stake_cents, (coalesce(bet.p, 0) + coalesce(gsd.w, 0))::bigint as payout_cents,
        coalesce(betp.j, '{}'::jsonb) as bets_by_product, coalesce(betb.j, '{}'::jsonb) as bets_by_band, coalesce(betm.j, '{}'::jsonb) as bets_by_market,
        coalesce(gsd.n, 0)::int as session_count, coalesce(gsd.r, 0)::int as rounds,
        round(coalesce(pm.mins, 0))::int as play_minutes, round(coalesce(pm.night, 0))::int as night_minutes,
        (coalesce(setl.p, 0) + coalesce(gse.w, 0))::bigint as settled_payout_cents,
        coalesce(wdr.n, 0)::int as wd_requested_count, coalesce(wdr.c, 0)::bigint as wd_requested_cents,
        coalesce(wdc.paid_n, 0)::int as wd_paid_count, coalesce(wdc.paid_c, 0)::bigint as wd_paid_cents,
        coalesce(wdc.cancelled_n, 0)::int as wd_cancelled_count, coalesce(wdc.returned_c, 0)::bigint as wd_returned_cents,
        coalesce(bon.n, 0)::int as bonus_count, coalesce(bon.c, 0)::bigint as bonus_cents,
        coalesce(lim.n, 0)::int as limit_changes, coalesce(lim.raises, 0)::int as deposit_limit_raises,
        -- Money in: deposits that succeeded, payouts, bonuses, and withdrawals that came back.
        -- Money out: stakes, and withdrawals from the moment they are asked for.
        (coalesce(dep.c, 0) + coalesce(setl.p, 0) + coalesce(gse.w, 0) + coalesce(bon.c, 0) + coalesce(wdc.returned_c, 0)
          - coalesce(bet.s, 0) - coalesce(gsd.s, 0) - coalesce(wdr.c, 0))::bigint as net_cents
      from _pd p
      left join dep using (player_code, day)
      left join depm using (player_code, day)
      left join bet using (player_code, day)
      left join betp using (player_code, day)
      left join betb using (player_code, day)
      left join betm using (player_code, day)
      left join setl using (player_code, day)
      left join wdr using (player_code, day)
      left join wdc using (player_code, day)
      left join bon using (player_code, day)
      left join lim using (player_code, day)
      left join gsd using (player_code, day)
      left join gse using (player_code, day)
      left join pm using (player_code, day)
      where dep.player_code is not null or bet.player_code is not null or setl.player_code is not null
        or wdr.player_code is not null or wdc.player_code is not null or bon.player_code is not null or lim.player_code is not null
        or gsd.player_code is not null or gse.player_code is not null or pm.player_code is not null`;

    await tx`delete from player_days pd using _pd p where pd.org_id = ${orgId} and pd.player_code = p.player_code and pd.day = p.day`;
    await tx`
      insert into player_days (
        org_id, player_code, day, dep_count, dep_cents, dep_failed_count, dep_by_method, bet_count, stake_cents, payout_cents,
        bets_by_product, bets_by_band, bets_by_market, session_count, rounds, play_minutes, night_minutes, settled_payout_cents, wd_requested_count, wd_requested_cents,
        wd_paid_count, wd_paid_cents, wd_cancelled_count, wd_returned_cents, bonus_count, bonus_cents, limit_changes,
        deposit_limit_raises, net_cents, balance_est_cents)
      select ${orgId}::uuid, player_code, day, dep_count, dep_cents, dep_failed_count, dep_by_method, bet_count, stake_cents, payout_cents,
        bets_by_product, bets_by_band, bets_by_market, session_count, rounds, play_minutes, night_minutes, settled_payout_cents, wd_requested_count, wd_requested_cents,
        wd_paid_count, wd_paid_cents, wd_cancelled_count, wd_returned_cents, bonus_count, bonus_cents, limit_changes,
        deposit_limit_raises, net_cents, run.balance
      from _new
      join (
        -- The balance is a running total over every day the player has: the rebuilt days and the days left alone.
        select player_code, day, (sum(net_cents) over (partition by player_code order by day))::bigint as balance
        from (
          select player_code, day, net_cents from _new
          union all
          select player_code, day, net_cents from player_days where org_id = ${orgId} and player_code in (select player_code from _aff)
        ) every_day
      ) run using (player_code, day)`;

    // A changed day moves the balance of every later day of that player, so the days left alone are checked too.
    await tx`
      update player_days pd set balance_est_cents = run.balance
      from (
        select player_code, day, (sum(net_cents) over (partition by player_code order by day))::bigint as balance
        from player_days where org_id = ${orgId} and player_code in (select player_code from _aff)
      ) run
      where pd.org_id = ${orgId} and pd.player_code = run.player_code and pd.day = run.day
        and pd.balance_est_cents is distinct from run.balance`;

    // The market calendar, for the days touched.
    await tx`create temp table _days on commit drop as select distinct day from _pd`;
    await tx`delete from market_days where org_id = ${orgId} and day in (select day from _days)`;
    const market = await tx`
      insert into market_days (org_id, market_group, day, players, bets)
      select ${orgId}::uuid, market_group, day, count(distinct player_code)::int, count(*)::int
      from (
        select market_group, player_code, (placed_at at time zone ${ZONE})::date as day
        from bets
        where org_id = ${orgId} and product = any(${SCHEDULED_LIST})
          and placed_at >= (${lo}::date::timestamp at time zone ${ZONE}) and placed_at < ((${hi}::date + 1)::timestamp at time zone ${ZONE})
      ) x
      where day in (select day from _days)
      group by market_group, day`;

    // One summary row per player, for the Players table.
    await tx`delete from player_facts where org_id = ${orgId} and player_code in (select player_code from _aff)`;
    await tx`
      insert into player_facts (org_id, player_code, first_active_day, last_active_day, last_bet_day, last_deposit_day, products, balance_est_cents)
      select ${orgId}::uuid, pd.player_code, min(pd.day),
        max(pd.day) filter (where pd.bet_count > 0 or pd.session_count > 0 or pd.dep_count + pd.dep_failed_count > 0 or pd.wd_requested_count > 0),
        -- "Last bet" is the last day of play of any kind: a bet, or a game session.
        max(pd.day) filter (where pd.bet_count > 0 or pd.session_count > 0),
        max(pd.day) filter (where pd.dep_count > 0),
        coalesce((
          select array_agg(distinct k order by k)
          from player_days x, jsonb_object_keys(x.bets_by_product) k
          where x.org_id = ${orgId} and x.player_code = pd.player_code
        ), '{}'),
        (array_agg(pd.balance_est_cents order by pd.day desc))[1]
      from player_days pd
      where pd.org_id = ${orgId} and pd.player_code in (select player_code from _aff)
      group by pd.player_code`;

    // Baselines are measured back from the newest day of data, so new data moves every player's window.
    const [newest] = await tx<Array<{ day: string | null }>>`select max(day)::text as day from player_days where org_id = ${orgId}`;
    const asOf = newest?.day ?? null;
    await tx`delete from player_baselines where org_id = ${orgId}`;
    const baselines = asOf ? await writeBaselines(tx, orgId, asOf) : 0;

    return { playerDays: span.days, players: span.players, marketDays: market.count, baselines, asOf };
  }) as Promise<RebuildResult>;
}

/**
 * Writes every player's baseline as measured back from `asOf`. The weekly run calls this for the
 * week it is scoring, so a past week is judged against what was normal then.
 */
export async function writeBaselines(tx: TransactionSql, orgId: string, asOf: string): Promise<number> {
  const { from, to } = baselineWindow(asOf);
  await tx`delete from player_baselines where org_id = ${orgId} and as_of = ${asOf}::date`;
  const written = await tx`
        insert into player_baselines (
          org_id, player_code, as_of, window_from, window_to, bet_days, bet_count, usual_gap_days, longest_gap_days, median_stake_cents,
          median_stake_by_product, dep_count, dep_days, dep_cents, usual_deposit_cents, products, hours, markets, market_weekdays)
        with
        w as materialized (select * from player_days where org_id = ${orgId} and day between ${from}::date and ${to}::date),
        agg as (
          select player_code,
            -- A day of play is a day with a bet or a game session (Phase 10A); a session counts as one bet.
            count(*) filter (where bet_count > 0 or session_count > 0)::int as bet_days, sum(bet_count + session_count)::int as bet_count,
            sum(dep_count)::int as dep_count, count(*) filter (where dep_count > 0)::int as dep_days, sum(dep_cents)::bigint as dep_cents
          from w group by 1
        ),
        gaps as (
          select player_code, percentile_cont(0.5) within group (order by gap) as gap, max(gap)::int as longest
          from (select player_code, day - lag(day) over (partition by player_code order by day) as gap from w where bet_count > 0 or session_count > 0) x
          where gap is not null
          group by 1
        ),
        stake as (
          select player_code, round(percentile_cont(0.5) within group (order by stake_cents))::bigint as median
          from bets
          where org_id = ${orgId}
            and placed_at >= (${from}::date::timestamp at time zone ${ZONE}) and placed_at < ((${to}::date + 1)::timestamp at time zone ${ZONE})
          group by 1
        ),
        -- Each product against itself: a bet's stake, or a session's stake per round.
        stakep as (
          select player_code, jsonb_object_agg(product, jsonb_build_object('median', median, 'count', n)) as j
          from (
            select player_code, product, round(percentile_cont(0.5) within group (order by stake))::bigint as median, count(*)::int as n
            from (
              select player_code, product, stake_cents::numeric as stake
              from bets
              where org_id = ${orgId}
                and placed_at >= (${from}::date::timestamp at time zone ${ZONE}) and placed_at < ((${to}::date + 1)::timestamp at time zone ${ZONE})
              union all
              select s.player_code, coalesce(s.product, g.product, 'other'), s.staked_cents::numeric / s.rounds
              from game_sessions s left join games g on g.org_id = s.org_id and g.game_id = s.game_id
              where s.org_id = ${orgId} and s.rounds > 0
                and s.started_at >= (${from}::date::timestamp at time zone ${ZONE}) and s.started_at < ((${to}::date + 1)::timestamp at time zone ${ZONE})
            ) every_stake
            group by 1, 2
          ) x
          group by 1
        ),
        prod as (
          select player_code, jsonb_object_agg(k, n) as j
          from (select w.player_code, e.key as k, sum((e.value ->> 'count')::int) as n from w, jsonb_each(w.bets_by_product) e group by 1, 2) x
          group by 1
        ),
        hrs as (
          select player_code, jsonb_object_agg(k, n) as j
          from (select w.player_code, e.key as k, sum(e.value::int) as n from w, jsonb_each_text(w.bets_by_band) e group by 1, 2) x
          group by 1
        ),
        cal as (
          select market_group, count(*)::int as rounds
          from market_days
          where org_id = ${orgId} and day between ${from}::date and ${to}::date and players >= ${MARKET_DAY_MIN_PLAYERS}
          group by 1
        ),
        mk as (
          select x.player_code, jsonb_object_agg(x.k, jsonb_build_object('daysBet', x.d, 'rounds', coalesce(cal.rounds, 0))) as j
          from (select w.player_code, e.key as k, count(*)::int as d from w, jsonb_object_keys(w.bets_by_market) e(key) group by 1, 2) x
          left join cal on cal.market_group = x.k
          group by 1
        ),
        mkw as (
          select player_code, jsonb_object_agg(k, j) as j
          from (
            select player_code, k, jsonb_object_agg(weekday, d) as j
            from (
              select w.player_code, e.key as k, (extract(isodow from w.day)::int - 1)::text as weekday, count(*)::int as d
              from w, jsonb_object_keys(w.bets_by_market) e(key) group by 1, 2, 3
            ) per_day
            group by 1, 2
          ) per_market
          group by 1
        )
        select ${orgId}::uuid, agg.player_code, ${asOf}::date, ${from}::date, ${to}::date,
          agg.bet_days, agg.bet_count, gaps.gap, gaps.longest, stake.median, coalesce(stakep.j, '{}'::jsonb),
          agg.dep_count, agg.dep_days, agg.dep_cents,
          case when agg.dep_count > 0 then round(agg.dep_cents::numeric / agg.dep_count)::bigint end,
          coalesce(prod.j, '{}'::jsonb), coalesce(hrs.j, '{}'::jsonb), coalesce(mk.j, '{}'::jsonb), coalesce(mkw.j, '{}'::jsonb)
        from agg
        left join gaps using (player_code)
        left join stake using (player_code)
        left join stakep using (player_code)
        left join prod using (player_code)
        left join hrs using (player_code)
        left join mk using (player_code)
        left join mkw using (player_code)
        where agg.bet_count > 0 or agg.dep_count > 0`;
  return written.count;
}

/** True when an import has landed that the model has not caught up with. */
export async function modelIsBehind(orgId: string): Promise<boolean> {
  const [row] = await sql<Array<{ behind: boolean }>>`select exists (select 1 from rollup_dirty where org_id = ${orgId}) as behind`;
  return row?.behind ?? false;
}

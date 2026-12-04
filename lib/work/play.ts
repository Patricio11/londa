// How a player plays (ROADMAP.md Phase 10A.4), read from the bets and game sessions for the days
// the player page shows. The summary itself is worked out in lib/work/play-summary.ts.

import { sql } from "@/db/client";
import { type PlaySummary, summarisePlay } from "@/lib/work/play-summary";

export type { PlaySummary } from "@/lib/work/play-summary";

/**
 * One player's play between two instants. Bets by when they were placed; sessions by when they ended.
 * The seven days of sittings and the play clock end at weekEnd: the end of the data the week's flags read.
 */
export async function playerPlay(orgId: string, code: string, from: Date, to: Date, weekEnd: Date = to): Promise<PlaySummary> {
  const a = from.toISOString();
  const b = to.toISOString();
  const [bets, sessions, file] = await Promise.all([
    sql<Array<{ product: string; stake: number; net: number }>>`
      select product, stake_cents::float8 as stake,
        case when settled_at is not null and settled_at < ${b}::timestamptz then payout_cents - stake_cents else 0 end::float8 as net
      from bets where org_id = ${orgId} and player_code = ${code} and placed_at >= ${a}::timestamptz and placed_at < ${b}::timestamptz`,
    sql<Array<{ started: number; ended: number; rounds: number; staked: number; won: number; product: string }>>`
      select (extract(epoch from s.started_at) * 1000)::float8 as started, (extract(epoch from s.ended_at) * 1000)::float8 as ended,
        s.rounds, s.staked_cents::float8 as staked, s.won_cents::float8 as won, coalesce(s.product, g.product, 'other') as product
      from game_sessions s left join games g on g.org_id = s.org_id and g.game_id = s.game_id
      where s.org_id = ${orgId} and s.player_code = ${code} and s.ended_at > ${a}::timestamptz and s.ended_at <= ${b}::timestamptz
      order by s.started_at`,
    sql<Array<{ has: boolean }>>`select exists (select 1 from imports where org_id = ${orgId} and kind = 'sessions' and status = 'committed') as has`,
  ]);
  return summarisePlay({
    bets: bets.map((r) => ({ product: r.product, stakeCents: r.stake, netCents: r.net })),
    sessions: sessions.map((r) => ({ startedAt: r.started, endedAt: r.ended, rounds: r.rounds, stakedCents: r.staked, wonCents: r.won, product: r.product })),
    to: Math.min(weekEnd.getTime(), to.getTime()),
    hasSessionsFile: file[0]?.has ?? false,
  });
}

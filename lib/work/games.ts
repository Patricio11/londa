// What a player plays: each league or draw in the bets file (its market group), with how often,
// how much was staked, and what the player won or lost on it. Read from the bets themselves.

import { sql } from "@/db/client";

export interface GamePlayed {
  game: string;
  product: string;
  bets: number;
  stakeCents: number;
  /** Paid out minus staked, on settled bets only: below zero the player lost money on this game. */
  netCents: number;
  /** Bets not settled yet: their outcome is not in the net. */
  open: number;
}

export interface GamesSummary {
  games: GamePlayed[];
  mostPlayed: GamePlayed | null;
  /** Null when the player plays one game only. */
  leastPlayed: GamePlayed | null;
  /** The game the player lost most on. Null when they lost on none. */
  losesMost: GamePlayed | null;
  /** The game the player did best on, when they came out ahead on any. */
  winsMost: GamePlayed | null;
}

export async function playerGames(orgId: string, code: string, from: Date, to: Date): Promise<GamesSummary> {
  const rows = await sql<Array<{ game: string; product: string; bets: number; stake: string; net: string; open: number }>>`
    select market_group as game, min(product) as product, count(*)::int as bets, sum(stake_cents)::bigint as stake,
      coalesce(sum(payout_cents - stake_cents) filter (where settled_at is not null), 0)::bigint as net,
      (count(*) filter (where settled_at is null))::int as open
    from bets
    where org_id = ${orgId} and player_code = ${code} and placed_at >= ${from.toISOString()}::timestamptz and placed_at < ${to.toISOString()}::timestamptz
    group by market_group`;
  const games = rows
    .map((r) => ({ game: r.game, product: r.product, bets: r.bets, stakeCents: Number(r.stake), netCents: Number(r.net), open: r.open }))
    .sort((a, b) => b.bets - a.bets || b.stakeCents - a.stakeCents || a.game.localeCompare(b.game));
  const byNet = [...games].sort((a, b) => a.netCents - b.netCents);
  return {
    games,
    mostPlayed: games[0] ?? null,
    leastPlayed: games.length > 1 ? games.at(-1)! : null,
    losesMost: byNet[0] && byNet[0].netCents < 0 ? byNet[0] : null,
    winsMost: byNet.at(-1) && byNet.at(-1)!.netCents > 0 ? byNet.at(-1)! : null,
  };
}

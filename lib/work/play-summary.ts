// How a player plays (ROADMAP.md Phase 10A.4). Pure: rows in, the summary out.
//: each product with its time, rounds, stake and net;
// the sittings of the last seven days; the play clock; and what an hour of play costs them. Read
// from the bets and the game sessions themselves, for the days the player page shows.

import { groupOf, type ProductGroup, productOf, type Product } from "@/lib/engine/products";
import { type Sitting, sittingsOf } from "@/lib/engine/sittings";
import type { SessionFact } from "@/lib/engine/types";

const DAY_MS = 86_400_000;
const OFFSET_MS = 2 * 60 * 60 * 1000;

export interface ProductPlay {
  product: Product;
  group: ProductGroup;
  /** Bets placed, or game sessions played. */
  bets: number;
  sessions: number;
  /** Minutes in game sessions. Bets carry no time. */
  minutes: number;
  rounds: number;
  stakeCents: number;
  /** Paid out minus staked: settled bets and ended sessions. Below zero the player lost. */
  netCents: number;
  /** Share of everything staked in the days shown, 0 to 1. */
  share: number;
}

export interface PlaySummary {
  products: ProductPlay[];
  stakeCents: number;
  /** Sittings that began in the last seven days shown, newest first. */
  sittings: Array<Sitting & { netCents: number; pace: number | null }>;
  /** The last seven days shown. */
  week: { minutes: number; nightMinutes: number; sittings: number; longestMinutes: number };
  /** Every day shown. */
  minutes: number;
  /** What the player lost in game sessions, per hour played. Null with no time, or when they came out ahead. */
  costPerHourCents: number | null;
  /** True when a game sessions file has been imported: without it, time cannot be known. */
  hasSessionsFile: boolean;
}

/** Minutes of [start, end) that fall between 00:00 and 05:00, South African time. */
export function nightMinutesOf(start: number, end: number): number {
  let total = 0;
  for (let day = Math.floor((start + OFFSET_MS) / DAY_MS); day * DAY_MS - OFFSET_MS < end; day++) {
    const from = day * DAY_MS - OFFSET_MS;
    const to = from + 5 * 3_600_000;
    total += Math.max(0, Math.min(end, to) - Math.max(start, from));
  }
  return Math.round(total / 60_000);
}

/** Minutes covered by a set of intervals, overlaps counted once. */
function covered(intervals: Array<[number, number]>): number {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let end = -Infinity;
  for (const [s, e] of sorted) {
    if (e <= end) continue;
    total += e - Math.max(s, end);
    end = e;
  }
  return Math.round(total / 60_000);
}

export function summarisePlay(o: {
  bets: ReadonlyArray<{ product: string; stakeCents: number; netCents: number }>;
  sessions: readonly SessionFact[];
  to: number;
  hasSessionsFile: boolean;
}): PlaySummary {
  const byProduct = new Map<Product, ProductPlay>();
  const row = (p: string) => {
    const product = productOf(p);
    let r = byProduct.get(product);
    if (!r) byProduct.set(product, (r = { product, group: groupOf(product), bets: 0, sessions: 0, minutes: 0, rounds: 0, stakeCents: 0, netCents: 0, share: 0 }));
    return r;
  };
  for (const b of o.bets) {
    const r = row(b.product);
    r.bets += 1;
    r.stakeCents += b.stakeCents;
    r.netCents += b.netCents;
  }
  for (const s of o.sessions) {
    const r = row(s.product);
    r.sessions += 1;
    r.rounds += s.rounds;
    r.stakeCents += s.stakedCents;
    r.netCents += s.wonCents - s.stakedCents;
  }
  // Time per product: each product's own sessions, overlaps within it counted once.
  for (const [product, r] of byProduct) {
    r.minutes = covered(o.sessions.filter((s) => productOf(s.product) === product).map((s) => [s.startedAt, s.endedAt]));
  }
  const stakeCents = [...byProduct.values()].reduce((sum, r) => sum + r.stakeCents, 0);
  for (const r of byProduct.values()) r.share = stakeCents > 0 ? r.stakeCents / stakeCents : 0;
  const products = [...byProduct.values()].sort((a, b) => b.stakeCents - a.stakeCents || a.product.localeCompare(b.product));

  const weekFrom = o.to - 7 * DAY_MS;
  const recent = o.sessions.filter((s) => s.endedAt > weekFrom && s.startedAt < o.to);
  const sittings = sittingsOf(recent)
    .filter((s) => s.start >= weekFrom || s.end > weekFrom)
    .map((s) => ({ ...s, netCents: s.wonCents - s.stakedCents, pace: s.minutes > 0 && s.rounds > 0 ? Math.round((s.rounds / s.minutes) * 10) / 10 : null }))
    .reverse();
  const clipped = recent.map((s) => [Math.max(s.startedAt, weekFrom), s.endedAt] as [number, number]);
  const minutes = covered(o.sessions.map((s) => [s.startedAt, s.endedAt]));
  const lost = -o.sessions.reduce((sum, s) => sum + s.wonCents - s.stakedCents, 0);
  return {
    products,
    stakeCents,
    sittings,
    week: {
      minutes: covered(clipped),
      nightMinutes: clipped.reduce((sum, [s, e]) => sum + nightMinutesOf(s, e), 0),
      sittings: sittings.length,
      longestMinutes: Math.max(0, ...sittings.map((s) => s.minutes)),
    },
    minutes,
    costPerHourCents: minutes > 0 && lost > 0 ? Math.round(lost / (minutes / 60)) : null,
    hasSessionsFile: o.hasSessionsFile,
  };
}


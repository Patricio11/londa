// The arithmetic of a result (ROADMAP.md Phase 6). Pure, so it can be tested without a database.
// The fair comparison is everyone open to contact against the comparison group. Contacted is a
// count inside the first group and never a group of its own: staff choose whom to contact.

import { formatCount } from "@/lib/format";

/** A player counts as kept when they place a bet within this many days of the week's Monday, unless another number was agreed with the operator (Phase 13). */
export const OUTCOME_DAYS = 14;
/** Under this many players a group gets no percentage: "too few to say". */
export const MIN_GROUP = 20;
/** The rolling window, in weeks. */
export const WINDOWS = [4, 8, 12] as const;
export const DEFAULT_WINDOW = 8;

export interface GroupCount {
  players: number;
  betAgain: number;
  /** What each player in the group deposited in the same 14 days, in cents. One entry a player. */
  deposits?: number[];
}

export interface WeekCounts {
  open: GroupCount & { contacted: number };
  comparison: GroupCount;
}

export type Rate = { kind: "rate"; pct: number } | { kind: "too_few" };

/** The share that bet again, or "too few" when the group is under the minimum. */
export function rateOf(group: GroupCount, min: number = MIN_GROUP): Rate {
  if (group.players < min) return { kind: "too_few" };
  return { kind: "rate", pct: Math.round((group.betAgain / group.players) * 1000) / 10 };
}

export const EMPTY: WeekCounts = { open: { players: 0, betAgain: 0, contacted: 0 }, comparison: { players: 0, betAgain: 0 } };

/** Weeks added together. A player on Keep in two weeks is counted in each. */
export function pool(weeks: readonly WeekCounts[]): WeekCounts {
  const out: WeekCounts = { open: { ...EMPTY.open }, comparison: { ...EMPTY.comparison } };
  for (const w of weeks) {
    out.open.players += w.open.players;
    out.open.betAgain += w.open.betAgain;
    out.open.contacted += w.open.contacted;
    out.comparison.players += w.comparison.players;
    out.comparison.betAgain += w.comparison.betAgain;
    if (w.open.deposits) out.open.deposits = [...(out.open.deposits ?? []), ...w.open.deposits];
    if (w.comparison.deposits) out.comparison.deposits = [...(out.comparison.deposits ?? []), ...w.comparison.deposits];
  }
  return out;
}

export function rateWords(rate: Rate): string {
  return rate.kind === "too_few" ? "too few to say" : `${rate.pct.toFixed(1)}%`;
}

/** The middle value. With an even count, the mean of the middle two. Null with nothing to measure. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A length of time in words: "3 hours", "2 days 4 hours". Under an hour is "under an hour". */
export function durationWords(ms: number): string {
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) return "under an hour";
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  const d = days === 0 ? "" : `${days} ${days === 1 ? "day" : "days"}`;
  const h = rest === 0 ? "" : `${rest} ${rest === 1 ? "hour" : "hours"}`;
  return [d, h].filter(Boolean).join(" ");
}

const n = formatCount;
const were = (count: number) => (count === 1 ? "was" : "were");

/**
 * A result in words (DESIGN.md 5): the number, and what it rests on. Counts only. A percentage
 * is a separate thing, shown beside this when the group is big enough to carry one.
 */
export function resultSentence(c: WeekCounts, days: number = OUTCOME_DAYS): string {
  const open =
    c.open.players === 0
      ? "Nobody was open to contact."
      : `${n(c.open.betAgain)} of ${n(c.open.players)} ${c.open.players === 1 ? "player" : "players"} open to contact bet again within ${days} days (${n(c.open.contacted)} ${were(c.open.contacted)} contacted).`;
  const comparison =
    c.comparison.players === 0
      ? "Nobody was in the comparison group."
      : c.comparison.players === 1
        ? `The 1 player in the comparison group ${c.comparison.betAgain === 1 ? "did" : "did not"}.`
        : `Of the ${n(c.comparison.players)} in the comparison group, ${n(c.comparison.betAgain)} did.`;
  return `${open} ${comparison}`;
}

/** The average of a group's deposits in cents. Null when nobody is in it. */
export function averageDeposit(group: GroupCount): number | null {
  const d = group.deposits ?? [];
  return d.length === 0 ? null : d.reduce((s, v) => s + v, 0) / d.length;
}

export interface Worth {
  /** Average deposited a player in the 14 days, in cents. */
  openAverage: number;
  comparisonAverage: number;
  /** Open minus comparison, a player. */
  gapEach: number;
  /** The gap times the players open to contact: what the contact may have brought in. */
  gapTotal: number;
}

/**
 * What the players open to contact deposited against the comparison group, in rands. Counted
 * over the same 14 days as "bet again", from the week's Monday, so both groups are measured
 * over the same days whether or not anyone was contacted.
 */
export function worthOf(c: WeekCounts): Worth | null {
  const open = averageDeposit(c.open);
  const comparison = averageDeposit(c.comparison);
  if (open === null || comparison === null) return null;
  const gapEach = open - comparison;
  return { openAverage: open, comparisonAverage: comparison, gapEach, gapTotal: gapEach * c.open.players };
}

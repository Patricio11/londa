// Sittings (ROADMAP.md Phase 10A). A player who moves from one slot to another, or plays two
// tables at once, is still sitting in the same chair. Sessions on any game are joined into one
// sitting when the break between them is under 15 minutes. Time played is measured in sittings,
// as a person lives it. Pure: no database, no clock.

import type { Ms, SessionFact } from "@/lib/engine/types";

/** A break this long or longer ends a sitting. */
export const SITTING_GAP_MINUTES = 15;

export interface Sitting {
  start: Ms;
  end: Ms;
  minutes: number;
  rounds: number;
  stakedCents: number;
  wonCents: number;
  /** Products played in the sitting, in the order first played. */
  products: string[];
  sessions: number;
}

/** Staked minus won: what the sitting cost. Negative when it won. */
export const lossOf = (s: Pick<Sitting, "stakedCents" | "wonCents">): number => s.stakedCents - s.wonCents;

/** Average stake on one round. Null for a sitting with no rounds counted. */
export const stakePerRound = (s: Pick<Sitting, "stakedCents" | "rounds">): number | null => (s.rounds > 0 ? s.stakedCents / s.rounds : null);

export function sittingsOf(sessions: readonly SessionFact[], gapMinutes = SITTING_GAP_MINUTES): Sitting[] {
  const sorted = [...sessions].sort((a, b) => a.startedAt - b.startedAt || a.endedAt - b.endedAt);
  const out: Sitting[] = [];
  let current: Sitting | null = null;
  for (const s of sorted) {
    if (current && s.startedAt - current.end < gapMinutes * 60_000) {
      current.end = Math.max(current.end, s.endedAt);
      current.rounds += s.rounds;
      current.stakedCents += s.stakedCents;
      current.wonCents += s.wonCents;
      current.sessions += 1;
      if (!current.products.includes(s.product)) current.products.push(s.product);
      continue;
    }
    if (current) out.push(current);
    current = { start: s.startedAt, end: s.endedAt, minutes: 0, rounds: s.rounds, stakedCents: s.stakedCents, wonCents: s.wonCents, products: [s.product], sessions: 1 };
  }
  if (current) out.push(current);
  for (const s of out) s.minutes = Math.round((s.end - s.start) / 60_000);
  return out;
}

// The sign-in limits and the one decision they make, with no database and no clock: tested in
// tests/unit/limits.test.ts, used by lib/auth/limits.ts.

export type AttemptKind = "password" | "reset";

export interface Limit {
  /** How many count before the hold. */
  max: number;
  /** The window they are counted in, and how long the hold lasts after the last of them. */
  minutes: number;
  /** For a password, only wrong ones count; for a reset request, every one does. */
  counts: "failed" | "all";
}

export const LIMITS: Record<AttemptKind, { perEmail: Limit; perIp: Limit }> = {
  password: { perEmail: { max: 5, minutes: 15, counts: "failed" }, perIp: { max: 20, minutes: 15, counts: "failed" } },
  reset: { perEmail: { max: 3, minutes: 60, counts: "all" }, perIp: { max: 10, minutes: 60, counts: "all" } },
};

export interface Attempt {
  at: Date;
  ok: boolean;
}

/**
 * Pure: given the recent tries (any order; the store gives two windows' worth) and the limit, until
 * when the next try is held, or null. A hold starts when `max` counted tries fall within `minutes`
 * of each other, and lasts `minutes` after the last of them. Where only wrong tries count, a right
 * one starts the count again.
 */
export function heldUntil(attempts: readonly Attempt[], limit: Limit, now: Date): Date | null {
  const span = limit.minutes * 60_000;
  const lastRight = limit.counts === "failed" ? Math.max(-Infinity, ...attempts.filter((a) => a.ok).map((a) => a.at.getTime())) : -Infinity;
  const times = attempts
    .filter((a) => (limit.counts === "all" || !a.ok) && a.at.getTime() > lastRight)
    .map((a) => a.at.getTime())
    .sort((a, b) => a - b);
  let until: number | null = null;
  for (let i = limit.max - 1; i < times.length; i++) {
    if (times[i]! - times[i - limit.max + 1]! <= span) until = times[i]! + span;
  }
  return until !== null && until > now.getTime() ? new Date(until) : null;
}

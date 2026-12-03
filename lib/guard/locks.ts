// The rules of the persistent lock (ROADMAP.md Phase 5.1). Pure.

import type { LocalDay } from "@/lib/week";

/**
 * A Protect lock can be released only after the player has been clear of Concern-level flags
 * for this many days. A starting point, like every threshold: it moves to Settings in Phase 10.
 */
export const LOCK_RELEASE_AFTER_DAYS = 30;

export type Releasable = { ok: true; clearDays: number } | { ok: false; clearDays: number; from: LocalDay };

/**
 * "Clear" is measured in the data, not on the calendar: from the Sunday of the last run that
 * still had the player at Concern or Act now, to the Sunday the newest run was built from.
 * Days with no import behind them prove nothing, so they do not count.
 */
export function releasable(o: { lastHarmAsOf: LocalDay; newestAsOf: LocalDay; afterDays?: number }): Releasable {
  const need = o.afterDays ?? LOCK_RELEASE_AFTER_DAYS;
  const clearDays = Math.max(0, o.newestAsOf - o.lastHarmAsOf);
  return clearDays >= need ? { ok: true, clearDays } : { ok: false, clearDays, from: o.lastHarmAsOf + need };
}

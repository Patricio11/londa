// Frozen weeks. A week's lists can be scored again during the calendar week they were first
// built in: the files of one import arrive one after another, and each adds to what the lists
// can see. Once that week is over the lists are frozen. They keep the players, the reasons and
// the rule set they had, so what staff saw and acted on can be shown again exactly.
//
// An operator admin can ask the platform owner, with a note, to reopen a frozen week. A granted
// request leaves the week open to scoring until the end of the calendar week it was granted in.

import { formatDateTime, formatDayWithYear } from "@/lib/format";
import { localDayOf, weekAt } from "@/lib/week";

export function isFrozen(firstScoredAt: Date, now: Date, reopenedUntil: Date | null = null): boolean {
  if (reopenedUntil !== null && now.getTime() < reopenedUntil.getTime()) return false;
  return weekAt(firstScoredAt).monday < weekAt(now).monday;
}

/** The sentence a screen shows under a frozen or reopened week's lists. Empty for a week still open. */
export function frozenWords(run: { firstScoredAt: Date; ranAt: Date; ruleSetVersion: number; reopenedUntil?: Date | null }, now: Date): string {
  if (run.reopenedUntil && now.getTime() < run.reopenedUntil.getTime()) {
    return ` Reopened at the platform owner's grant: it can be scored again until ${formatDayWithYear(localDayOf(new Date(run.reopenedUntil.getTime() - 1)))}, then it freezes again.`;
  }
  if (!isFrozen(run.firstScoredAt, now)) return "";
  return ` Frozen: these lists were last scored on ${formatDateTime(run.ranAt)} with rule set version ${run.ruleSetVersion}, and no import or rule change alters them now.`;
}

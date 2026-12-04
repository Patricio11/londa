// Frozen weeks. A week's lists can be scored again during the calendar week they were first
// built in: the files of one import arrive one after another, and each adds to what the lists
// can see. Once that week is over the lists are frozen. They keep the players, the reasons and
// the rule set they had, so what staff saw and acted on can be shown again exactly.

import { formatDateTime } from "@/lib/format";
import { weekAt } from "@/lib/week";

export function isFrozen(firstScoredAt: Date, now: Date): boolean {
  return weekAt(firstScoredAt).monday < weekAt(now).monday;
}

/** The sentence a screen shows under a frozen week's lists. Empty for a week still open. */
export function frozenWords(run: { firstScoredAt: Date; ranAt: Date; ruleSetVersion: number }, now: Date): string {
  if (!isFrozen(run.firstScoredAt, now)) return "";
  return ` Frozen: these lists were last scored on ${formatDateTime(run.ranAt)} with rule set version ${run.ruleSetVersion}, and no import or rule change alters them now.`;
}

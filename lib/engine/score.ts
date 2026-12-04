// One player, one week: every signal that is on, then the levels, then quiet after harm.

import { isHarmLevel, keepLevel, protectLevel } from "@/lib/engine/levels";
import type { RuleSet } from "@/lib/engine/rules";
import { SIGNALS } from "@/lib/engine/signals";
import { KEEP_SIGNALS, PROTECT_SIGNALS, SESSION_SIGNALS, type Facts, type RunContext, type Score, type SignalId, type SignalResult } from "@/lib/engine/types";

/** What is known about harm in the player's recent past, from earlier runs and the players file. */
export interface RecentHarm {
  /** Locked (self-excluded or on a break), or on Protect at Concern or Act now, inside the quiet-after-harm period. */
  withinPeriod: boolean;
}

function run(ids: readonly SignalId[], facts: Facts, rules: RuleSet, context: RunContext): SignalResult[] {
  const results: SignalResult[] = [];
  for (const id of ids) {
    if (!rules[id].on) continue;
    const result = SIGNALS[id](facts, rules, context);
    if (result) results.push(result);
  }
  return results;
}

export function scorePlayer(facts: Facts, rules: RuleSet, context: RunContext, harm: RecentHarm): Score {
  const protect = run(PROTECT_SIGNALS, facts, rules, context);
  const level = protectLevel(protect, rules);
  // A closed or suspended account is not a player to keep: no Keep signal is raised for one.
  const raised = facts.accountOpen ? run(KEEP_SIGNALS, facts, rules, context) : [];
  // Rule 5: someone who stopped betting while in trouble is never listed as a player to win
  // back. Harm this very week counts as much as harm twelve weeks ago.
  const quiet = harm.withinPeriod || isHarmLevel(level);
  const keep = quiet ? [] : raised;
  return { keep, protect, keepLevel: keepLevel(keep), protectLevel: level, silenced: quiet ? raised : [] };
}

/** Signals that exist and did not run, with the reason, for the run's record. */
export function skippedSignals(rules: RuleSet, hasLimitsFile: boolean, hasSessionsFile = false): Array<{ signalId: SignalId; why: string }> {
  const skipped: Array<{ signalId: SignalId; why: string }> = [];
  for (const id of [...KEEP_SIGNALS, ...PROTECT_SIGNALS]) {
    const rule = rules[id];
    if (!rule.on) skipped.push({ signalId: id, why: "offBecause" in rule ? rule.offBecause : "Switched off in the rule set." });
    else if (id === "P8" && !hasLimitsFile) skipped.push({ signalId: id, why: "No limits file has been imported." });
    else if (SESSION_SIGNALS.includes(id) && !hasSessionsFile) skipped.push({ signalId: id, why: "No game sessions file has been imported." });
  }
  return skipped;
}

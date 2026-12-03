// Level logic (ROADMAP.md Phase 3).

import type { RuleSet } from "@/lib/engine/rules";
import type { KeepLevel, ProtectLevel, ProtectSignalId, SignalResult } from "@/lib/engine/types";

/** Keep: Likely with one signal, Very likely with two or more. */
export function keepLevel(results: readonly SignalResult[]): KeepLevel {
  if (results.length >= 2) return "very_likely";
  return results.length === 1 ? "likely" : "none";
}

/**
 * Protect: Watch with one signal. Concern with two or more, or any one marked serious.
 * Act now with three or more including one marked serious.
 */
export function protectLevel(results: readonly SignalResult[], rules: RuleSet): ProtectLevel {
  const serious = results.some((r) => rules[r.signalId as ProtectSignalId].serious);
  if (results.length >= 3 && serious) return "act_now";
  if (results.length >= 2 || serious) return "concern";
  return results.length === 1 ? "watch" : "none";
}

/** A level that locks the player out of every promotion (Rule 1). */
export function isHarmLevel(level: ProtectLevel): boolean {
  return level === "concern" || level === "act_now";
}

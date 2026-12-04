// The rule set: which signals are on, and their thresholds (ROADMAP.md Appendix B). It is a
// versioned document. The defaults ship here; the copy a run used is stored with the run.
//
// These numbers are starting points reasoned from first principles. They are not industry
// standards and have not been tested on real data. Phase 13 exists to correct them.

import type { SignalId } from "@/lib/engine/types";

export interface RuleSet {
  version: number;
  /** No Keep signal for a player locked, or at Concern or Act now, within this many days. */
  quietAfterHarmDays: number;
  K1: { on: boolean; gapMultiple: number; minDays: number; minBetDays: number; beyondLongestGap: boolean };
  K2: { on: boolean; days: number; ratio: number; minRecentDeposits: number; minBaselineDeposits: number };
  K3: { on: boolean; days: number; minFailed: number };
  K4: { on: boolean; share: number; quietDays: number; winWithinHours: number };
  K5: { on: boolean; noDepositDays: number };
  K6: { on: boolean; minHabitDays: number };
  K7: { on: boolean; registeredWithinDays: number; noSecondWithinDays: number };
  P1: { on: boolean; serious: boolean; growth: number; weeks: number; minWeeklyCents: number };
  P2: { on: boolean; serious: boolean; minDeposits: number; normMultiple: number; days: number };
  P3: { on: boolean; serious: boolean; withinMinutes: number; nearZeroCents: number; times: number; days: number };
  P4: { on: boolean; serious: boolean; times: number; days: number };
  /** Fires on the share of bets at night, or the share of time played at night (Phase 10A). */
  P5: { on: boolean; serious: boolean; share: number; minBets: number; days: number; minMinutes: number };
  P6: { on: boolean; serious: boolean; withinMinutes: number; times: number; days: number };
  P7: { on: boolean; serious: boolean; multiple: number; days: number; minRecentBets: number; minBaselineBets: number };
  P8: { on: boolean; serious: boolean; times: number; days: number };
  P9: { on: boolean; serious: boolean; minHours: number; times: number; days: number };
  P10: { on: boolean; serious: boolean; offBecause: string };
  P11: { on: boolean; serious: boolean; minLossCents: number; withinMinutes: number; stakeMultiple: number; times: number; days: number };
  P12: { on: boolean; serious: boolean; minRoundsPerMinute: number; minHours: number; days: number };
  P13: { on: boolean; serious: boolean; priorShare: number; recentShare: number; minCasinoCents: number; minPriorCents: number; days: number };
  P14: { on: boolean; serious: boolean; multiple: number; minLossCents: number; minBaselineWeeks: number; beyondWorstWeek: boolean };
  P15: { on: boolean; serious: boolean; growth: number; weeks: number; minWeeklyMinutes: number };
}

export const DEFAULT_RULE_SET: RuleSet = {
  version: 1,
  quietAfterHarmDays: 90,
  K1: { on: true, gapMultiple: 2, minDays: 5, minBetDays: 6, beyondLongestGap: true },
  K2: { on: true, days: 14, ratio: 0.5, minRecentDeposits: 2, minBaselineDeposits: 4 },
  K3: { on: true, days: 7, minFailed: 2 },
  K4: { on: true, share: 0.9, quietDays: 3, winWithinHours: 48 },
  K5: { on: true, noDepositDays: 7 },
  K6: { on: true, minHabitDays: 5 },
  K7: { on: true, registeredWithinDays: 30, noSecondWithinDays: 10 },
  P1: { on: true, serious: true, growth: 1.5, weeks: 3, minWeeklyCents: 10_000 },
  P2: { on: true, serious: false, minDeposits: 5, normMultiple: 3, days: 7 },
  P3: { on: true, serious: true, withinMinutes: 30, nearZeroCents: 1_000, times: 3, days: 7 },
  P4: { on: true, serious: true, times: 2, days: 14 },
  P5: { on: true, serious: false, share: 0.4, minBets: 20, days: 14, minMinutes: 300 },
  P6: { on: true, serious: false, withinMinutes: 60, times: 2, days: 14 },
  P7: { on: true, serious: false, multiple: 2, days: 14, minRecentBets: 10, minBaselineBets: 10 },
  P8: { on: true, serious: false, times: 2, days: 30 },
  P9: { on: true, serious: false, minHours: 4, times: 3, days: 7 },
  P10: { on: false, serious: false, offBecause: "Needs legal review: inferring pay or grant dates may be inferring something sensitive." },
  P11: { on: true, serious: true, minLossCents: 50_000, withinMinutes: 60, stakeMultiple: 2, times: 3, days: 14 },
  P12: { on: true, serious: false, minRoundsPerMinute: 12, minHours: 3, days: 7 },
  P13: { on: true, serious: false, priorShare: 0.2, recentShare: 0.6, minCasinoCents: 100_000, minPriorCents: 50_000, days: 14 },
  P14: { on: true, serious: false, multiple: 3, minLossCents: 200_000, minBaselineWeeks: 3, beyondWorstWeek: true },
  P15: { on: true, serious: false, growth: 1.5, weeks: 3, minWeeklyMinutes: 300 },
};

/**
 * A rule set stored before Phase 10A lacks the every-game signals, and holds P9 as off for want
 * of session data. This gives the stored document with those filled in from the defaults, and
 * the words for what was added. Null when nothing is missing. Thresholds someone set stay.
 */
export function upgradeRuleSet(stored: RuleSet): { rules: RuleSet; added: string[] } | null {
  const next = JSON.parse(JSON.stringify(stored)) as RuleSet & Record<string, unknown>;
  const added: string[] = [];
  const defaults = DEFAULT_RULE_SET as unknown as Record<string, Record<string, unknown>>;
  const doc = next as unknown as Record<string, Record<string, unknown> | undefined>;
  for (const id of Object.keys(SIGNAL_NAME)) {
    const rule = doc[id];
    if (!rule) {
      doc[id] = { ...defaults[id] };
      added.push(`${SIGNAL_NAME[id as SignalId]} added${defaults[id]!.on ? " and switched on" : ""}.`);
      continue;
    }
    if (id === "P9" && typeof rule.offBecause === "string") {
      doc[id] = { ...defaults[id] };
      added.push(`${SIGNAL_NAME.P9} switched on: a sessions file now carries the data it needs.`);
      continue;
    }
    for (const [key, value] of Object.entries(defaults[id]!)) {
      if (key === "offBecause" || key in rule) continue;
      rule[key] = value;
      if (id === "P5" && key === "minMinutes") added.push(`${SIGNAL_NAME.P5} also counts time played after midnight.`);
    }
  }
  return added.length > 0 ? { rules: next, added } : null;
}

export const SIGNAL_NAME: Record<SignalId, string> = {
  K1: "Rhythm break",
  K2: "Deposits shrinking",
  K3: "Failed deposits",
  K4: "Win and gone",
  K5: "Bonus and gone",
  K6: "Missed the usual",
  K7: "New and stalled",
  P1: "Deposits climbing",
  P2: "Deposit burst",
  P3: "Depositing after losses",
  P4: "Withdrawal reversed",
  P5: "Night play",
  P6: "Method switch after decline",
  P7: "Stakes climbing",
  P8: "Limit raised",
  P9: "Long sittings",
  P10: "Payday concentration",
  P11: "Chasing losses",
  P12: "Fast play",
  P13: "Drift to casino",
  P14: "Losses beyond usual",
  P15: "Time climbing",
};

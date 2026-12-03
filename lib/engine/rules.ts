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
  P5: { on: boolean; serious: boolean; share: number; minBets: number; days: number };
  P6: { on: boolean; serious: boolean; withinMinutes: number; times: number; days: number };
  P7: { on: boolean; serious: boolean; multiple: number; days: number; minRecentBets: number; minBaselineBets: number };
  P8: { on: boolean; serious: boolean; times: number; days: number };
  P9: { on: boolean; serious: boolean; offBecause: string };
  P10: { on: boolean; serious: boolean; offBecause: string };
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
  P5: { on: true, serious: false, share: 0.4, minBets: 20, days: 14 },
  P6: { on: true, serious: false, withinMinutes: 60, times: 2, days: 14 },
  P7: { on: true, serious: false, multiple: 2, days: 14, minRecentBets: 10, minBaselineBets: 10 },
  P8: { on: true, serious: false, times: 2, days: 30 },
  P9: { on: false, serious: false, offBecause: "Needs session data, which no file in Appendix A carries." },
  P10: { on: false, serious: false, offBecause: "Needs legal review: inferring pay or grant dates may be inferring something sensitive." },
};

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
  P9: "Long sessions",
  P10: "Payday concentration",
};

// What the engine reads and what it says. Everything here is plain data: the engine never
// touches the database, the network or the clock (ROADMAP.md Phase 3).

import type { ProductGroup } from "@/lib/engine/products";
import type { LocalDay } from "@/lib/week";

/** An instant, as milliseconds since 1970. */
export type Ms = number;

export const KEEP_SIGNALS = ["K1", "K2", "K3", "K4", "K5", "K6", "K7"] as const;
export const PROTECT_SIGNALS = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "P10", "P11", "P12", "P13", "P14", "P15"] as const;
/** Signals that read game sessions (Phase 10A). Without a sessions file they are skipped. */
export const SESSION_SIGNALS: readonly SignalId[] = ["P9", "P11", "P12", "P15"];
export type KeepSignalId = (typeof KEEP_SIGNALS)[number];
export type ProtectSignalId = (typeof PROTECT_SIGNALS)[number];
export type SignalId = KeepSignalId | ProtectSignalId;

export type KeepLevel = "none" | "likely" | "very_likely";
export type ProtectLevel = "none" | "watch" | "concern" | "act_now";

export interface DayFacts {
  day: LocalDay;
  depCount: number;
  depCents: number;
  betCount: number;
  nightBets: number;
  /** Market groups of scheduled products (sport, racing, numbers) the player bet on that day. */
  markets: readonly string[];
  /** Staked that day on bets and game sessions together. */
  stakeCents?: number;
  /** Paid out that day: bets settled and game sessions ended. */
  payoutCents?: number;
  /** Staked that day, by product group. */
  stakeByGroup?: Readonly<Partial<Record<ProductGroup, number>>>;
  /** Minutes of game sessions that day, overlapping sessions counted once. */
  minutes?: number;
  /** The part of those minutes between 00:00 and 05:00. */
  nightMinutes?: number;
}

export interface DepositFact { at: Ms; cents: number; method: string; status: string }
export interface BetFact { at: Ms; stakeCents: number; payoutCents: number; settledAt: Ms | null; product?: string }
/** One game session: a player on one game, from start to end. Casino play arrives this way. */
export interface SessionFact { startedAt: Ms; endedAt: Ms; rounds: number; stakedCents: number; wonCents: number; product: string }
export interface WithdrawalFact { requestedAt: Ms; cents: number; status: string; completedAt: Ms | null }
export interface BonusFact { grantedAt: Ms; cents: number; wageringMetAt: Ms | null }
export interface LimitFact { at: Ms; kind: string; oldValue: number | null; newValue: number | null }

/** One player, as known at the end of `asOf`. Nothing later than that day is in here. */
export interface Facts {
  asOf: LocalDay;
  registeredDay: LocalDay;
  /** False for an account the operator has closed or suspended. Nobody is asked to win one back. */
  accountOpen: boolean;
  lastBetDay: LocalDay | null;
  /** Successful deposits in everything imported. */
  depositsEver: number;
  firstDepositDay: LocalDay | null;
  /** The last 56 days that have any activity, oldest first. */
  days: readonly DayFacts[];
  /** The last 30 days, oldest first. */
  deposits: readonly DepositFact[];
  /** Bets placed or settled in the last 14 days, oldest first. */
  bets: readonly BetFact[];
  /** Game sessions that ended in the last 15 days, by start. Empty without a sessions file. */
  sessions?: readonly SessionFact[];
  /** Withdrawals asked for or completed in the last 14 days. */
  withdrawals: readonly WithdrawalFact[];
  /** Bonuses granted, or with wagering met, in the last 30 days. */
  bonuses: readonly BonusFact[];
  /** The last 30 days. Null when the operator sends no limits file. */
  limitChanges: readonly LimitFact[] | null;
  /** The estimated balance at the start of the 14-day window the bets and withdrawals cover. */
  openingBalanceCents: number;
  /** The player's own normal. Null when the six weeks before hold nothing to measure. */
  baseline: Baseline | null;
}

export interface Baseline {
  betDays: number;
  betCount: number;
  usualGapDays: number | null;
  longestGapDays: number | null;
  medianStakeCents: number | null;
  /** Each product against itself: a bet's median stake, or a session's median stake per round, and how many. */
  stakeByProduct?: Readonly<Record<string, { median: number; count: number }>>;
  depCount: number;
  depDays: number;
  usualDepositCents: number | null;
  /** For each market group, the days bet on each weekday (0 is Monday) inside the window. */
  marketWeekdays: Readonly<Record<string, readonly number[]>>;
}

/** What is true for every player in the run. */
export interface RunContext {
  /** For each market group, the days in the last 14 on which it ran (the market calendar). */
  roundDays: Readonly<Record<string, readonly LocalDay[]>>;
}

export type Values = Record<string, number | string | readonly number[] | readonly string[]>;

export interface SignalResult {
  signalId: SignalId;
  /** The numbers and dates the reason line is written from. */
  values: Values;
  /** The day the thing was seen. */
  observedOn: LocalDay;
}

export interface Score {
  keep: SignalResult[];
  protect: SignalResult[];
  keepLevel: KeepLevel;
  protectLevel: ProtectLevel;
  /** Keep signals that fired and were silenced because of harm in the recent past (Rule 5). */
  silenced: SignalResult[];
}

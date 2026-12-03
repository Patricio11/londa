// The signals of Appendix B. Each is one pure function: facts, the player's baseline (inside
// the facts), thresholds and the run's context in, and either nothing or a result out. The date
// a signal measures back from is facts.asOf. No signal reads the clock.

import type { RuleSet } from "@/lib/engine/rules";
import type { Facts, Ms, RunContext, SignalId, SignalResult } from "@/lib/engine/types";
import { type LocalDay, weekdayOf } from "@/lib/week";

const DAY_MS = 86_400_000;
const OFFSET_MS = 2 * 60 * 60 * 1000; // South African time, all year

const dayOf = (at: Ms): LocalDay => Math.floor((at + OFFSET_MS) / DAY_MS);
/** The instant the day after `day` begins: nothing at or past it has happened yet. */
const endOf = (day: LocalDay): Ms => (day + 1) * DAY_MS - OFFSET_MS;
const median = (sorted: readonly number[]): number => {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

export type Signal = (facts: Facts, rules: RuleSet, context: RunContext) => SignalResult | null;

/**
 * K1 Rhythm break: days since the last bet is more than twice the usual gap, and at least 5.
 * The usual gap is the median, so an irregular player would trip this by chance. The silence
 * must also be longer than the longest gap of their own six weeks.
 */
const K1: Signal = (f, rules) => {
  const t = rules.K1;
  const gap = f.baseline?.usualGapDays;
  if (f.lastBetDay === null || !f.baseline || gap === null || gap === undefined || f.baseline.betDays < t.minBetDays) return null;
  const since = f.asOf - f.lastBetDay;
  if (since < t.minDays || since <= gap * t.gapMultiple) return null;
  // A player who has been away this long before, inside the six weeks, is not out of rhythm yet.
  if (t.beyondLongestGap && since <= (f.baseline.longestGapDays ?? 0)) return null;
  return { signalId: "K1", observedOn: f.lastBetDay, values: { daysSince: since, usualGapDays: gap, lastBetDay: f.lastBetDay } };
};

/** K2 Deposits shrinking: the average deposit over 14 days is under half the prior six-week average. */
const K2: Signal = (f, rules) => {
  const t = rules.K2;
  const usual = f.baseline?.usualDepositCents;
  if (!f.baseline || !usual || f.baseline.depCount < t.minBaselineDeposits) return null;
  const from = endOf(f.asOf - t.days);
  const recent = f.deposits.filter((d) => d.status === "success" && d.at >= from);
  if (recent.length < t.minRecentDeposits) return null;
  const average = Math.round(recent.reduce((sum, d) => sum + d.cents, 0) / recent.length);
  if (average >= usual * t.ratio) return null;
  return { signalId: "K2", observedOn: dayOf(recent.at(-1)!.at), values: { recentCents: average, usualCents: usual, days: t.days, deposits: recent.length } };
};

/** K3 Failed deposits: 2 or more failed deposits in 7 days with no success since. */
const K3: Signal = (f, rules) => {
  const t = rules.K3;
  const from = endOf(f.asOf - t.days);
  const lastSuccess = f.deposits.findLast((d) => d.status === "success")?.at ?? -Infinity;
  const failed = f.deposits.filter((d) => d.status !== "success" && d.at >= from && d.at > lastSuccess);
  if (failed.length < t.minFailed) return null;
  const last = dayOf(failed.at(-1)!.at);
  return { signalId: "K3", observedOn: last, values: { failed: failed.length, lastFailedDay: last } };
};

/** K4 Win and gone: withdrew at least 90% of the estimated balance after a win, and no bet for 3 or more days. */
const K4: Signal = (f, rules) => {
  const t = rules.K4;
  if (f.lastBetDay === null || f.asOf - f.lastBetDay < t.quietDays) return null;
  const lastBetAt = f.bets.reduce((latest, b) => Math.max(latest, b.at), -Infinity);
  for (const w of f.withdrawals.toReversed()) {
    if (w.status !== "paid" && w.status !== "pending") continue;
    if (w.requestedAt <= lastBetAt) continue; // they bet again after asking: not gone
    const before = balanceAt(f, w.requestedAt);
    if (before === null || before <= 0 || w.cents < before * t.share) continue;
    const won = f.bets.some(
      (b) => b.settledAt !== null && b.payoutCents > b.stakeCents && b.settledAt <= w.requestedAt && b.settledAt >= w.requestedAt - t.winWithinHours * 3_600_000,
    );
    if (!won) continue;
    return {
      signalId: "K4",
      observedOn: dayOf(w.requestedAt),
      values: { withdrawnCents: w.cents, sharePercent: Math.round((w.cents / before) * 100), withdrawnDay: dayOf(w.requestedAt), daysSinceBet: f.asOf - f.lastBetDay },
    };
  }
  return null;
};

/** K5 Bonus and gone: bonus wagering met, and no deposit within 7 days. */
const K5: Signal = (f, rules) => {
  const t = rules.K5;
  for (const b of f.bonuses.toReversed()) {
    if (b.wageringMetAt === null) continue;
    const metDay = dayOf(b.wageringMetAt);
    if (f.asOf - metDay < t.noDepositDays) continue; // the 7 days have not passed yet
    if (f.deposits.some((d) => d.status === "success" && d.at > b.wageringMetAt!)) continue;
    return { signalId: "K5", observedOn: metDay, values: { metDay, daysSince: f.asOf - metDay } };
  }
  return null;
};

/**
 * K6 Missed the usual: no bet on the player's usual league round or draw, twice running.
 * "Usual" is a market group the player bet on, on the same weekday, on most of the six weeks
 * of the baseline. "Missed" is checked against the market calendar: both of that weekday's
 * days in the last 14 were days the market ran, and the player bet on neither.
 */
const K6: Signal = (f, rules, context) => {
  const t = rules.K6;
  if (!f.baseline) return null;
  for (const [market, weekdays] of Object.entries(f.baseline.marketWeekdays).sort(([a], [b]) => a.localeCompare(b))) {
    const rounds = context.roundDays[market] ?? [];
    for (let weekday = 0; weekday < 7; weekday++) {
      if ((weekdays[weekday] ?? 0) < t.minHabitDays) continue;
      // The two days in the last 14 that fall on this weekday, oldest first.
      const latest = f.asOf - ((weekdayOf(f.asOf) - weekday + 7) % 7);
      const pair = [latest - 7, latest];
      if (!pair.every((d) => rounds.includes(d))) continue;
      if (pair.some((d) => f.days.some((x) => x.day === d && x.markets.includes(market)))) continue;
      return { signalId: "K6", observedOn: latest, values: { market, weekday, missedDays: pair, habitDays: weekdays[weekday]! } };
    }
  }
  return null;
};

/** K7 New and stalled: registered within 30 days, one deposit, no second within 10 days. */
const K7: Signal = (f, rules) => {
  const t = rules.K7;
  if (f.asOf - f.registeredDay > t.registeredWithinDays || f.depositsEver !== 1 || f.firstDepositDay === null) return null;
  const since = f.asOf - f.firstDepositDay;
  if (since < t.noSecondWithinDays) return null;
  return { signalId: "K7", observedOn: f.firstDepositDay, values: { registeredDay: f.registeredDay, depositDay: f.firstDepositDay, daysSince: since } };
};

/** P1 Deposits climbing: the weekly deposit total is up 50% or more, three weeks running. */
const P1: Signal = (f, rules) => {
  const t = rules.P1;
  // Seven-day blocks counted back from asOf. Index 0 is the oldest.
  const totals: number[] = [];
  for (let block = t.weeks; block >= 0; block--) {
    const to = f.asOf - block * 7;
    totals.push(f.days.filter((d) => d.day > to - 7 && d.day <= to).reduce((sum, d) => sum + d.depCents, 0));
  }
  if (totals[0]! < t.minWeeklyCents) return null;
  for (let i = 1; i < totals.length; i++) if (totals[i]! < totals[i - 1]! * t.growth) return null;
  return { signalId: "P1", observedOn: f.asOf, values: { weeklyCents: totals } };
};

/** P2 Deposit burst: 5 or more deposits in a day, and at least 3 times the player's daily norm. */
const P2: Signal = (f, rules) => {
  const t = rules.P2;
  // The norm is deposits per day with a deposit. A player with no baseline is held to one a day.
  const norm = f.baseline && f.baseline.depDays > 0 ? Math.max(1, f.baseline.depCount / f.baseline.depDays) : 1;
  const burst = f.days
    .filter((d) => d.day > f.asOf - t.days && d.depCount >= t.minDeposits && d.depCount >= norm * t.normMultiple)
    .sort((a, b) => b.depCount - a.depCount || b.day - a.day)[0];
  if (!burst) return null;
  return { signalId: "P2", observedOn: burst.day, values: { deposits: burst.depCount, day: burst.day, usualPerDay: Math.round(norm * 10) / 10 } };
};

/**
 * P3 Depositing after losses: a deposit within 30 minutes of the estimated balance reaching
 * near zero, 3 or more times in 7 days.
 */
const P3: Signal = (f, rules) => {
  const t = rules.P3;
  const from = endOf(f.asOf - t.days);
  let balance = f.openingBalanceCents;
  let emptiedAt: Ms | null = null;
  const days: LocalDay[] = [];
  for (const e of ledger(f)) {
    if (e.kind === "deposit" && emptiedAt !== null && e.at >= from && e.at - emptiedAt <= t.withinMinutes * 60_000) days.push(dayOf(e.at));
    const was = balance;
    balance += e.cents;
    // "Reaching" near zero is the moment a stake takes the balance down to it.
    if (e.kind === "stake" && was > t.nearZeroCents && balance <= t.nearZeroCents) emptiedAt = e.at;
    else if (balance > t.nearZeroCents) emptiedAt = null;
  }
  if (days.length < t.times) return null;
  return { signalId: "P3", observedOn: days.at(-1)!, values: { times: days.length, days: t.days, withinMinutes: t.withinMinutes, lastDay: days.at(-1)! } };
};

/** P4 Withdrawal reversed: 2 or more withdrawals cancelled by the player in 14 days. */
const P4: Signal = (f, rules) => {
  const t = rules.P4;
  const from = endOf(f.asOf - t.days);
  const days = f.withdrawals
    .filter((w) => w.status === "cancelled_by_player" && (w.completedAt ?? w.requestedAt) >= from)
    .map((w) => dayOf(w.completedAt ?? w.requestedAt))
    .sort((a, b) => a - b);
  if (days.length < t.times) return null;
  return { signalId: "P4", observedOn: days.at(-1)!, values: { times: days.length, days: t.days, cancelledDays: days } };
};

/** P5 Night play: 40% or more of bets between 00:00 and 05:00 over 14 days, with at least 20 bets. */
const P5: Signal = (f, rules) => {
  const t = rules.P5;
  const recent = f.days.filter((d) => d.day > f.asOf - t.days);
  const bets = recent.reduce((sum, d) => sum + d.betCount, 0);
  const night = recent.reduce((sum, d) => sum + d.nightBets, 0);
  if (bets < t.minBets || night < bets * t.share) return null;
  return { signalId: "P5", observedOn: recent.findLast((d) => d.nightBets > 0)!.day, values: { nightBets: night, bets, days: t.days } };
};

/** P6 Method switch after decline: a declined card or EFT followed by a voucher deposit within an hour, twice in 14 days. */
const P6: Signal = (f, rules) => {
  const t = rules.P6;
  const from = endOf(f.asOf - t.days);
  const days: LocalDay[] = [];
  const methods: string[] = [];
  for (const declined of f.deposits) {
    if (declined.at < from || declined.status !== "declined" || (declined.method !== "card" && declined.method !== "instant_eft")) continue;
    const switched = f.deposits.some(
      (d) => d.status === "success" && d.method === "voucher" && d.at > declined.at && d.at - declined.at <= t.withinMinutes * 60_000,
    );
    if (switched) {
      days.push(dayOf(declined.at));
      methods.push(declined.method);
    }
  }
  if (days.length < t.times) return null;
  return { signalId: "P6", observedOn: days.at(-1)!, values: { times: days.length, days: t.days, declinedMethod: methods.at(-1)! } };
};

/** P7 Stakes climbing: the median stake over 14 days is at least double the prior six-week median. */
const P7: Signal = (f, rules) => {
  const t = rules.P7;
  const usual = f.baseline?.medianStakeCents;
  if (!f.baseline || !usual || f.baseline.betCount < t.minBaselineBets) return null;
  const from = endOf(f.asOf - t.days);
  const stakes = f.bets.filter((b) => b.at >= from).map((b) => b.stakeCents).sort((a, b) => a - b);
  if (stakes.length < t.minRecentBets) return null;
  const recent = Math.round(median(stakes));
  if (recent < usual * t.multiple) return null;
  return { signalId: "P7", observedOn: dayOf(f.bets.at(-1)!.at), values: { recentCents: recent, usualCents: usual, days: t.days, bets: stakes.length } };
};

/** P8 Limit raised: a deposit limit raised or removed twice in 30 days. Skipped without a limits file. */
const P8: Signal = (f, rules) => {
  const t = rules.P8;
  if (f.limitChanges === null) return null;
  const from = endOf(f.asOf - t.days);
  const days = f.limitChanges
    .filter((c) => c.at >= from && (c.kind === "deposit_daily" || c.kind === "deposit_monthly"))
    .filter((c) => (c.newValue === null && c.oldValue !== null) || (c.newValue !== null && c.oldValue !== null && c.newValue > c.oldValue))
    .map((c) => dayOf(c.at));
  if (days.length < t.times) return null;
  return { signalId: "P8", observedOn: days.at(-1)!, values: { times: days.length, days: t.days, raisedDays: days } };
};

/** P9 Long sessions and P10 Payday concentration exist and are off (Appendix B). They never fire. */
const OFF: Signal = () => null;

export const SIGNALS: Record<SignalId, Signal> = { K1, K2, K3, K4, K5, K6, K7, P1, P2, P3, P4, P5, P6, P7, P8, P9: OFF, P10: OFF };

// ---------------------------------------------------------------------------------------------
// The estimated balance, moment by moment, over the 14 days the facts carry.
// ---------------------------------------------------------------------------------------------

interface LedgerEvent { at: Ms; cents: number; kind: "deposit" | "stake" | "payout" | "withdrawal" | "returned" | "bonus" }

/** Every movement of money in the window, in order. Money leaves on a stake and on a withdrawal request. */
function ledger(f: Facts): LedgerEvent[] {
  const start = endOf(f.asOf - 14);
  const events: LedgerEvent[] = [];
  for (const d of f.deposits) if (d.status === "success" && d.at >= start) events.push({ at: d.at, cents: d.cents, kind: "deposit" });
  for (const b of f.bets) {
    if (b.at >= start) events.push({ at: b.at, cents: -b.stakeCents, kind: "stake" });
    if (b.settledAt !== null && b.settledAt >= start && b.payoutCents > 0) events.push({ at: b.settledAt, cents: b.payoutCents, kind: "payout" });
  }
  for (const w of f.withdrawals) {
    if (w.requestedAt >= start) events.push({ at: w.requestedAt, cents: -w.cents, kind: "withdrawal" });
    if (w.completedAt !== null && w.completedAt >= start && (w.status === "cancelled_by_player" || w.status === "rejected")) {
      events.push({ at: w.completedAt, cents: w.cents, kind: "returned" });
    }
  }
  for (const b of f.bonuses) if (b.grantedAt >= start) events.push({ at: b.grantedAt, cents: b.cents, kind: "bonus" });
  // At the same instant, money in is counted before money out.
  return events.sort((a, b) => a.at - b.at || b.cents - a.cents);
}

/** The estimated balance just before `at`. Null when `at` is before the window the facts cover. */
function balanceAt(f: Facts, at: Ms): number | null {
  if (at < endOf(f.asOf - 14)) return null;
  let balance = f.openingBalanceCents;
  for (const e of ledger(f)) {
    if (e.at >= at) break;
    balance += e.cents;
  }
  return balance;
}

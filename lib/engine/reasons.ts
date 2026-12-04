// Reason lines: a result becomes one sentence with real numbers and dates. Always past tense,
// always specific, never a judgement (DESIGN.md). K4 and P3 rest on the balance estimate and
// say so.

import { PRODUCT_LABEL, productOf } from "@/lib/engine/products";
import type { RuleSet } from "@/lib/engine/rules";
import type { SignalResult } from "@/lib/engine/types";
import { formatCount, formatDay, formatRands } from "@/lib/format";

const WEEKDAY = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"] as const;
const DECLINED: Record<string, string> = { card: "A card deposit", instant_eft: "An instant EFT deposit" };

const n = (v: unknown): number => (typeof v === "number" ? v : 0);
const list = (v: unknown): number[] => (Array.isArray(v) ? (v as number[]) : []);
const times = (count: number): string => (count === 1 ? "once" : count === 2 ? "twice" : `${formatCount(count)} times`);
const days = (count: number): string => (count === 1 ? "1 day" : `${formatCount(count)} days`);
/** "45 minutes", "4 hours", "4 hours 20 minutes" */
export function duration(minutes: number): string {
  const m = Math.round(minutes);
  const h = Math.floor(m / 60);
  const rest = m % 60;
  const hours = h === 1 ? "1 hour" : `${formatCount(h)} hours`;
  const mins = rest === 1 ? "1 minute" : `${rest} minutes`;
  if (h === 0) return mins;
  return rest === 0 ? hours : `${hours} ${mins}`;
}
const product = (v: unknown): string => PRODUCT_LABEL[productOf(typeof v === "string" ? v : null)].toLowerCase();
/** "Fri 20 Nov and Thu 26 Nov", "a, b and c" */
function and(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

export function reasonFor(result: SignalResult): string {
  const v = result.values;
  switch (result.signalId) {
    case "K1": {
      const gap = n(v.usualGapDays);
      const usual = gap === 1 ? "every day" : `every ${Number.isInteger(gap) ? formatCount(gap) : gap.toFixed(1)} days`;
      return `Has not bet for ${days(n(v.daysSince))}. Usually bets ${usual}.`;
    }
    case "K2":
      return `Deposits averaged ${formatRands(n(v.recentCents))} over the last ${days(n(v.days))}, down from ${formatRands(n(v.usualCents))} in the six weeks before.`;
    case "K3":
      return `Had ${formatCount(n(v.failed))} deposits fail, the last on ${formatDay(n(v.lastFailedDay))}, with no successful deposit since.`;
    case "K4":
      return `Withdrew ${formatRands(n(v.withdrawnCents))} on ${formatDay(n(v.withdrawnDay))} after a win, about ${n(v.sharePercent)}% of the estimated balance, and has not bet for ${days(n(v.daysSinceBet))}.`;
    case "K5":
      return `Met the wagering on a bonus on ${formatDay(n(v.metDay))} and has not deposited in the ${days(n(v.daysSince))} since.`;
    case "K6":
      return `Bet on ${String(v.market)} most ${WEEKDAY[n(v.weekday)]}, and missed the last two: ${and(list(v.missedDays).map(formatDay))}.`;
    case "K7":
      return `Registered on ${formatDay(n(v.registeredDay))}, deposited once, and has not deposited again in ${days(n(v.daysSince))}.`;
    case "P1": {
      const weekly = list(v.weeklyCents).map((c) => formatRands(c));
      return `Deposits rose ${weekly.length - 1 === 3 ? "three" : formatCount(weekly.length - 1)} weeks running: ${weekly[0]}, then ${and(weekly.slice(1))}.`;
    }
    case "P2":
      return `Made ${formatCount(n(v.deposits))} deposits on ${formatDay(n(v.day))}. The usual is ${n(v.usualPerDay)} on a day with deposits.`;
    case "P3":
      return `Deposited within ${n(v.withinMinutes)} minutes of the estimated balance running out, ${times(n(v.times))} in the last ${days(n(v.days))}.`;
    case "P4":
      return `Cancelled ${formatCount(n(v.times))} withdrawals in the last ${days(n(v.days))}, on ${and(list(v.cancelledDays).map(formatDay))}.`;
    case "P5":
      if (v.minutes !== undefined) return `Played ${duration(n(v.nightMinutes))} of ${duration(n(v.minutes))} between midnight and 05:00 over the last ${days(n(v.days))}.`;
      return `Placed ${formatCount(n(v.nightBets))} of ${formatCount(n(v.bets))} bets between midnight and 05:00 over the last ${days(n(v.days))}.`;
    case "P6":
      return `${DECLINED[String(v.declinedMethod)] ?? "A deposit"} was declined and a voucher deposit followed within the hour, ${times(n(v.times))} in the last ${days(n(v.days))}.`;
    case "P7":
      if (typeof v.product === "string") {
        const each = v.product === "sports" || v.product === "horse_racing" || v.product === "lucky_numbers" ? "" : " a round";
        return `Median stake on ${product(v.product)} was ${formatRands(n(v.recentCents))}${each} over the last ${days(n(v.days))}, up from ${formatRands(n(v.usualCents))} in the six weeks before.`;
      }
      return `Median stake was ${formatRands(n(v.recentCents))} over the last ${days(n(v.days))}, up from ${formatRands(n(v.usualCents))} in the six weeks before.`;
    case "P8":
      return `Raised or removed a deposit limit ${times(n(v.times))} in the last ${days(n(v.days))}, on ${and(list(v.raisedDays).map(formatDay))}.`;
    case "P9":
      return `Sat for ${duration(n(v.minHours) * 60)} or more ${times(n(v.times))} in the last ${days(n(v.days))}, the longest ${duration(n(v.longestMinutes))}.`;
    case "P10":
      return "This signal is switched off.";
    case "P11":
      return `Started again within the hour at double the stake a round or more after a losing sitting, ${times(n(v.times))} in the last ${days(n(v.days))}. The biggest loss before one was ${formatRands(n(v.biggestLossCents))}.`;
    case "P12":
      return `Played ${duration(n(v.minutes))} in the last ${days(n(v.days))} at ${formatCount(n(v.roundsPerMinute))} rounds a minute.`;
    case "P13":
      return `Casino games took ${n(v.recentPercent)}% of the stake over the last ${days(n(v.days))} (${formatRands(n(v.casinoCents))}), up from ${n(v.priorPercent)}% in the six weeks before.`;
    case "P14":
      return `Lost ${formatRands(n(v.lossCents))} over the last ${days(n(v.days))}, more than in any of the six weeks before. The usual week lost ${formatRands(n(v.usualCents))}.`;
    case "P15": {
      const weekly = list(v.weeklyMinutes).map((m) => duration(m));
      return `Time played rose ${weekly.length - 1 === 3 ? "three" : formatCount(weekly.length - 1)} weeks running: ${weekly[0]}, then ${and(weekly.slice(1))}.`;
    }
  }
}

/** The threshold a signal crossed, in words, from the rule set the run used. Shown when a reason is expanded. */
export function thresholdFor(signalId: string, rules: RuleSet): string {
  const pct = (share: number) => `${Math.round(share * 100)}%`;
  switch (signalId) {
    case "K1":
      return `Days since the last bet are more than ${rules.K1.gapMultiple} times the usual gap, and at least ${rules.K1.minDays}. The player needs ${rules.K1.minBetDays} betting days in the six weeks before${rules.K1.beyondLongestGap ? ", and the silence must be longer than any gap in those weeks" : ""}.`;
    case "K2":
      return `The average deposit over ${days(rules.K2.days)} is under ${pct(rules.K2.ratio)} of the average of the six weeks before, with at least ${rules.K2.minRecentDeposits} deposits now and ${rules.K2.minBaselineDeposits} before.`;
    case "K3":
      return `${rules.K3.minFailed} or more failed deposits in ${days(rules.K3.days)}, with no successful deposit since.`;
    case "K4":
      return `A withdrawal of at least ${pct(rules.K4.share)} of the estimated balance within ${rules.K4.winWithinHours} hours of a win, and no bet for ${days(rules.K4.quietDays)} or more.`;
    case "K5":
      return `Bonus wagering met, and no deposit in the ${days(rules.K5.noDepositDays)} after.`;
    case "K6":
      return `The same league or draw on the same weekday in at least ${rules.K6.minHabitDays} of the six weeks before, and no bet on it the last two times it ran.`;
    case "K7":
      return `Registered within ${days(rules.K7.registeredWithinDays)}, one deposit, and no second deposit within ${days(rules.K7.noSecondWithinDays)}.`;
    case "P1":
      return `The weekly deposit total up ${pct(rules.P1.growth - 1)} or more, ${rules.P1.weeks} weeks running, from at least ${formatRands(rules.P1.minWeeklyCents)} in the first week.`;
    case "P2":
      return `${rules.P2.minDeposits} or more deposits in one day, and at least ${rules.P2.normMultiple} times the player's usual number, within ${days(rules.P2.days)}.`;
    case "P3":
      return `A deposit within ${rules.P3.withinMinutes} minutes of the estimated balance reaching ${formatRands(rules.P3.nearZeroCents)} or less, ${rules.P3.times} or more times in ${days(rules.P3.days)}.`;
    case "P4":
      return `${rules.P4.times} or more withdrawals cancelled by the player in ${days(rules.P4.days)}.`;
    case "P5":
      return `${pct(rules.P5.share)} or more of bets placed between midnight and 05:00 over ${days(rules.P5.days)}, with at least ${rules.P5.minBets} bets; or ${pct(rules.P5.share)} or more of the time played in game sessions, with at least ${duration(rules.P5.minMinutes ?? 300)} played.`;
    case "P6":
      return `A declined card or instant EFT deposit followed by a voucher deposit within ${rules.P6.withinMinutes} minutes, ${rules.P6.times} or more times in ${days(rules.P6.days)}.`;
    case "P7":
      return `On any one product, the median stake over ${days(rules.P7.days)} at least ${rules.P7.multiple} times the median of the six weeks before, with at least ${rules.P7.minRecentBets} bets or sessions now and ${rules.P7.minBaselineBets} before. A game session's stake is its stake per round.`;
    case "P8":
      return `A deposit limit raised or removed ${rules.P8.times} or more times in ${days(rules.P8.days)}.`;
    case "P9":
      return `Sittings of ${duration(rules.P9.minHours * 60)} or more, ${rules.P9.times} or more times in ${days(rules.P9.days)}. A sitting is play on any game with no break of 15 minutes or more.`;
    case "P11":
      return `After a sitting that lost at least ${formatRands(rules.P11.minLossCents)}, another within ${rules.P11.withinMinutes} minutes at ${rules.P11.stakeMultiple} times the stake a round or more, ${rules.P11.times} or more times in ${days(rules.P11.days)}.`;
    case "P12":
      return `${duration(rules.P12.minHours * 60)} or more in ${days(rules.P12.days)} in game sessions at ${rules.P12.minRoundsPerMinute} or more rounds a minute.`;
    case "P13":
      return `Casino games under ${pct(rules.P13.priorShare)} of the stake in the six weeks before, and ${pct(rules.P13.recentShare)} or more over ${days(rules.P13.days)}, with at least ${formatRands(rules.P13.minCasinoCents)} staked on them.`;
    case "P14":
      return `A net loss over 7 days of at least ${rules.P14.multiple} times the player's usual week, and at least ${formatRands(rules.P14.minLossCents)}. The usual week is the median of the weeks played in the six before${rules.P14.beyondWorstWeek === false ? "" : ", and the loss must be bigger than any of those weeks"}.`;
    case "P15":
      return `Weekly time played up ${pct(rules.P15.growth - 1)} or more, ${rules.P15.weeks} weeks running, from at least ${duration(rules.P15.minWeeklyMinutes)} in the first week.`;
    default:
      return "This signal is switched off.";
  }
}

/** True for a signal the rule set marks serious: one alone puts a player at Concern. */
export function isSerious(signalId: string, rules: RuleSet): boolean {
  const rule = (rules as unknown as Record<string, { serious?: boolean } | undefined>)[signalId];
  return rule?.serious === true;
}

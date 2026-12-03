// Reason lines: a result becomes one sentence with real numbers and dates. Always past tense,
// always specific, never a judgement (DESIGN.md). K4 and P3 rest on the balance estimate and
// say so.

import type { SignalResult } from "@/lib/engine/types";
import { formatCount, formatDay, formatRands } from "@/lib/format";

const WEEKDAY = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"] as const;
const DECLINED: Record<string, string> = { card: "A card deposit", instant_eft: "An instant EFT deposit" };

const n = (v: unknown): number => (typeof v === "number" ? v : 0);
const list = (v: unknown): number[] => (Array.isArray(v) ? (v as number[]) : []);
const times = (count: number): string => (count === 1 ? "once" : count === 2 ? "twice" : `${formatCount(count)} times`);
const days = (count: number): string => (count === 1 ? "1 day" : `${formatCount(count)} days`);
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
      return `Placed ${formatCount(n(v.nightBets))} of ${formatCount(n(v.bets))} bets between midnight and 05:00 over the last ${days(n(v.days))}.`;
    case "P6":
      return `${DECLINED[String(v.declinedMethod)] ?? "A deposit"} was declined and a voucher deposit followed within the hour, ${times(n(v.times))} in the last ${days(n(v.days))}.`;
    case "P7":
      return `Median stake was ${formatRands(n(v.recentCents))} over the last ${days(n(v.days))}, up from ${formatRands(n(v.usualCents))} in the six weeks before.`;
    case "P8":
      return `Raised or removed a deposit limit ${times(n(v.times))} in the last ${days(n(v.days))}, on ${and(list(v.raisedDays).map(formatDay))}.`;
    case "P9":
    case "P10":
      return "This signal is switched off.";
  }
}

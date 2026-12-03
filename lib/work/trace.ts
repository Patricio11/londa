// The trace (DESIGN.md 6): a dated ledger of everything that happened to one player, with each
// flag written beside the rows that raised it. Pure: rows in, rows out. The running balance is
// an estimate, worked out the same way the model does: money leaves on a stake and on a
// withdrawal request, and comes back when a request is cancelled or rejected.

import type { RuleSet } from "@/lib/engine/rules";
import type { Ms, Values } from "@/lib/engine/types";
import type { LocalDay } from "@/lib/week";

const DAY_MS = 86_400_000;
const OFFSET_MS = 2 * 60 * 60 * 1000;
const dayOf = (at: Ms): LocalDay => Math.floor((at + OFFSET_MS) / DAY_MS);
const hourOf = (at: Ms): number => Math.floor((((at + OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS / 3_600_000);
/** The instant the day after `day` begins. */
const endOf = (day: LocalDay): Ms => (day + 1) * DAY_MS - OFFSET_MS;

export type TraceKind =
  | "deposit" | "bet" | "payout" | "withdrawal" | "wd_paid" | "wd_cancelled" | "wd_rejected" | "bonus" | "bonus_met" | "limit" | "missed";

export interface TraceEvent {
  at: Ms;
  kind: TraceKind;
  a: string | null;
  b: string | null;
  cents: number | null;
  cents2: number | null;
}

export interface TraceFlag {
  list: "keep" | "protect";
  signalId: string;
  values: Values;
}

export interface TraceMark {
  list: "keep" | "protect";
  signalId: string;
}

export interface TraceRow extends TraceEvent {
  day: LocalDay;
  /** What the row did to the estimated balance. Zero when it moved nothing. */
  moveCents: number;
  /** The estimated balance after the row. */
  balanceCents: number;
  marks: TraceMark[];
}

export interface Trace {
  /** Oldest first. */
  rows: TraceRow[];
  /** Flags with no row inside the range shown: the rows behind them are older, or the flag is about nothing happening. */
  unseen: TraceMark[];
}

function movement(e: TraceEvent): number {
  const cents = e.cents ?? 0;
  switch (e.kind) {
    case "deposit":
      return e.b === "success" ? cents : 0;
    case "payout":
    case "bonus":
    case "wd_cancelled":
    case "wd_rejected":
      return cents;
    case "bet":
    case "withdrawal":
      return -cents;
    default:
      return 0;
  }
}

const n = (v: unknown): number => (typeof v === "number" ? v : 0);
const list = (v: unknown): number[] => (Array.isArray(v) ? (v as number[]) : []);

/**
 * @param asOf the day the flags were measured back from (the run's Sunday)
 * @param rules the rule set the run used
 */
export function buildTrace(o: {
  events: readonly TraceEvent[];
  openingCents: number;
  flags: readonly TraceFlag[];
  rules: RuleSet | null;
  asOf: LocalDay;
  fromDay: LocalDay;
  toDay: LocalDay;
}): Trace {
  const events: TraceEvent[] = [...o.events];
  // K6 is about a day nothing happened on. The trace writes that day in, so the flag has a row to sit beside.
  for (const f of o.flags) {
    if (f.signalId !== "K6") continue;
    for (const day of list(f.values.missedDays)) {
      if (day >= o.fromDay && day <= o.toDay) events.push({ at: endOf(day) - 1, kind: "missed", a: String(f.values.market), b: null, cents: null, cents2: null });
    }
  }
  // At the same instant, money in is counted before money out.
  events.sort((x, y) => x.at - y.at || movement(y) - movement(x));

  let balance = o.openingCents;
  const rows: TraceRow[] = events.map((e) => {
    const moveCents = movement(e);
    balance += moveCents;
    return { ...e, day: dayOf(e.at), moveCents, balanceCents: balance, marks: [] };
  });

  const end = endOf(o.asOf);
  const since = (days: number) => endOf(o.asOf - days);
  const unseen: TraceMark[] = [];

  for (const f of o.flags) {
    const v = f.values;
    const mark: TraceMark = { list: f.list, signalId: f.signalId };
    let hit: TraceRow[] = [];
    const known = rows.filter((r) => r.at < end);
    switch (f.signalId) {
      case "K1": {
        const last = known.findLast((r) => r.kind === "bet" && r.day === n(v.lastBetDay));
        hit = last ? [last] : [];
        break;
      }
      case "K2":
        hit = known.filter((r) => r.kind === "deposit" && r.b === "success" && r.at >= since(n(v.days)));
        break;
      case "K3": {
        const lastSuccess = known.findLast((r) => r.kind === "deposit" && r.b === "success")?.at ?? -Infinity;
        hit = known.filter((r) => r.kind === "deposit" && r.b !== "success" && r.at > lastSuccess && r.at >= since(o.rules?.K3.days ?? 7));
        break;
      }
      case "K4":
        hit = known.filter((r) => r.kind === "withdrawal" && r.day === n(v.withdrawnDay) && r.cents === n(v.withdrawnCents));
        break;
      case "K5":
        hit = known.filter((r) => r.kind === "bonus_met" && r.day === n(v.metDay));
        break;
      case "K6":
        hit = rows.filter((r) => r.kind === "missed" && r.a === String(v.market));
        break;
      case "K7":
        hit = known.filter((r) => r.kind === "deposit" && r.b === "success" && r.day === n(v.depositDay)).slice(0, 1);
        break;
      case "P1":
        hit = known.filter((r) => r.kind === "deposit" && r.b === "success" && r.at >= since(list(v.weeklyCents).length * 7));
        break;
      case "P2":
        hit = known.filter((r) => r.kind === "deposit" && r.b === "success" && r.day === n(v.day));
        break;
      case "P3": {
        // The same walk the signal does: a stake takes the balance to near zero, and a deposit follows soon after.
        const near = o.rules?.P3.nearZeroCents ?? 1_000;
        const within = n(v.withinMinutes) * 60_000;
        const from = since(n(v.days));
        let emptiedAt: Ms | null = null;
        let was = o.openingCents;
        for (const r of known) {
          if (r.kind === "deposit" && r.b === "success" && emptiedAt !== null && r.at >= from && r.at - emptiedAt <= within) hit.push(r);
          if (r.kind === "bet" && was > near && r.balanceCents <= near) emptiedAt = r.at;
          else if (r.balanceCents > near) emptiedAt = null;
          was = r.balanceCents;
        }
        break;
      }
      case "P4":
        hit = known.filter((r) => r.kind === "wd_cancelled" && list(v.cancelledDays).includes(r.day));
        break;
      case "P5":
        hit = known.filter((r) => r.kind === "bet" && r.at >= since(n(v.days)) && hourOf(r.at) < 5);
        break;
      case "P6": {
        const within = (o.rules?.P6.withinMinutes ?? 60) * 60_000;
        const from = since(n(v.days));
        for (const declined of known) {
          if (declined.kind !== "deposit" || declined.b !== "declined" || declined.at < from || (declined.a !== "card" && declined.a !== "instant_eft")) continue;
          const voucher = known.find((r) => r.kind === "deposit" && r.b === "success" && r.a === "voucher" && r.at > declined.at && r.at - declined.at <= within);
          if (voucher) hit.push(declined, voucher);
        }
        hit = [...new Set(hit)];
        break;
      }
      case "P7": {
        const high = n(v.usualCents) * (o.rules?.P7.multiple ?? 2);
        hit = known.filter((r) => r.kind === "bet" && r.at >= since(n(v.days)) && (r.cents ?? 0) >= high);
        break;
      }
      case "P8":
        hit = known.filter(
          (r) =>
            r.kind === "limit" && list(v.raisedDays).includes(r.day) && (r.a === "deposit_daily" || r.a === "deposit_monthly") &&
            r.cents !== null && (r.cents2 === null || r.cents2 > r.cents),
        );
        break;
    }
    if (hit.length === 0) unseen.push(mark);
    for (const r of hit) r.marks.push(mark);
  }

  return { rows, unseen };
}

/** Seven-day totals, Monday to Sunday, for the weeks ending on `lastSunday`. Oldest first. */
export function weeklyTotals(days: ReadonlyArray<{ day: LocalDay; cents: number }>, lastSunday: LocalDay, weeks: number): Array<{ monday: LocalDay; cents: number }> {
  const out: Array<{ monday: LocalDay; cents: number }> = [];
  for (let back = weeks - 1; back >= 0; back--) {
    const monday = lastSunday - 6 - back * 7;
    out.push({ monday, cents: days.filter((d) => d.day >= monday && d.day <= monday + 6).reduce((sum, d) => sum + d.cents, 0) });
  }
  return out;
}

// The trace (DESIGN.md 6): a dated ledger of everything that happened to one player, with each
// flag written beside the rows that raised it. Pure: rows in, rows out. The running balance is
// an estimate, worked out the same way the model does: money leaves on a stake and on a
// withdrawal request, and comes back when a request is cancelled or rejected.

import { isCasino, productOf } from "@/lib/engine/products";
import type { RuleSet } from "@/lib/engine/rules";
import { SITTING_GAP_MINUTES } from "@/lib/engine/sittings";
import type { Ms, Values } from "@/lib/engine/types";
import type { LocalDay } from "@/lib/week";

const DAY_MS = 86_400_000;
const OFFSET_MS = 2 * 60 * 60 * 1000;
const dayOf = (at: Ms): LocalDay => Math.floor((at + OFFSET_MS) / DAY_MS);
const hourOf = (at: Ms): number => Math.floor((((at + OFFSET_MS) % DAY_MS) + DAY_MS) % DAY_MS / 3_600_000);
/** The instant the day after `day` begins. */
const endOf = (day: LocalDay): Ms => (day + 1) * DAY_MS - OFFSET_MS;

export type TraceKind =
  | "deposit" | "bet" | "payout" | "withdrawal" | "wd_paid" | "wd_cancelled" | "wd_rejected" | "bonus" | "bonus_met" | "limit" | "missed" | "session";

export interface TraceEvent {
  at: Ms;
  kind: TraceKind;
  a: string | null;
  b: string | null;
  cents: number | null;
  cents2: number | null;
  /**
   * A game session (Phase 10A) sits at the moment it ended, when what it won or lost reaches the
   * balance, as the signals count it. a is the game, b the product, cents staked, cents2 won.
   */
  startedAt?: Ms | null;
  rounds?: number | null;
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
    case "session":
      return (e.cents2 ?? 0) - cents;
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
    const sessions = known.filter((r) => r.kind === "session");
    const minutesOf = (r: TraceRow) => (r.at - (r.startedAt ?? r.at)) / 60_000;
    switch (f.signalId) {
      case "K1": {
        const last = known.findLast((r) => (r.kind === "bet" || r.kind === "session") && r.day === n(v.lastBetDay));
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
          if ((r.kind === "bet" || (r.kind === "session" && r.moveCents < 0)) && was > near && r.balanceCents <= near) emptiedAt = r.at;
          else if (r.balanceCents > near) emptiedAt = null;
          was = r.balanceCents;
        }
        break;
      }
      case "P4":
        hit = known.filter((r) => r.kind === "wd_cancelled" && list(v.cancelledDays).includes(r.day));
        break;
      case "P5":
        hit = v.minutes !== undefined
          ? sessions.filter((r) => r.at >= since(n(v.days)) && (hourOf(r.startedAt ?? r.at) < 5 || hourOf(r.at) < 5 || dayOf(r.startedAt ?? r.at) !== r.day))
          : known.filter((r) => r.kind === "bet" && r.at >= since(n(v.days)) && hourOf(r.at) < 5);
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
        const product = typeof v.product === "string" ? v.product : null;
        hit = known.filter((r) => {
          if ((r.startedAt ?? r.at) < since(n(v.days))) return false;
          if (r.kind === "bet") return (product === null || productOf(r.a) === product) && (r.cents ?? 0) >= high;
          return r.kind === "session" && product !== null && productOf(r.b) === product && (r.rounds ?? 0) > 0 && (r.cents ?? 0) / r.rounds! >= high;
        });
        break;
      }
      case "P8":
        hit = known.filter(
          (r) =>
            r.kind === "limit" && list(v.raisedDays).includes(r.day) && (r.a === "deposit_daily" || r.a === "deposit_monthly") &&
            r.cents !== null && (r.cents2 === null || r.cents2 > r.cents),
        );
        break;
      // Every game (Phase 10A): the sessions behind each flag.
      case "P9": {
        const long = (o.rules?.P9.minHours ?? 4) * 60;
        hit = sittingsOfRows(sessions).filter((s) => s.end >= since(n(v.days)) && (s.end - s.start) / 60_000 >= long).flatMap((s) => s.rows);
        break;
      }
      case "P11": {
        const t = o.rules?.P11;
        const sittings = sittingsOfRows(sessions);
        const perRound = (s: TraceRow[]) => {
          const rounds = s.reduce((sum, r) => sum + (r.rounds ?? 0), 0);
          return rounds > 0 ? s.reduce((sum, r) => sum + (r.cents ?? 0), 0) / rounds : null;
        };
        for (let i = 1; i < sittings.length; i++) {
          const before = sittings[i - 1]!;
          const after = sittings[i]!;
          const loss = before.rows.reduce((sum, r) => sum + (r.cents ?? 0) - (r.cents2 ?? 0), 0);
          const was = perRound(before.rows);
          const now = perRound(after.rows);
          if (after.start < since(n(v.days)) || loss < (t?.minLossCents ?? 50_000) || after.start - before.end > (t?.withinMinutes ?? 60) * 60_000) continue;
          if (was === null || now === null || now < was * (t?.stakeMultiple ?? 2)) continue;
          hit.push(...before.rows, ...after.rows);
        }
        hit = [...new Set(hit)];
        break;
      }
      case "P12": {
        const pace = o.rules?.P12.minRoundsPerMinute ?? 12;
        hit = sessions.filter((r) => r.at >= since(n(v.days)) && minutesOf(r) > 0 && (r.rounds ?? 0) / minutesOf(r) >= pace);
        break;
      }
      case "P13":
        hit = sessions.filter((r) => r.at >= since(n(v.days)) && isCasino(r.b));
        break;
      case "P14":
        hit = known.filter((r) => (r.kind === "bet" || r.kind === "session") && r.at >= since(7) && r.moveCents < 0);
        break;
      case "P15":
        hit = sessions.filter((r) => r.at >= since(7));
        break;
    }
    if (hit.length === 0) unseen.push(mark);
    for (const r of hit) r.marks.push(mark);
  }

  return { rows, unseen };
}

/** Session rows joined into sittings: a break under 15 minutes keeps the same sitting. Oldest first. */
function sittingsOfRows(sessions: readonly TraceRow[]): Array<{ rows: TraceRow[]; start: Ms; end: Ms }> {
  const sorted = [...sessions].sort((a, b) => (a.startedAt ?? a.at) - (b.startedAt ?? b.at));
  const out: Array<{ rows: TraceRow[]; start: Ms; end: Ms }> = [];
  for (const r of sorted) {
    const start = r.startedAt ?? r.at;
    const last = out.at(-1);
    if (last && start - last.end < SITTING_GAP_MINUTES * 60_000) {
      last.rows.push(r);
      last.end = Math.max(last.end, r.at);
    } else {
      out.push({ rows: [r], start, end: r.at });
    }
  }
  return out;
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

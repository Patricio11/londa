// The clock on every Protect row: how many working days staff have to record a first action,
// by level, and where each row stands against it.
//
// No regulator sets a number of hours. The UK Gambling Commission's customer interaction
// guidance asks for action "in a timely way" once harm is identified, and for a stronger
// response as the signs grow. Londa turns that into three deadlines, tightest where the harm
// is greatest, counted in South African working days from the Monday the list is for:
//
//   Act now   1 working day    the day the list is ready
//   Concern   3 working days   by Wednesday of a normal week
//   Watch     5 working days   within the week
//
// Weekends and South African public holidays are not working days. A deadline is the end of
// its last working day.

import { formatDay } from "@/lib/format";
import { localDayOf, type LocalDay, startOfLocalDay, weekdayOf, ymdOf } from "@/lib/week";

export type ProtectLevel = "act_now" | "concern" | "watch";

export const DEADLINE_WORKING_DAYS: Record<ProtectLevel, number> = { act_now: 1, concern: 3, watch: 5 };

export const DEADLINE_WORDS = "Act now within 1 working day, Concern within 3, Watch within 5, counted from the Monday the list is for.";

const DAY_MS = 86_400_000;
const dayOf = (year: number, month: number, day: number): LocalDay => Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);

/** Easter Sunday (the Gregorian computus). */
function easter(year: number): LocalDay {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return dayOf(year, month, day);
}

const holidayCache = new Map<number, Set<LocalDay>>();

/**
 * South Africa's public holidays for a year (Public Holidays Act 36 of 1994). A holiday that
 * falls on a Sunday moves to the Monday after it.
 */
export function publicHolidays(year: number): Set<LocalDay> {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const fixed: Array<[number, number]> = [
    [1, 1], // New Year's Day
    [3, 21], // Human Rights Day
    [4, 27], // Freedom Day
    [5, 1], // Workers' Day
    [6, 16], // Youth Day
    [8, 9], // National Women's Day
    [9, 24], // Heritage Day
    [12, 16], // Day of Reconciliation
    [12, 25], // Christmas Day
    [12, 26], // Day of Goodwill
  ];
  const days = new Set<LocalDay>();
  for (const [month, day] of fixed) {
    const d = dayOf(year, month, day);
    days.add(d);
    if (weekdayOf(d) === 6) days.add(d + 1);
  }
  const sunday = easter(year);
  days.add(sunday - 2); // Good Friday
  days.add(sunday + 1); // Family Day
  holidayCache.set(year, days);
  return days;
}

export function isWorkingDay(day: LocalDay): boolean {
  return weekdayOf(day) < 5 && !publicHolidays(ymdOf(day).year).has(day);
}

/** The last working day a row has, counting `count` working days from `from` (itself counted when it is one). */
export function dueDay(from: LocalDay, count: number): LocalDay {
  let day = from;
  let left = count;
  for (;;) {
    if (isWorkingDay(day)) {
      left -= 1;
      if (left === 0) return day;
    }
    day += 1;
  }
}

/** Working days after `due` up to and including `day`. Zero when `day` is not after `due`. */
export function workingDaysLate(due: LocalDay, day: LocalDay): number {
  let late = 0;
  for (let d = due + 1; d <= day; d++) if (isWorkingDay(d)) late += 1;
  return late;
}

export type ClockState = "due" | "due_today" | "overdue" | "on_time" | "late";

export interface Clock {
  state: ClockState;
  /** The last working day to act. */
  due: LocalDay;
  /** In words, for the row: "Due by Wed 2 Dec", "Due today", "Overdue by 2 working days", "Acted on time". */
  words: string;
  /** From the start of the list's Monday to the first action, when there is one. */
  waitedMs: number | null;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Where one Protect row stands. `monday` is the Monday the list is for; `firstAction` the first
 * action recorded about the player for that week, if any.
 */
export function clockFor(o: { level: string; monday: LocalDay; firstAction: Date | null; now: Date }): Clock | null {
  if (!(o.level in DEADLINE_WORKING_DAYS)) return null;
  const due = dueDay(o.monday, DEADLINE_WORKING_DAYS[o.level as ProtectLevel]);
  if (o.firstAction) {
    const acted = localDayOf(o.firstAction);
    const waitedMs = Math.max(0, o.firstAction.getTime() - startOfLocalDay(o.monday).getTime());
    const late = workingDaysLate(due, acted);
    return late === 0
      ? { state: "on_time", due, words: "Acted on time", waitedMs }
      : { state: "late", due, words: `Acted ${plural(late, "working day", "working days")} late`, waitedMs };
  }
  const today = localDayOf(o.now);
  if (today < due) return { state: "due", due, words: `Due by ${formatDay(due)}`, waitedMs: null };
  if (today === due) return { state: "due_today", due, words: "Due today", waitedMs: null };
  const late = workingDaysLate(due, today);
  // A weekend after the deadline: past it, but no working day has been lost yet.
  return { state: "overdue", due, words: late === 0 ? `Overdue since ${formatDay(due)}` : `Overdue by ${plural(late, "working day", "working days")}`, waitedMs: null };
}

/** True when the row has passed its deadline with no action. */
export const isOverdueClock = (clock: Clock | null) => clock?.state === "overdue";

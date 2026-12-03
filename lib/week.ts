// Weeks, days and hour bands are computed in Africa/Johannesburg, whatever offset a file carries.
// South Africa has kept UTC+2 with no daylight saving since 1944, so the zone is a fixed offset.
// Weeks are ISO weeks: Monday to Sunday, and week 1 holds the year's first Thursday.

export const ZONE = "Africa/Johannesburg";
const OFFSET_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days since 1970-01-01 on the South African calendar. */
export type LocalDay = number;

export interface Week {
  id: string; // "2026-W49"
  year: number;
  week: number;
  monday: LocalDay;
  sunday: LocalDay;
  /** First instant of the week. */
  start: Date;
  /** First instant after the week. */
  end: Date;
}

export function localDayOf(instant: Date): LocalDay {
  return Math.floor((instant.getTime() + OFFSET_MS) / DAY_MS);
}

export function startOfLocalDay(day: LocalDay): Date {
  return new Date(day * DAY_MS - OFFSET_MS);
}

export function localHourOf(instant: Date): number {
  return new Date(instant.getTime() + OFFSET_MS).getUTCHours();
}

export function ymdOf(day: LocalDay): { year: number; month: number; day: number; weekday: number } {
  const d = new Date(day * DAY_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: weekdayOf(day),
  };
}

/** 0 is Monday, 6 is Sunday. 1970-01-01 was a Thursday. */
export function weekdayOf(day: LocalDay): number {
  return (((day % 7) + 7) % 7 + 3) % 7;
}

function dayOfYmd(year: number, month: number, day: number): LocalDay {
  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS);
}

function build(monday: LocalDay): Week {
  const thursday = monday + 3;
  const year = ymdOf(thursday).year;
  const week = Math.floor((thursday - dayOfYmd(year, 1, 1)) / 7) + 1;
  return {
    id: `${year}-W${String(week).padStart(2, "0")}`,
    year,
    week,
    monday,
    sunday: monday + 6,
    start: startOfLocalDay(monday),
    end: startOfLocalDay(monday + 7),
  };
}

export function weekOfDay(day: LocalDay): Week {
  return build(day - weekdayOf(day));
}

export function weekAt(instant: Date): Week {
  return weekOfDay(localDayOf(instant));
}

export function parseWeekId(id: string | undefined | null): Week | null {
  if (!id) return null;
  const m = /^(\d{4})-W(\d{2})$/.exec(id);
  if (!m) return null;
  const year = Number(m[1]);
  const week = Number(m[2]);
  if (week < 1 || week > 53) return null;
  // 4 January is always in week 1.
  const jan4 = dayOfYmd(year, 1, 4);
  const built = build(jan4 - weekdayOf(jan4) + (week - 1) * 7);
  // "2026-W53" does not exist: the round trip gives a different id.
  return built.id === id ? built : null;
}

export function shiftWeek(week: Week, by: number): Week {
  return build(week.monday + by * 7);
}

/** The week to show: the one asked for if it is valid and not in the future, else the current one. */
export function resolveWeek(asked: string | undefined | null, now: Date): Week {
  const current = weekAt(now);
  const parsed = parseWeekId(asked);
  if (!parsed || parsed.monday > current.monday) return current;
  return parsed;
}

/** "2026-11-29" to a day number. */
export function dayFromIso(iso: string): LocalDay {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return dayOfYmd(y, m, d);
}

/** A day number to "2026-11-29". */
export function isoOfDay(day: LocalDay): string {
  const p = ymdOf(day);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

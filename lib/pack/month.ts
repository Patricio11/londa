// A calendar month, for the evidence pack. Pure. A week belongs to the month its Monday falls
// in, so every week is in exactly one pack.

import { dayFromIso, type LocalDay, type Week, weekOfDay, ymdOf } from "@/lib/week";

export interface Month {
  /** "2026-11" */
  id: string;
  year: number;
  month: number;
  first: LocalDay;
  last: LocalDay;
  /** "November 2026" */
  label: string;
}

const NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n: number) => String(n).padStart(2, "0");

export function monthOf(year: number, month: number): Month {
  const first = dayFromIso(`${year}-${pad(month)}-01`);
  const next = month === 12 ? dayFromIso(`${year + 1}-01-01`) : dayFromIso(`${year}-${pad(month + 1)}-01`);
  return { id: `${year}-${pad(month)}`, year, month, first, last: next - 1, label: `${NAMES[month - 1]} ${year}` };
}

export function parseMonth(id: string | undefined | null): Month | null {
  const m = /^(\d{4})-(\d{2})$/.exec(id ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  return monthOf(year, month);
}

export function monthOfDay(day: LocalDay): Month {
  const { year, month } = ymdOf(day);
  return monthOf(year, month);
}

/** The weeks whose Monday falls in the month, oldest first. */
export function weeksIn(month: Month): Week[] {
  const out: Week[] = [];
  for (let day = month.first; day <= month.last; day++) {
    const week = weekOfDay(day);
    if (week.monday === day) out.push(week);
  }
  return out;
}

/** The month before the one a day falls in. */
export function monthBefore(day: LocalDay): Month {
  const m = monthOfDay(day);
  return m.month === 1 ? monthOf(m.year - 1, 12) : monthOf(m.year, m.month - 1);
}

// One formatter for money, dates and counts. Pure string work on numbers, with no locale lookups,
// so the server and the browser always print the same thing.

import { type LocalDay, localDayOf, localHourOf, type Week, ymdOf } from "@/lib/week";

/** Narrow no-break space: the thin space for thousands that never wraps. */
export const THIN = " ";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, THIN);
}

/** 19870 becomes "19 870". */
export function formatCount(n: number): string {
  const whole = Math.trunc(n);
  return (whole < 0 ? "-" : "") + group(String(Math.abs(whole)));
}

/**
 * Money is held in ZAR cents as integers. Lists show rands with no cents: "R 12 400".
 * Only a player's transaction ledger passes `cents: true`: "R 12 400.50".
 */
export function formatRands(cents: number, opts: { cents?: boolean } = {}): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const sign = negative ? "-" : "";
  if (opts.cents) {
    const rands = Math.floor(abs / 100);
    return `${sign}R${THIN}${group(String(rands))}.${String(abs % 100).padStart(2, "0")}`;
  }
  return `${sign}R${THIN}${group(String(Math.round(abs / 100)))}`;
}

/** "Sun 29 Nov" */
export function formatDay(day: LocalDay): string {
  const p = ymdOf(day);
  return `${WEEKDAYS[p.weekday]} ${p.day} ${MONTHS[p.month - 1]}`;
}

/** "29 Nov" */
export function formatDayShort(day: LocalDay): string {
  const p = ymdOf(day);
  return `${p.day} ${MONTHS[p.month - 1]}`;
}

/** "Sun 29 Nov 2026" */
export function formatDayWithYear(day: LocalDay): string {
  return `${formatDay(day)} ${ymdOf(day).year}`;
}

/** "Week 49 · 30 Nov to 6 Dec" is split so the screen can weight the two halves differently. */
export function weekLabel(week: Week): { week: string; range: string } {
  return {
    week: `Week ${week.week}`,
    range: `${formatDayShort(week.monday)} to ${formatDayShort(week.sunday)}`,
  };
}

/** "today", "yesterday", "2 days ago" */
export function formatDaysAgo(days: number): string {
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${formatCount(days)} days ago`;
}

/** "Tue 1 Dec 2026, 09:14" in South African time. */
export function formatDateTime(instant: Date): string {
  const minutes = new Date(instant.getTime() + 2 * 60 * 60 * 1000).getUTCMinutes();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${formatDayWithYear(localDayOf(instant))}, ${p(localHourOf(instant))}:${p(minutes)}`;
}

/** "Mon 1 Jun to Sun 29 Nov 2026" */
export function formatDayRange(from: Date, to: Date): string {
  const a = localDayOf(from);
  const b = localDayOf(to);
  if (a === b) return formatDayWithYear(b);
  return `${ymdOf(a).year === ymdOf(b).year ? formatDay(a) : formatDayWithYear(a)} to ${formatDayWithYear(b)}`;
}

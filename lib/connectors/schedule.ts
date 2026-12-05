// When a connector looks, and when files are due. Pure: given the time, it answers. Times of day
// are the operator's own (South African time, lib/week.ts).

import { FILE_KINDS, isFileKind, KIND_LABEL, type FileKind } from "@/lib/import/kinds";
import { localDayOf, startOfLocalDay, weekdayOf } from "@/lib/week";

export type ConnectorKind = "drop" | "pull";
export const LOOK_EVERY = ["15m", "60m", "daily"] as const;
export type LookEvery = (typeof LOOK_EVERY)[number];

export interface Due {
  /** 0 is Monday, 6 is Sunday. */
  days: number[];
  /** "HH:MM": by when, on those days. */
  by: string;
  kinds: FileKind[];
}

export interface Schedule {
  /** pull: how often Londa goes to the operator's server. A drop folder is always looked at every few minutes. */
  every: LookEvery;
  /** pull, when every is "daily": the time of day. */
  at: string;
  /** When files are expected. Null: nobody is told when none come. */
  due: Due | null;
  /** A file whose check sets rows aside: held for a person, or written without those rows. */
  onUnreadable: "hold" | "commit";
}

/** Londa's own files box is looked at this often. It is Londa's machine, so the cost is Londa's. */
export const DROP_MINUTES = 5;
/** After a look that failed, the next is tried this soon, whatever the schedule. */
export const RETRY_MINUTES = 15;

export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const isTime = (v: unknown): v is string => typeof v === "string" && TIME.test(v);
const minutesOf = (time: string): number => {
  const m = TIME.exec(time)!;
  return Number(m[1]) * 60 + Number(m[2]);
};
const atLocal = (day: number, time: string): Date => new Date(startOfLocalDay(day).getTime() + minutesOf(time) * 60_000);

/** What is stored, made safe to use: anything missing or malformed falls back to the quiet choice. */
export function readSchedule(raw: unknown): Schedule {
  const r = (raw ?? {}) as Record<string, unknown>;
  const d = r.due as Record<string, unknown> | null | undefined;
  const days = Array.isArray(d?.days) ? [...new Set(d.days.filter((n): n is number => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : [];
  const kinds = Array.isArray(d?.kinds) ? FILE_KINDS.filter((k) => (d.kinds as unknown[]).includes(k)) : [];
  return {
    every: LOOK_EVERY.includes(r.every as LookEvery) ? (r.every as LookEvery) : "60m",
    at: isTime(r.at) ? r.at : "02:00",
    due: d && days.length > 0 && kinds.length > 0 && isTime(d.by) ? { days, by: d.by, kinds: kinds.filter(isFileKind) } : null,
    onUnreadable: r.onUnreadable === "commit" ? "commit" : "hold",
  };
}

/** When to look next, after a look at `now`. */
export function nextLook(kind: ConnectorKind, schedule: Schedule, now: Date, lastOk = true): Date {
  if (kind === "drop") return new Date(now.getTime() + DROP_MINUTES * 60_000);
  const usual = schedule.every === "15m" ? new Date(now.getTime() + 15 * 60_000) : schedule.every === "60m" ? new Date(now.getTime() + 60 * 60_000) : nextDaily(schedule.at, now);
  const retry = new Date(now.getTime() + RETRY_MINUTES * 60_000);
  return !lastOk && retry < usual ? retry : usual;
}

function nextDaily(time: string, now: Date): Date {
  const today = localDayOf(now);
  const first = atLocal(today, time);
  return first > now ? first : atLocal(today + 1, time);
}

/**
 * The newest due time that has passed, and the one before it. Files for the newest must have come
 * after the one before. With no earlier one in the last fortnight, a week is looked back over.
 */
export function dueMoments(due: Due, now: Date): { last: Date; previous: Date } | null {
  const today = localDayOf(now);
  const passed: Date[] = [];
  for (let back = 0; back <= 14 && passed.length < 2; back++) {
    const day = today - back;
    if (!due.days.includes(weekdayOf(day))) continue;
    const moment = atLocal(day, due.by);
    if (moment <= now) passed.push(moment);
  }
  if (passed.length === 0) return null;
  return { last: passed[0]!, previous: passed[1] ?? new Date(passed[0]!.getTime() - 7 * 86_400_000) };
}

const list = (words: string[]): string => (words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

export function daysWords(days: number[]): string {
  if (days.length === 7) return "every day";
  if (days.join() === "0,1,2,3,4") return "every weekday";
  return `every ${list(days.map((d) => DAY_NAMES[d]!))}`;
}

export const kindsWords = (kinds: readonly string[]): string => list(kinds.map((k) => (isFileKind(k) ? KIND_LABEL[k].toLowerCase() : k)));

export function lookWords(kind: ConnectorKind, schedule: Schedule): string {
  if (kind === "drop") return `Londa looks in the folder every ${DROP_MINUTES} minutes.`;
  return schedule.every === "15m" ? "Londa goes to your server every 15 minutes." : schedule.every === "60m" ? "Londa goes to your server every hour." : `Londa goes to your server once a day, at ${schedule.at}.`;
}

export function dueWords(due: Due | null): string {
  return due ? `Files are due ${daysWords(due.days)} by ${due.by}: ${kindsWords(due.kinds)}.` : "No due time is set, so nobody is told when files do not come.";
}

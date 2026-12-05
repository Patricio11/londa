// What the weekly rhythm remembers for one operator: whether the Monday email goes out and when,
// and what has already been done. Each "claim" is one statement that succeeds once, so two workers
// running the clockwork at the same moment cannot send or make anything twice.

import { sql } from "@/db/client";

export interface Rhythm {
  weeklyOn: boolean;
  /** "HH:MM", South African time, on Monday. */
  weeklyAt: string;
  weeklySentWeek: string | null;
  packCheckedMonth: string | null;
  packRemindedWeek: string | null;
  changedAt: Date | null;
  changedBy: string | null;
}

interface Row {
  weekly_on: boolean; weekly_at: string; weekly_sent_week: string | null; pack_checked_month: string | null; pack_reminded_week: string | null; changed_at: string | null; changed_by_label: string | null;
}

const toRhythm = (r: Row): Rhythm => ({
  weeklyOn: r.weekly_on, weeklyAt: r.weekly_at, weeklySentWeek: r.weekly_sent_week, packCheckedMonth: r.pack_checked_month, packRemindedWeek: r.pack_reminded_week,
  changedAt: r.changed_at ? new Date(r.changed_at) : null, changedBy: r.changed_by_label,
});

export const DEFAULT_WEEKLY_AT = "07:00";

/** The operator's rhythm as set, or the defaults when nothing has been set or done yet. Writes nothing. */
export async function getRhythm(orgId: string): Promise<Rhythm & { isNew: boolean }> {
  const [row] = await sql<Row[]>`select * from rhythm where org_id = ${orgId}`;
  if (row) return { ...toRhythm(row), isNew: false };
  return { weeklyOn: true, weeklyAt: DEFAULT_WEEKLY_AT, weeklySentWeek: null, packCheckedMonth: null, packRemindedWeek: null, changedAt: null, changedBy: null, isNew: true };
}

/**
 * The first time the clockwork meets an operator. What is already past is marked as done, so an
 * operator added on a Wednesday is not sent Monday's email on the Wednesday, and is not handed
 * a pack for a month it was not there for unless that month has lists.
 */
export async function beginRhythm(orgId: string, o: { sentWeek: string | null }): Promise<void> {
  // The reminder of an unsigned pack belongs to the same Monday, so it is passed over with it.
  await sql`insert into rhythm (org_id, weekly_sent_week, pack_reminded_week) values (${orgId}, ${o.sentWeek}, ${o.sentWeek}) on conflict (org_id) do nothing`;
}

/** @param passedWeek set when this is the operator's first row and this week's Monday hour has already gone: that Monday is passed over, as in beginRhythm. */
export async function setWeekly(orgId: string, o: { on: boolean; at: string; by: string; now: Date; passedWeek: string | null }): Promise<void> {
  await sql`
    insert into rhythm (org_id, weekly_on, weekly_at, changed_at, changed_by_label, weekly_sent_week, pack_reminded_week)
    values (${orgId}, ${o.on}, ${o.at}, ${o.now.toISOString()}::timestamptz, ${o.by}, ${o.passedWeek}, ${o.passedWeek})
    on conflict (org_id) do update set weekly_on = excluded.weekly_on, weekly_at = excluded.weekly_at, changed_at = excluded.changed_at, changed_by_label = excluded.changed_by_label`;
}

async function claim(orgId: string, column: "weekly_sent_week" | "pack_checked_month" | "pack_reminded_week", value: string): Promise<boolean> {
  // Weeks ("2026-W49") and months ("2026-11") sort as text. Only forwards: a clock set back never sends an old week again.
  const done = await sql.unsafe(`update rhythm set ${column} = $2 where org_id = $1 and (${column} is null or ${column} < $2) returning org_id`, [orgId, value]);
  return done.length > 0;
}

/** True for the one caller who may write this week's Monday email. */
export const claimWeekly = (orgId: string, weekId: string) => claim(orgId, "weekly_sent_week", weekId);
/** True for the one caller who looks at this month's pack. */
export const claimPackMonth = (orgId: string, monthId: string) => claim(orgId, "pack_checked_month", monthId);
/** True for the one caller who reminds about unsigned packs this week. */
export const claimPackReminder = (orgId: string, weekId: string) => claim(orgId, "pack_reminded_week", weekId);

/** Whether a week or month already done is before the one asked about (or nothing has been done yet). */
export const isBefore = (done: string | null, asked: string): boolean => done === null || done < asked;

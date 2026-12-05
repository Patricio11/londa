// Retention (Phase 12). An operator's raw rows (the bets, deposits, withdrawals, game sessions and
// bonuses its files brought in) are kept for the number of months agreed with it in its data
// processing agreement, and no longer. The period is recorded by the platform owner. Until it is,
// nothing is pruned.
//
// Pruning is two steps, never one. First a report: how many rows are past the period, table by
// table. Then, only when an operator admin says so by name, the rows are deleted.
//
// What is never pruned: the daily summary worked out from the rows (the player model), the weekly
// lists and everything done about them, limit changes, messages sent, signed evidence packs and
// the audit log. Those are the record of the work. The player model never rebuilds a day whose raw
// rows are gone (lib/model/rebuild.ts).

import { sql, tidy } from "@/db/client";
import { atGate, inOrg } from "@/db/context";
import { getOrgZone } from "@/db/queries/imports";
import { logAccess } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import type { Progress } from "@/lib/import/flow";

/**
 * The shortest period that can be set. The weekly run reads eight weeks, and a file may arrive a
 * few weeks late and need its days rebuilt: three months leaves room for both.
 */
export const SHORTEST_MONTHS = 3;
export const LONGEST_MONTHS = 120;

/** Each raw table, and the moment a row is finished with: it is past the period when that moment is. */
export const RAW: ReadonlyArray<{ table: string; label: string; done: string }> = [
  { table: "bets", label: "Bets", done: "coalesce(settled_at, placed_at)" },
  { table: "deposits", label: "Deposits", done: "at" },
  { table: "withdrawals", label: "Withdrawals", done: "coalesce(completed_at, requested_at)" },
  { table: "game_sessions", label: "Game sessions", done: "ended_at" },
  { table: "bonuses", label: "Bonuses", done: "greatest(granted_at, coalesce(wagering_met_at, granted_at))" },
];

export const RAW_LABEL: Record<string, string> = Object.fromEntries(RAW.map((r) => [r.table, r.label]));

export interface Report {
  id: string;
  orgId: string;
  months: number;
  cutoff: string;
  counts: Record<string, number>;
  total: number;
  status: "waiting" | "deleting" | "deleted" | "replaced";
  madeAt: Date;
  madeBy: string;
  decidedByLabel: string | null;
  decidedAt: Date | null;
  note: string | null;
  removed: Record<string, number> | null;
  finishedAt: Date | null;
}

interface Row {
  id: string; org_id: string; months: number; cutoff_day: string; counts: unknown; total: string | number; status: Report["status"]; made_at: Date; made_by: string;
  decided_by_label: string | null; decided_at: Date | null; note: string | null; removed: unknown; finished_at: Date | null;
}
const json = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const toReport = (r: Row): Report => ({
  id: r.id, orgId: r.org_id, months: r.months, cutoff: r.cutoff_day, counts: json(r.counts), total: Number(r.total), status: r.status, madeAt: new Date(r.made_at),
  madeBy: r.made_by, decidedByLabel: r.decided_by_label, decidedAt: r.decided_at ? new Date(r.decided_at) : null, note: r.note,
  removed: r.removed ? json(r.removed) : null, finishedAt: r.finished_at ? new Date(r.finished_at) : null,
});

export interface Period {
  months: number | null;
  note: string | null;
  setAt: Date | null;
  setBy: string | null;
  prunedBefore: string | null;
}

export async function getPeriod(orgId: string): Promise<Period> {
  const [row] = await sql<Array<{ m: number | null; note: string | null; at: Date | null; by: string | null; pruned: string | null }>>`
    select retention_months as m, retention_note as note, retention_set_at as at, retention_set_by as by, pruned_before::text as pruned from orgs where id = ${orgId}`;
  return { months: row?.m ?? null, note: row?.note ?? null, setAt: row?.at ? new Date(row.at) : null, setBy: row?.by ?? null, prunedBefore: row?.pruned ?? null };
}

/** The first day still inside the period: whole days before it are past. Worked out in the operator's own time zone. */
export async function cutoffDay(orgId: string, months: number): Promise<string> {
  const zone = await getOrgZone(orgId);
  const [row] = await sql<Array<{ day: string }>>`
    select (((${getClock().now().toISOString()}::timestamptz at time zone ${zone})::date - make_interval(months => ${months}))::date)::text as day`;
  return row!.day;
}

async function countPast(orgId: string, cutoff: string): Promise<Record<string, number>> {
  const zone = await getOrgZone(orgId);
  const counts: Record<string, number> = {};
  for (const raw of RAW) {
    // The table and the expression are from the list above, never from a person.
    const [row] = await sql.unsafe<Array<{ n: string }>>(
      `select count(*)::text as n from ${raw.table} where org_id = $1 and ${raw.done} < ($2::date::timestamp at time zone $3)`,
      [orgId, cutoff, zone],
    );
    counts[raw.table] = Number(row!.n);
  }
  return counts;
}

export async function getReport(orgId: string, id: string): Promise<Report | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await sql<Row[]>`select *, cutoff::text as cutoff_day from retention_reports where org_id = ${orgId} and id = ${id}`;
  return row ? toReport(row) : null;
}

/** The report waiting for a decision or being acted on, if there is one. */
export async function openReport(orgId: string): Promise<Report | null> {
  const [row] = await sql<Row[]>`select *, cutoff::text as cutoff_day from retention_reports where org_id = ${orgId} and status in ('waiting', 'deleting') order by made_at desc limit 1`;
  return row ? toReport(row) : null;
}

export async function lastPruned(orgId: string): Promise<Report | null> {
  const [row] = await sql<Row[]>`select *, cutoff::text as cutoff_day from retention_reports where org_id = ${orgId} and status = 'deleted' order by finished_at desc limit 1`;
  return row ? toReport(row) : null;
}

export type Looked = { kind: "no_period" } | { kind: "nothing"; cutoff: string } | { kind: "busy"; report: Report } | { kind: "reported"; report: Report };

/**
 * Looks for rows past the period and, if there are any, writes the report. A report already
 * waiting is replaced by the new count, so the admin always decides on today's figures. Deletes
 * nothing.
 */
export async function lookForPast(orgId: string, by: { id: string | null; displayName: string }): Promise<Looked> {
  const period = await getPeriod(orgId);
  if (!period.months) return { kind: "no_period" };
  const open = await openReport(orgId);
  if (open?.status === "deleting") return { kind: "busy", report: open };
  const cutoff = await cutoffDay(orgId, period.months);
  const counts = await countPast(orgId, cutoff);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (open && open.cutoff === cutoff && open.total === total) return { kind: "reported", report: open };
  const now = getClock().now().toISOString();
  if (open) await sql`update retention_reports set status = 'replaced', finished_at = ${now}::timestamptz where org_id = ${orgId} and id = ${open.id} and status = 'waiting'`;
  if (total === 0) return { kind: "nothing", cutoff };
  const [row] = await sql<Row[]>`
    insert into retention_reports (org_id, months, cutoff, counts, total, status, made_at, made_by)
    values (${orgId}, ${period.months}, ${cutoff}::date, ${JSON.stringify(counts)}::jsonb, ${total}, 'waiting', ${now}::timestamptz, ${by.displayName})
    returning *, cutoff::text as cutoff_day`;
  const report = toReport(row!);
  await logAccess({
    orgId, actor: by, action: "retention.reported", subject: { type: "retention", id: cutoff },
    reason: `${total} raw rows are older than the ${period.months} months agreed (before ${cutoff}). Nothing is deleted until an operator admin says so.`,
    meta: { cutoff, months: period.months, counts },
  });
  return { kind: "reported", report };
}

/** The admin's decision, recorded before anything is deleted. False when the report is no longer waiting. */
export async function decideToPrune(orgId: string, reportId: string, by: { id: string; displayName: string }, note: string): Promise<boolean> {
  const rows = await sql`
    update retention_reports set status = 'deleting', decided_by_member_id = ${by.id}, decided_by_label = ${by.displayName},
      decided_at = ${getClock().now().toISOString()}::timestamptz, note = ${note}, removed = '{}'::jsonb
    where org_id = ${orgId} and id = ${reportId} and status = 'waiting' returning id`;
  return rows.length === 1;
}

/**
 * Deletes what the report named. One table at a time, each in a transaction with its own count,
 * so if the work is interrupted a table is either done and counted or untouched. Run again it
 * finishes the rest: rows already gone are not there to count twice.
 */
export async function prune(orgId: string, reportId: string, by: { id: string | null; displayName: string }, progress: Progress): Promise<void> {
  const report = await getReport(orgId, reportId);
  if (!report || report.status !== "deleting") return;
  const zone = await getOrgZone(orgId);
  const finished = report.removed ?? {};
  let step = 0;
  for (const raw of RAW) {
    step += 1;
    progress({ step: `Deleting ${raw.label.toLowerCase()} from before ${report.cutoff}`, done: step - 1, total: RAW.length });
    if (raw.table in finished) continue;
    await sql.begin(async (tx) => {
      const gone = await tx.unsafe(`delete from ${raw.table} where org_id = $1 and ${raw.done} < ($2::date::timestamp at time zone $3)`, [orgId, report.cutoff, zone]);
      await tx`update retention_reports set removed = removed || ${JSON.stringify({ [raw.table]: gone.count })}::jsonb where org_id = ${orgId} and id = ${reportId}`;
    });
  }
  const [closed] = await sql<Array<{ removed: unknown }>>`
    update retention_reports set status = 'deleted', finished_at = ${getClock().now().toISOString()}::timestamptz
    where org_id = ${orgId} and id = ${reportId} and status = 'deleting' returning removed`;
  // Closed by an earlier try that was cut off after this point: the entry is written already.
  if (!closed) return;
  // The model must never rebuild a day before this from rows that are no longer there.
  await sql`update orgs set pruned_before = greatest(coalesce(pruned_before, ${report.cutoff}::date), ${report.cutoff}::date) where id = ${orgId}`;
  const removed = json<Record<string, number>>(closed.removed);
  const total = Object.values(removed).reduce((a, b) => a + b, 0);
  await logAccess({
    orgId, actor: by, action: "retention.pruned", subject: { type: "retention", id: report.cutoff },
    reason: `Deleted ${total} raw rows from before ${report.cutoff}, past the ${report.months} months agreed. ${report.note ?? ""}`.trim(),
    meta: { cutoff: report.cutoff, months: report.months, removed, decidedBy: report.decidedByLabel },
  });
  progress({ step: "Counting the tables afresh" });
  await tidy(...RAW.map((r) => r.table));
}

/**
 * Every operator with a period, looked at in turn. Run by the worker when it starts and a few
 * times a day after. It only ever reports.
 */
export async function sweep(): Promise<number> {
  const orgs = await atGate(() => sql<Array<{ id: string }>>`select id from orgs where kind = 'operator' and status <> 'closed' and retention_months is not null`);
  let reported = 0;
  for (const org of orgs) {
    const looked = await inOrg(org.id, () => lookForPast(org.id, { id: null, displayName: "Londa" }));
    if (looked.kind === "reported") reported += 1;
  }
  return reported;
}

/** The same, read by the platform owner, who sees the count and never a row. */
export const openReportFor = openReport;

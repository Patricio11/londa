// The breach register (Phase 12): every time personal information was, or may have been, reached
// by someone who should not have. Kept by the platform owner. An entry is never removed, and what
// was done about it is only ever added to.
//
// Londa works on each bookmaker's records on the bookmaker's behalf. Under POPIA that makes the
// bookmaker the responsible party and Londa its operator: Londa tells the bookmaker at once
// (section 21), and the bookmaker tells the Information Regulator and the people concerned
// (section 22). The register follows those steps. The wording of each notice is drafted in
// lib/breach/notice.ts for the attorney to check.

import { sql } from "@/db/client";
import { getClock } from "@/lib/clock";

export const STEP_KINDS = ["contained", "operators_told", "regulator_told", "people_told", "note", "closed"] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export const STEP_LABEL: Record<StepKind, string> = {
  contained: "Contained: the way in is shut",
  operators_told: "The operators were told",
  regulator_told: "The Information Regulator was told",
  people_told: "The people concerned were told",
  note: "A note",
  closed: "Closed: nothing more to do",
};

export const STATUS_LABEL: Record<string, string> = { open: "Open", contained: "Contained", closed: "Closed" };

export interface Breach {
  id: string;
  ref: string;
  title: string;
  what: string;
  dataKinds: string;
  foundAt: Date;
  foundHow: string;
  operators: Array<{ id: string; name: string }>;
  people: string;
  status: "open" | "contained" | "closed";
  recordedBy: string;
  recordedAt: Date;
}

export interface Step {
  id: number;
  kind: StepKind;
  note: string;
  doneAt: Date;
  by: string;
  recordedAt: Date;
}

interface Row {
  id: string; ref: string; title: string; what: string; data_kinds: string; found_at: Date; found_how: string; operators: unknown; people: string;
  status: Breach["status"]; recorded_by_label: string; recorded_at: Date;
}
const json = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const toBreach = (r: Row): Breach => ({
  id: r.id, ref: r.ref, title: r.title, what: r.what, dataKinds: r.data_kinds, foundAt: new Date(r.found_at), foundHow: r.found_how, operators: json(r.operators),
  people: r.people, status: r.status, recordedBy: r.recorded_by_label, recordedAt: new Date(r.recorded_at),
});

export async function listBreaches(): Promise<Breach[]> {
  return (await sql<Row[]>`select * from breaches order by found_at desc, ref desc`).map(toBreach);
}

export async function getBreach(id: string): Promise<Breach | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await sql<Row[]>`select * from breaches where id = ${id}`;
  return row ? toBreach(row) : null;
}

export async function stepsOf(breachId: string): Promise<Step[]> {
  const rows = await sql<Array<{ id: string; kind: StepKind; note: string; done_at: Date; by_label: string; recorded_at: Date }>>`
    select id, kind, note, done_at, by_label, recorded_at from breach_steps where breach_id = ${breachId} order by done_at, id`;
  return rows.map((r) => ({ id: Number(r.id), kind: r.kind, note: r.note, doneAt: new Date(r.done_at), by: r.by_label, recordedAt: new Date(r.recorded_at) }));
}

export interface NewBreach {
  title: string;
  what: string;
  dataKinds: string;
  foundAt: Date;
  foundHow: string;
  operators: Array<{ id: string; name: string }>;
  people: string;
}

export async function recordBreach(b: NewBreach, by: { id: string; displayName: string }): Promise<Breach> {
  const now = getClock().now();
  const year = b.foundAt.getUTCFullYear();
  return sql.begin(async (tx) => {
    // One at a time, so two entries never take the same number.
    await tx`select pg_advisory_xact_lock(hashtext('londa.breach_ref'))`;
    const [last] = await tx<Array<{ n: number }>>`select count(*)::int as n from breaches where ref like ${`B-${year}-%`}`;
    const ref = `B-${year}-${String((last?.n ?? 0) + 1).padStart(3, "0")}`;
    const [row] = await tx<Row[]>`
      insert into breaches (ref, title, what, data_kinds, found_at, found_how, operators, people, status, recorded_by_member_id, recorded_by_label, recorded_at)
      values (${ref}, ${b.title}, ${b.what}, ${b.dataKinds}, ${b.foundAt.toISOString()}::timestamptz, ${b.foundHow}, ${JSON.stringify(b.operators)}::jsonb, ${b.people},
        'open', ${by.id}, ${by.displayName}, ${now.toISOString()}::timestamptz)
      returning *`;
    return toBreach(row!);
  }) as Promise<Breach>;
}

/** Adds a step. The entry's state follows: contained once it is, closed once it is, and never back. */
export async function addStep(breach: Breach, kind: StepKind, note: string, doneAt: Date, by: { id: string; displayName: string }): Promise<void> {
  const now = getClock().now().toISOString();
  await sql.begin(async (tx) => {
    await tx`
      insert into breach_steps (breach_id, kind, note, done_at, by_member_id, by_label, recorded_at)
      values (${breach.id}, ${kind}, ${note}, ${doneAt.toISOString()}::timestamptz, ${by.id}, ${by.displayName}, ${now}::timestamptz)`;
    if (kind === "closed") await tx`update breaches set status = 'closed' where id = ${breach.id}`;
    if (kind === "contained") await tx`update breaches set status = 'contained' where id = ${breach.id} and status = 'open'`;
  });
}

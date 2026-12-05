// The record of each piece of background work (Phase 11): what it is, how far it has got, and how
// it ended. The screen reads it for the progress line. The worker writes it.

import { sql } from "@/db/client";
import { getClock } from "@/lib/clock";

export type JobKind = "import.check" | "import.commit" | "model.update" | "week.score" | "retention.prune" | "org.exit" | "connector.look";
export type JobStatus = "queued" | "running" | "done" | "failed";

export interface Job {
  id: string;
  orgId: string;
  kind: JobKind;
  subject: string | null;
  status: JobStatus;
  step: string | null;
  done: number | null;
  total: number | null;
  error: string | null;
  payload: Record<string, unknown>;
  by: { id: string | null; displayName: string };
  attempts: number;
  createdAt: Date;
  finishedAt: Date | null;
}

interface Row {
  id: string; org_id: string; kind: JobKind; subject: string | null; status: JobStatus; step: string | null; done: number | null; total: number | null;
  error: string | null; payload: unknown; by_member_id: string | null; by_label: string; attempts: number; created_at: Date; finished_at: Date | null;
}

const fromJson = (v: unknown): Record<string, unknown> => (typeof v === "string" ? JSON.parse(v) : ((v as Record<string, unknown> | null) ?? {}));

const toJob = (r: Row): Job => ({
  id: r.id, orgId: r.org_id, kind: r.kind, subject: r.subject, status: r.status, step: r.step, done: r.done, total: r.total, error: r.error,
  payload: fromJson(r.payload), by: { id: r.by_member_id, displayName: r.by_label }, attempts: r.attempts, createdAt: new Date(r.created_at),
  finishedAt: r.finished_at ? new Date(r.finished_at) : null,
});

export interface NewJob {
  orgId: string;
  kind: JobKind;
  subject: string | null;
  by: { id: string | null; displayName: string };
  step: string;
  payload?: Record<string, unknown>;
}

export async function createJob(o: NewJob): Promise<string> {
  const [row] = await sql<Array<{ id: string }>>`
    insert into jobs (org_id, kind, subject, status, step, payload, by_member_id, by_label, created_at)
    values (${o.orgId}, ${o.kind}, ${o.subject}, 'queued', ${o.step}, ${JSON.stringify(o.payload ?? {})}::jsonb, ${o.by.id}, ${o.by.displayName}, ${getClock().now().toISOString()})
    returning id`;
  return row!.id;
}

export async function getJob(orgId: string, id: string): Promise<Job | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await sql<Row[]>`select * from jobs where org_id = ${orgId} and id = ${id}`;
  return row ? toJob(row) : null;
}

/** The work now waiting or under way for a subject (an import, a week), if any. */
export async function openJobFor(orgId: string, subject: string): Promise<Job | null> {
  const [row] = await sql<Row[]>`
    select * from jobs where org_id = ${orgId} and subject = ${subject} and status in ('queued', 'running') order by seq desc limit 1`;
  return row ? toJob(row) : null;
}

/** The newest work about a subject, whatever its state: under way, or how the last one ended. */
export async function latestJobFor(orgId: string, subject: string): Promise<Job | null> {
  const [row] = await sql<Row[]>`
    select * from jobs where org_id = ${orgId} and subject = ${subject}
    order by seq desc limit 1`;
  return row ? toJob(row) : null;
}

/** The newest work of one kind, whatever its state: the screen says how the last one ended. */
export async function latestJob(orgId: string, kind: JobKind, subject: string | null = null): Promise<Job | null> {
  const [row] = await sql<Row[]>`
    select * from jobs where org_id = ${orgId} and kind = ${kind} and (${subject}::text is null or subject = ${subject})
    order by seq desc limit 1`;
  return row ? toJob(row) : null;
}

/** Marks the work as under way. Counts the start: a second start means it was interrupted and picked up again. */
export async function startJob(orgId: string, id: string): Promise<Job | null> {
  const [row] = await sql<Row[]>`
    update jobs set status = 'running', attempts = attempts + 1, started_at = coalesce(started_at, ${getClock().now().toISOString()})
    where org_id = ${orgId} and id = ${id} and status in ('queued', 'running') returning *`;
  return row ? toJob(row) : null;
}

export async function reportProgress(orgId: string, id: string, p: { step: string; done?: number | null; total?: number | null }): Promise<void> {
  await sql`update jobs set step = ${p.step}, done = ${p.done ?? null}, total = ${p.total ?? null} where org_id = ${orgId} and id = ${id} and status = 'running'`;
}

/** Notes a finished part of the work, so that if it is interrupted the part is not done twice. */
export async function markFinished(orgId: string, id: string, part: string): Promise<void> {
  await sql`update jobs set payload = jsonb_set(payload, ${`{finished,${part}}`}::text[], 'true'::jsonb, true) where org_id = ${orgId} and id = ${id}`;
}

export const hasFinished = (job: Job, part: string): boolean => Boolean((job.payload.finished as Record<string, unknown> | undefined)?.[part]);

export async function finishJob(orgId: string, id: string, end: { status: "done" } | { status: "failed"; error: string }): Promise<void> {
  await sql`
    update jobs set status = ${end.status}, error = ${end.status === "failed" ? end.error : null}, finished_at = ${getClock().now().toISOString()}
    where org_id = ${orgId} and id = ${id}`;
}

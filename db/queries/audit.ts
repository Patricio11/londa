import { sql } from "@/db/client";
import { codePattern } from "@/db/queries/players";

export interface AuditRow {
  id: number;
  at: Date;
  actor: string;
  action: string;
  subjectType: string | null;
  subjectId: string | null;
  reason: string | null;
  meta: Record<string, unknown> | null;
}

export interface AuditFilter {
  action?: string;
  actor?: string;
  /** Part of what the entry was about: a player code, a month. */
  q?: string;
}

interface Row {
  id: string; at: string; actor_label: string; action: string; subject_type: string | null; subject_id: string | null; reason: string | null; meta: Record<string, unknown> | null;
}

const toRow = (r: Row): AuditRow => ({
  id: Number(r.id), at: new Date(r.at), actor: r.actor_label, action: r.action, subjectType: r.subject_type, subjectId: r.subject_id, reason: r.reason, meta: r.meta,
});

/** Newest first. `limit` null gives every matching entry, for the export. */
export async function listAudit(orgId: string, f: AuditFilter, o: { page: number; pageSize: number } | null): Promise<{ rows: AuditRow[]; total: number }> {
  const action = f.action ?? null;
  const actor = f.actor ?? null;
  const like = f.q ? codePattern(f.q) : null;
  const [count] = await sql<Array<{ n: number }>>`
    select count(*)::int as n from audit_log
    where org_id = ${orgId} and (${action}::text is null or action = ${action}) and (${actor}::text is null or actor_label = ${actor})
      and (${like}::text is null or subject_id ilike ${like})`;
  const limit = o ? o.pageSize : null;
  const offset = o ? (o.page - 1) * o.pageSize : 0;
  const rows = await sql<Row[]>`
    select id, at, actor_label, action, subject_type, subject_id, reason, meta from audit_log
    where org_id = ${orgId} and (${action}::text is null or action = ${action}) and (${actor}::text is null or actor_label = ${actor})
      and (${like}::text is null or subject_id ilike ${like})
    order by id desc limit ${limit}::int offset ${offset}`;
  return { rows: rows.map(toRow), total: count?.n ?? 0 };
}

/** Everyone who appears in the log, for the filter. */
export async function auditActors(orgId: string): Promise<string[]> {
  return (await sql<Array<{ actor_label: string }>>`select distinct actor_label from audit_log where org_id = ${orgId} order by actor_label`).map((r) => r.actor_label);
}

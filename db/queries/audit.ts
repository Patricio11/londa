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
  /** The entry's seal. */
  hash: string;
}

export interface AuditFilter {
  action?: string;
  actor?: string;
  /** Part of what the entry was about: a player code, a month. */
  q?: string;
  /**
   * Leaves out entries about people with a sign-in: who signed in, who was invited, at which
   * address. The demo is open to anyone without signing in, so it is never shown those.
   */
  withoutPeople?: boolean;
}

interface Row {
  id: string; at: string; actor_label: string; action: string; subject_type: string | null; subject_id: string | null; reason: string | null; meta: Record<string, unknown> | null; hash: string;
}

const toRow = (r: Row): AuditRow => ({
  id: Number(r.id), at: new Date(r.at), actor: r.actor_label, action: r.action, subjectType: r.subject_type, subjectId: r.subject_id, reason: r.reason, meta: r.meta, hash: r.hash,
});

/** Newest first. `limit` null gives every matching entry, for the export. */
export async function listAudit(orgId: string, f: AuditFilter, o: { page: number; pageSize: number } | null): Promise<{ rows: AuditRow[]; total: number }> {
  const action = f.action ?? null;
  const actor = f.actor ?? null;
  const like = f.q ? codePattern(f.q) : null;
  const all = !f.withoutPeople;
  const [count] = await sql<Array<{ n: number }>>`
    select count(*)::int as n from audit_log
    where org_id = ${orgId} and (${action}::text is null or action = ${action}) and (${actor}::text is null or actor_label = ${actor})
      and (${like}::text is null or subject_id ilike ${like})
      and (${all} or not (action like 'auth.%' or action like 'member.%' or action like 'invite.%'))`;
  const limit = o ? o.pageSize : null;
  const offset = o ? (o.page - 1) * o.pageSize : 0;
  const rows = await sql<Row[]>`
    select id, at, actor_label, action, subject_type, subject_id, reason, meta, hash from audit_log
    where org_id = ${orgId} and (${action}::text is null or action = ${action}) and (${actor}::text is null or actor_label = ${actor})
      and (${like}::text is null or subject_id ilike ${like})
      and (${all} or not (action like 'auth.%' or action like 'member.%' or action like 'invite.%'))
    order by id desc limit ${limit}::int offset ${offset}`;
  return { rows: rows.map(toRow), total: count?.n ?? 0 };
}

/** Everyone who appears in the log, for the filter. */
export async function auditActors(orgId: string): Promise<string[]> {
  return (await sql<Array<{ actor_label: string }>>`select distinct actor_label from audit_log where org_id = ${orgId} order by actor_label`).map((r) => r.actor_label);
}

/** How many entries the log holds and the seal of the newest. */
export async function auditHead(orgId: string): Promise<{ entries: number; seal: string | null }> {
  const [row] = await sql<Array<{ n: number; seal: string | null }>>`
    select (select count(*)::int from audit_log where org_id = ${orgId}) as n,
           (select hash from audit_log where org_id = ${orgId} order by id desc limit 1) as seal`;
  return { entries: row?.n ?? 0, seal: row?.seal ?? null };
}

export interface SealCheck {
  entries: number;
  seal: string | null;
  /** The first entry whose seal does not follow from its own fields and the entry before it. Null when every seal holds. */
  brokenAt: { at: Date; actor: string; action: string } | null;
  /** Months whose signed pack printed a seal that the log no longer holds. */
  packsAdrift: string[];
}

/**
 * Works every seal out again (migration 0008 holds the rule). An entry that was changed no longer
 * matches its own seal. An entry removed or slipped in leaves the next one pointing at a seal that
 * is not the one before it. A signed pack printed the newest seal of its day: if entries at the end
 * were cut off, or the whole chain was sealed again, that seal is gone from the log.
 */
export async function checkAuditSeal(orgId: string): Promise<SealCheck> {
  const head = await auditHead(orgId);
  const [broken] = await sql<Array<{ at: string; actor_label: string; action: string }>>`
    with chain as (
      select id, at, actor_label, action, hash, prev_hash,
        lag(hash) over (order by id) as before,
        audit_seal(prev_hash, org_id, actor_member_id, actor_label, action, subject_type, subject_id, reason, meta, at) as want
      from audit_log where org_id = ${orgId}
    )
    select at, actor_label, action from chain
    where hash is distinct from want or prev_hash is distinct from before
    order by id limit 1`;
  const adrift = await sql<Array<{ month: string }>>`
    select distinct p.month from (
      select month, audit_seal from packs where org_id = ${orgId}
      union all select month, audit_seal from pack_issues where org_id = ${orgId}
    ) p
    where p.audit_seal is not null and not exists (select 1 from audit_log a where a.org_id = ${orgId} and a.hash = p.audit_seal)
    order by p.month`;
  return {
    entries: head.entries,
    seal: head.seal,
    brokenAt: broken ? { at: new Date(broken.at), actor: broken.actor_label, action: broken.action } : null,
    packsAdrift: adrift.map((r) => r.month),
  };
}

// The audit seal, kept outside (ROADMAP.md Phase 14). Every entry of the audit log is sealed to
// the one before it, so a changed entry is caught. What that cannot catch by itself is the whole
// log being sealed again from end to end. So each day's closing seal is written down here, and a
// copy leaves Londa: in the Monday email, and to the operator's own system through the API. A
// copy that has left cannot be rewritten by anyone at Londa. Held against the log later, it
// either still matches the entry it was taken from, or the log has been rewritten.

import { sql } from "@/db/client";
import { isoOfDay, type LocalDay, localDayOf, startOfLocalDay } from "@/lib/week";

export interface Anchor {
  /** The South African day the seal closes, as "2026-12-02". */
  day: string;
  entries: number;
  seal: string;
  at: Date;
}

/** A seal as the log writes it: 64 hexadecimal characters. */
export const isSeal = (v: string): boolean => /^[0-9a-f]{64}$/.test(v);

/**
 * Writes down the seal of the day before `now`, once. Null when it was already written, or the
 * log held nothing by the end of that day.
 */
export async function anchorYesterday(orgId: string, now: Date): Promise<Anchor | null> {
  const day: LocalDay = localDayOf(now) - 1;
  const iso = isoOfDay(day);
  const [held] = await sql<Array<{ n: number }>>`select count(*)::int as n from audit_anchors where org_id = ${orgId} and day = ${iso}::date`;
  if ((held?.n ?? 0) > 0) return null;
  const end = startOfLocalDay(day + 1).toISOString();
  // The newest entry written before the day ended, and how many entries the log held up to it.
  const [last] = await sql<Array<{ id: string; hash: string | null; n: number }>>`
    select l.id::text as id, l.hash, (select count(*)::int from audit_log c where c.org_id = ${orgId} and c.id <= l.id) as n
    from audit_log l where l.org_id = ${orgId} and l.at < ${end}::timestamptz order by l.id desc limit 1`;
  if (!last?.hash) return null;
  const made = await sql<Array<{ at: string }>>`
    insert into audit_anchors (org_id, day, entries, seal, at) values (${orgId}, ${iso}::date, ${last.n}, ${last.hash}, ${now.toISOString()}::timestamptz)
    on conflict (org_id, day) do nothing returning at`;
  return made.length > 0 ? { day: iso, entries: last.n, seal: last.hash, at: now } : null;
}

/** The newest daily seals, newest first. */
export async function listAnchors(orgId: string, limit = 7): Promise<Anchor[]> {
  const rows = await sql<Array<{ day: string; entries: number; seal: string; at: string }>>`
    select day::text as day, entries, seal, at from audit_anchors where org_id = ${orgId} order by day desc limit ${limit}`;
  return rows.map((r) => ({ day: r.day, entries: r.entries, seal: r.seal, at: new Date(r.at) }));
}

export type Held = "holds" | "differs" | "shorter";

/**
 * Holds a seal kept outside against the log: is the entry it was taken from still there, with
 * that seal. "shorter": the log now holds fewer entries than it did then.
 */
export async function holdAgainstLog(orgId: string, entries: number, seal: string): Promise<Held> {
  if (!Number.isInteger(entries) || entries < 1) return "differs";
  const [row] = await sql<Array<{ hash: string | null }>>`
    select hash from audit_log where org_id = ${orgId} order by id offset ${entries - 1} limit 1`;
  if (!row) return "shorter";
  return row.hash === seal ? "holds" : "differs";
}

/** Every daily seal Londa itself wrote down, held against the log. The days that no longer match, oldest first. */
export async function anchorsAdrift(orgId: string): Promise<{ kept: number; adrift: string[] }> {
  const rows = await sql<Array<{ day: string; ok: boolean }>>`
    with numbered as (select hash, row_number() over (order by id) as n from audit_log where org_id = ${orgId})
    select a.day::text as day, coalesce(n.hash = a.seal, false) as ok
    from audit_anchors a left join numbered n on n.n = a.entries where a.org_id = ${orgId} order by a.day`;
  return { kept: rows.length, adrift: rows.filter((r) => !r.ok).map((r) => r.day) };
}

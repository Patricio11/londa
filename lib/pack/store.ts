// Generating and signing a pack. Until it is signed a pack is worked out from the records each
// time. Signing stores the document exactly as it stood, with its hash, and nothing changes it
// afterwards: there is no code path that writes to a signed pack.

import { createHash } from "node:crypto";
import { sql } from "@/db/client";
import { auditHead } from "@/db/queries/audit";
import { buildPack } from "@/lib/pack/figures";
import { type Month, monthOfDay, parseMonth } from "@/lib/pack/month";
import { renderPack } from "@/lib/pack/render";
import { localDayOf, parseWeekId } from "@/lib/week";

export interface PackRecord {
  id: string;
  month: string;
  generatedBy: string;
  generatedAt: Date;
  signedBy: string | null;
  signedAt: Date | null;
  html: string | null;
  hash: string | null;
}

interface Row {
  id: string; month: string; generated_by_label: string; generated_at: string; signed_by_label: string | null; signed_at: string | null; html: string | null; hash: string | null;
}

const toPack = (r: Row): PackRecord => ({
  id: r.id, month: r.month, generatedBy: r.generated_by_label, generatedAt: new Date(r.generated_at),
  signedBy: r.signed_by_label, signedAt: r.signed_at ? new Date(r.signed_at) : null, html: r.html, hash: r.hash,
});

export const hashOf = (html: string) => createHash("sha256").update(html, "utf8").digest("hex");

export async function getPack(orgId: string, monthId: string): Promise<PackRecord | null> {
  const [row] = await sql<Row[]>`select * from packs where org_id = ${orgId} and month = ${monthId}`;
  return row ? toPack(row) : null;
}

/** Every month that has at least one weekly list, newest first, with its pack if one was generated. */
export async function listPackMonths(orgId: string): Promise<Array<{ month: Month; weeks: number; pack: PackRecord | null }>> {
  const [runs, packs] = await Promise.all([
    sql<Array<{ week_id: string }>>`select week_id from runs where org_id = ${orgId}`,
    sql<Row[]>`select * from packs where org_id = ${orgId}`,
  ]);
  const months = new Map<string, { month: Month; weeks: number }>();
  for (const r of runs) {
    const week = parseWeekId(r.week_id);
    if (!week) continue;
    const month = monthOfDay(week.monday);
    const held = months.get(month.id) ?? { month, weeks: 0 };
    held.weeks += 1;
    months.set(month.id, held);
  }
  for (const p of packs) {
    const month = parseMonth(p.month);
    if (month && !months.has(month.id)) months.set(month.id, { month, weeks: 0 });
  }
  const byMonth = new Map(packs.map((p) => [p.month, toPack(p)]));
  return [...months.values()].sort((a, b) => b.month.first - a.month.first).map((m) => ({ ...m, pack: byMonth.get(m.month.id) ?? null }));
}

/** The pack as it reads now: the stored document when signed, otherwise worked out afresh. */
export async function packHtml(orgId: string, month: Month, pack: PackRecord | null, now: Date): Promise<string> {
  if (pack?.html) return pack.html;
  return renderPack(await buildPack(orgId, month, now), null);
}

/** @param member who generated it. A null id is Londa itself, on the first of the month. */
export async function generatePack(orgId: string, month: Month, member: { id: string | null; displayName: string }, now: Date): Promise<{ ok: true } | { ok: false; error: string }> {
  // A month still running has nothing to account for yet.
  if (month.first > localDayOf(now)) return { ok: false, error: "This month has not begun." };
  const made = await sql`
    insert into packs (org_id, month, generated_by_member_id, generated_by_label, generated_at)
    values (${orgId}, ${month.id}, ${member.id}, ${member.displayName}, ${now.toISOString()}::timestamptz)
    on conflict (org_id, month) do nothing returning id`;
  return made.length === 0 ? { ok: false, error: "This pack has already been generated." } : { ok: true };
}

export async function signPack(orgId: string, month: Month, member: { id: string; displayName: string }, now: Date): Promise<{ ok: true; hash: string } | { ok: false; error: string }> {
  const pack = await getPack(orgId, month.id);
  if (!pack) return { ok: false, error: "Generate the pack before signing it." };
  if (pack.hash) return { ok: false, error: "This pack is already signed. A signed pack cannot be changed." };
  const doc = await buildPack(orgId, month, now);
  // The audit log as it stands now is printed in the pack, so the paper copy can be held against the log later.
  const head = await auditHead(orgId);
  const html = renderPack(doc, { name: member.displayName, at: now, audit: head.seal ? { entries: head.entries, seal: head.seal } : null });
  const hash = hashOf(html);
  const signed = await sql`
    update packs set html = ${html}, hash = ${hash}, audit_entries = ${head.seal ? head.entries : null}::int, audit_seal = ${head.seal}::text, signed_by_member_id = ${member.id}, signed_by_label = ${member.displayName}, signed_at = ${now.toISOString()}::timestamptz
    where id = ${pack.id} and hash is null returning id`;
  return signed.length === 0 ? { ok: false, error: "This pack is already signed. A signed pack cannot be changed." } : { ok: true, hash };
}

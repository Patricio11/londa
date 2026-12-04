// The audit log as a file. It is a record for the operator's own board or regulator, not a list
// of players to contact: no door (lib/guard/doors.ts). The export is itself written to the log.

import { listAudit } from "@/db/queries/audit";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { AUDIT_ACTIONS, AUDIT_LABEL, subjectWords } from "@/lib/audit/words";
import type { AuditAction } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { can } from "@/lib/guard/roles";
import { getSession } from "@/lib/session";
import { isoOfDay, localDayOf } from "@/lib/week";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
/** A cell that starts with =, +, - or @ would be run as a formula by a spreadsheet. It gets a leading apostrophe. */
const cell = (value: string) => {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export async function GET(request: Request): Promise<Response> {
  const session = await getSession();
  if (!session) return plain("Not signed in.", 401);
  if (!can(session.member.roles, "evidence_and_audit.read")) {
    await logRefused(session, "Your role does not read the audit log.");
    return plain("Your role does not read the audit log.", 403);
  }
  const asked = new URL(request.url).searchParams;
  const action = AUDIT_ACTIONS.find((a) => a === asked.get("action"));
  const actor = asked.get("actor") ?? undefined;
  const q = (asked.get("q") ?? "").trim().slice(0, 40) || undefined;
  const { rows } = await listAudit(session.org.id, { action, actor, q }, null);

  const lines = ["when,who,action,what_was_done,about,note,seal"];
  for (const r of rows) {
    lines.push([r.at.toISOString(), r.actor, r.action, AUDIT_LABEL[r.action as AuditAction] ?? r.action, subjectWords(r.subjectType, r.subjectId, r.meta), r.reason ?? "", r.hash].map(cell).join(","));
  }
  const now = getClock().now();
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "audit.exported", subject: { type: "audit", id: "log" },
    meta: { entries: rows.length, filters: { action: action ?? null, actor: actor ?? null, q: q ?? null } },
  });
  return new Response(`${lines.join("\n")}\n`, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="londa-audit-log-${isoOfDay(localDayOf(now))}.csv"`,
      "cache-control": "no-store",
    },
  });
}

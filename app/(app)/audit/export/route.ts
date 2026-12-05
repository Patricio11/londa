// The audit log as a file: CSV, Excel or PDF. It is a record for the operator's own board or
// regulator, not a list of players to contact: no door (lib/guard/doors.ts). The export is itself
// written to the log, with the format it was taken in.

import { auditHead, listAudit } from "@/db/queries/audit";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { AUDIT_ACTIONS, AUDIT_LABEL, subjectWords } from "@/lib/audit/words";
import type { AuditAction } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { formatOf, type ExportDoc } from "@/lib/export/model";
import { fileResponse, PDF_UNAVAILABLE, writeExport } from "@/lib/export/respond";
import { formatCount, formatDateTime } from "@/lib/format";
import { can, canHere } from "@/lib/guard/roles";
import { getSession } from "@/lib/session";
import { isoOfDay, localDayOf } from "@/lib/week";

const plain = (text: string, status: number) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export async function GET(request: Request): Promise<Response> {
  const session = await getSession();
  if (!session) return plain("Not signed in.", 401);
  if (!can(session.member.roles, "evidence_and_audit.read") && !canHere(session.member.roles, "platform.audit", session.org.kind)) {
    await logRefused(session, "Your role does not read the audit log.");
    return plain("Your role does not read the audit log.", 403);
  }
  const format = formatOf(request.url);
  if (!format) return plain("Londa writes the audit log as PDF, Excel or CSV.", 400);
  const asked = new URL(request.url).searchParams;
  const action = AUDIT_ACTIONS.find((a) => a === asked.get("action"));
  const actor = asked.get("actor") ?? undefined;
  const q = (asked.get("q") ?? "").trim().slice(0, 40) || undefined;
  const [{ rows }, head] = await Promise.all([listAudit(session.org.id, { action, actor, q, withoutPeople: session.demo }, null), auditHead(session.org.id)]);
  const now = getClock().now();
  const filters = [action ? `what was done: ${AUDIT_LABEL[action]}` : "", actor ? `who: ${actor}` : "", q ? `about: ${q}` : ""].filter(Boolean);

  const doc: ExportDoc = {
    fileStem: `londa-audit-log-${isoOfDay(localDayOf(now))}`,
    title: filters.length > 0 ? "Audit log, filtered" : "Audit log",
    org: session.org.name,
    sample: session.org.isSample,
    landscape: true,
    lines: [
      `${formatCount(rows.length)} ${rows.length === 1 ? "entry" : "entries"}, newest first${filters.length > 0 ? `. Filtered by ${filters.join(", ")}` : ""}.`,
      `Made by ${session.member.displayName}, ${formatDateTime(now)}.`,
      ...(head.seal ? [`Seal of the newest of all ${formatCount(head.entries)} entries: ${head.seal}. Each entry's own seal is in the Excel and CSV files.`] : []),
    ],
    tables: [
      {
        title: "Entries",
        columns: [
          { key: "when", header: "When", width: 17 },
          { key: "who", header: "Who", width: 13 },
          { key: "action", header: "Code", width: 18, mono: true, pdf: false },
          { key: "what_was_done", header: "What was done", width: 24 },
          { key: "about", header: "About", width: 20 },
          { key: "note", header: "Note", width: 46 },
          { key: "seal", header: "Seal", width: 66, mono: true, pdf: false },
        ],
        rows: rows.map((r) => [
          format === "csv" ? r.at.toISOString() : formatDateTime(r.at),
          r.actor,
          r.action,
          AUDIT_LABEL[r.action as AuditAction] ?? r.action,
          subjectWords(r.subjectType, r.subjectId, r.meta),
          r.reason ?? "",
          r.hash,
        ]),
      },
    ],
  };

  const body = await writeExport(doc, format);
  if (body === null) return plain(PDF_UNAVAILABLE, 503);
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "audit.exported", subject: { type: "audit", id: "log" },
    meta: { entries: rows.length, format, filters: { action: action ?? null, actor: actor ?? null, q: q ?? null } },
  });
  return fileResponse(body, doc.fileStem, format);
}

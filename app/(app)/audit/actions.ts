"use server";

// Checking the seal of the audit log. The check is itself written to the log.

import { revalidatePath } from "next/cache";
import { checkAuditSeal } from "@/db/queries/audit";
import { logAccess, logRefused, type AuditAction } from "@/lib/audit/logAccess";
import { AUDIT_LABEL } from "@/lib/audit/words";
import { formatCount, formatDateTime } from "@/lib/format";
import { can, canHere } from "@/lib/guard/roles";
import { getSession } from "@/lib/session";

export type SealResult = { ok: true; intact: boolean; lines: string[] } | { ok: false; error: string };

export async function checkSealAction(): Promise<SealResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "That could not be done. Reload and try again." };
  if (!can(session.member.roles, "evidence_and_audit.read") && !canHere(session.member.roles, "platform.audit", session.org.kind)) {
    await logRefused(session, "Your role does not read the audit log.");
    return { ok: false, error: "Your role does not read the audit log." };
  }
  const check = await checkAuditSeal(session.org.id);
  const intact = check.brokenAt === null && check.packsAdrift.length === 0;
  const lines: string[] = [];
  if (intact) {
    lines.push(`Intact. All ${formatCount(check.entries)} ${check.entries === 1 ? "entry was" : "entries were"} worked out again and every seal holds.`);
  }
  if (check.brokenAt) {
    lines.push(
      `Broken at the entry of ${formatDateTime(check.brokenAt.at)}: ${check.brokenAt.actor}, ${AUDIT_LABEL[check.brokenAt.action as AuditAction] ?? check.brokenAt.action}. ` +
        "That entry was changed after it was written, or an entry beside it was removed or slipped in. Nothing from there on can be relied on.",
    );
  }
  for (const month of check.packsAdrift) {
    lines.push(`The signed pack for ${month} printed a seal that this log no longer holds: entries were cut from the end, or the log was sealed again.`);
  }
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "audit.checked", subject: { type: "audit", id: "log" },
    reason: intact ? `Intact: ${formatCount(check.entries)} entries` : "Not intact",
    meta: { entries: check.entries, intact, seal: check.seal, packsAdrift: check.packsAdrift },
  });
  revalidatePath("/audit");
  return { ok: true, intact, lines };
}

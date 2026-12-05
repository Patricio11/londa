"use server";

// Checking the seal of the audit log. The check is itself written to the log.

import { revalidatePath } from "next/cache";
import { checkAuditSeal } from "@/db/queries/audit";
import { logAccess, logRefused, type AuditAction } from "@/lib/audit/logAccess";
import { AUDIT_LABEL } from "@/lib/audit/words";
import { formatCount, formatDateTime, formatDayWithYear } from "@/lib/format";
import { can, canHere } from "@/lib/guard/roles";
import { anchorsAdrift, holdAgainstLog, isSeal } from "@/lib/rhythm/anchors";
import { getSession } from "@/lib/session";
import { dayFromIso } from "@/lib/week";

export type SealResult = { ok: true; intact: boolean; lines: string[] } | { ok: false; error: string };

export async function checkSealAction(): Promise<SealResult> {
  const session = await getSession();
  if (!session) return { ok: false, error: "That could not be done. Reload and try again." };
  if (!can(session.member.roles, "evidence_and_audit.read") && !canHere(session.member.roles, "platform.audit", session.org.kind)) {
    await logRefused(session, "Your role does not read the audit log.");
    return { ok: false, error: "Your role does not read the audit log." };
  }
  const check = await checkAuditSeal(session.org.id);
  const daily = await anchorsAdrift(session.org.id);
  const intact = check.brokenAt === null && check.packsAdrift.length === 0 && daily.adrift.length === 0;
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
  if (intact && daily.kept > 0) lines.push(`${formatCount(daily.kept)} daily ${daily.kept === 1 ? "seal" : "seals"} written down since are all still in the log.`);
  for (const day of daily.adrift) {
    lines.push(`The seal written down at the end of ${formatDayWithYear(dayFromIso(day))} is no longer in this log: entries were cut from the end, or the log was sealed again.`);
  }
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "audit.checked", subject: { type: "audit", id: "log" },
    reason: intact ? `Intact: ${formatCount(check.entries)} entries` : "Not intact",
    meta: { entries: check.entries, intact, seal: check.seal, packsAdrift: check.packsAdrift, dailySeals: daily.kept, dailyAdrift: daily.adrift },
  });
  revalidatePath("/audit");
  return { ok: true, intact, lines };
}

export interface HeldState {
  ok?: boolean;
  error?: string;
  /** "holds", "differs" or "shorter", with the sentence that says what that means. */
  held?: { answer: "holds" | "differs" | "shorter"; words: string };
}

/**
 * Holds a seal someone kept outside Londa (from a Monday email, or fetched by their own system)
 * against the log as it stands. The check is itself written to the log.
 */
export async function holdSealAction(_: HeldState, form: FormData): Promise<HeldState> {
  const session = await getSession();
  if (!session) return { error: "That could not be done. Reload and try again." };
  if (!can(session.member.roles, "evidence_and_audit.read") && !canHere(session.member.roles, "platform.audit", session.org.kind)) {
    await logRefused(session, "Your role does not read the audit log.");
    return { error: "Your role does not read the audit log." };
  }
  const entries = Number(String(form.get("entries") ?? "").replace(/[\s,.\u00a0\u2009]/g, ""));
  const seal = String(form.get("seal") ?? "").trim().toLowerCase();
  if (!Number.isInteger(entries) || entries < 1) return { error: "Write how many entries the log held, as the email or your own record says: a whole number." };
  if (!isSeal(seal)) return { error: "A seal is 64 characters, the digits 0 to 9 and the letters a to f. Copy the whole of it." };
  const answer = await holdAgainstLog(session.org.id, entries, seal);
  const words =
    answer === "holds"
      ? `It holds. Entry ${formatCount(entries)} of this log still carries that seal, so nothing up to it has been rewritten since the seal was taken.`
      : answer === "shorter"
        ? `It does not hold. This log now has fewer than ${formatCount(entries)} entries: entries have been removed since the seal was taken.`
        : `It does not hold. Entry ${formatCount(entries)} of this log carries a different seal: the log has been changed or sealed again since this seal was taken, or the number or the seal was copied wrongly.`;
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "audit.seal_held", subject: { type: "audit", id: "log" },
    reason: answer === "holds" ? `A seal kept outside holds, at entry ${formatCount(entries)}` : `A seal kept outside does not hold, at entry ${formatCount(entries)}`,
    meta: { entries, seal, answer },
  });
  revalidatePath("/audit");
  return { ok: true, held: { answer, words } };
}

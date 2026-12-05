// Rule 13: audit what matters. Opening a player page, exporting, releasing a lock, placing a
// review, changing a rule, generating a pack. Rendering a list is not audited row by row.

import { db } from "@/db/client";
import { auditLog } from "@/db/schema";
import { getClock } from "@/lib/clock";

export type AuditAction =
  | "demo.member_switched"
  | "player.opened"
  | "list.exported"
  | "list.saved"
  | "lock.released"
  | "review.placed"
  | "review.ended"
  | "rules.changed"
  | "settings.changed"
  | "pack.generated"
  | "pack.signed"
  | "audit.exported"
  | "audit.checked"
  | "request.made"
  | "request.granted"
  | "request.declined"
  | "request.withdrawn"
  | "import.committed"
  | "import.refused"
  | "owner.assigned"
  | "keep.contacted"
  | "protect.action_recorded"
  | "import.uploaded"
  | "import.reopened"
  | "import.discarded"
  | "weeks.scored"
  | "lock.placed"
  | "pack.opened"
  | "pack.downloaded"
  | "assistant.asked"
  | "access.refused"
  | "auth.signed_in"
  | "auth.sign_in_refused"
  | "auth.signed_out"
  | "auth.reset_requested"
  | "auth.reset_refused"
  | "auth.password_reset"
  | "auth.two_factor_on"
  | "auth.sign_in_reset"
  | "member.invited"
  | "member.roles_changed"
  | "member.removed"
  | "invite.revoked"
  | "invite.accepted"
  | "org.created"
  | "org.licence_checked"
  | "org.suspended"
  | "org.reinstated"
  | "integration.saved"
  | "integration.switched"
  | "integration.tested"
  | "retention.set"
  | "retention.reported"
  | "retention.pruned"
  | "org.exit_started"
  | "org.exported"
  | "org.deleted"
  | "org.export_removed"
  | "breach.recorded"
  | "breach.step"
  | "operator.opened"
  | "org.details_changed"
  | "support.started"
  | "support.ended"
  | "auth.hold_lifted"
  | "auth.signed_out_everywhere"
  | "connector.created"
  | "connector.removed"
  | "connector.key_changed"
  | "connector.details_saved"
  | "connector.key_read"
  | "connector.tested"
  | "connector.switched"
  | "connector.schedule_changed"
  | "connector.look_asked"
  | "connector.file_fetched"
  | "connector.file_held"
  | "connector.look_failed"
  | "connector.recovered"
  | "connector.files_missing"
  | "connector.checked_all"
  | "weekly.sent"
  | "pack.reminded"
  | "audit.anchored"
  | "audit.seal_fetched"
  | "audit.seal_held"
  | "rhythm.checked_all"
  | "api_key.created"
  | "api_key.revoked"
  | "lock.asked"
  | "billing.config_saved"
  | "plan.saved"
  | "plans.shown"
  | "plans.hidden"
  | "pilot.started"
  | "pilot.extended"
  | "pilot.reminded"
  | "pilot.ended"
  | "billing.terms_set"
  | "billing.read_only"
  | "billing.restored"
  | "billing.buyer_saved"
  | "invoice.drafted"
  | "invoice.changed"
  | "invoice.removed"
  | "invoice.issued"
  | "invoice.paid"
  | "invoice.unpaid"
  | "invoice.void"
  | "invoice.opened"
  | "flag.judged"
  | "import.source_named"
  | "import.no_contact_confirmed"
  | "template.kept"
  | "template.removed"
  | "wording.saved"
  | "wording.in_use"
  | "wording.withdrawn"
  | "pilot.agreement_recorded"
  | "pilot.kept_agreed"
  | "pilot.answers_saved"
  | "pilot.decision_recorded"
  | "pilot.counted"
  | "pilot.report_downloaded";

export interface AuditEntry {
  orgId: string;
  /** A null id is Londa itself, or the platform owner's set-up script: no member of staff. */
  actor: { id: string | null; displayName: string };
  action: AuditAction;
  subject?: { type: string; id: string };
  reason?: string;
  meta?: Record<string, unknown>;
}

export async function logAccess(entry: AuditEntry): Promise<void> {
  await db.insert(auditLog).values({
    orgId: entry.orgId,
    actorMemberId: entry.actor.id,
    actorLabel: entry.actor.displayName,
    action: entry.action,
    subjectType: entry.subject?.type,
    subjectId: entry.subject?.id,
    reason: entry.reason,
    meta: entry.meta,
    at: getClock().now(),
  });
}

/**
 * A refused attempt is a record too: who tried, and the sentence they were given. Written when
 * the server turns someone away for their role or for the lock, whatever the screen showed.
 */
export async function logRefused(
  session: { org: { id: string }; member: { id: string; displayName: string } },
  why: string,
  subject?: { type: string; id: string },
  meta?: Record<string, unknown>,
): Promise<void> {
  await logAccess({ orgId: session.org.id, actor: session.member, action: "access.refused", subject, reason: why, meta });
}

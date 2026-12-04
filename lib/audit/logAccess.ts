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
  | "access.refused";

export interface AuditEntry {
  orgId: string;
  actor: { id: string; displayName: string };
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
export async function logRefused(session: { org: { id: string }; member: { id: string; displayName: string } }, why: string, subject?: { type: string; id: string }): Promise<void> {
  await logAccess({ orgId: session.org.id, actor: session.member, action: "access.refused", subject, reason: why });
}

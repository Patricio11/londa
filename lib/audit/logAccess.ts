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
  | "import.committed"
  | "import.refused"
  | "owner.assigned"
  | "keep.contacted"
  | "protect.action_recorded";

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

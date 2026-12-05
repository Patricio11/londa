import { logAccess, logRefused, type AuditAction } from "@/lib/audit/logAccess";
import { canHere, type Permission } from "@/lib/guard/roles";
import { getSession, type Session } from "@/lib/session";

/** The platform owner, signed in for real on Londa's own side. Anyone else is refused, on the record. */
export async function platformOwner(permission: Permission): Promise<{ session: Session } | { error: string }> {
  const session = await getSession();
  if (!session) return { error: "That could not be done. Sign in again." };
  if (session.demo) {
    await logRefused(session, "The demo cannot change the platform. Sign in as the platform owner.");
    return { error: "The demo cannot change the platform. Sign in as the platform owner." };
  }
  if (!canHere(session.member.roles, permission, session.org.kind)) {
    await logRefused(session, "Only the platform owner does this.");
    return { error: "Only the platform owner does this." };
  }
  return { session };
}

/** Written on Londa's side and on the operator's, so the operator sees what the platform did. */
export async function logBoth(session: Session, operatorId: string, action: AuditAction, reason: string, subject: { type: string; id: string }, meta?: Record<string, unknown>): Promise<void> {
  for (const orgId of new Set([session.org.id, operatorId])) {
    await logAccess({ orgId, actor: session.member, action, subject, reason, meta });
  }
}

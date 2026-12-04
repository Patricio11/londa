// A sign-in belongs to a person, and a person may be staff at more than one operator. So an
// event about the person (signed in, refused, password reset) is written into the audit log of
// every operator they are active at, as that operator's member: each operator sees it.

import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { atGate, inOrg } from "@/db/context";
import { orgMembers, users } from "@/db/schema";
import { logAccess, type AuditAction } from "@/lib/audit/logAccess";

export async function auditForUser(userId: string, action: AuditAction, reason?: string, meta?: Record<string, unknown>): Promise<void> {
  // Nobody is signed in yet, so the memberships are read at the gate and each entry is written as that operator's.
  const memberships = await atGate(() =>
    db
      .select({ id: orgMembers.id, orgId: orgMembers.orgId, displayName: orgMembers.displayName })
      .from(orgMembers)
      .where(and(eq(orgMembers.userId, userId), isNull(orgMembers.removedAt))),
  );
  for (const m of memberships) {
    await inOrg(m.orgId, () =>
      logAccess({ orgId: m.orgId, actor: { id: m.id, displayName: m.displayName }, action, subject: { type: "member", id: m.displayName }, reason, meta }),
    );
  }
}

export async function auditForEmail(email: string, action: AuditAction, reason?: string, meta?: Record<string, unknown>): Promise<void> {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email.trim().toLowerCase())).limit(1);
  if (user) await auditForUser(user.id, action, reason, meta);
}

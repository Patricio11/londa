// Support access (Phase 12A). The platform owner reads no operator's records by role. When an
// operator needs something fixed or set up, the platform owner opens support access to that one
// operator: with a reason, for a fixed time. While it is open they work as the operator's "Londa
// support" member, so everything they do is in the operator's own audit log under that name, and
// the operator's admins see on Settings who came in, when and why.
//
// What stays the operator's own decision is refused during support (lib/support/refuse.ts).

import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { asPlatform } from "@/db/context";
import { orgMembers, supportSessions } from "@/db/schema";
import { logAccess } from "@/lib/audit/logAccess";
import { initialsOf } from "@/lib/auth/invitations";
import { systemClock } from "@/lib/clock";
import { isId } from "@/lib/ids";

export const SUPPORT_COOKIE = "londa_support";
/** How long support access lasts before it must be opened again, with a reason again. */
export const SUPPORT_MINUTES = 60;
export const SUPPORT_NAME = (who: string) => `Londa support (${who})`;

export interface Support {
  id: string;
  orgId: string;
  memberId: string;
  platformMemberId: string;
  reason: string;
  startedAt: Date;
  expiresAt: Date;
}

const toSupport = (r: typeof supportSessions.$inferSelect): Support => ({
  id: r.id, orgId: r.orgId, memberId: r.memberId, platformMemberId: r.platformMemberId, reason: r.reason, startedAt: r.startedAt, expiresAt: r.expiresAt,
});

/**
 * The support access a cookie names, if it is this person's, not ended and not run out. Read at
 * the gate. Support access runs on real time, whatever a demo's pinned clock says.
 */
export async function openSupport(id: string | undefined, userId: string): Promise<Support | null> {
  if (!id || !isId(id)) return null;
  const [row] = await db
    .select()
    .from(supportSessions)
    .where(and(eq(supportSessions.id, id), eq(supportSessions.userId, userId), isNull(supportSessions.endedAt), gt(supportSessions.expiresAt, systemClock.now())))
    .limit(1);
  return row ? toSupport(row) : null;
}

export interface Opener {
  userId: string;
  /** The platform owner's membership on Londa's own side. */
  member: { id: string; displayName: string };
  platformOrgId: string;
}

/**
 * Opens support access to one operator, as the platform owner. Any other they had open is ended
 * first: a person works in one operator at a time. Written to the operator's audit log and Londa's.
 */
export async function startSupport(who: Opener, operator: { id: string; name: string }, reason: string): Promise<Support> {
  return asPlatform(who.member.id, undefined, async () => {
    const now = systemClock.now();
    await db
      .update(supportSessions)
      .set({ endedAt: now, endedHow: "replaced" })
      .where(and(eq(supportSessions.userId, who.userId), isNull(supportSessions.endedAt)));
    // One "Londa support" member for each platform owner at each operator, made the first time.
    let [member] = await db
      .select({ id: orgMembers.id })
      .from(orgMembers)
      .where(and(eq(orgMembers.orgId, operator.id), eq(orgMembers.supportFor, who.member.id)))
      .limit(1);
    if (!member) {
      [member] = await db
        .insert(orgMembers)
        .values({ orgId: operator.id, displayName: SUPPORT_NAME(who.member.displayName), initials: initialsOf(who.member.displayName), roles: ["operator_admin"], supportFor: who.member.id, createdAt: now })
        .returning({ id: orgMembers.id });
    }
    const expiresAt = new Date(now.getTime() + SUPPORT_MINUTES * 60_000);
    const [row] = await db
      .insert(supportSessions)
      .values({ orgId: operator.id, userId: who.userId, platformMemberId: who.member.id, memberId: member!.id, byLabel: who.member.displayName, reason, startedAt: now, expiresAt })
      .returning();
    for (const orgId of [who.platformOrgId, operator.id]) {
      await logAccess({ orgId, actor: who.member, action: "support.started", subject: { type: "operator", id: operator.name }, reason, meta: { minutes: SUPPORT_MINUTES, until: expiresAt.toISOString() } });
    }
    return toSupport(row!);
  });
}

/** Ends support access now. Run from inside the operator, where the person is working. */
export async function endSupport(support: Support, who: { displayName: string }, operatorName: string, platformOrgId: string): Promise<void> {
  const now = systemClock.now();
  const ended = await db
    .update(supportSessions)
    .set({ endedAt: now, endedHow: "ended" })
    .where(and(eq(supportSessions.id, support.id), isNull(supportSessions.endedAt)))
    .returning({ id: supportSessions.id });
  if (ended.length === 0) return;
  const minutes = Math.max(1, Math.round((now.getTime() - support.startedAt.getTime()) / 60_000));
  const entry = { actor: { id: support.memberId, displayName: who.displayName }, action: "support.ended" as const, subject: { type: "operator", id: operatorName }, reason: `Ended after ${minutes} ${minutes === 1 ? "minute" : "minutes"}.` };
  await logAccess({ orgId: support.orgId, ...entry });
  // Londa's own log names the platform owner's own membership.
  await asPlatform(support.platformMemberId, platformOrgId, () => logAccess({ orgId: platformOrgId, ...entry, actor: { id: support.platformMemberId, displayName: who.displayName } }));
}

export interface SupportRecord {
  id: string;
  orgId: string;
  by: string;
  reason: string;
  startedAt: Date;
  /** When it ended or ran out. Null while it is open. */
  endedAt: Date | null;
  open: boolean;
}

function toRecord(r: typeof supportSessions.$inferSelect, now: Date): SupportRecord {
  const open = !r.endedAt && r.expiresAt > now;
  return { id: r.id, orgId: r.orgId, by: r.byLabel, reason: r.reason, startedAt: r.startedAt, endedAt: open ? null : (r.endedAt ?? r.expiresAt), open };
}

/** Every time someone from Londa worked inside this operator, newest first. */
export async function supportHistory(orgId: string, limit = 20): Promise<SupportRecord[]> {
  const rows = await db.select().from(supportSessions).where(eq(supportSessions.orgId, orgId)).orderBy(desc(supportSessions.startedAt)).limit(limit);
  const now = systemClock.now();
  return rows.map((r) => toRecord(r, now));
}

/** Support access open right now, anywhere. For the platform owner. */
export async function openSupportEverywhere(): Promise<SupportRecord[]> {
  const now = systemClock.now();
  const rows = await db.select().from(supportSessions).where(and(isNull(supportSessions.endedAt), gt(supportSessions.expiresAt, now))).orderBy(desc(supportSessions.startedAt));
  return rows.map((r) => toRecord(r, now));
}

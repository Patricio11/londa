// Invitations: the only way an account is made. An operator admin (or the platform owner, for an
// operator's first admin) names an email and the roles. The person opens the emailed link,
// chooses a name and a password, and is staff from then on. Opening the link proves the address.
// Only the SHA-256 of the token is kept, so the table cannot be used to accept one.

import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { atGate, inOrg } from "@/db/context";
import { invitations, orgMembers, orgs, users } from "@/db/schema";
import { logAccess } from "@/lib/audit/logAccess";
import { auth, PASSWORD_MIN } from "@/lib/auth/server";
import { getClock } from "@/lib/clock";
import { sendEmail, type Sent } from "@/lib/email/send";
import { isRole, ROLE_LABEL, type Role } from "@/lib/guard/roles";

export const INVITE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");

export function normaliseEmail(raw: string): string | null {
  const email = String(raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null;
}

/** "LP" from "Lerato Phiri"; "TH" from "Thandi". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0]!;
  const last = words.length > 1 ? words[words.length - 1]! : "";
  return (last ? first[0]! + last[0]! : first.slice(0, 2)).toUpperCase();
}

export function rolesInWords(roles: readonly Role[]): string {
  const labels = roles.map((r) => ROLE_LABEL[r].toLowerCase());
  return labels.length <= 1 ? (labels[0] ?? "") : `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

export interface InviteInput {
  orgId: string;
  email: string;
  roles: Role[];
  /** Who sent it, as written in the audit log. A null id is the platform owner's script. */
  by: { id: string | null; displayName: string; orgId: string };
  origin: string;
}

export type Invited = { ok: true; id: string; sent: Sent; link: string } | { ok: false; error: string };

export async function invite(input: InviteInput): Promise<Invited> {
  const email = normaliseEmail(input.email);
  if (!email) return { ok: false, error: "That is not an email address." };
  const roles = [...new Set(input.roles)].filter(isRole);
  if (roles.length === 0) return { ok: false, error: "Choose at least one role." };
  const [org] = await db.select({ name: orgs.name, kind: orgs.kind }).from(orgs).where(eq(orgs.id, input.orgId)).limit(1);
  if (!org) return { ok: false, error: "That operator does not exist." };
  if (org.kind === "platform" ? roles.some((r) => r !== "platform_admin") : roles.includes("platform_admin")) {
    return { ok: false, error: "The platform owner's role is held only on Londa's own side." };
  }
  const [already] = await db
    .select({ id: orgMembers.id })
    .from(orgMembers)
    .innerJoin(users, eq(users.id, orgMembers.userId))
    .where(and(eq(orgMembers.orgId, input.orgId), eq(users.email, email), isNull(orgMembers.removedAt)))
    .limit(1);
  if (already) return { ok: false, error: `${email} is already staff here. Change their roles instead.` };

  const now = getClock().now();
  const token = randomBytes(32).toString("base64url");
  const id = await db.transaction(async (tx) => {
    // A new invitation replaces any earlier one still open for the same address.
    await tx
      .update(invitations)
      .set({ revokedAt: now })
      .where(and(eq(invitations.orgId, input.orgId), eq(invitations.email, email), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)));
    const [row] = await tx
      .insert(invitations)
      .values({
        orgId: input.orgId,
        email,
        roles,
        tokenHash: hashOf(token),
        invitedByMemberId: input.by.id,
        invitedByLabel: input.by.displayName,
        createdAt: now,
        expiresAt: new Date(now.getTime() + INVITE_DAYS * DAY_MS),
      })
      .returning({ id: invitations.id });
    return row!.id;
  });

  const link = `${input.origin}/invite/${token}`;
  const sent = await sendEmail({
    to: email,
    purpose: "invite",
    subject: org.kind === "platform" ? "You are invited to run Londa" : `You are invited to ${org.name} on Londa`,
    body: [
      org.kind === "platform" ? `${input.by.displayName} has invited you to Londa's own side, as ${rolesInWords(roles)}.` : `${input.by.displayName} has invited you to ${org.name} on Londa, as ${rolesInWords(roles)}.`,
      "",
      `To accept, open this link and choose a password: ${link}`,
      "",
      `The link works once, for ${INVITE_DAYS} days. If you were not expecting this, you can ignore this email.`,
    ].join("\n"),
  });
  // The platform owner inviting an operator's first admin: written on Londa's side and the operator's (Rule 10).
  for (const orgId of new Set([input.by.orgId, input.orgId])) {
    await logAccess({
      orgId,
      actor: { id: input.by.id, displayName: input.by.displayName },
      action: "member.invited",
      subject: { type: "invitation", id: email },
      reason: `Invited as ${rolesInWords(roles)}.`,
      meta: { roles, email, operator: org.name, emailed: sent.status },
    });
  }
  return { ok: true, id, sent, link };
}

export type InvitationState =
  | { state: "open"; id: string; orgId: string; orgName: string; platform: boolean; email: string; roles: Role[]; invitedBy: string; hasAccount: boolean }
  | { state: "used" | "expired" | "withdrawn" | "missing" };

export async function readInvitation(token: string): Promise<InvitationState> {
  if (!token || token.length > 100) return { state: "missing" };
  // Whoever holds the link is not signed in to that operator yet: the invitation is read at the gate.
  const [row] = await atGate(() =>
    db
      .select({ inv: invitations, orgName: orgs.name, orgKind: orgs.kind })
      .from(invitations)
      .innerJoin(orgs, eq(orgs.id, invitations.orgId))
      .where(eq(invitations.tokenHash, hashOf(token)))
      .limit(1),
  );
  if (!row) return { state: "missing" };
  const inv = row.inv;
  if (inv.acceptedAt) return { state: "used" };
  if (inv.revokedAt) return { state: "withdrawn" };
  if (inv.expiresAt.getTime() <= getClock().now().getTime()) return { state: "expired" };
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, inv.email)).limit(1);
  return { state: "open", id: inv.id, orgId: inv.orgId, orgName: row.orgName, platform: row.orgKind === "platform", email: inv.email, roles: inv.roles.filter(isRole), invitedBy: inv.invitedByLabel, hasAccount: Boolean(user) };
}

export type Accepted = { ok: true; orgId: string; email: string } | { ok: false; error: string };

/**
 * Accepts an open invitation. A new person gives a name and a password and an account is made
 * for them, confirmed. Someone who already has an account must be signed in as it.
 */
export async function acceptInvitation(token: string, who: { name: string; password: string } | { userId: string }): Promise<Accepted> {
  const found = await readInvitation(token);
  if (found.state !== "open") return { ok: false, error: "This invitation can no longer be used. Ask for a new one." };

  let userId: string;
  let name: string;
  if ("userId" in who) {
    const [user] = await db.select({ id: users.id, email: users.email, name: users.name }).from(users).where(eq(users.id, who.userId)).limit(1);
    if (!user || user.email !== found.email) return { ok: false, error: `This invitation is for ${found.email}. Sign in as that address to accept it.` };
    userId = user.id;
    name = user.name;
  } else {
    if (found.hasAccount) return { ok: false, error: `${found.email} already has an account. Sign in to accept.` };
    name = String(who.name ?? "").trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 80) return { ok: false, error: "Write your name as your colleagues know it." };
    if (String(who.password ?? "").length < PASSWORD_MIN) return { ok: false, error: `The password needs at least ${PASSWORD_MIN} characters.` };
    if (String(who.password).length > 128) return { ok: false, error: "The password can be at most 128 characters." };
    const ctx = await auth.$context;
    const user = await ctx.internalAdapter.createUser({ email: found.email, name, emailVerified: true }, { method: "invitation" });
    await ctx.internalAdapter.linkAccount({ userId: user.id, providerId: "credential", accountId: user.id, password: await ctx.password.hash(who.password) });
    userId = user.id;
  }

  const now = getClock().now();
  // From here the work is the inviting operator's: the claim, the membership and the audit entry.
  return inOrg(found.orgId, () => joinOperator(found, userId, name, now));
}

async function joinOperator(found: Extract<InvitationState, { state: "open" }>, userId: string, name: string, now: Date): Promise<Accepted> {
  const memberId = await db.transaction(async (tx) => {
    // Claimed in the same statement that checks it is still open, so a link works once.
    const claimed = await tx
      .update(invitations)
      .set({ acceptedAt: now })
      .where(and(eq(invitations.id, found.id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
      .returning({ id: invitations.id });
    if (claimed.length === 0) return null;
    // Someone removed earlier and invited again comes back on their old record.
    const [before] = await tx.select({ id: orgMembers.id }).from(orgMembers).where(and(eq(orgMembers.orgId, found.orgId), eq(orgMembers.userId, userId))).limit(1);
    let id: string;
    if (before) {
      await tx.update(orgMembers).set({ roles: found.roles, removedAt: null, displayName: name, initials: initialsOf(name) }).where(eq(orgMembers.id, before.id));
      id = before.id;
    } else {
      const [row] = await tx
        .insert(orgMembers)
        .values({ orgId: found.orgId, userId, displayName: name, initials: initialsOf(name), roles: found.roles, createdAt: now })
        .returning({ id: orgMembers.id });
      id = row!.id;
    }
    await tx.update(invitations).set({ acceptedMemberId: id }).where(eq(invitations.id, found.id));
    return id;
  });
  if (!memberId) return { ok: false, error: "This invitation can no longer be used. Ask for a new one." };

  await logAccess({
    orgId: found.orgId,
    actor: { id: memberId, displayName: name },
    action: "invite.accepted",
    subject: { type: "member", id: name },
    reason: `Joined as ${rolesInWords(found.roles)}, invited by ${found.invitedBy}.`,
    meta: { email: found.email, roles: found.roles },
  });
  return { ok: true, orgId: found.orgId, email: found.email };
}

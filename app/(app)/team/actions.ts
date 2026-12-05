"use server";

// Team (ROADMAP.md Phase 10): an operator admin invites staff, changes their roles and removes
// them. The server checks every step. An operator always keeps at least one operator admin.

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { invitations, orgMembers } from "@/db/schema";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { invite, rolesInWords } from "@/lib/auth/invitations";
import { getClock } from "@/lib/clock";
import { can, isRole, OPERATOR_ROLES, type Role } from "@/lib/guard/roles";
import { siteOrigin } from "@/lib/origin";
import { getSession, type Session } from "@/lib/session";
import { refusedInSupport } from "@/lib/support/refuse";
import { isId } from "@/lib/ids";

export interface TeamState {
  ok?: boolean;
  error?: string;
  done?: string;
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const rolesFrom = (form: FormData): Role[] => [...new Set(form.getAll("roles").map(String))].filter(isRole).filter((r) => OPERATOR_ROLES.includes(r));

async function admin(): Promise<{ session: Session } | { error: string }> {
  const session = await getSession();
  if (!session) return { error: "That could not be done. Sign in again." };
  if (!can(session.member.roles, "team_and_settings.manage")) {
    await logRefused(session, "Only an operator admin manages the team.");
    return { error: "Only an operator admin manages the team." };
  }
  const support = await refusedInSupport(session, "change who is on the team");
  if (support) return { error: support };
  if (session.demo) {
    await logRefused(session, "The demo cannot invite or change anyone. Sign in to manage a team.");
    return { error: "The demo cannot invite or change anyone. Sign in to manage a team." };
  }
  return { session };
}

async function memberHere(session: Session, id: string) {
  if (!isId(id)) return null;
  const [m] = await db
    .select()
    .from(orgMembers)
    .where(and(eq(orgMembers.id, id), eq(orgMembers.orgId, session.org.id), isNull(orgMembers.removedAt), isNull(orgMembers.supportFor)))
    .limit(1);
  return m ?? null;
}

async function otherAdmins(session: Session, exceptId: string): Promise<number> {
  const rows = await db
    .select({ id: orgMembers.id, roles: orgMembers.roles })
    .from(orgMembers)
    .where(and(eq(orgMembers.orgId, session.org.id), isNull(orgMembers.removedAt), isNull(orgMembers.supportFor)));
  return rows.filter((r) => r.id !== exceptId && r.roles.includes("operator_admin")).length;
}

export async function inviteMemberAction(_: TeamState, form: FormData): Promise<TeamState> {
  const who = await admin();
  if ("error" in who) return who;
  const roles = rolesFrom(form);
  const invited = await invite({ orgId: who.session.org.id, email: text(form, "email"), roles, by: { id: who.session.member.id, displayName: who.session.member.displayName, orgId: who.session.org.id }, origin: await siteOrigin() });
  if (!invited.ok) return { error: invited.error };
  revalidatePath("/team");
  return { ok: true, done: invited.sent.status === "sent" ? "Invitation emailed." : "Invitation made. Email is not switched on yet, so the platform owner passes the link on." };
}

export async function changeRolesAction(_: TeamState, form: FormData): Promise<TeamState> {
  const who = await admin();
  if ("error" in who) return who;
  const m = await memberHere(who.session, text(form, "memberId"));
  if (!m) return { error: "That member of staff is not here." };
  const roles = rolesFrom(form);
  if (roles.length === 0) return { error: "Choose at least one role. To take every role away, remove them instead." };
  if (m.roles.includes("operator_admin") && !roles.includes("operator_admin") && (await otherAdmins(who.session, m.id)) === 0) {
    return { error: "An operator always keeps at least one operator admin. Make someone else one first." };
  }
  const before = m.roles.filter(isRole);
  await db.update(orgMembers).set({ roles }).where(eq(orgMembers.id, m.id));
  await logAccess({
    orgId: who.session.org.id,
    actor: who.session.member,
    action: "member.roles_changed",
    subject: { type: "member", id: m.displayName },
    reason: `From ${rolesInWords(before)} to ${rolesInWords(roles)}.`,
    meta: { from: before, to: roles },
  });
  revalidatePath("/team");
  return { ok: true };
}

export async function removeMemberAction(_: TeamState, form: FormData): Promise<TeamState> {
  const who = await admin();
  if ("error" in who) return who;
  const m = await memberHere(who.session, text(form, "memberId"));
  if (!m) return { error: "That member of staff is not here." };
  if (m.id === who.session.member.id) return { error: "You cannot remove yourself. Ask another operator admin." };
  if (m.roles.includes("operator_admin") && (await otherAdmins(who.session, m.id)) === 0) {
    return { error: "An operator always keeps at least one operator admin." };
  }
  const note = text(form, "note");
  await db.update(orgMembers).set({ removedAt: getClock().now() }).where(eq(orgMembers.id, m.id));
  await logAccess({
    orgId: who.session.org.id,
    actor: who.session.member,
    action: "member.removed",
    subject: { type: "member", id: m.displayName },
    reason: note || "Removed from the team. Everything they did stays on record under their name.",
  });
  revalidatePath("/team");
  return { ok: true };
}

export async function withdrawInviteAction(_: TeamState, form: FormData): Promise<TeamState> {
  const who = await admin();
  if ("error" in who) return who;
  if (!isId(text(form, "id"))) return { error: "That invitation is not open." };
  const [inv] = await db
    .update(invitations)
    .set({ revokedAt: getClock().now() })
    .where(and(eq(invitations.id, text(form, "id")), eq(invitations.orgId, who.session.org.id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
    .returning({ email: invitations.email });
  if (!inv) return { error: "That invitation is not open." };
  await logAccess({ orgId: who.session.org.id, actor: who.session.member, action: "invite.revoked", subject: { type: "invitation", id: inv.email } });
  revalidatePath("/team");
  return { ok: true };
}

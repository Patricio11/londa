"use server";

// The platform console: operators, their licence check, suspension, and help with sign-in.
// Only the platform owner, signed in for real on Londa's own side. Each action is written to
// Londa's audit log and to the operator's own, so the operator sees what the platform did (Rule 10).

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { authSessions, orgMembers, orgs, twoFactors, users } from "@/db/schema";
import { logAccess, logRefused, type AuditAction } from "@/lib/audit/logAccess";
import { invite } from "@/lib/auth/invitations";
import { getClock } from "@/lib/clock";
import { canHere, type Permission } from "@/lib/guard/roles";
import { siteOrigin } from "@/lib/origin";
import { getOperator, PROVINCES } from "@/lib/platform/operators";
import { getSession, type Session } from "@/lib/session";
import { isId } from "@/lib/ids";

export interface PlatformState {
  ok?: boolean;
  error?: string;
  done?: string;
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

/** The platform owner, signed in for real on Londa's own side. Anyone else is refused, on the record. */
async function owner(permission: Permission): Promise<{ session: Session } | { error: string }> {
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

/** Written on Londa's side and on the operator's. */
async function both(session: Session, operatorId: string, action: AuditAction, reason: string, meta?: Record<string, unknown>, subject?: { type: string; id: string }) {
  for (const orgId of new Set([session.org.id, operatorId])) {
    await logAccess({ orgId, actor: session.member, action, subject: subject ?? { type: "operator", id: operatorId }, reason, meta });
  }
}

export async function createOperatorAction(_: PlatformState, form: FormData): Promise<PlatformState> {
  const who = await owner("platform.operators");
  if ("error" in who) return who;
  const name = text(form, "name");
  const province = text(form, "province");
  const board = text(form, "board");
  const licence = text(form, "licence");
  const adminEmail = text(form, "adminEmail");
  if (name.length < 2 || name.length > 120) return { error: "Write the operator's name as it is on its licence." };
  if (!(PROVINCES as readonly string[]).includes(province)) return { error: "Choose the province that licenses it." };
  if (board.length < 3) return { error: "Write the licensing board, as it is on the licence." };
  // Rule 14: no licence, no account.
  if (licence.length < 3) return { error: "Write the licence number. No licence, no account." };
  const now = getClock().now();
  const [org] = await db
    .insert(orgs)
    .values({ name, province, licensingBoard: board, licenceNumber: licence, status: "pending", createdAt: now })
    .returning({ id: orgs.id });
  const id = org!.id;
  await both(who.session, id, "org.created", `Added ${name}, licence ${licence} from the ${board}. Waiting for the licence check.`, { name, province, board, licence }, { type: "operator", id: name });
  if (adminEmail) {
    const invited = await invite({ orgId: id, email: adminEmail, roles: ["operator_admin"], by: { id: who.session.member.id, displayName: who.session.member.displayName, orgId: who.session.org.id }, origin: await siteOrigin() });
    if (!invited.ok) {
      revalidatePath("/platform/operators");
      redirect(`/platform/operators/${id}?invite=${encodeURIComponent(invited.error)}`);
    }
  }
  revalidatePath("/platform/operators");
  redirect(`/platform/operators/${id}`);
}

export async function recordLicenceCheckAction(_: PlatformState, form: FormData): Promise<PlatformState> {
  const who = await owner("platform.operators");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say how the licence was checked: where, and what it showed." };
  await db
    .update(orgs)
    .set({ licenceCheckedAt: getClock().now(), licenceCheckedBy: who.session.member.displayName, licenceCheckNote: note, status: op.status === "pending" ? "active" : op.status })
    .where(eq(orgs.id, op.id));
  await both(who.session, op.id, "org.licence_checked", note, { licence: op.licenceNumber, board: op.licensingBoard }, { type: "operator", id: op.name });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true };
}

export async function suspendAction(_: PlatformState, form: FormData): Promise<PlatformState> {
  const who = await owner("platform.operators");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say why it is suspended. The operator reads this." };
  if (op.status === "suspended") return { error: "It is suspended already." };
  await db.update(orgs).set({ status: "suspended", suspendedAt: getClock().now(), suspendedReason: note }).where(eq(orgs.id, op.id));
  await both(who.session, op.id, "org.suspended", note, undefined, { type: "operator", id: op.name });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true };
}

export async function reinstateAction(_: PlatformState, form: FormData): Promise<PlatformState> {
  const who = await owner("platform.operators");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say why it is reinstated." };
  if (op.status !== "suspended") return { error: "It is not suspended." };
  await db.update(orgs).set({ status: op.licenceCheckedAt ? "active" : "pending", suspendedAt: null, suspendedReason: null }).where(eq(orgs.id, op.id));
  await both(who.session, op.id, "org.reinstated", note, undefined, { type: "operator", id: op.name });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true };
}

export async function inviteAdminAction(_: PlatformState, form: FormData): Promise<PlatformState> {
  const who = await owner("platform.operators");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  const invited = await invite({ orgId: op.id, email: text(form, "email"), roles: ["operator_admin"], by: { id: who.session.member.id, displayName: who.session.member.displayName, orgId: who.session.org.id }, origin: await siteOrigin() });
  if (!invited.ok) return { error: invited.error };
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true, done: invited.sent.status === "sent" ? "Invitation emailed." : "Invitation made. The email service is off, so it was kept, not sent: see Integrations." };
}

/**
 * For someone who lost their phone and their backup codes: the authenticator app is removed and
 * every session is signed out. They set the app up again when they next sign in.
 */
export async function resetSignInAction(_: PlatformState, form: FormData): Promise<PlatformState> {
  const who = await owner("platform.operators");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say how you know it is them asking. The operator reads this." };
  if (!isId(text(form, "memberId"))) return { error: "That member of staff has no sign-in here." };
  const [member] = await db
    .select({ id: orgMembers.id, name: orgMembers.displayName, userId: orgMembers.userId })
    .from(orgMembers)
    .where(and(eq(orgMembers.id, text(form, "memberId")), eq(orgMembers.orgId, op.id), isNull(orgMembers.removedAt)))
    .limit(1);
  if (!member?.userId) return { error: "That member of staff has no sign-in here." };
  await db.transaction(async (tx) => {
    await tx.delete(twoFactors).where(eq(twoFactors.userId, member.userId!));
    await tx.update(users).set({ twoFactorEnabled: false, updatedAt: getClock().now() }).where(eq(users.id, member.userId!));
    await tx.delete(authSessions).where(eq(authSessions.userId, member.userId!));
  });
  await both(who.session, op.id, "auth.sign_in_reset", `Reset the sign-in of ${member.name}: the authenticator app was removed and every session signed out. ${note}`, undefined, { type: "member", id: member.name });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true, done: `${member.name} sets up the app again at their next sign-in.` };
}

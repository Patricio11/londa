"use server";

// The platform console: operators, their licence check, suspension, and help with sign-in.
// Only the platform owner, signed in for real on Londa's own side. Each action is written to
// Londa's audit log and to the operator's own, so the operator sees what the platform did (Rule 10).

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { db, sql as rawSql } from "@/db/client";
import { authSessions, orgMembers, orgs, twoFactors, users } from "@/db/schema";
import { logAccess, logRefused, type AuditAction } from "@/lib/audit/logAccess";
import { invite } from "@/lib/auth/invitations";
import { getClock } from "@/lib/clock";
import { canHere, type Permission } from "@/lib/guard/roles";
import { siteOrigin } from "@/lib/origin";
import { removeExportFile } from "@/lib/exit/exit";
import { createExit, exitOf, getExit } from "@/lib/exit/store";
import { requestExit } from "@/lib/jobs/request";
import { getOperator, getOrg, PROVINCES } from "@/lib/platform/operators";
import { LONGEST_MONTHS, SHORTEST_MONTHS } from "@/lib/retention/retention";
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
  if (op.status === "closed") return { error: "That operator has left." };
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
  if (op.status === "closed") return { error: "That operator has left. Nobody can be invited to it." };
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

/**
 * How long the operator's raw rows are kept, as agreed in its data processing agreement. Londa
 * has no period of its own: until one is recorded here nothing is pruned.
 */
export async function setRetentionAction(_: PlatformState, form: FormData): Promise<PlatformState> {
  const who = await owner("platform.operators");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  if (op.status === "closed") return { error: "That operator has left. There is nothing to keep." };
  const months = Number(text(form, "months"));
  const note = text(form, "note");
  if (!Number.isInteger(months) || months < SHORTEST_MONTHS || months > LONGEST_MONTHS) {
    return { error: `Write the period in whole months, from ${SHORTEST_MONTHS} to ${LONGEST_MONTHS}. Londa needs the last ${SHORTEST_MONTHS} months to score a week.` };
  }
  if (note.length < 10) return { error: "Say where the period was agreed: the agreement and its clause." };
  await db
    .update(orgs)
    .set({ retentionMonths: months, retentionNote: note, retentionSetAt: getClock().now(), retentionSetBy: who.session.member.displayName })
    .where(eq(orgs.id, op.id));
  await both(who.session, op.id, "retention.set", `Raw rows are kept for ${months} months. ${note}`, { months, before: op.retentionMonths }, { type: "operator", id: op.name });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true };
}

/**
 * An operator leaving: its records are exported, its data deleted, and a certificate written. It
 * cannot be undone, so it asks for the operator's name typed out, and the operator must already
 * be suspended, so nobody there is working while it runs.
 */
export async function startExitAction(_: PlatformState, form: FormData): Promise<PlatformState> {
  const who = await owner("platform.operators");
  if ("error" in who) return who;
  const session = who.session;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  const refuse = async (why: string): Promise<PlatformState> => {
    await logRefused(session, why, { type: "operator", id: op.name });
    return { error: why };
  };
  if (op.isSample) return refuse("The sample operator is rebuilt from its generator, not closed.");
  if (op.status === "closed") return refuse("That operator has already left and its data is deleted.");
  if (op.status !== "suspended") return refuse("Suspend the operator first, so nobody there is working while its data is deleted.");
  const open = await exitOf(op.id);
  if (open && open.status !== "failed") return refuse("Its exit is already under way.");
  const reason = text(form, "note");
  if (reason.length < 10) return { error: "Say why it is leaving and who asked. This is printed on the certificate." };
  if (text(form, "name") !== op.name) return { error: `Type the operator's name exactly as it is written: ${op.name}` };
  const by = { id: session.member.id, displayName: session.member.displayName };
  const exitId = await createExit(op.id, by, reason);
  await both(session, op.id, "org.exit_started", `Started the exit of ${op.name}: its records are exported, then its data is deleted. ${reason}`, { exit: exitId }, { type: "operator", id: op.name });
  await requestExit({ orgId: session.org.id, member: by }, exitId);
  revalidatePath(`/platform/operators/${op.id}`);
  redirect(`/platform/operators/${op.id}/exit`);
}

/** Once the export has been handed to the operator, the copy on Londa's disk is removed. */
export async function removeExportAction(_: PlatformState, form: FormData): Promise<PlatformState> {
  const who = await owner("platform.operators");
  if ("error" in who) return who;
  const exit = await getExit(text(form, "exit"));
  if (!exit || exit.status !== "done") return { error: "That exit is not finished." };
  if (exit.exportRemovedAt) return { error: "The export was removed already." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say who the export was handed to, and how." };
  const op = await getOrg(exit.orgId);
  await removeExportFile(exit.id);
  await rawSql`update exits set export_removed_at = ${getClock().now().toISOString()}::timestamptz, export_removed_by = ${who.session.member.displayName} where id = ${exit.id}`;
  await both(who.session, exit.orgId, "org.export_removed", `Removed the export file from Londa's disk. ${note}`, { exit: exit.id, sha256: exit.exportHash }, { type: "operator", id: op?.name ?? exit.orgId });
  revalidatePath(`/platform/operators/${exit.orgId}/exit`);
  return { ok: true };
}

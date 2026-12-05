"use server";

// The rest of the platform console (Phase 12A): support access, corrections to an operator's
// details, Londa's own team, and help with sign-ins across operators. Only the platform owner,
// signed in for real on Londa's own side. Every action is written down, with who did it.

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, gte, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { authSessions, invitations, orgMembers, orgs, signInAttempts, twoFactors, users } from "@/db/schema";
import { logAccess } from "@/lib/audit/logAccess";
import { invite, normaliseEmail } from "@/lib/auth/invitations";
import { getClock, systemClock } from "@/lib/clock";
import { isId } from "@/lib/ids";
import { siteOrigin } from "@/lib/origin";
import { getOperator, PROVINCES } from "@/lib/platform/operators";
import { logBoth, platformOwner } from "@/lib/platform/owner";
import { getSession } from "@/lib/session";
import { endSupport, startSupport, SUPPORT_COOKIE, SUPPORT_MINUTES } from "@/lib/support/support";

export interface ConsoleState {
  ok?: boolean;
  error?: string;
  done?: string;
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

/** Opens support access to one operator and takes the platform owner inside it. */
export async function startSupportAction(_: ConsoleState, form: FormData): Promise<ConsoleState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const { session } = who;
  if (!session.user) return { error: "Sign in again." };
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  if (op.status === "closed") return { error: "That operator has left. There is nothing to work in." };
  const reason = text(form, "note");
  if (reason.length < 10) return { error: "Say why you are going in and who asked. The operator reads this." };
  const support = await startSupport({ userId: session.user.id, member: session.member, platformOrgId: session.org.id }, op, reason);
  (await cookies()).set(SUPPORT_COOKIE, support.id, { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: SUPPORT_MINUTES * 60 });
  revalidatePath("/", "layout");
  redirect("/desk");
}

/** Ends support access and returns the platform owner to Londa's own side. */
export async function endSupportAction(): Promise<void> {
  const session = await getSession();
  const jar = await cookies();
  if (session?.support) {
    await endSupport(session.support, { displayName: session.support.by }, session.org.name, session.support.platformOrgId);
    jar.delete(SUPPORT_COOKIE);
    revalidatePath("/", "layout");
    redirect(`/platform/operators/${session.support.orgId}`);
  }
  // It ran out, or was ended in another tab: nothing to end, only the way back.
  jar.delete(SUPPORT_COOKIE);
  revalidatePath("/", "layout");
  redirect("/platform");
}

/** A correction to how an operator is written in the registry. The licence check is not changed by it. */
export async function editOperatorAction(_: ConsoleState, form: FormData): Promise<ConsoleState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  if (op.status === "closed") return { error: "That operator has left. Its record stays as it was." };
  const next = { name: text(form, "name"), province: text(form, "province"), licensingBoard: text(form, "board"), licenceNumber: text(form, "licence") };
  const note = text(form, "note");
  if (next.name.length < 2 || next.name.length > 120) return { error: "Write the operator's name as it is on its licence." };
  if (!(PROVINCES as readonly string[]).includes(next.province)) return { error: "Choose the province that licenses it." };
  if (next.licensingBoard.length < 3) return { error: "Write the licensing board, as it is on the licence." };
  if (next.licenceNumber.length < 3) return { error: "Write the licence number." };
  if (note.length < 10) return { error: "Say what was wrong and how you know. The operator reads this." };
  const before = { name: op.name, province: op.province, licensingBoard: op.licensingBoard, licenceNumber: op.licenceNumber };
  const changed = (Object.keys(next) as Array<keyof typeof next>).filter((k) => next[k] !== before[k]);
  if (changed.length === 0) return { error: "Nothing was changed." };
  // A different licence is a different thing to check: the old check no longer stands for it.
  const licenceChanged = changed.includes("licenceNumber") || changed.includes("licensingBoard");
  await db.update(orgs).set(next).where(eq(orgs.id, op.id));
  const words = changed.map((k) => `${{ name: "name", province: "province", licensingBoard: "licensing board", licenceNumber: "licence number" }[k]} from "${before[k] ?? ""}" to "${next[k]}"`).join("; ");
  await logBoth(who.session, op.id, "org.details_changed", `Changed the ${words}. ${note}${licenceChanged ? " The licence should be checked again." : ""}`, { type: "operator", id: next.name }, { before, after: next });
  revalidatePath(`/platform/operators/${op.id}`);
  revalidatePath("/platform/operators");
  return { ok: true, done: licenceChanged ? "Saved. Record a new licence check for the licence as it is now written." : undefined };
}

/** Another platform owner: someone else at Londa who may run the platform. */
export async function invitePlatformOwnerAction(_: ConsoleState, form: FormData): Promise<ConsoleState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const { session } = who;
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say who this is and why they should run the platform." };
  const invited = await invite({ orgId: session.org.id, email: text(form, "email"), roles: ["platform_admin"], by: { id: session.member.id, displayName: session.member.displayName, orgId: session.org.id }, origin: await siteOrigin() });
  if (!invited.ok) return { error: invited.error };
  revalidatePath("/platform/team");
  return { ok: true, done: invited.sent.status === "sent" ? "Invitation emailed." : "Invitation made. The email service is off, so it was kept, not sent: see Integrations." };
}

export async function withdrawPlatformInviteAction(_: ConsoleState, form: FormData): Promise<ConsoleState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const { session } = who;
  if (!isId(text(form, "id"))) return { error: "That invitation is not open." };
  const [inv] = await db
    .update(invitations)
    .set({ revokedAt: getClock().now() })
    .where(and(eq(invitations.id, text(form, "id")), eq(invitations.orgId, session.org.id), isNull(invitations.acceptedAt), isNull(invitations.revokedAt)))
    .returning({ email: invitations.email });
  if (!inv) return { error: "That invitation is not open." };
  await logAccess({ orgId: session.org.id, actor: session.member, action: "invite.revoked", subject: { type: "invitation", id: inv.email }, reason: "Withdrawn before it was accepted." });
  revalidatePath("/platform/team");
  return { ok: true };
}

/** Takes the platform away from another platform owner, and signs them out. Nobody removes themself. */
export async function removePlatformOwnerAction(_: ConsoleState, form: FormData): Promise<ConsoleState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const { session } = who;
  const id = text(form, "memberId");
  const note = text(form, "note");
  if (!isId(id)) return { error: "That person is not on Londa's side." };
  if (id === session.member.id) return { error: "You cannot remove yourself. Another platform owner does it." };
  if (note.length < 10) return { error: "Say why they no longer run the platform." };
  const [m] = await db
    .select({ id: orgMembers.id, name: orgMembers.displayName, userId: orgMembers.userId })
    .from(orgMembers)
    .where(and(eq(orgMembers.id, id), eq(orgMembers.orgId, session.org.id), isNull(orgMembers.removedAt)))
    .limit(1);
  if (!m) return { error: "That person is not on Londa's side." };
  await db.update(orgMembers).set({ removedAt: getClock().now() }).where(eq(orgMembers.id, m.id));
  if (m.userId) await db.delete(authSessions).where(eq(authSessions.userId, m.userId));
  await logAccess({ orgId: session.org.id, actor: session.member, action: "member.removed", subject: { type: "member", id: m.name }, reason: `No longer a platform owner, and signed out everywhere. ${note}` });
  revalidatePath("/platform/team");
  return { ok: true };
}

/** Every operator a person is staff at, to write what was done to their sign-in where they will read it. */
async function writeForPerson(session: Awaited<ReturnType<typeof getSession>> & object, userId: string, action: "auth.hold_lifted" | "auth.signed_out_everywhere" | "auth.sign_in_reset", name: string, reason: string) {
  const at = await db.select({ orgId: orgMembers.orgId }).from(orgMembers).where(and(eq(orgMembers.userId, userId), isNull(orgMembers.removedAt)));
  for (const orgId of new Set([session.org.id, ...at.map((r) => r.orgId)])) {
    await logAccess({ orgId, actor: session.member, action, subject: { type: "member", id: name }, reason });
  }
}

async function person(id: string) {
  const [u] = await db.select({ id: users.id, email: users.email, name: users.name }).from(users).where(eq(users.id, id)).limit(1);
  return u ?? null;
}

/**
 * Five wrong passwords hold an address for fifteen minutes, whoever typed them. When that keeps
 * the real person out, the platform owner lifts it. The tries stay on record and stop counting.
 */
export async function liftHoldAction(_: ConsoleState, form: FormData): Promise<ConsoleState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const u = await person(text(form, "userId"));
  if (!u) return { error: "Nobody signs in with that." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say how you know it is them asking." };
  const email = normaliseEmail(u.email);
  if (!email) return { error: "Nobody signs in with that." };
  const now = systemClock.now();
  const lifted = await db
    .update(signInAttempts)
    .set({ clearedAt: now })
    .where(and(eq(signInAttempts.kind, "password"), eq(signInAttempts.email, email), eq(signInAttempts.ok, false), isNull(signInAttempts.clearedAt), gte(signInAttempts.at, new Date(now.getTime() - 2 * 60 * 60_000))))
    .returning({ id: signInAttempts.id });
  if (lifted.length === 0) return { error: "Nothing is holding that sign-in." };
  await writeForPerson(who.session, u.id, "auth.hold_lifted", u.name, `Lifted the hold on ${u.name}'s sign-in: ${lifted.length} wrong ${lifted.length === 1 ? "try is" : "tries are"} no longer counted. ${note}`);
  revalidatePath("/platform/people");
  return { ok: true, done: `${u.name} can try again now.` };
}

/** Ends every session a person has, on every device. Their password and their app stay. */
export async function signOutEverywhereAction(_: ConsoleState, form: FormData): Promise<ConsoleState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const u = await person(text(form, "userId"));
  if (!u) return { error: "Nobody signs in with that." };
  if (u.id === who.session.user?.id) return { error: "To sign yourself out, use Sign out in the account menu." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say why." };
  const ended = await db.delete(authSessions).where(eq(authSessions.userId, u.id)).returning({ id: authSessions.id });
  await writeForPerson(who.session, u.id, "auth.signed_out_everywhere", u.name, `Signed ${u.name} out of ${ended.length} ${ended.length === 1 ? "session" : "sessions"}. ${note}`);
  revalidatePath("/platform/people");
  return { ok: true, done: `${u.name} is signed out everywhere.` };
}

/** For a platform owner who lost their phone: the same reset an operator's staff get, done by another platform owner. */
export async function resetPlatformSignInAction(_: ConsoleState, form: FormData): Promise<ConsoleState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const u = await person(text(form, "userId"));
  if (!u) return { error: "Nobody signs in with that." };
  if (u.id === who.session.user?.id) return { error: "Another platform owner resets your sign-in, not you." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say how you know it is them asking." };
  await db.transaction(async (tx) => {
    await tx.delete(twoFactors).where(eq(twoFactors.userId, u.id));
    await tx.update(users).set({ twoFactorEnabled: false, updatedAt: getClock().now() }).where(eq(users.id, u.id));
    await tx.delete(authSessions).where(eq(authSessions.userId, u.id));
  });
  await writeForPerson(who.session, u.id, "auth.sign_in_reset", u.name, `Reset the sign-in of ${u.name}: the authenticator app was removed and every session signed out. ${note}`);
  revalidatePath("/platform/people");
  revalidatePath("/platform/team");
  return { ok: true, done: `${u.name} sets up the app again at their next sign-in.` };
}

"use server";

// Signing in and out, the authenticator app, forgotten passwords and invitations. Each goes
// through Better Auth's own endpoints (lib/auth/server.ts), which set and clear the cookies.

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isAPIError } from "better-auth/api";
import { auditForEmail, auditForUser } from "@/lib/auth/audit";
import { acceptInvitation } from "@/lib/auth/invitations";
import { checkHold, firstRefusal, recordTry, requestIp, waitWords } from "@/lib/auth/limits";
import { auth, PASSWORD_MIN } from "@/lib/auth/server";
import { siteOrigin } from "@/lib/origin";
import { getGate, getSignedInUser, ORG_COOKIE } from "@/lib/session";

export interface FormState {
  error?: string;
  done?: string;
}

/** Who the second step is for, between the password and the code. Ten minutes, like Better Auth's own. */
const PENDING_COOKIE = "londa_pending_sign_in";

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

/** An error from Better Auth, in Londa's words. */
function said(e: unknown, fallback: string): string {
  if (!isAPIError(e)) return fallback;
  const code = (e.body as { code?: string } | undefined)?.code ?? "";
  if (isCodeHeld(e)) return "Too many wrong codes. The code is held for 15 minutes.";
  if (e.statusCode === 429 || code.includes("TOO_MANY")) return "Too many tries. Wait a minute, then try again.";
  if (code === "INVALID_EMAIL_OR_PASSWORD") return "The email or the password is wrong.";
  if (code === "EMAIL_NOT_VERIFIED") return "This address has not been confirmed yet. Open the link in your invitation first.";
  if (code === "INVALID_CODE" || code === "INVALID_TWO_FACTOR_CODE" || code === "INVALID_BACKUP_CODE") return "That code is wrong, or it has expired. Try the newest one.";
  if (code === "INVALID_PASSWORD") return "That password is wrong.";
  if (code === "INVALID_TOKEN") return "This link has expired or has been used. Ask for a new one.";
  if (code.includes("PASSWORD_TOO_SHORT")) return `The password needs at least ${PASSWORD_MIN} characters.`;
  if (code.includes("PASSWORD_TOO_LONG")) return "The password can be at most 128 characters.";
  return fallback;
}

/** Better Auth's hold on the code: five wrong in a row (lib/auth/server.ts). */
function isCodeHeld(e: unknown): boolean {
  if (!isAPIError(e)) return false;
  const code = (e.body as { code?: string } | undefined)?.code ?? "";
  return code.includes("LOCKED") || code.includes("TOO_MANY_ATTEMPTS");
}

const mark = (email: string) => createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "").update(`londa.pending.${email}`).digest("base64url");
const signedEmail = (email: string) => `${email}|${mark(email)}`;
function readSignedEmail(value: string | undefined): string | null {
  const cut = value?.lastIndexOf("|") ?? -1;
  if (!value || cut < 1) return null;
  const email = value.slice(0, cut);
  const given = Buffer.from(value.slice(cut + 1));
  const want = Buffer.from(mark(email));
  return given.length === want.length && timingSafeEqual(given, want) ? email : null;
}

export async function signInAction(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return { error: "Write your email and your password." };
  // Too many wrong passwords for this address, or from this network address: held, even with the right one.
  const ip = await requestIp();
  const hold = await checkHold("password", email, ip);
  if (hold) {
    if (await firstRefusal("password", email)) await auditForEmail(email, "auth.sign_in_refused", hold.by === "email" ? "Held: too many wrong passwords for this address in 15 minutes." : "Held: too many wrong passwords from the same network address in 15 minutes.");
    return { error: `Too many wrong passwords. Signing in is held for ${waitWords(hold)}.` };
  }
  let twoFactor = false;
  try {
    const result = (await auth.api.signInEmail({ body: { email, password, rememberMe: true }, headers: await headers() })) as { twoFactorRedirect?: boolean };
    twoFactor = Boolean(result?.twoFactorRedirect);
  } catch (e) {
    const code = isAPIError(e) ? ((e.body as { code?: string } | undefined)?.code ?? "") : "";
    if (code === "INVALID_EMAIL_OR_PASSWORD") await recordTry("password", email, ip, false);
    return { error: said(e, "Signing in did not work. Try again.") };
  }
  await recordTry("password", email, ip, true);
  if (twoFactor) {
    (await cookies()).set(PENDING_COOKIE, signedEmail(email), { path: "/", httpOnly: true, sameSite: "lax", maxAge: 600 });
    redirect("/sign-in/code");
  }
  redirect("/go");
}

export async function verifyCodeAction(_: FormState, form: FormData): Promise<FormState> {
  const code = text(form, "code").replace(/\s+/g, "");
  const backup = form.get("kind") === "backup";
  // Londa offers no "trust this device": the second step is asked for at every sign-in, whatever the form says.
  const trustDevice = false;
  if (!code) return { error: backup ? "Write one of your backup codes." : "Write the six-digit code from your authenticator app." };
  const jar = await cookies();
  // Only an address this server wrote into the cookie is believed: a made-up one writes nothing to anyone's audit log.
  const email = readSignedEmail(jar.get(PENDING_COOKIE)?.value);
  try {
    const h = await headers();
    if (backup) await auth.api.verifyBackupCode({ body: { code, trustDevice }, headers: h });
    else await auth.api.verifyTOTP({ body: { code, trustDevice }, headers: h });
  } catch (e) {
    const reason = isCodeHeld(e) ? "Held: five wrong codes in a row. The code is held for 15 minutes." : backup ? "The backup code was wrong." : "The authenticator code was wrong.";
    if (email) await auditForEmail(email, "auth.sign_in_refused", reason);
    return { error: said(e, "That code did not work. Sign in again.") };
  }
  jar.delete(PENDING_COOKIE);
  redirect("/go");
}

export async function signOutAction(): Promise<void> {
  const user = await getSignedInUser();
  if (user) {
    await auditForUser(user.id, "auth.signed_out");
    try {
      await auth.api.signOut({ headers: await headers() });
    } catch {
      // Already gone: nothing to undo.
    }
  }
  redirect("/sign-in");
}

export async function forgotPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").toLowerCase();
  if (!email.includes("@")) return { error: "Write the email you sign in with." };
  // Held for any address alike, so the hold says nothing about whether it has an account.
  const ip = await requestIp();
  const hold = await checkHold("reset", email, ip);
  if (hold) {
    if (await firstRefusal("reset", email)) await auditForEmail(email, "auth.reset_refused", hold.by === "email" ? "Held: three links asked for this address within the hour." : "Held: too many links asked for from the same network address within the hour.");
    return { error: `Too many links asked for. Ask again in ${waitWords(hold)}.` };
  }
  await recordTry("reset", email, ip, true);
  // Sent after the answer has gone back. An address with an account has an email written and sent,
  // and one without has nothing done: answered in the same breath, the two cannot be told apart by the clock.
  const redirectTo = `${await siteOrigin()}/reset-password`;
  const h = await headers();
  after(async () => {
    try {
      await auth.api.requestPasswordReset({ body: { email, redirectTo }, headers: h });
    } catch (e) {
      console.error("A password reset could not be sent.", e instanceof Error ? e.message : e);
    }
  });
  // The same answer whether or not the address has an account, so this page cannot be used to find out.
  return { done: `If ${email} has an account, a link to choose a new password is on its way. It works for one hour.` };
}

export async function resetPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const token = text(form, "token");
  const password = String(form.get("password") ?? "");
  if (password !== String(form.get("confirm") ?? "")) return { error: "The two passwords are not the same." };
  if (password.length < PASSWORD_MIN) return { error: `The password needs at least ${PASSWORD_MIN} characters.` };
  try {
    await auth.api.resetPassword({ body: { newPassword: password, token }, headers: await headers() });
  } catch (e) {
    return { error: said(e, "The password could not be changed. Ask for a new link.") };
  }
  redirect("/sign-in?reset=1");
}

export async function acceptInviteAction(_: FormState, form: FormData): Promise<FormState> {
  const token = text(form, "token");
  const signedIn = await getSignedInUser();
  if (signedIn && form.get("as") === "signed-in") {
    const accepted = await acceptInvitation(token, { userId: signedIn.id });
    if (!accepted.ok) return { error: accepted.error };
    (await cookies()).set(ORG_COOKIE, accepted.orgId, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
    redirect("/go");
  }
  const password = String(form.get("password") ?? "");
  if (password !== String(form.get("confirm") ?? "")) return { error: "The two passwords are not the same." };
  const accepted = await acceptInvitation(token, { name: text(form, "name"), password });
  if (!accepted.ok) return { error: accepted.error };
  try {
    await auth.api.signInEmail({ body: { email: accepted.email, password, rememberMe: true }, headers: await headers() });
  } catch {
    redirect("/sign-in");
  }
  (await cookies()).set(ORG_COOKIE, accepted.orgId, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  redirect("/go");
}

export type SetupState = FormState & { uri?: string; secret?: string; backupCodes?: string[] };

/** Step one of the authenticator app: the password again, then a code to scan and the backup codes. */
export async function startTwoFactorAction(_: SetupState, form: FormData): Promise<SetupState> {
  const user = await getSignedInUser();
  if (!user) redirect("/sign-in");
  try {
    const result = await auth.api.enableTwoFactor({ body: { password: String(form.get("password") ?? ""), method: "totp" }, headers: await headers() });
    if (result.method !== "totp") return { error: "The authenticator app could not be set up. Try again." };
    const secret = new URL(result.totpURI).searchParams.get("secret") ?? "";
    return { uri: result.totpURI, secret, backupCodes: result.backupCodes };
  } catch (e) {
    return { error: said(e, "The authenticator app could not be set up. Try again.") };
  }
}

/** Step two: a code from the app proves it was set up, and only then is it switched on. */
export async function confirmTwoFactorAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await getSignedInUser();
  if (!user) redirect("/sign-in");
  const code = text(form, "code").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "Write the six-digit code your app shows now." };
  try {
    await auth.api.verifyTOTP({ body: { code }, headers: await headers() });
  } catch (e) {
    return { error: said(e, "That code did not work. Try the newest one.") };
  }
  await auditForUser(user.id, "auth.two_factor_on", "Set up an authenticator app. Signing in now asks for its code.");
  redirect("/go");
}

/** Moves to another operator the person is staff at. Checked against their memberships every request. */
export async function switchOrgAction(orgId: string): Promise<void> {
  const gate = await getGate();
  if (gate.kind !== "ok" || gate.session.demo) return;
  if (!gate.session.memberships.some((m) => m.org.id === orgId)) return;
  (await cookies()).set(ORG_COOKIE, orgId, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
  redirect("/go");
}

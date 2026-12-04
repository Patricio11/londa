// Sign-in (ROADMAP.md Phase 10): Better Auth, email and password, an authenticator app as the
// second step. Nobody signs themselves up: an account is made only by accepting an invitation
// (lib/auth/invitations.ts), which also proves the address. Every sign-in, refused sign-in and
// password reset is written to the audit log of each operator the person is staff at.

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { db } from "@/db/client";
import { authAccounts, authSessions, authVerifications, twoFactors, users } from "@/db/schema";
import { auditForEmail, auditForUser } from "@/lib/auth/audit";
import { sendEmail } from "@/lib/email/send";

export const PASSWORD_MIN = 12;

/** Paths where a failed attempt is a refusal worth writing down. */
const SECOND_STEP = new Set(["/two-factor/verify-totp", "/two-factor/verify-backup-code"]);

export const auth = betterAuth({
  appName: "Londa",
  // BETTER_AUTH_SECRET and BETTER_AUTH_URL are read from the environment.
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: users, session: authSessions, account: authAccounts, verification: authVerifications, twoFactor: twoFactors },
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    requireEmailVerification: true,
    minPasswordLength: PASSWORD_MIN,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 60,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        purpose: "reset",
        subject: "Reset your Londa password",
        body: [
          `Someone asked to reset the password for ${user.email} on Londa.`,
          "",
          `To choose a new password, open this link: ${url}`,
          "",
          "The link works once, for one hour. If it was not you, you can ignore this email: your password has not changed.",
        ].join("\n"),
      });
      await auditForUser(user.id, "auth.reset_requested", "A link to reset the password was emailed.");
    },
    onPasswordReset: async ({ user }) => {
      await auditForUser(user.id, "auth.password_reset", "Chose a new password from an emailed link. Every other session was signed out.");
    },
  },
  emailVerification: {
    sendVerificationEmail: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        purpose: "verify",
        subject: "Confirm your email for Londa",
        body: [`To confirm ${user.email} for Londa, open this link: ${url}`, "", "If you did not ask for this, ignore this email."].join("\n"),
      });
    },
  },
  rateLimit: { enabled: process.env.NODE_ENV === "production" && process.env.LONDA_AUTH_RATE_LIMIT !== "off" },
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      const returned = ctx.context.returned;
      const failed = isAPIError(returned) || returned instanceof Error;
      const email = typeof ctx.body?.email === "string" ? ctx.body.email : null;
      // A password that still waits for the code is not yet a sign-in. Nor is the first code that
      // switches the app on, from someone already signed in. This hook runs before the two-factor
      // plugin turns the answer into "now the code", so the test is the plugin's own: a password
      // sign-in for an account with the app on (Londa offers no "trust this device").
      const user = ctx.context.newSession?.user as { twoFactorEnabled?: boolean | null } | undefined;
      const waitsForCode =
        (ctx.path === "/sign-in/email" && Boolean(user?.twoFactorEnabled)) ||
        Boolean(returned && typeof returned === "object" && "twoFactorRedirect" in returned && returned.twoFactorRedirect);
      if (ctx.context.newSession && !failed && !waitsForCode && !ctx.context.session) {
        const how = SECOND_STEP.has(ctx.path) ? (ctx.path.includes("backup") ? "Password and a backup code" : "Password and the authenticator app") : "Password";
        await auditForUser(ctx.context.newSession.user.id, "auth.signed_in", how);
        return;
      }
      // A wrong code at the second step is written down by the sign-in action, which knows who it was for.
      if (ctx.path === "/sign-in/email" && failed && email) {
        await auditForEmail(email, "auth.sign_in_refused", "The password was wrong, or the account is not confirmed.");
      }
    }),
  },
  plugins: [twoFactor({ issuer: "Londa", accountLockout: { enabled: true, maxFailedAttempts: 5, durationSeconds: 15 * 60 } }), nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;

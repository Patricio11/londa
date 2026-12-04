import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TwoFactorSetup } from "@/components/auth/TwoFactorSetup";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { getGate, getSignedInUser } from "@/lib/session";

export const metadata: Metadata = { title: "Sign-in security" };

export default async function Security() {
  const user = await getSignedInUser();
  if (!user) redirect("/sign-in");
  const gate = await getGate();
  const required = gate.kind === "needs_two_factor";
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-[24px] font-semibold tracking-[-0.01em]">{user.twoFactorEnabled ? "Sign-in security" : "Set up your authenticator app"}</h1>
        <p className="text-ink-2">
          Signed in as {user.name}, {user.email}.
        </p>
      </div>
      {user.twoFactorEnabled ? (
        <p data-testid="two-factor-on">
          The authenticator app is on. Signing in asks for your password and a code from the app.{" "}
          <Link href="/go" className="text-blue underline underline-offset-2">
            Back to work
          </Link>
        </p>
      ) : (
        <TwoFactorSetup required={required} />
      )}
      <SignOutButton />
    </>
  );
}

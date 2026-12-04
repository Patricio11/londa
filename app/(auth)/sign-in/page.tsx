import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignInForm } from "@/components/auth/AuthForms";
import { isSampleData } from "@/lib/env";
import { getSignedInUser } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignIn({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  if (await getSignedInUser()) redirect("/go");
  const { reset } = await searchParams;
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-[24px] font-semibold tracking-[-0.01em]">Sign in</h1>
        <p className="text-ink-2">With the email your invitation was sent to.</p>
      </div>
      {reset ? (
        <p role="status" className="rounded-tag border border-rule bg-sheet px-3 py-2" data-testid="reset-done">
          Your password was changed, and you were signed out everywhere else. Sign in with the new one.
        </p>
      ) : null}
      <SignInForm />
      <p className="text-[13px] text-ink-3">
        No account? Accounts are made only by invitation. Ask your operator admin.
        {isSampleData() ? (
          <>
            {" "}
            Or{" "}
            <Link href="/desk" className="text-blue underline underline-offset-2">
              open the demo
            </Link>
            , which needs no sign-in.
          </>
        ) : null}
      </p>
    </>
  );
}

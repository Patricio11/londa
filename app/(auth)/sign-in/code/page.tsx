import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CodeForm } from "@/components/auth/AuthForms";
import { getSignedInUser } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInCode({ searchParams }: { searchParams: Promise<{ backup?: string }> }) {
  if (await getSignedInUser()) redirect("/go");
  const backup = (await searchParams).backup === "1";
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-[24px] font-semibold tracking-[-0.01em]">One more step</h1>
        <p className="text-ink-2">
          {backup ? "Write one of the backup codes you kept when you set up the app." : "Open your authenticator app and write the six-digit code it shows for Londa."}
        </p>
      </div>
      <CodeForm backup={backup} />
      <p className="text-[13px] text-ink-3">
        Lost your phone and your backup codes? Your operator admin cannot see either. Ask them to have the platform owner reset your sign-in.{" "}
        <Link href="/sign-in" className="text-blue underline underline-offset-2">
          Start again
        </Link>
      </p>
    </>
  );
}

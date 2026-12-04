import type { Metadata } from "next";
import Link from "next/link";
import { ResetForm } from "@/components/auth/AuthForms";
import { BlockedState } from "@/components/ui/State";
import { PASSWORD_MIN } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPassword({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  if (!token || error) {
    return (
      <BlockedState
        title="This link cannot be used"
        action={
          <Link href="/forgot-password" className="text-blue underline underline-offset-2">
            Ask for a new link
          </Link>
        }
      >
        It has expired, or it has been used already. A link to reset a password works once, for one hour.
      </BlockedState>
    );
  }
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-[24px] font-semibold tracking-[-0.01em]">Choose a new password</h1>
        <p className="text-ink-2">Every other place you are signed in will be signed out.</p>
      </div>
      <ResetForm token={token} min={PASSWORD_MIN} />
    </>
  );
}

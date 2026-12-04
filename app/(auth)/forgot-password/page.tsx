import type { Metadata } from "next";
import Link from "next/link";
import { ForgotForm } from "@/components/auth/AuthForms";

export const metadata: Metadata = { title: "Forgot your password" };

export default function ForgotPassword() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-[24px] font-semibold tracking-[-0.01em]">Choose a new password</h1>
        <p className="text-ink-2">We will email a link to the address you sign in with. Your authenticator app stays as it is.</p>
      </div>
      <ForgotForm />
      <Link href="/sign-in" className="text-[13px] text-blue underline underline-offset-2">
        Back to sign in
      </Link>
    </>
  );
}

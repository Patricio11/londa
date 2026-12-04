import Link from "next/link";
import type { ReactNode } from "react";
import { Mark } from "@/components/ui/Mark";

/** Signing in, invitations and the authenticator app: one narrow column, nothing else on the page. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main" className="mx-auto flex w-full max-w-[440px] flex-col gap-8 px-5 pt-10 pb-16" data-testid="auth-page">
      <Link href="/" className="flex items-center gap-2.5 self-start rounded-panel">
        <Mark />
        <span className="text-[18px] font-semibold">Londa</span>
      </Link>
      {children}
    </main>
  );
}

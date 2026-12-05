import { endSupportAction } from "@/app/(app)/platform/console-actions";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { formatDateTime } from "@/lib/format";

/**
 * Shown on every screen while a platform owner is working inside an operator. It cannot be
 * dismissed: the only way to be rid of it is to end the support access.
 */
export function SupportBanner({ orgName, by, reason, expiresAt }: { orgName: string; by: string; reason: string; expiresAt: Date }) {
  return (
    <div role="note" aria-label="Support access" data-testid="support-banner" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-rule-strong bg-ochre-soft px-4 py-2.5 desk:px-6 print:hidden">
      <p className="min-w-0 text-[13px]">
        <span className="font-semibold">Londa support access.</span> {by}, you are working inside {orgName} as its admin. Everything you do
        is written in its audit log. It ends by itself at {formatDateTime(expiresAt)}.
        <span className="block text-ink-2">Why: {reason}</span>
      </p>
      <form action={endSupportAction} data-testid="end-support">
        <SubmitButton working="Ending">End support access</SubmitButton>
      </form>
    </div>
  );
}

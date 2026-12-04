import type { Metadata } from "next";
import Link from "next/link";
import { AcceptAsSignedInForm, AcceptInviteForm } from "@/components/auth/AuthForms";
import { BlockedState } from "@/components/ui/State";
import { readInvitation, rolesInWords } from "@/lib/auth/invitations";
import { PASSWORD_MIN } from "@/lib/auth/server";
import { getSignedInUser } from "@/lib/session";

export const metadata: Metadata = { title: "Invitation" };

const GONE: Record<string, string> = {
  used: "This invitation has been used already. If it was you, sign in.",
  expired: "This invitation has expired. An invitation works for seven days. Ask whoever sent it for a new one.",
  withdrawn: "This invitation was withdrawn, or a newer one was sent. Use the newest email, or ask for a new one.",
  missing: "This link is not an invitation Londa knows. Check that the whole link was copied.",
};

export default async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await readInvitation(token);
  if (found.state !== "open") {
    return (
      <BlockedState
        title="This invitation cannot be used"
        action={
          <Link href="/sign-in" className="text-blue underline underline-offset-2">
            Sign in
          </Link>
        }
      >
        {GONE[found.state]}
      </BlockedState>
    );
  }
  const user = await getSignedInUser();
  const heading = (
    <div className="flex flex-col gap-2">
      <h1 className="text-[24px] font-semibold tracking-[-0.01em]">{found.platform ? "Run Londa" : `Join ${found.orgName}`}</h1>
      <p className="text-ink-2" data-testid="invite-summary">
        {found.platform
          ? `${found.invitedBy} has invited ${found.email} to Londa's own side, as ${rolesInWords(found.roles)}.`
          : `${found.invitedBy} has invited ${found.email} to ${found.orgName} on Londa, as ${rolesInWords(found.roles)}.`}
      </p>
    </div>
  );
  if (found.hasAccount) {
    if (user?.email === found.email) {
      return (
        <>
          {heading}
          <AcceptAsSignedInForm token={token} orgName={found.orgName} />
        </>
      );
    }
    return (
      <>
        {heading}
        <BlockedState
          title={`Sign in as ${found.email} to accept`}
          action={
            <Link href="/sign-in" className="text-blue underline underline-offset-2">
              Sign in
            </Link>
          }
        >
          This address already has a Londa account. Sign in with it, then open this link again.
        </BlockedState>
      </>
    );
  }
  return (
    <>
      {heading}
      <AcceptInviteForm token={token} email={found.email} min={PASSWORD_MIN} />
    </>
  );
}

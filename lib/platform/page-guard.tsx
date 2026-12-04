import type { ReactNode } from "react";
import { LinkButton } from "@/components/ui/Button";
import { BlockedState } from "@/components/ui/State";
import { canHere, type Permission } from "@/lib/guard/roles";
import { getSession, type Session } from "@/lib/session";

/** The platform console is for the platform owner, signed in on Londa's own side. Anyone else is told why. */
export async function platformPage(permission: Permission, what: string): Promise<{ session: Session } | { blocked: ReactNode } | null> {
  const session = await getSession();
  if (!session) return null;
  if (session.demo) {
    return {
      blocked: (
        <BlockedState title={`${what} are not in the demo`} action={<LinkButton href="/sign-in">Sign in</LinkButton>}>
          The platform console works only for the platform owner, signed in with an account. The demo&apos;s platform owner decides
          requests and nothing else.
        </BlockedState>
      ),
    };
  }
  if (!canHere(session.member.roles, permission, session.org.kind)) {
    return {
      blocked: (
        <BlockedState title={`${what} are for the platform owner`} action={<LinkButton href="/go">Back</LinkButton>}>
          This is Londa&apos;s own console. It is not part of any operator&apos;s roles.
        </BlockedState>
      ),
    };
  }
  return { session };
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkButton } from "@/components/ui/Button";
import { BlockedState } from "@/components/ui/State";
import { can } from "@/lib/guard/roles";
import { navItemById } from "@/lib/nav";
import { getSession } from "@/lib/session";
import { askForRole, signedInWords } from "@/lib/role-words";

// Screens the roadmap has not reached yet. They say so plainly: nothing here pretends to work.
// Only at a screen's own address: a built screen has its own page, which takes the address first.

export async function generateMetadata({ params }: { params: Promise<{ section: string }> }): Promise<Metadata> {
  return { title: navItemById((await params).section)?.label ?? "Not found" };
}

export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const item = navItemById((await params).section);
  if (!item || item.id === "desk" || item.href !== `/${item.id}`) notFound();

  const session = await getSession();
  if (!session) return null;

  // The server decides, not the rail: a role that may not see a screen is refused here too.
  if (!item.needs.some((p) => can(session.member.roles, p))) {
    return (
      <BlockedState
        title={`${item.label} is not part of your role`}
        action={<LinkButton href="/desk">Back to the Desk</LinkButton>}
      >
        {signedInWords(session)} as {session.member.roles.length > 1 ? "roles" : "a role"}{" "}
        that does not include {item.label}. {askForRole(session)}
      </BlockedState>
    );
  }

  return (
    <BlockedState title="Not built yet" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
      {item.label} arrives in Phase {item.phase} of the roadmap. Nothing on this screen works yet, so nothing is shown.
    </BlockedState>
  );
}

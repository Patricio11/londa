"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { logAccess } from "@/lib/audit/logAccess";
import { ROLE_LABEL } from "@/lib/guard/roles";
import { DEMO_MEMBER_COOKIE, getSession } from "@/lib/session";

/** Part A only. Changes which member of staff the demo is being viewed as, on the record. */
export async function switchDemoMember(memberId: string): Promise<void> {
  const session = await getSession();
  if (!session) throw new Error("No operator is set up.");
  // Only in the demo, and only to another generated member of the sample operator.
  if (!session.demo) throw new Error("The demo switcher is for the demo only. Sign out to change who you are.");
  const next = session.members.find((m) => m.id === memberId && !m.userId);
  if (!next) throw new Error("That member of staff is not at this operator.");

  const jar = await cookies();
  jar.set(DEMO_MEMBER_COOKIE, next.id, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });

  await logAccess({
    orgId: session.org.id,
    actor: next,
    action: "demo.member_switched",
    subject: { type: "org_member", id: next.id },
    reason: "Demo role switcher",
    meta: { from: session.member.displayName, to: next.displayName, roles: next.roles.map((r) => ROLE_LABEL[r]) },
  });

  revalidatePath("/", "layout");
}

import type { Who } from "@/lib/import/flow";
import { can } from "@/lib/guard/roles";
import { getSession } from "@/lib/session";

/** Only an operator admin imports files (Appendix F). Every screen, action and route asks here. */
export async function importerOrNull(): Promise<(Who & { orgName: string }) | null> {
  const session = await getSession();
  if (!session || !can(session.member.roles, "imports.run")) return null;
  return { orgId: session.org.id, member: session.member, orgName: session.org.name };
}

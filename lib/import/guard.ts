import type { Who } from "@/lib/import/flow";
import { can, holds } from "@/lib/guard/roles";
import { getSession } from "@/lib/session";

/** Only an operator admin imports files (Appendix F). Every screen, action and route asks here. */
export async function importerOrNull(): Promise<(Who & { orgName: string }) | null> {
  const session = await getSession();
  if (!session || !can(session.member.roles, "imports.run")) return null;
  return { orgId: session.org.id, member: session.member, orgName: session.org.name };
}

/**
 * For the screens that only show what was imported. A read-only operator's admin still reads
 * them: `readOnly` is then true, and nothing on the screen starts or finishes an import.
 */
export async function importReaderOrNull(): Promise<(Who & { orgName: string; readOnly: boolean }) | null> {
  const session = await getSession();
  if (!session || !holds(session.member.roles, "imports.run")) return null;
  return { orgId: session.org.id, member: session.member, orgName: session.org.name, readOnly: Boolean(session.readOnly) };
}

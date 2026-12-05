import { logRefused } from "@/lib/audit/logAccess";
import type { Session } from "@/lib/session";

/**
 * What stays the operator's own decision while someone from Londa is working inside it: who is on
 * its team, what it asks of the platform, deleting its rows, and taking player lists out of Londa.
 * Returns the sentence to show, having written the refusal down, or null when this is not support.
 */
export async function refusedInSupport(session: Session, what: string): Promise<string | null> {
  if (!session.support) return null;
  const why = `Londa support cannot ${what}. That is for ${session.org.name}'s own staff.`;
  await logRefused(session, why);
  return why;
}

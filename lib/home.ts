import { can, canHere } from "@/lib/guard/roles";
import type { Session } from "@/lib/session";

/**
 * Where a person starts: the Desk; for the platform owner on Londa's own side, the overview; for
 * the demo's platform owner, who sits in the sample operator, the requests waiting on them.
 */
export function homeFor(session: Session): string {
  if (can(session.member.roles, "desk.see")) return "/desk";
  if (canHere(session.member.roles, "platform.operators", session.org.kind)) return "/platform/overview";
  return can(session.member.roles, "platform.requests") ? "/requests" : "/desk";
}

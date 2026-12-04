import { can } from "@/lib/guard/roles";
import type { Session } from "@/lib/session";

/** Where a person starts: the Desk, or for the platform owner, the requests waiting on them. */
export function homeFor(session: Session): string {
  return can(session.member.roles, "platform.requests") && !can(session.member.roles, "desk.see") ? "/requests" : "/desk";
}

// The sentence a blocked screen ends with: in the demo, the switcher; signed in, who to ask.

import type { Session } from "@/lib/session";

/** "Lerato P is signed in to this demo" or "Lerato P is signed in". */
export function signedInWords(session: Session): string {
  return `${session.member.displayName} is signed in${session.demo ? " to this demo" : ""}`;
}

/** What to do about a role that does not reach this screen. */
export function askForRole(session: Session | null, as: "someone" | "one" = "someone"): string {
  if (!session || session.demo) return `Use the demo role switcher in the top bar to view ${as === "one" ? "this as one" : "it as someone who can"}.`;
  return "If your work needs it, ask an operator admin to give you the role on Team.";
}

// What a connector tells people. An operator's admins hear when files that were due have not
// come, when Londa cannot read the folder or server, and when a file needs a person. An email
// names files and counts, never a player.

import { sendEmail } from "@/lib/email/send";
import { staffOf } from "@/lib/platform/operators";

/** Londa's own address, for the link. Without one the email says where to look in words. */
function whereToLook(): string {
  const origin = process.env.BETTER_AUTH_URL?.replace(/\/+$/, "");
  return origin ? `${origin}/connectors` : "Open Connectors in Londa.";
}

/** Writes to every admin of the operator who has a sign-in. Returns how many were written to. */
export async function tellAdmins(orgId: string, subject: string, lines: string[]): Promise<number> {
  const admins = (await staffOf(orgId)).filter((m) => m.roles.includes("operator_admin") && m.email);
  const body = [...lines, "", whereToLook(), "", "Londa"].join("\n");
  for (const admin of admins) await sendEmail({ to: admin.email!, subject, body, purpose: "connector" });
  return admins.length;
}

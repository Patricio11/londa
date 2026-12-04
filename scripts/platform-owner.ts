// Invites the platform owner, the first person on Londa's own side. Run once on a new database:
// npm run platform:owner                       (info@londaza.com)
// npm run platform:owner -- someone@example.com
// The invitation is emailed if the email service is on; the link is printed here either way.

import { eq } from "drizzle-orm";
import { db, sql } from "@/db/client";
import { atGate, inOrg } from "@/db/context";
import { orgs } from "@/db/schema";
import { invite } from "@/lib/auth/invitations";

const email = process.argv[2] && !process.argv[2].startsWith("-") ? process.argv[2] : (process.env.LONDA_OWNER_EMAIL ?? "info@londaza.com");
const origin = (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "");

const [platform] = await atGate(() => db.select({ id: orgs.id }).from(orgs).where(eq(orgs.kind, "platform")).limit(1));
if (!platform) throw new Error("Londa's own side is missing. Run npm run db:reset first.");
const result = await inOrg(platform.id, () => invite({ orgId: platform.id, email, roles: ["platform_admin"], by: { id: null, displayName: "Londa set-up", orgId: platform.id }, origin }));
await sql.end();
if (!result.ok) {
  console.error(result.error);
  process.exit(1);
}
console.log(`Invited ${email} as the platform owner.`);
console.log(result.sent.status === "sent" ? "The invitation was emailed." : result.sent.status === "kept" ? "The email service is off, so the invitation was kept, not sent." : `The email failed: ${result.sent.error}`);
console.log(`Open this link to accept it (it works once, for 7 days):\n${result.link}`);

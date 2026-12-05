// The demo operator and its staff. Everything here is generated: no real operator, no real person.

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getClock } from "@/lib/clock";
import { databaseUrl } from "@/lib/env";
import type { Role } from "@/lib/guard/roles";
import * as schema from "@/db/schema";

const STAFF: Array<{ displayName: string; initials: string; roles: Role[] }> = [
  { displayName: "Lerato P", initials: "LP", roles: ["operator_admin"] },
  { displayName: "Thandi M", initials: "TM", roles: ["protection_officer"] },
  { displayName: "Sipho D", initials: "SD", roles: ["retention_lead"] },
  { displayName: "Pieter V", initials: "PV", roles: ["retention_lead", "protection_officer"] },
  { displayName: "Nomsa K", initials: "NK", roles: ["viewer"] },
  // The platform owner: Londa's side, not the operator's. Held here only so the demo switcher can be them.
  { displayName: "Ayanda N", initials: "AN", roles: ["platform_admin"] },
];

export async function seed(): Promise<void> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  const db = drizzle(sql, { schema });
  const now = getClock().now();
  try {
    const existing = await db.select({ id: schema.orgs.id }).from(schema.orgs).limit(1);
    if (existing.length > 0) return; // Re-running changes nothing.
    // A box for real operators (LONDA_SEED=platform) gets Londa's own side and nothing generated.
    if (process.env.LONDA_SEED === "platform") {
      await db.insert(schema.orgs).values({ name: "Londa", kind: "platform", status: "active", createdAt: now });
      return;
    }
    await db.transaction(async (tx) => {
      const [org] = await tx
        .insert(schema.orgs)
        .values({
          name: "Sample Bookmaker",
          licenceNumber: "SAMPLE-0000",
          licensingBoard: "Sample licensing board",
          isSample: true,
          status: "active",
          licenceCheckedAt: now,
          licenceCheckedBy: "Londa",
          licenceCheckNote: "A generated operator. There is no licence to check.",
          createdAt: now,
        })
        .returning({ id: schema.orgs.id });
      if (!org) throw new Error("seed: the operator was not created");
      await tx
        .insert(schema.orgMembers)
        .values(STAFF.map((s) => ({ ...s, orgId: org.id, createdAt: now })));
      // Londa's own side: where the platform owner signs in, and where platform actions are audited.
      // Nobody is on it until `npm run platform:owner` invites them.
      await tx.insert(schema.orgs).values({ name: "Londa", kind: "platform", status: "active", createdAt: now });
    });
  } finally {
    await sql.end();
  }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("db/seed.ts")) {
  await seed();
  console.log(process.env.LONDA_SEED === "platform" ? "Londa's own side is in place." : "Sample operator seeded.");
}

import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db/client";
import { imports } from "@/db/schema";
import type { NewestImport } from "@/lib/freshness";

/** The newest committed import that says what dates it covers. The freshness line reads this. */
export async function getNewestImport(orgId: string): Promise<NewestImport | null> {
  const [row] = await db
    .select({ dataTo: imports.dataTo, committedAt: imports.committedAt })
    .from(imports)
    .where(
      and(
        eq(imports.orgId, orgId),
        eq(imports.status, "committed"),
        isNotNull(imports.dataTo),
        isNotNull(imports.committedAt),
      ),
    )
    .orderBy(desc(imports.dataTo))
    .limit(1);
  if (!row?.dataTo || !row.committedAt) return null;
  return { dataTo: row.dataTo, committedAt: row.committedAt };
}

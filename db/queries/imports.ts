import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db/client";
import { importMappings, imports, orgMembers } from "@/db/schema";
import type { NewestImport } from "@/lib/freshness";
import type { Mapping } from "@/lib/import/kinds";

export type ImportStatus = "uploaded" | "checked" | "committed" | "refused" | "abandoned";
export type ImportRecord = typeof imports.$inferSelect;

/** The newest committed import that says what dates it covers. The freshness line reads this. */
export async function getNewestImport(orgId: string): Promise<NewestImport | null> {
  const [row] = await db
    .select({ dataTo: imports.dataTo, committedAt: imports.committedAt })
    .from(imports)
    // The messages-sent file says nothing about how players stand, so it never makes the lists look fresh.
    .where(and(eq(imports.orgId, orgId), eq(imports.status, "committed"), ne(imports.kind, "sends"), isNotNull(imports.dataTo), isNotNull(imports.committedAt)))
    .orderBy(desc(imports.dataTo))
    .limit(1);
  if (!row?.dataTo || !row.committedAt) return null;
  return { dataTo: row.dataTo, committedAt: row.committedAt };
}

export async function createImport(values: typeof imports.$inferInsert): Promise<void> {
  await db.insert(imports).values(values);
}

export async function getImport(orgId: string, id: string): Promise<ImportRecord | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select().from(imports).where(and(eq(imports.orgId, orgId), eq(imports.id, id))).limit(1);
  return row ?? null;
}

export async function updateImport(orgId: string, id: string, values: Partial<typeof imports.$inferInsert>): Promise<void> {
  await db.update(imports).set(values).where(and(eq(imports.orgId, orgId), eq(imports.id, id)));
}

export interface ImportListItem extends ImportRecord {
  importedByName: string | null;
}

/** The history: every upload that was not walked away from, newest first. */
export async function listImports(orgId: string, limit = 200): Promise<ImportListItem[]> {
  const rows = await db
    .select({ record: imports, importedByName: orgMembers.displayName })
    .from(imports)
    .leftJoin(orgMembers, and(eq(orgMembers.id, imports.importedBy), eq(orgMembers.orgId, orgId)))
    .where(and(eq(imports.orgId, orgId), ne(imports.status, "abandoned")))
    .orderBy(desc(imports.createdAt))
    .limit(limit);
  return rows.map((r) => ({ ...r.record, importedByName: r.importedByName }));
}

/** An earlier committed import of the very same bytes, if there is one. */
export async function findCommittedByHash(orgId: string, fileHash: string, notId: string): Promise<ImportRecord | null> {
  const [row] = await db
    .select()
    .from(imports)
    .where(and(eq(imports.orgId, orgId), eq(imports.fileHash, fileHash), eq(imports.status, "committed"), ne(imports.id, notId)))
    .orderBy(desc(imports.committedAt))
    .limit(1);
  return row ?? null;
}

export async function getSavedMapping(orgId: string, kind: string): Promise<Mapping | null> {
  const [row] = await db
    .select({ mapping: importMappings.mapping })
    .from(importMappings)
    .where(and(eq(importMappings.orgId, orgId), eq(importMappings.kind, kind)))
    .limit(1);
  return row?.mapping ?? null;
}

export async function saveMapping(orgId: string, kind: string, mapping: Mapping, now: Date): Promise<void> {
  await db
    .insert(importMappings)
    .values({ orgId, kind, mapping, updatedAt: now })
    .onConflictDoUpdate({ target: [importMappings.orgId, importMappings.kind], set: { mapping, updatedAt: now } });
}

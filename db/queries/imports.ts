import { and, desc, eq, isNotNull, ne } from "drizzle-orm";
import { db, sql } from "@/db/client";
import { importMappings, imports, orgMembers, orgs } from "@/db/schema";
import type { NewestImport } from "@/lib/freshness";
import type { Mapping } from "@/lib/import/kinds";
import type { Reading } from "@/lib/import/read";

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
  // A file no member of staff uploaded was brought in by a connector: it is named for that.
  const unnamed = rows.filter((r) => !r.importedByName).map((r) => r.record.id);
  const via = unnamed.length === 0 ? [] : await sql<Array<{ import_id: string; name: string }>>`
    select f.import_id, c.name from connector_files f join connectors c on c.id = f.connector_id where f.org_id = ${orgId} and f.import_id = any(${unnamed})`;
  const connector = new Map(via.map((v) => [v.import_id, `Connector: ${v.name}`]));
  return rows.map((r) => ({ ...r.record, importedByName: r.importedByName ?? connector.get(r.record.id) ?? null }));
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

/** The operator's time zone: a time written without an offset is a time there. */
export async function getOrgZone(orgId: string): Promise<string> {
  const [row] = await db.select({ timezone: orgs.timezone }).from(orgs).where(eq(orgs.id, orgId)).limit(1);
  return row?.timezone ?? "Africa/Johannesburg";
}

/** What this operator confirmed last time for this kind of file: its columns and how its values read. */
export async function getSavedShape(orgId: string, kind: string): Promise<{ mapping: Mapping; reading: Reading | null } | null> {
  const [row] = await db
    .select({ mapping: importMappings.mapping, reading: importMappings.reading })
    .from(importMappings)
    .where(and(eq(importMappings.orgId, orgId), eq(importMappings.kind, kind)))
    .limit(1);
  return row ? { mapping: row.mapping, reading: (row.reading as Reading | null) ?? null } : null;
}

export async function saveMapping(orgId: string, kind: string, mapping: Mapping, now: Date, reading: Reading | null = null): Promise<void> {
  const shape = { mapping, reading: reading as Record<string, unknown> | null, updatedAt: now };
  await db
    .insert(importMappings)
    .values({ orgId, kind, ...shape })
    .onConflictDoUpdate({ target: [importMappings.orgId, importMappings.kind], set: shape });
}

// Mapping templates (ROADMAP.md Phase 13). The columns of one operator's files, kept by the name
// of the platform they were exported from, so the next operator on that platform starts with
// its columns already matched. A template holds column names and how values are written (a date
// layout, rand or cents, the words for a status). It holds no row of any file.

import { sql } from "@/db/client";
import type { Mapping } from "@/lib/import/kinds";
import type { Reading } from "@/lib/import/read";
import { platformKey } from "@/lib/pilot/words";

export interface Template {
  id: string;
  platformName: string;
  kind: string;
  mapping: Mapping;
  reading: Reading | null;
  note: string | null;
  keptAt: Date;
  keptBy: string;
}

interface Row {
  id: string; platform_name: string; kind: string; mapping: Mapping | string; reading: Reading | string | null; note: string | null; kept_at: string; kept_by_label: string;
}
const json = <T,>(v: T | string | null): T | null => (typeof v === "string" ? (JSON.parse(v) as T) : v);
const toTemplate = (r: Row): Template => ({ id: r.id, platformName: r.platform_name, kind: r.kind, mapping: json<Mapping>(r.mapping) ?? {}, reading: json<Reading>(r.reading), note: r.note, keptAt: new Date(r.kept_at), keptBy: r.kept_by_label });

export async function listTemplates(): Promise<Template[]> {
  return (await sql<Row[]>`select * from mapping_templates order by platform_name, kind`).map(toTemplate);
}

/** The platforms a template is kept for, by the name first given. */
export async function templatePlatforms(): Promise<string[]> {
  const rows = await sql<Array<{ platform_name: string }>>`select distinct on (platform_key) platform_name from mapping_templates order by platform_key, kept_at`;
  return rows.map((r) => r.platform_name).sort((a, b) => a.localeCompare(b));
}

export async function keepTemplate(o: { platformName: string; kind: string; mapping: Mapping; reading: Record<string, unknown> | null; note: string | null; by: string; now: Date }): Promise<void> {
  await sql`
    insert into mapping_templates (platform_name, platform_key, kind, mapping, reading, note, kept_at, kept_by_label)
    values (${o.platformName}, ${platformKey(o.platformName)}, ${o.kind}, ${JSON.stringify(o.mapping)}::jsonb, ${o.reading ? JSON.stringify(o.reading) : null}::jsonb, ${o.note}, ${o.now.toISOString()}::timestamptz, ${o.by})
    on conflict (platform_key, kind) do update set platform_name = excluded.platform_name, mapping = excluded.mapping, reading = excluded.reading, note = excluded.note,
      kept_at = excluded.kept_at, kept_by_label = excluded.kept_by_label`;
}

export async function removeTemplate(id: string): Promise<Template | null> {
  const [row] = await sql<Row[]>`delete from mapping_templates where id = ${id} returning *`;
  return row ? toTemplate(row) : null;
}

/**
 * Where an operator's first file of a kind starts from: the template kept for the platform its
 * admin named. Null when no platform is named or none is kept for it. Run inside the operator's scope.
 */
export async function templateShapeFor(orgId: string, kind: string): Promise<{ mapping: Mapping; reading: Reading | null; platformName: string } | null> {
  const [org] = await sql<Array<{ source_platform: string | null }>>`select source_platform from orgs where id = ${orgId}`;
  const key = org?.source_platform ? platformKey(org.source_platform) : "";
  if (!key) return null;
  const [row] = await sql<Row[]>`select * from mapping_templates where platform_key = ${key} and kind = ${kind}`;
  if (!row) return null;
  const t = toTemplate(row);
  return { mapping: t.mapping, reading: t.reading, platformName: t.platformName };
}

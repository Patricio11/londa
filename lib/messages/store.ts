// Message wording as the database holds it (ROADMAP.md Phase 13). The platform owner types in a
// language's wording and names the first-language speaker who approved it. Until both are there
// the language is an empty slot. Everyone reads it; only the platform owner writes (migration 0024).

import { sql } from "@/db/client";
import { type LanguageState, languagesWith, type StoredWording, type Wording } from "@/lib/messages/templates";

interface Row {
  language_id: string; wording: Wording | string; reviewer: string | null; reviewed_on: string | null; in_use: boolean;
}

async function stored(): Promise<StoredWording[]> {
  const rows = await sql<Row[]>`select language_id, wording, reviewer, reviewed_on::text as reviewed_on, in_use from message_wordings`;
  return rows.map((r) => ({ languageId: r.language_id, wording: (typeof r.wording === "string" ? JSON.parse(r.wording) : r.wording) as Wording, reviewer: r.reviewer, reviewedOn: r.reviewed_on, inUse: r.in_use }));
}

/** Every language as it stands now: English, and the others with whatever has been typed in and reviewed. */
export async function loadLanguages(): Promise<LanguageState[]> {
  return languagesWith(await stored());
}

export async function saveWording(o: { languageId: string; wording: Wording; reviewer: string | null; reviewedOn: string | null; inUse: boolean; by: string; now: Date }): Promise<void> {
  await sql`
    insert into message_wordings (language_id, wording, reviewer, reviewed_on, in_use, updated_at, updated_by_label)
    values (${o.languageId}, ${JSON.stringify(o.wording)}::jsonb, ${o.reviewer}, ${o.reviewedOn}::date, ${o.inUse}, ${o.now.toISOString()}::timestamptz, ${o.by})
    on conflict (language_id) do update set wording = excluded.wording, reviewer = excluded.reviewer, reviewed_on = excluded.reviewed_on, in_use = excluded.in_use,
      updated_at = excluded.updated_at, updated_by_label = excluded.updated_by_label`;
}

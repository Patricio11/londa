// Saved promo lists and their export. An export is decided again at the moment it is made: a
// player locked since the list was built does not leave in the file.

import { csvCell } from "@/lib/export/model";
import { sql } from "@/db/client";
import { getNewestImport } from "@/db/queries/imports";
import { getRun } from "@/db/queries/work";
import { freshnessOf, LISTS_STALE_AFTER_DAYS } from "@/lib/freshness";
import { buildList, decide, type ListFilters, type ParsedFilters, parseFilters, productRefusal, sentenceFor } from "@/lib/lists/build";
import { getPromo } from "@/lib/guard/promo-store";
import { READ_BACK } from "@/lib/guard/promoted";
import { newestRunnableWeek } from "@/lib/run/run";
import { isoOfDay, localDayOf } from "@/lib/week";

export interface SavedList {
  id: string;
  name: string;
  weekId: string;
  /** Read back through parseFilters. The product is checked again against the operator's choice at export. */
  filters: ParsedFilters;
  sentence: string;
  matched: number;
  included: number;
  heldBack: Record<string, number>;
  codes: string[];
  dataTo: Date;
  builtBy: string;
  builtAt: Date;
  exportCount: number;
  lastExportedAt: Date | null;
}

interface Row {
  id: string; name: string; week_id: string; filters: Record<string, string>; sentence: string; matched: number; included: number;
  held_back: Record<string, number>; codes: string[]; data_to: string; built_by_label: string; built_at: string; export_count: number; last_exported_at: string | null;
}

const toList = (r: Row): SavedList => ({
  id: r.id, name: r.name, weekId: r.week_id, filters: parseFilters(r.filters, READ_BACK), sentence: r.sentence, matched: r.matched, included: r.included,
  heldBack: r.held_back, codes: r.codes, dataTo: new Date(r.data_to), builtBy: r.built_by_label, builtAt: new Date(r.built_at),
  exportCount: r.export_count, lastExportedAt: r.last_exported_at ? new Date(r.last_exported_at) : null,
});

export async function listSaved(orgId: string): Promise<SavedList[]> {
  return (await sql<Row[]>`select * from promo_lists where org_id = ${orgId} order by built_at desc, name`).map(toList);
}

export async function getSaved(orgId: string, id: string): Promise<SavedList | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await sql<Row[]>`select * from promo_lists where org_id = ${orgId} and id = ${id}`;
  return row ? toList(row) : null;
}

export type SaveResult = { ok: true; id: string } | { ok: false; error: string };

/** Builds the list again on the server from the filters and saves what came out. The codes never come from the browser. */
export async function saveList(o: { orgId: string; member: { id: string; displayName: string }; name: string; filters: ListFilters; now: Date }): Promise<SaveResult> {
  const week = await newestRunnableWeek(o.orgId);
  const run = week ? await getRun(o.orgId, week.id) : null;
  const newest = await getNewestImport(o.orgId);
  if (!week || !run || !newest) return { ok: false, error: "There are no lists to build from yet. Import this week's files first." };
  const built = await buildList(o.orgId, o.filters, week, run, o.now);
  if (built.included.length === 0) return { ok: false, error: "Nobody is left on this list after the players held back, so there is nothing to save." };
  const [row] = await sql<Array<{ id: string }>>`
    insert into promo_lists (org_id, name, week_id, filters, sentence, matched, included, held_back, codes, data_to, built_by_member_id, built_by_label, built_at)
    values (${o.orgId}, ${o.name}, ${week.id}, ${JSON.stringify(o.filters)}::jsonb, ${sentenceFor(o.filters, week.week)}, ${built.matched}, ${built.included.length},
      ${JSON.stringify(built.heldCounts)}::jsonb, array(select jsonb_array_elements_text(${JSON.stringify(built.included)}::jsonb)), ${newest.dataTo.toISOString()}::timestamptz,
      ${o.member.id}, ${o.member.displayName}, ${o.now.toISOString()}::timestamptz)
    returning id`;
  return { ok: true, id: row!.id };
}

export type ExportResult =
  | { ok: true; fileName: string; csv: string; codes: string[]; droppedSinceBuilt: number }
  | { ok: false; reason: "stale" | "no_run" | "product"; message: string };

/**
 * The file a list exports: player codes only. Refused when the import is stale. Every code is
 * put to promotable() again as things stand now, so the file never carries a player who has
 * been locked, or has withdrawn consent, since the list was saved.
 */
export async function exportList(orgId: string, list: SavedList, now: Date): Promise<ExportResult> {
  // A list for a product Londa never promotes does not leave, however it was saved (Phase 10A).
  // The operator's choice as it is now: a product switched off since the list was saved does not leave either.
  const refusal = list.filters.refusedProduct?.why ?? productRefusal(list.filters.product, await getPromo(orgId));
  if (refusal) return { ok: false, reason: "product", message: `This list cannot be exported. ${refusal}` };
  const freshness = freshnessOf(await getNewestImport(orgId), now);
  if (freshness.state === "stale" || freshness.state === "none") {
    return {
      ok: false,
      reason: "stale",
      message: `This list cannot be exported because the data is ${freshness.dataAgeDays ?? "many"} days old. A list is not sent on data older than ${LISTS_STALE_AFTER_DAYS} days. Import this week's files to continue.`,
    };
  }
  const week = await newestRunnableWeek(orgId);
  const run = week ? await getRun(orgId, week.id) : null;
  if (!week || !run) return { ok: false, reason: "no_run", message: "No week has been scored, so nobody's standing is known." };
  const decided = await decide(orgId, list.codes, week, run, now);
  const stamp = isoOfDay(localDayOf(list.dataTo));
  const slug = list.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "list";
  return {
    ok: true,
    fileName: `londa-${slug}-data-to-${stamp}.csv`,
    csv: `player_code\n${decided.included.map(csvCell).join("\n")}\n`,
    codes: decided.included,
    droppedSinceBuilt: decided.held.length,
  };
}

// The pilot's counts (ROADMAP.md Phase 13). Worked out in the operator's own scope, from its own
// records, and kept as numbers. The platform owner reads the numbers and never a player: the
// operator's own tables stay closed to Londa's side, as they are everywhere else.

import { inOrg } from "@/db/context";
import { sql } from "@/db/client";
import { getStanding } from "@/lib/billing/store";
import { NO_FIGURES, type PilotFigures } from "@/lib/pilot/words";
import { keepResults } from "@/lib/results/keep";
import { protectResults } from "@/lib/results/protect";
import { judgedTallies } from "@/lib/work/verdicts";

/** The counts are taken again when they are this old. */
export const RECOUNT_HOURS = 6;
/** The scored weeks the results are added up over: half a year, well past any pilot. */
const WEEKS = 26;

const day = (v: string | null): string | null => (v ? v.slice(0, 10) : null);

/** Counts everything the pilot's page and report show, and keeps it. Run inside the operator's scope. */
export async function countPilot(orgId: string, now: Date): Promise<PilotFigures> {
  const [[imports], kinds, mappings, [weeks], [rules], judged, keep, protect, [packs], [lists]] = await Promise.all([
    sql<Array<{ n: number; first: string | null; newest: string | null }>>`
      select count(*)::int as n, min(committed_at)::text as first, max(committed_at)::text as newest from imports where org_id = ${orgId} and status = 'committed'`,
    sql<Array<{ kind: string }>>`select distinct kind from imports where org_id = ${orgId} and status = 'committed' order by kind`,
    sql<Array<{ kind: string; mapping: Record<string, string | null>; reading: Record<string, unknown> | null; updated_at: string }>>`
      select kind, mapping, reading, updated_at::text as updated_at from import_mappings where org_id = ${orgId} order by kind`,
    sql<Array<{ n: number; first: string | null; newest: string | null }>>`
      select count(*)::int as n, min(week_id) as first, max(week_id) as newest from runs where org_id = ${orgId}`,
    sql<Array<{ version: number | null }>>`select max(version)::int as version from rule_sets where org_id = ${orgId}`,
    judgedTallies(orgId),
    keepResults(orgId, now, WEEKS),
    protectResults(orgId, WEEKS, now),
    sql<Array<{ made: number; signed: number }>>`select count(*)::int as made, count(signed_at)::int as signed from packs where org_id = ${orgId}`,
    sql<Array<{ built: number; exported: number }>>`select count(*)::int as built, count(*) filter (where export_count > 0)::int as exported from promo_lists where org_id = ${orgId}`,
  ]);
  const complete = keep.weeks.filter((w) => w.complete);
  const sum = <T,>(rows: readonly T[], pick: (row: T) => number) => rows.reduce((t, r) => t + pick(r), 0);
  const figures: PilotFigures = {
    imports: { committed: imports?.n ?? 0, first: day(imports?.first ?? null), newest: day(imports?.newest ?? null), kinds: kinds.map((k) => k.kind) },
    mappings: mappings.map((m) => ({ kind: m.kind, mapping: m.mapping, reading: m.reading, updatedAt: m.updated_at })),
    weeks: { scored: weeks?.n ?? 0, first: weeks?.first ?? null, newest: weeks?.newest ?? null },
    rules: { version: rules?.version ?? 1 },
    judged,
    keep: {
      days: keep.days,
      complete: complete.length,
      withComparison: complete.filter((w) => w.comparison.players > 0).length,
      open: { players: sum(complete, (w) => w.open.players), betAgain: sum(complete, (w) => w.open.betAgain), contacted: sum(complete, (w) => w.open.contacted) },
      comparison: { players: sum(complete, (w) => w.comparison.players), betAgain: sum(complete, (w) => w.comparison.betAgain) },
    },
    protect: {
      players: sum(protect, (w) => w.players), actedOn: sum(protect, (w) => w.actedOn), onTime: sum(protect, (w) => w.onTime), late: sum(protect, (w) => w.late),
      missed: sum(protect, (w) => w.missed), actions: sum(protect, (w) => w.actions),
    },
    packs: { made: packs?.made ?? 0, signed: packs?.signed ?? 0 },
    lists: { built: lists?.built ?? 0, exported: lists?.exported ?? 0 },
  };
  await sql`
    insert into pilot_figures (org_id, figures, counted_at) values (${orgId}, ${JSON.stringify(figures)}::jsonb, ${now.toISOString()}::timestamptz)
    on conflict (org_id) do update set figures = excluded.figures, counted_at = excluded.counted_at`;
  return figures;
}

/** The counts as last taken. For the platform owner, and for the operator itself. */
export async function getPilotFigures(orgId: string): Promise<{ figures: PilotFigures; countedAt: Date | null }> {
  const [row] = await sql<Array<{ figures: PilotFigures | string; counted_at: string }>>`select figures, counted_at from pilot_figures where org_id = ${orgId}`;
  if (!row) return { figures: NO_FIGURES, countedAt: null };
  const held = (typeof row.figures === "string" ? JSON.parse(row.figures) : row.figures) as Partial<PilotFigures>;
  return { figures: { ...NO_FIGURES, ...held }, countedAt: new Date(row.counted_at) };
}

/** The clockwork's part: an operator that has had a pilot has its counts taken again every few hours. Run inside the operator's scope. */
export async function pilotFor(orgId: string, now: Date): Promise<boolean> {
  const standing = await getStanding(orgId);
  if (!standing?.pilotStartedAt) return false;
  const [held] = await sql<Array<{ counted_at: string }>>`select counted_at from pilot_figures where org_id = ${orgId}`;
  if (held && now.getTime() - new Date(held.counted_at).getTime() < RECOUNT_HOURS * 3600_000) return false;
  await countPilot(orgId, now);
  return true;
}

/** Counted now, for the platform owner who asks. The counting itself runs as the operator's own work, and hands back numbers. */
export function countPilotFor(orgId: string, now: Date): Promise<PilotFigures> {
  return inOrg(orgId, () => countPilot(orgId, now));
}

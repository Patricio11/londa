// The preview of a rule change (ROADMAP.md Phase 8.1): the newest week scored again under the
// changed rules, with nothing written, set beside the lists as they stand.

import { sql } from "@/db/client";
import type { RuleSet } from "@/lib/engine/rules";
import type { SignalId } from "@/lib/engine/types";
import { ALL_SIGNALS } from "@/lib/rules/spec";
import { type RunStats, scoreWeek, weekFromId } from "@/lib/run/run";

export interface ListChange {
  before: number;
  after: number;
  /** Players who would join the list. */
  joining: number;
  /** Players who would leave it. */
  leaving: number;
}

export interface RulePreview {
  weekId: string;
  week: number;
  /** The version the stored lists were built with. */
  builtWithVersion: number;
  keep: ListChange;
  protect: ListChange;
  /** Players at Concern or Act now, who are locked out of promotion. */
  locked: ListChange;
  /** Every signal whose count would change. */
  signals: Array<{ signalId: SignalId; before: number; after: number }>;
}

function change(before: Set<string>, after: Set<string>): ListChange {
  let joining = 0;
  let leaving = 0;
  for (const code of after) if (!before.has(code)) joining += 1;
  for (const code of before) if (!after.has(code)) leaving += 1;
  return { before: before.size, after: after.size, joining, leaving };
}

/** Null when no week has been scored yet: there is nothing to compare with. */
export async function previewRules(orgId: string, rules: RuleSet): Promise<RulePreview | null> {
  const [run] = await sql<Array<{ id: string; week_id: string; rule_set_version: number; stats: RunStats }>>`
    select id, week_id, rule_set_version, stats from runs where org_id = ${orgId} order by as_of desc limit 1`;
  if (!run) return null;
  const week = weekFromId(run.week_id);

  const stored = await sql<Array<{ player_code: string; keep_level: string; protect_level: string }>>`
    select player_code, keep_level, protect_level from run_players where org_id = ${orgId} and run_id = ${run.id}`;
  // Read only: scoreWeek writes nothing, and the transaction gives it one steady view of the records.
  const scored = await sql.begin("read only", (tx) => scoreWeek(tx, orgId, week, rules));

  const pick = <T extends { player_code: string }>(rows: readonly T[], test: (r: T) => boolean) => new Set(rows.filter(test).map((r) => r.player_code));
  const harm = (level: string) => level === "concern" || level === "act_now";
  const signals: RulePreview["signals"] = [];
  for (const id of ALL_SIGNALS) {
    const before = run.stats.flaggedBySignal[id] ?? 0;
    const after = scored.stats.flaggedBySignal[id] ?? 0;
    if (before !== after) signals.push({ signalId: id, before, after });
  }
  return {
    weekId: week.id,
    week: week.week,
    builtWithVersion: run.rule_set_version,
    keep: change(pick(stored, (r) => r.keep_level !== "none"), pick(scored.playerRows, (r) => r.keep_level !== "none")),
    protect: change(pick(stored, (r) => r.protect_level !== "none"), pick(scored.playerRows, (r) => r.protect_level !== "none")),
    locked: change(pick(stored, (r) => harm(r.protect_level)), pick(scored.playerRows, (r) => harm(r.protect_level))),
    signals,
  };
}

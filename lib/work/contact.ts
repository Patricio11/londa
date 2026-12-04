// Whether a player may be marked contacted. The server action asks here, and so does the
// every-door test: this is one of the doors a player can leave by.

import { sql } from "@/db/client";
import { getRun } from "@/db/queries/work";
import { promotable } from "@/lib/guard/promotable";
import { loadStandings, type Standing, standingOf } from "@/lib/guard/standing";
import { parseWeekId } from "@/lib/week";

/** Where the player stands in that week's run, or null when they are not on the list asked for. */
export async function onList(orgId: string, weekId: string, code: string, list: "keep" | "protect", now: Date): Promise<Standing | null> {
  const week = parseWeekId(weekId);
  const run = week ? await getRun(orgId, weekId) : null;
  if (!week || !run) return null;
  const [row] = await sql<Array<{ keep_level: string; protect_level: string }>>`
    select keep_level, protect_level from run_players where org_id = ${orgId} and run_id = ${run.id} and player_code = ${code}`;
  if (!row || (list === "keep" ? row.keep_level : row.protect_level) === "none") return null;
  return standingOf(await loadStandings(orgId, { week, runId: run.id, now, code }), code);
}

/** Null when the contact may be recorded. Otherwise the sentence that says why not. Rule 1: the lock wins. */
export async function contactRefusal(orgId: string, weekId: string, code: string, now: Date): Promise<string | null> {
  const standing = await onList(orgId, weekId, code, "keep", now);
  if (!standing) return "This player is not on the Keep list for this week.";
  const answer = promotable(standing);
  if (answer.ok) return null;
  if (answer.reasons.every((r) => r === "not_promoted" || r === "comparison_group" || r === "no_marketing_consent") && answer.reasons.includes("not_promoted")) {
    return "This player plays only products this operator does not promote, such as casino games. An operator admin chooses what is promoted in Settings.";
  }
  if (answer.reasons.length === 1 && answer.reasons[0] === "comparison_group") {
    return "This player is in this week's comparison group, so a contact is not recorded this week.";
  }
  return answer.reasons.includes("no_marketing_consent") && answer.reasons.length === 1
    ? "This player has no marketing consent on record, so a contact cannot be recorded."
    : "This player is locked, so a contact cannot be recorded.";
}

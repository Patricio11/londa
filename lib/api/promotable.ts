// The lock, asked from outside (ROADMAP.md Phase 14). An operator's CRM or bonus engine asks
// before a promotion goes out: may this player be promoted to? The answer comes from the same
// place every list and export in Londa asks, promotable() over the player's standing (Rule 1),
// so nothing can be promoted to through this door that could not be through the others. It is a
// door in lib/guard/doors.ts, and the every-door test walks it.

import { getRun } from "@/db/queries/work";
import { type LockReason, promotable } from "@/lib/guard/promotable";
import { loadStandings } from "@/lib/guard/standing";
import { type Week, weekAt } from "@/lib/week";

/** Why not. A lock's reason, or one of two that belong to this door alone. */
export type AskReason = LockReason | "unknown_player" | "lists_not_current";

export interface Answer {
  player: string;
  promotable: boolean;
  /** Empty when the player may be promoted to. */
  reasons: AskReason[];
}

export const REASON_WORDS: Record<AskReason, string> = {
  protect_concern: "On Protect at Concern",
  protect_act_now: "On Protect at Act now",
  self_excluded: "Self-excluded",
  on_break: "On a cooling-off break",
  under_review: "Under review",
  no_marketing_consent: "No marketing consent on record",
  comparison_group: "In this week's comparison group",
  not_promoted: "Plays nothing this operator promotes",
  unknown_player: "Londa holds no player with this code",
  lists_not_current: "This week's lists have not been made, so nobody can be cleared",
};

export interface Asked {
  week: Week;
  /** False when this week's lists have not been made: every answer is then no. */
  current: boolean;
  answers: Answer[];
}

/** A player code as an operator's system may send it: one line of ordinary characters. */
export const isCode = (v: unknown): v is string => typeof v === "string" && v.length >= 1 && v.length <= 100 && /^[\x21-\x7e]+$/.test(v);

/**
 * Answers for each code, in the order asked. A player Londa does not know, or any player while
 * this week's lists have not been made, is never cleared: what is not known is not permission.
 */
export async function askPromotable(orgId: string, codes: readonly string[], now: Date): Promise<Asked> {
  const week = weekAt(now);
  const run = await getRun(orgId, week.id);
  // One player is read alone; several are read with everyone, in one query.
  const standings = await loadStandings(orgId, { week, runId: run?.id ?? null, now, code: codes.length === 1 ? codes[0] : undefined });
  const answers = codes.map((player): Answer => {
    const standing = standings.get(player);
    if (!standing) return { player, promotable: false, reasons: ["unknown_player"] };
    const answer = promotable(standing);
    const reasons: AskReason[] = answer.ok ? [] : [...answer.reasons];
    if (!run) reasons.push("lists_not_current");
    return { player, promotable: reasons.length === 0, reasons };
  });
  return { week, current: run !== null, answers };
}

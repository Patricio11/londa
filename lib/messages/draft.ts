// The drafts a player's page may show. A Keep draft is a way of reaching a player, so it is a
// door (lib/guard/doors.ts): it asks the same rule as Mark contacted, and a player who may not
// be contacted has no draft.

import { sql } from "@/db/client";
import { getRun } from "@/db/queries/work";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import { KEEP_SIGNALS, type KeepSignalId, type Values } from "@/lib/engine/types";
import { loadLanguages } from "@/lib/messages/store";
import { type DraftText, keepDraft, keepDraftTexts } from "@/lib/messages/templates";
import { contactRefusal } from "@/lib/work/contact";

export interface KeepDraft {
  signalId: KeepSignalId;
  reason: string;
  /** The English draft with its tokens filled, or why there is none. */
  text: string | null;
  why: string | null;
  /** The draft in every language in use, English first. Empty when there is no draft. */
  texts: DraftText[];
}

/** The Keep drafts for one player in one week. Empty when the player may not be contacted. */
export async function keepDraftsFor(orgId: string, weekId: string, code: string, operator: string, now: Date): Promise<KeepDraft[]> {
  if ((await contactRefusal(orgId, weekId, code, now)) !== null) return [];
  const run = await getRun(orgId, weekId);
  if (!run) return [];
  const flags = await sql<Array<{ signal_id: string; values: Values }>>`
    select signal_id, "values" from flags
    where org_id = ${orgId} and run_id = ${run.id} and player_code = ${code} and list = 'keep' and not silenced
    order by signal_id`;
  const languages = await loadLanguages();
  return flags
    .filter((f): f is { signal_id: KeepSignalId; values: Values } => (KEEP_SIGNALS as readonly string[]).includes(f.signal_id))
    .map((f) => {
      const draft = keepDraft(f.signal_id, f.values, operator, "en");
      return {
        signalId: f.signal_id, reason: SIGNAL_NAME[f.signal_id], text: draft.ok ? draft.text : null, why: draft.ok ? null : draft.why,
        texts: draft.ok ? keepDraftTexts(f.signal_id, f.values, operator, languages) : [],
      };
    });
}

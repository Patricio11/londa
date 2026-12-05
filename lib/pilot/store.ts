// What was agreed with a pilot operator and what it answered (ROADMAP.md Phase 13). The platform
// owner writes it; the database holds that line (migration 0024).

import { sql } from "@/db/client";
import { NO_RECORD, type PilotRecord } from "@/lib/pilot/words";

interface Row {
  dpa_signed_on: string | null; dpa_signed_by: string | null; dpa_for_londa: string | null; dpa_kept_at: string | null; board_asks: string | null; hours_saved: string | null;
  would_pay: string | null; decision: "yes" | "no" | null; decision_note: string | null; decision_on: string | null; updated_at: string; updated_by_label: string;
}

export async function getPilotRecord(orgId: string): Promise<PilotRecord & { updatedAt: Date | null; updatedBy: string | null }> {
  const [r] = await sql<Row[]>`
    select dpa_signed_on::text as dpa_signed_on, dpa_signed_by, dpa_for_londa, dpa_kept_at, board_asks, hours_saved, would_pay, decision, decision_note, decision_on::text as decision_on, updated_at, updated_by_label
    from pilot_records where org_id = ${orgId}`;
  if (!r) return { ...NO_RECORD, updatedAt: null, updatedBy: null };
  return {
    dpaSignedOn: r.dpa_signed_on, dpaSignedBy: r.dpa_signed_by, dpaForLonda: r.dpa_for_londa, dpaKeptAt: r.dpa_kept_at, boardAsks: r.board_asks, hoursSaved: r.hours_saved,
    wouldPay: r.would_pay, decision: r.decision, decisionNote: r.decision_note, decisionOn: r.decision_on, updatedAt: new Date(r.updated_at), updatedBy: r.updated_by_label,
  };
}

/** Writes the fields given and leaves the others as they are. */
export async function savePilotRecord(orgId: string, fields: Partial<PilotRecord>, by: string, now: Date): Promise<void> {
  const next = { ...(await getPilotRecord(orgId)), ...fields };
  const at = now.toISOString();
  await sql`
    insert into pilot_records (org_id, dpa_signed_on, dpa_signed_by, dpa_for_londa, dpa_kept_at, board_asks, hours_saved, would_pay, decision, decision_note, decision_on, updated_at, updated_by_label)
    values (${orgId}, ${next.dpaSignedOn}::date, ${next.dpaSignedBy}, ${next.dpaForLonda}, ${next.dpaKeptAt}, ${next.boardAsks}, ${next.hoursSaved}, ${next.wouldPay}, ${next.decision}, ${next.decisionNote},
      ${next.decisionOn}::date, ${at}::timestamptz, ${by})
    on conflict (org_id) do update set dpa_signed_on = excluded.dpa_signed_on, dpa_signed_by = excluded.dpa_signed_by, dpa_for_londa = excluded.dpa_for_londa, dpa_kept_at = excluded.dpa_kept_at,
      board_asks = excluded.board_asks, hours_saved = excluded.hours_saved, would_pay = excluded.would_pay, decision = excluded.decision, decision_note = excluded.decision_note,
      decision_on = excluded.decision_on, updated_at = excluded.updated_at, updated_by_label = excluded.updated_by_label`;
}

/** What "kept" means for an operator, as agreed. Written on the operator's own line in the registry. */
export async function saveKeptDays(orgId: string, days: number, note: string, by: string, now: Date): Promise<void> {
  await sql`update orgs set kept_days = ${days}, kept_note = ${note}, kept_agreed_at = ${now.toISOString()}::timestamptz, kept_agreed_by = ${by} where id = ${orgId}`;
}

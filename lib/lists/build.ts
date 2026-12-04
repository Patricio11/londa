// The promo list builder (ROADMAP.md Phase 5.3). Filters choose the candidates. promotable()
// decides who of them may be on the list. Everyone it refuses is held back, with the reason.

import { sql } from "@/db/client";
import type { RunRecord } from "@/db/queries/work";
import { LOCK_REASONS, type LockReason } from "@/lib/guard/promotable";
import { loadStandings, refusals, standingOf } from "@/lib/guard/standing";
import type { Week } from "@/lib/week";

export * from "@/lib/lists/filters";
import { type ListFilters, productRefusal } from "@/lib/lists/filters";
import { getPromo } from "@/lib/guard/promo-store";

export interface HeldBack {
  code: string;
  reasons: readonly LockReason[];
}

export interface BuiltList {
  /** Everyone the filters matched. */
  matched: number;
  /** The players who may be promoted to, in code order. */
  included: string[];
  /** Everyone promotable() refused, with every reason it gave. */
  held: HeldBack[];
  /** Refusals counted by reason. A player refused for two reasons is counted under both. */
  heldCounts: Partial<Record<LockReason, number>>;
}

async function candidates(orgId: string, f: ListFilters, run: RunRecord): Promise<string[]> {
  const product = f.product === "any" ? null : f.product;
  const level = f.level === "any" ? null : f.level;
  const days = f.source === "active30" ? 30 : 90;
  const rows =
    f.source === "keep"
      ? await sql<Array<{ player_code: string }>>`
          select rp.player_code from run_players rp
          left join player_facts pf on pf.org_id = rp.org_id and pf.player_code = rp.player_code
          where rp.org_id = ${orgId} and rp.run_id = ${run.id} and rp.keep_level <> 'none'
            and (${level}::text is null or rp.keep_level = ${level})
            and (${product}::text is null or ${product} = any(pf.products))
          order by rp.player_code`
      : f.source === "all"
        ? await sql<Array<{ player_code: string }>>`
            select p.player_code from players p
            left join player_facts pf on pf.org_id = p.org_id and pf.player_code = p.player_code
            where p.org_id = ${orgId} and (${product}::text is null or ${product} = any(pf.products))
            order by p.player_code`
        : await sql<Array<{ player_code: string }>>`
            select pf.player_code from player_facts pf
            where pf.org_id = ${orgId} and pf.last_active_day > ${run.asOf}::date - ${days}::int
              and (${product}::text is null or ${product} = any(pf.products))
            order by pf.player_code`;
  return rows.map((r) => r.player_code);
}

/** Splits a set of codes into those who may be promoted to and those held back. This is the only place a list is decided. */
export async function decide(orgId: string, codes: readonly string[], week: Week, run: RunRecord, now: Date): Promise<BuiltList> {
  const standings = await loadStandings(orgId, { week, runId: run.id, now });
  const included: string[] = [];
  const held: HeldBack[] = [];
  const heldCounts: Partial<Record<LockReason, number>> = {};
  for (const code of codes) {
    const reasons = refusals(standingOf(standings, code));
    if (reasons.length === 0) included.push(code);
    else {
      held.push({ code, reasons });
      for (const r of reasons) heldCounts[r] = (heldCounts[r] ?? 0) + 1;
    }
  }
  // Locked players first, then those held back only for want of consent: the panel shows the top of this list.
  const onlyConsent = (h: HeldBack) => (h.reasons.every((r) => r === "no_marketing_consent") ? 1 : 0);
  held.sort((a, b) => onlyConsent(a) - onlyConsent(b));
  return { matched: codes.length, included, held, heldCounts };
}

export async function buildList(orgId: string, filters: ListFilters, week: Week, run: RunRecord, now: Date): Promise<BuiltList> {
  // A list for a product this operator does not promote has nobody on it, whoever asks (Phase 10A.6).
  if (productRefusal(filters.product, await getPromo(orgId))) return { matched: 0, included: [], held: [], heldCounts: {} };
  return decide(orgId, await candidates(orgId, filters, run), week, run, now);
}

/** Held-back counts in the fixed order of the reasons, leaving out the ones with nobody. */
export function heldLines(counts: Partial<Record<string, number>>): Array<{ reason: LockReason; count: number }> {
  return LOCK_REASONS.filter((r) => (counts[r] ?? 0) > 0).map((r) => ({ reason: r, count: counts[r]! }));
}

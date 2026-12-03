// The promo list builder (ROADMAP.md Phase 5.3). Filters choose the candidates. promotable()
// decides who of them may be on the list. Everyone it refuses is held back, with the reason.

import { sql } from "@/db/client";
import type { RunRecord } from "@/db/queries/work";
import { LOCK_REASONS, type LockReason } from "@/lib/guard/promotable";
import { loadStandings, refusals, standingOf } from "@/lib/guard/standing";
import type { Week } from "@/lib/week";

export const LIST_SOURCES = ["keep", "active30", "active90", "all"] as const;
export type ListSource = (typeof LIST_SOURCES)[number];
export const LIST_PRODUCTS = ["any", "sports", "lucky_numbers"] as const;
export type ListProduct = (typeof LIST_PRODUCTS)[number];
export const LIST_LEVELS = ["any", "likely", "very_likely"] as const;
export type ListLevel = (typeof LIST_LEVELS)[number];

export interface ListFilters {
  source: ListSource;
  product: ListProduct;
  /** Only read when the source is the Keep list. */
  level: ListLevel;
}

export const SOURCE_LABEL: Record<ListSource, string> = {
  keep: "On this week's Keep list",
  active30: "Active in the last 30 days",
  active90: "Active in the last 90 days",
  all: "Every player in the file",
};
export const PRODUCT_LABEL: Record<ListProduct, string> = { any: "Any product", sports: "Sports", lucky_numbers: "Lucky numbers" };
export const LEVEL_LABEL: Record<ListLevel, string> = { any: "Likely and Very likely", likely: "Likely only", very_likely: "Very likely only" };

const pick = <T extends string>(allowed: readonly T[], value: string | undefined): T => allowed.find((a) => a === value) ?? allowed[0]!;

/** Filters come from the address or a form. Anything not on the fixed lists falls back to the first choice. */
export function parseFilters(q: { source?: string; product?: string; level?: string }): ListFilters {
  const source = pick(LIST_SOURCES, q.source);
  return { source, product: pick(LIST_PRODUCTS, q.product), level: source === "keep" ? pick(LIST_LEVELS, q.level) : "any" };
}

/** The filters as one sentence, kept with a saved list so it can be read without the builder. */
export function sentenceFor(f: ListFilters, weekNumber: number): string {
  const who =
    f.source === "keep"
      ? `Players on the Keep list for Week ${weekNumber}${f.level === "any" ? "" : f.level === "likely" ? " at Likely" : " at Very likely"}`
      : f.source === "all"
        ? "Every player in the players file"
        : `Players active in the ${f.source === "active30" ? 30 : 90} days before the data ends`;
  const product = f.product === "any" ? "" : ` who have bet on ${f.product === "sports" ? "sports" : "lucky numbers"}`;
  return `${who}${product}.`;
}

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
  return decide(orgId, await candidates(orgId, filters, run), week, run, now);
}

/** Held-back counts in the fixed order of the reasons, leaving out the ones with nobody. */
export function heldLines(counts: Partial<Record<string, number>>): Array<{ reason: LockReason; count: number }> {
  return LOCK_REASONS.filter((r) => (counts[r] ?? 0) > 0).map((r) => ({ reason: r, count: counts[r]! }));
}

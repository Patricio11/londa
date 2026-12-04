// The product journey (ROADMAP.md Phase 10A.4) for the player timeline. Pure: the player model's
// days in, the entries out.

import { GROUP_LABEL, groupOf, PRODUCT_LABEL, type ProductGroup, productOf } from "@/lib/engine/products";
import { formatRands } from "@/lib/format";
import { dayFromIso, startOfLocalDay, weekOfDay } from "@/lib/week";

export interface PlayDayRow { day: string; by_product: Record<string, { stake?: number }> }

const groupWords = (g: ProductGroup) => (g === "casino" ? "casino games" : g === "numbers" ? "lucky numbers" : GROUP_LABEL[g].toLowerCase());

/**
 * The product journey (Phase 10A.4): the first day the player played each product, and each week
 * most of their stake moved to another kind of game. Read from the player model's days.
 */
export function playJourney(days: readonly PlayDayRow[]): Array<{ at: Date; what: string; note: string | null }> {
  const out: Array<{ at: Date; what: string; note: string | null }> = [];
  const seen = new Set<string>();
  const weeks = new Map<string, { monday: number; byGroup: Map<ProductGroup, number> }>();
  for (const d of [...days].sort((a, b) => a.day.localeCompare(b.day))) {
    const day = dayFromIso(d.day);
    for (const [product, totals] of Object.entries(d.by_product)) {
      const p = productOf(product);
      if (!seen.has(p)) {
        seen.add(p);
        if (seen.size > 1) out.push({ at: startOfLocalDay(day), what: `First played ${PRODUCT_LABEL[p].toLowerCase()}`, note: `A new kind of play for this player: ${groupWords(groupOf(p))}.` });
      }
      const week = weekOfDay(day);
      const w = weeks.get(week.id) ?? { monday: week.monday, byGroup: new Map() };
      w.byGroup.set(groupOf(p), (w.byGroup.get(groupOf(p)) ?? 0) + Number(totals.stake ?? 0));
      weeks.set(week.id, w);
    }
  }
  // The week the stake moved: most of a week's stake on a different kind of game from the last week played.
  let was: ProductGroup | null = null;
  for (const w of [...weeks.values()].sort((a, b) => a.monday - b.monday)) {
    const total = [...w.byGroup.values()].reduce((s, c) => s + c, 0);
    if (total <= 0) continue;
    const [top, cents] = [...w.byGroup.entries()].sort((a, b) => b[1] - a[1])[0]!;
    if (cents < total / 2) continue;
    if (was !== null && top !== was) {
      out.push({
        at: startOfLocalDay(w.monday),
        what: `Most of the stake moved from ${groupWords(was)} to ${groupWords(top)}`,
        note: `${Math.round((cents / total) * 100)}% of the week's stake, ${formatRands(cents)}, went on ${groupWords(top)}.`,
      });
    }
    was = top;
  }
  return out;
}


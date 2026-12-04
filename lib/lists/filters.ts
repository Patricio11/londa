// The list builder's filters: the fixed choices, their words, and the sentence they make. Plain
// data with no database in it, so a screen in the browser can read it too.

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

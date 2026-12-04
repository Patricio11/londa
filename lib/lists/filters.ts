// The list builder's filters: the fixed choices, their words, and the sentence they make. Plain
// data with no database in it, so a screen in the browser can read it too.

import { isProduct, PRODUCT_LABEL as GAME_LABEL, type Product } from "@/lib/engine/products";
import { DEFAULT_PROMO, PROMO_PRODUCTS, type PromoSettings, whyNotPromoted } from "@/lib/guard/promoted";

export const LIST_SOURCES = ["keep", "active30", "active90", "all"] as const;
export type ListSource = (typeof LIST_SOURCES)[number];
/**
 * Every product a promotion could be for. Which of them this operator promotes is its own choice
 * (lib/guard/promoted.ts): the builder offers only those, and refuses the rest (Phase 10A.6).
 */
export const LIST_PRODUCTS = ["any", ...PROMO_PRODUCTS] as readonly ["any", ...Product[]];
export type ListProduct = "any" | Product;
/** The product choices for this operator: any, then what it promotes. */
export const listProductsFor = (promo: PromoSettings): ListProduct[] => ["any", ...PROMO_PRODUCTS.filter((p) => promo.on.includes(p))];
export const LIST_LEVELS = ["any", "likely", "very_likely"] as const;
export type ListLevel = (typeof LIST_LEVELS)[number];

export interface ListFilters {
  source: ListSource;
  product: ListProduct;
  /** Only read when the source is the Keep list. */
  level: ListLevel;
}

/** Filters, and a product someone asked for that a promotion may never be for. */
export interface ParsedFilters extends ListFilters {
  /** Set when the address or form named a product Londa never promotes. The list is built for any product, and the request is refused. */
  refusedProduct?: { id: string; product: string; why: string };
}

export const SOURCE_LABEL: Record<ListSource, string> = {
  keep: "On this week's Keep list",
  active30: "Active in the last 30 days",
  active90: "Active in the last 90 days",
  all: "Every player in the file",
};
export const PRODUCT_LABEL: Record<ListProduct, string> = { any: "Any product", ...GAME_LABEL };
export const LEVEL_LABEL: Record<ListLevel, string> = { any: "Likely and Very likely", likely: "Likely only", very_likely: "Very likely only" };

const pick = <T extends string>(allowed: readonly T[], value: string | undefined): T => allowed.find((a) => a === value) ?? allowed[0]!;

/**
 * Filters come from the address or a form. Anything not on the fixed lists falls back to the first
 * choice. A product this operator does not promote is refused: the list is for any product instead.
 */
export function parseFilters(q: { source?: string; product?: string; level?: string }, promo: PromoSettings = DEFAULT_PROMO): ParsedFilters {
  const source = pick(LIST_SOURCES, q.source);
  const why = isProduct(q.product) ? whyNotPromoted(q.product, promo) : null;
  const product: ListProduct = isProduct(q.product) && !why ? q.product : "any";
  const filters: ParsedFilters = { source, product, level: source === "keep" ? pick(LIST_LEVELS, q.level) : "any" };
  if (why) filters.refusedProduct = { id: q.product!, product: GAME_LABEL[q.product as Product], why };
  return filters;
}

/** Null when a promotion may be for this product. Otherwise why not. A saved list read back passes here before it leaves. */
export function productRefusal(product: string, promo: PromoSettings = DEFAULT_PROMO): string | null {
  if (product === "any") return null;
  return isProduct(product) ? whyNotPromoted(product, promo) : "A promo list is for a product Londa knows.";
}

/** The filters as one sentence, kept with a saved list so it can be read without the builder. */
export function sentenceFor(f: ListFilters, weekNumber: number): string {
  const who =
    f.source === "keep"
      ? `Players on the Keep list for Week ${weekNumber}${f.level === "any" ? "" : f.level === "likely" ? " at Likely" : " at Very likely"}`
      : f.source === "all"
        ? "Every player in the players file"
        : `Players active in the ${f.source === "active30" ? 30 : 90} days before the data ends`;
  const product = f.product === "any" ? "" : ` who have bet on ${PRODUCT_LABEL[f.product].toLowerCase()}`;
  return `${who}${product}.`;
}

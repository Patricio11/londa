// What a player plays (ROADMAP.md Phase 10A). Every product an operator's file may name, the group
// it belongs to, and the two facts the rest of Londa asks of it: does it run on a schedule (a
// fixture, a race, a draw), and may it ever be promoted. Pure: no database, no clock.

export const PRODUCTS = ["sports", "horse_racing", "lucky_numbers", "virtual_sports", "slots", "live_casino", "table_games", "crash_instant", "other"] as const;
export type Product = (typeof PRODUCTS)[number];

export const PRODUCT_GROUPS = ["betting", "numbers", "casino", "other"] as const;
export type ProductGroup = (typeof PRODUCT_GROUPS)[number];

export const PRODUCT_LABEL: Record<Product, string> = {
  sports: "Sports",
  horse_racing: "Horse racing",
  lucky_numbers: "Lucky numbers",
  virtual_sports: "Virtual sports",
  slots: "Slots",
  live_casino: "Live casino",
  table_games: "Table games",
  crash_instant: "Crash and instant games",
  other: "Other",
};

export const GROUP_LABEL: Record<ProductGroup, string> = {
  betting: "Betting",
  numbers: "Numbers",
  casino: "Casino",
  other: "Other",
};

export const GROUP_OF: Record<Product, ProductGroup> = {
  sports: "betting",
  horse_racing: "betting",
  virtual_sports: "betting",
  lucky_numbers: "numbers",
  slots: "casino",
  live_casino: "casino",
  table_games: "casino",
  crash_instant: "casino",
  other: "other",
};

/**
 * Products that run on a schedule a player can keep a habit with: a fixture, a race meeting, a
 * draw. K6 (missed the usual) and the market calendar read only these.
 */
export const SCHEDULED: ReadonlySet<Product> = new Set(["sports", "horse_racing", "lucky_numbers"]);

// Which products a promotion may be for is each operator's choice: lib/guard/promoted.ts.

export function isProduct(value: unknown): value is Product {
  return typeof value === "string" && (PRODUCTS as readonly string[]).includes(value);
}

/** Anything a file calls a product that Londa does not know is "other". */
export function productOf(value: string | null | undefined): Product {
  return isProduct(value) ? value : "other";
}

export const groupOf = (value: string | null | undefined): ProductGroup => GROUP_OF[productOf(value)];
export const isCasino = (value: string | null | undefined): boolean => groupOf(value) === "casino";
export const isScheduled = (value: string | null | undefined): boolean => SCHEDULED.has(productOf(value));


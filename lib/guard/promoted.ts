// What an operator promotes (ROADMAP.md Phase 10A.6, the owner's decision of 2026-12-04). Each
// operator chooses the products a promotion may be for. Sports, horse racing and lucky numbers
// are the operator admin's own switches. Casino products and virtual sports are switched on only
// after the platform owner grants it, which waits on Legal question 5. Pure: no database.

import { GROUP_OF, isProduct, PRODUCT_LABEL, type Product, productOf } from "@/lib/engine/products";

/** Products an operator admin switches on and off alone. */
export const OWN_SWITCH: readonly Product[] = ["sports", "horse_racing", "lucky_numbers"];
/** Products that need the platform owner's grant before they can be switched on. */
export const NEEDS_GRANT: readonly Product[] = ["virtual_sports", "slots", "live_casino", "table_games", "crash_instant"];
/** Every product a promotion could ever be for, in the order the screens show them. "Other" never. */
export const PROMO_PRODUCTS: readonly Product[] = [...OWN_SWITCH, ...NEEDS_GRANT];

export interface PromoSettings {
  /** Products switched on. */
  on: Product[];
  /** Products the platform owner granted. Only these of NEEDS_GRANT may be on. */
  granted: Product[];
}

export const DEFAULT_PROMO: PromoSettings = { on: [...OWN_SWITCH], granted: [] };
/** Every product allowed: for reading a saved list back as it was saved. Never for deciding. */
export const READ_BACK: PromoSettings = { on: [...PROMO_PRODUCTS], granted: [...NEEDS_GRANT] };

export const needsGrant = (p: Product): boolean => NEEDS_GRANT.includes(p);

/** Settings as stored, read safely: unknown products dropped, and nothing on that needs a grant it lacks. */
export function readPromo(stored: unknown): PromoSettings {
  const s = (stored ?? {}) as { on?: unknown; granted?: unknown };
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((p): p is Product => isProduct(p) && PROMO_PRODUCTS.includes(p)) : []);
  const granted = list(s.granted).filter(needsGrant);
  const on = Array.isArray(s.on) ? list(s.on).filter((p) => !needsGrant(p) || granted.includes(p)) : [...OWN_SWITCH];
  return { on: PROMO_PRODUCTS.filter((p) => on.includes(p)), granted: PROMO_PRODUCTS.filter((p) => granted.includes(p)) };
}

/** The products this operator promotes, in screen order. */
export const promoted = (s: PromoSettings): Product[] => PROMO_PRODUCTS.filter((p) => s.on.includes(p));

/** Why a promotion cannot be for this product, in a sentence. Null when it can. */
export function whyNotPromoted(value: string | null | undefined, s: PromoSettings, operator = "This operator"): string | null {
  const product = productOf(value);
  if (s.on.includes(product)) return null;
  const label = PRODUCT_LABEL[product];
  if (product === "other") return "A promotion needs a named product.";
  if (needsGrant(product) && !s.granted.includes(product)) {
    const what = GROUP_OF[product] === "casino" ? `${label} is a casino product.` : `${label} needs a grant.`;
    return `${what} Londa promotes it only after the platform owner grants it, which waits on the attorney's answer on casino games.`;
  }
  return `${operator} does not promote ${label.toLowerCase()}. An operator admin can switch it on in Settings.`;
}

/** True when a player has played, and nothing they played is promoted by this operator. */
export function playsNothingPromoted(products: readonly string[], s: PromoSettings): boolean {
  return products.length > 0 && !products.some((p) => s.on.includes(productOf(p)));
}

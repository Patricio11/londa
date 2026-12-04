// Phase 10A.3 and 10A.6: no draft offers free spins or names a casino game, whatever is switched
// on. A promo list is only for a product the operator promotes, and a casino product only after
// the platform owner's grant. This reads every template in every language.

import { describe, expect, it } from "vitest";
import { PRODUCTS, isCasino } from "@/lib/engine/products";
import { DEFAULT_PROMO, OWN_SWITCH, playsNothingPromoted, promoted, readPromo, whyNotPromoted } from "@/lib/guard/promoted";
import { KEEP_SIGNALS } from "@/lib/engine/types";
import { listProductsFor, parseFilters, productRefusal, sentenceFor } from "@/lib/lists/filters";
import { keepTemplate, LANGUAGES, saferTemplate } from "@/lib/messages/templates";

const CASINO_WORDS = /free\s*spin|spins|slot|casino|roulette|blackjack|baccarat|poker|crash game|jackpot|aviator|free\s*bet|bonus\s*spin/i;

describe("no promotion for a casino game", () => {
  it("no draft in any language offers free spins or names a casino game", () => {
    let read = 0;
    for (const language of LANGUAGES) {
      for (const id of KEEP_SIGNALS) {
        const text = keepTemplate(id, language.id);
        if (text === null) continue;
        read += 1;
        expect(text, `${language.id} ${id}`).not.toMatch(CASINO_WORDS);
      }
      const safer = saferTemplate(language.id);
      if (safer) expect(safer, `${language.id} safer`).not.toMatch(CASINO_WORDS);
    }
    expect(read).toBe(KEEP_SIGNALS.length); // English is the one reviewed language, and every draft was read
  });

  it("by default a promo list can only be for sport, horse racing or lucky numbers", () => {
    expect(listProductsFor(DEFAULT_PROMO)).toEqual(["any", "sports", "horse_racing", "lucky_numbers"]);
    expect(promoted(DEFAULT_PROMO)).toEqual(OWN_SWITCH);
    for (const p of PRODUCTS.filter((x) => isCasino(x) || x === "virtual_sports")) {
      const asked = parseFilters({ source: "keep", product: p });
      expect(asked.product, p).toBe("any");
      expect(asked.refusedProduct?.why, p).toBeTruthy();
      expect(productRefusal(p), p).toBeTruthy();
    }
    expect(parseFilters({ product: "slots" }).refusedProduct?.why).toContain("casino product");
    expect(parseFilters({ product: "horse_racing" }).refusedProduct).toBeUndefined();
    expect(sentenceFor({ source: "active30", product: "horse_racing", level: "any" }, 49)).toBe(
      "Players active in the 30 days before the data ends who have bet on horse racing.",
    );
  });
});

describe("the operator chooses what it promotes (Phase 10A.6)", () => {
  it("switches its own products off, and a list for one is then refused", () => {
    const noRacing = readPromo({ on: ["sports", "lucky_numbers"], granted: [] });
    expect(listProductsFor(noRacing)).toEqual(["any", "sports", "lucky_numbers"]);
    expect(parseFilters({ product: "horse_racing" }, noRacing).refusedProduct?.why).toContain("An operator admin can switch it on in Settings");
    expect(productRefusal("horse_racing", noRacing)).toBeTruthy();
  });

  it("cannot switch a casino product on without a grant, however it is stored", () => {
    const forged = readPromo({ on: ["sports", "slots", "crash_instant"], granted: ["crash_instant"] });
    expect(forged.on).toEqual(["sports", "crash_instant"]);
    expect(whyNotPromoted("slots", forged)).toContain("platform owner grants it");
    expect(whyNotPromoted("crash_instant", forged)).toBeNull();
    expect(whyNotPromoted("other", forged)).toBeTruthy();
    // Junk is read as nothing granted, and a missing setting as the usual three.
    expect(readPromo({ on: ["poker"], granted: ["sports", 7] })).toEqual({ on: [], granted: [] });
    expect(readPromo(null)).toEqual(DEFAULT_PROMO);
  });

  it("with a grant switched on, a list for that casino product is allowed", () => {
    const slots = readPromo({ on: ["sports", "slots"], granted: ["slots"] });
    expect(parseFilters({ product: "slots" }, slots)).toEqual({ source: "keep", product: "slots", level: "any" });
    expect(listProductsFor(slots)).toEqual(["any", "sports", "slots"]);
  });

  it("holds back a player who plays nothing the operator promotes", () => {
    expect(playsNothingPromoted(["slots"], DEFAULT_PROMO)).toBe(true);
    expect(playsNothingPromoted(["virtual_sports"], DEFAULT_PROMO)).toBe(true);
    expect(playsNothingPromoted(["slots", "sports"], DEFAULT_PROMO)).toBe(false);
    expect(playsNothingPromoted(["other"], DEFAULT_PROMO)).toBe(true);
    expect(playsNothingPromoted([], DEFAULT_PROMO)).toBe(false);
    const slots = readPromo({ on: ["slots"], granted: ["slots"] });
    expect(playsNothingPromoted(["slots"], slots)).toBe(false);
    expect(playsNothingPromoted(["sports"], slots)).toBe(true);
    for (const p of PRODUCTS.filter(isCasino)) expect(playsNothingPromoted([p], DEFAULT_PROMO), p).toBe(true);
  });
});

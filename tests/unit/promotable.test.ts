import { describe, expect, it } from "vitest";
import { promotable, UNKNOWN_STANDING, type PlayerStanding } from "@/lib/guard/promotable";

const clear: PlayerStanding = {
  protectLevel: "none",
  selfExcluded: false,
  onBreak: false,
  underReview: false,
  marketingOptIn: true,
  inComparisonGroup: false,
  notPromoted: false,
};

describe("promotable: the lock wins", () => {
  it("allows a player with consent and nothing against them", () => {
    expect(promotable(clear)).toEqual({ ok: true });
  });

  it("allows a player at Watch: one marker does not lock", () => {
    expect(promotable({ ...clear, protectLevel: "watch" })).toEqual({ ok: true });
  });

  it.each([
    [{ protectLevel: "concern" } as const, "protect_concern"],
    [{ protectLevel: "act_now" } as const, "protect_act_now"],
    [{ selfExcluded: true }, "self_excluded"],
    [{ onBreak: true }, "on_break"],
    [{ underReview: true }, "under_review"],
    [{ marketingOptIn: false }, "no_marketing_consent"],
    [{ inComparisonGroup: true }, "comparison_group"],
    [{ notPromoted: true }, "not_promoted"],
  ])("refuses %o with the reason %s", (change, reason) => {
    expect(promotable({ ...clear, ...change })).toEqual({ ok: false, reasons: [reason] });
  });

  it("gives every reason when several apply", () => {
    const result = promotable({ ...clear, protectLevel: "act_now", onBreak: true, marketingOptIn: false });
    expect(result).toEqual({ ok: false, reasons: ["protect_act_now", "on_break", "no_marketing_consent"] });
  });

  it("knows a player who plays nothing promoted, and not one who mixes casino games with betting", async () => {
    const { playsNothingPromoted, DEFAULT_PROMO } = await import("@/lib/guard/promoted");
    expect(playsNothingPromoted(["slots"], DEFAULT_PROMO)).toBe(true);
    expect(playsNothingPromoted(["slots", "crash_instant", "virtual_sports"], DEFAULT_PROMO)).toBe(true);
    expect(playsNothingPromoted(["slots", "sports"], DEFAULT_PROMO)).toBe(false);
    expect(playsNothingPromoted([], DEFAULT_PROMO)).toBe(false);
  });

  it("never treats a missing record as permission", () => {
    expect(promotable(UNKNOWN_STANDING).ok).toBe(false);
  });
});

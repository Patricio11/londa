import { describe, expect, it } from "vitest";
import { COMPARISON_SHARE_PCT, comparisonBucket, drawnForComparison } from "@/lib/guard/comparison";
import { promotable, UNKNOWN_STANDING } from "@/lib/guard/promotable";
import { durationWords, median, MIN_GROUP, pool, rateOf, rateWords, resultSentence, type WeekCounts } from "@/lib/results/compare";

describe("the comparison group draw", () => {
  it("gives the same answer every time, and a different one in another week", () => {
    expect(comparisonBucket("P-90003", "2026-W48")).toBe(6);
    expect(comparisonBucket("P-90003", "2026-W49")).toBe(39);
    expect(drawnForComparison("P-90003", "2026-W48")).toBe(true);
    expect(drawnForComparison("P-90003", "2026-W49")).toBe(false);
  });

  it("draws about the set share, and nobody outside 0 to 99", () => {
    let drawn = 0;
    for (let i = 0; i < 20_000; i++) {
      const bucket = comparisonBucket(`P-${i}`, "2026-W49");
      expect(bucket).toBeGreaterThanOrEqual(0);
      expect(bucket).toBeLessThan(100);
      if (bucket < COMPARISON_SHARE_PCT) drawn += 1;
    }
    expect(drawn / 20_000).toBeGreaterThan(0.09);
    expect(drawn / 20_000).toBeLessThan(0.11);
  });

  it("is a refusal like any other: the lock rule keeps the group out of every list", () => {
    const open = { ...UNKNOWN_STANDING, marketingOptIn: true };
    expect(promotable(open)).toEqual({ ok: true });
    expect(promotable({ ...open, inComparisonGroup: true })).toEqual({ ok: false, reasons: ["comparison_group"] });
  });
});

describe("a result", () => {
  const week = (open: [number, number, number], comparison: [number, number]): WeekCounts => ({
    open: { players: open[0], betAgain: open[1], contacted: open[2] },
    comparison: { players: comparison[0], betAgain: comparison[1] },
  });

  it("gets a percentage only from the minimum group size up", () => {
    expect(MIN_GROUP).toBe(20);
    expect(rateOf({ players: 19, betAgain: 19 })).toEqual({ kind: "too_few" });
    expect(rateOf({ players: 20, betAgain: 7 })).toEqual({ kind: "rate", pct: 35 });
    expect(rateOf({ players: 304, betAgain: 212 })).toEqual({ kind: "rate", pct: 69.7 });
    expect(rateOf({ players: 0, betAgain: 0 })).toEqual({ kind: "too_few" });
    expect(rateWords({ kind: "too_few" })).toBe("too few to say");
    expect(rateWords({ kind: "rate", pct: 35 })).toBe("35.0%");
  });

  it("pools weeks by adding the counts, never by averaging percentages", () => {
    const total = pool([week([30, 20, 10], [3, 1]), week([10, 2, 0], [2, 2]), week([0, 0, 0], [0, 0])]);
    expect(total).toEqual(week([40, 22, 10], [5, 3]));
    expect(rateOf(total.open)).toEqual({ kind: "rate", pct: 55 });
    expect(rateOf(total.comparison)).toEqual({ kind: "too_few" });
  });

  it("is said as counts, with contacted inside the first group", () => {
    expect(resultSentence(week([304, 212, 241], [33, 17]))).toBe(
      "212 of 304 players open to contact bet again within 14 days (241 were contacted). Of the 33 in the comparison group, 17 did.",
    );
    expect(resultSentence(week([1, 1, 1], [1, 0]))).toBe(
      "1 of 1 player open to contact bet again within 14 days (1 was contacted). The 1 player in the comparison group did not.",
    );
    expect(resultSentence(week([0, 0, 0], [0, 0]))).toBe("Nobody was open to contact. Nobody was in the comparison group.");
  });
});

describe("time to the first action", () => {
  it("takes the middle value", () => {
    expect(median([])).toBeNull();
    expect(median([5])).toBe(5);
    expect(median([9, 1, 5])).toBe(5);
    expect(median([1, 3, 5, 100])).toBe(4);
  });

  it("is said in days and hours", () => {
    const hour = 3_600_000;
    expect(durationWords(20 * 60_000)).toBe("under an hour");
    expect(durationWords(hour)).toBe("1 hour");
    expect(durationWords(80 * hour)).toBe("3 days 8 hours");
    expect(durationWords(48 * hour)).toBe("2 days");
  });
});

import { describe, expect, it } from "vitest";
import { frozenWords, isFrozen } from "@/lib/run/frozen";

const at = (iso: string) => new Date(iso);

describe("frozen weeks", () => {
  it("leaves a week open for the rest of the calendar week it was first built in", () => {
    const built = at("2026-11-30T06:00:00+02:00"); // Monday morning
    expect(isFrozen(built, at("2026-11-30T06:00:01+02:00"))).toBe(false);
    expect(isFrozen(built, at("2026-12-06T23:59:59+02:00"))).toBe(false); // Sunday night
  });

  it("freezes it when the next Monday begins, by the clock in Johannesburg", () => {
    const built = at("2026-12-06T23:30:00+02:00"); // Sunday night
    expect(isFrozen(built, at("2026-12-07T00:00:00+02:00"))).toBe(true);
    // 23:00 on Sunday in London is already Monday in Johannesburg.
    expect(isFrozen(built, at("2026-12-06T22:30:00Z"))).toBe(true);
  });

  it("stays frozen across a year's end", () => {
    expect(isFrozen(at("2026-12-30T10:00:00+02:00"), at("2027-01-03T10:00:00+02:00"))).toBe(false);
    expect(isFrozen(at("2026-12-30T10:00:00+02:00"), at("2027-01-04T10:00:00+02:00"))).toBe(true);
  });

  it("says nothing about an open week, and says when and under which rules a frozen one was scored", () => {
    const run = { firstScoredAt: at("2026-11-26T09:00:00+02:00"), ranAt: at("2026-11-27T10:15:00+02:00"), ruleSetVersion: 3 };
    expect(frozenWords(run, at("2026-11-28T09:00:00+02:00"))).toBe("");
    expect(frozenWords(run, at("2026-12-03T08:00:00+02:00"))).toContain("last scored on Fri 27 Nov 2026, 10:15 with rule set version 3");
  });
});

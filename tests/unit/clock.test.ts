import { afterEach, describe, expect, it } from "vitest";
import { fixedClock, getClock } from "@/lib/clock";

describe("the clock", () => {
  afterEach(() => {
    delete process.env.LONDA_FIXED_NOW;
  });

  it("can be fixed, and hands out a fresh Date each time", () => {
    const clock = fixedClock("2026-12-03T08:00:00+02:00");
    const a = clock.now();
    a.setFullYear(1999);
    expect(clock.now().toISOString()).toBe("2026-12-03T06:00:00.000Z");
  });

  it("refuses a fixed time that is not a date", () => {
    expect(() => fixedClock("next tuesday")).toThrow();
  });

  it("follows LONDA_FIXED_NOW when it is set", () => {
    process.env.LONDA_FIXED_NOW = "2026-12-03T08:00:00+02:00";
    expect(getClock().now().toISOString()).toBe("2026-12-03T06:00:00.000Z");
  });
});

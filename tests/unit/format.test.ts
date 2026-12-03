import { describe, expect, it } from "vitest";
import { formatCount, formatDay, formatDaysAgo, formatDayWithYear, formatRands, THIN, weekLabel } from "@/lib/format";
import { localDayOf, weekAt } from "@/lib/week";

describe("format", () => {
  it("writes money as rands with a thin space and no cents in lists", () => {
    expect(formatRands(1240000)).toBe(`R${THIN}12${THIN}400`);
    expect(formatRands(8000)).toBe(`R${THIN}80`);
    expect(formatRands(0)).toBe(`R${THIN}0`);
    expect(formatRands(-150000)).toBe(`-R${THIN}1${THIN}500`);
  });

  it("shows cents only when the ledger asks for them", () => {
    expect(formatRands(1240050, { cents: true })).toBe(`R${THIN}12${THIN}400.50`);
    expect(formatRands(5, { cents: true })).toBe(`R${THIN}0.05`);
  });

  it("groups counts", () => {
    expect(formatCount(19870)).toBe(`19${THIN}870`);
    expect(formatCount(8412)).toBe(`8${THIN}412`);
    expect(formatCount(34)).toBe("34");
    expect(formatCount(1000000)).toBe(`1${THIN}000${THIN}000`);
  });

  it("writes days the way the screens do", () => {
    const day = localDayOf(new Date("2026-11-29T10:00:00+02:00"));
    expect(formatDay(day)).toBe("Sun 29 Nov");
    expect(formatDayWithYear(day)).toBe("Sun 29 Nov 2026");
    expect(formatDay(localDayOf(new Date("2026-11-28T10:00:00+02:00")))).toBe("Sat 28 Nov");
  });

  it("labels a week", () => {
    expect(weekLabel(weekAt(new Date("2026-12-03T08:00:00+02:00")))).toEqual({ week: "Week 49", range: "30 Nov to 6 Dec" });
  });

  it("says how long ago in plain words", () => {
    expect(formatDaysAgo(0)).toBe("today");
    expect(formatDaysAgo(1)).toBe("yesterday");
    expect(formatDaysAgo(2)).toBe("2 days ago");
  });
});

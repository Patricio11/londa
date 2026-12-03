import { describe, expect, it } from "vitest";
import { localDayOf, localHourOf, parseWeekId, resolveWeek, shiftWeek, weekAt, weekdayOf, ymdOf } from "@/lib/week";

const at = (iso: string) => new Date(iso);

describe("weeks in Africa/Johannesburg", () => {
  it("puts Thu 3 Dec 2026 in week 49, Monday 30 Nov to Sunday 6 Dec", () => {
    const w = weekAt(at("2026-12-03T08:00:00+02:00"));
    expect(w.id).toBe("2026-W49");
    expect(ymdOf(w.monday)).toMatchObject({ year: 2026, month: 11, day: 30, weekday: 0 });
    expect(ymdOf(w.sunday)).toMatchObject({ year: 2026, month: 12, day: 6, weekday: 6 });
  });

  it("uses the South African day, whatever offset the instant was written in", () => {
    // 23:30 UTC on Sunday is already 01:30 on Monday in South Africa.
    expect(weekAt(at("2026-11-29T23:30:00Z")).id).toBe("2026-W49");
    expect(weekAt(at("2026-11-29T21:59:00Z")).id).toBe("2026-W48");
    expect(localHourOf(at("2026-11-29T23:30:00Z"))).toBe(1);
  });

  it("starts and ends on South African midnight", () => {
    const w = weekAt(at("2026-12-03T08:00:00+02:00"));
    expect(w.start.toISOString()).toBe("2026-11-29T22:00:00.000Z");
    expect(w.end.toISOString()).toBe("2026-12-06T22:00:00.000Z");
  });

  it("handles the turn of the year the ISO way", () => {
    expect(weekAt(at("2021-01-03T12:00:00+02:00")).id).toBe("2020-W53");
    expect(weekAt(at("2024-12-30T12:00:00+02:00")).id).toBe("2025-W01");
    expect(weekAt(at("2027-01-01T12:00:00+02:00")).id).toBe("2026-W53");
  });

  it("knows the weekday of a day", () => {
    expect(weekdayOf(localDayOf(at("2026-11-28T12:00:00+02:00")))).toBe(5); // Saturday
    expect(weekdayOf(localDayOf(at("1969-12-31T12:00:00+02:00")))).toBe(2); // Wednesday, before 1970
  });

  it("parses a week id and refuses one that does not exist", () => {
    expect(parseWeekId("2026-W49")?.week).toBe(49);
    expect(parseWeekId("2025-W53")).toBeNull();
    expect(parseWeekId("2026-W00")).toBeNull();
    expect(parseWeekId("2026-49")).toBeNull();
    expect(parseWeekId(undefined)).toBeNull();
  });

  it("moves by whole weeks, across a year", () => {
    const w = parseWeekId("2026-W53");
    expect(w).not.toBeNull();
    if (!w) return;
    expect(shiftWeek(w, 1).id).toBe("2027-W01");
    expect(shiftWeek(w, -52).id).toBe("2026-W01");
  });

  it("shows the current week when asked for nonsense or for the future", () => {
    const now = at("2026-12-03T08:00:00+02:00");
    expect(resolveWeek("2026-W40", now).id).toBe("2026-W40");
    expect(resolveWeek("2026-W50", now).id).toBe("2026-W49");
    expect(resolveWeek("drop table", now).id).toBe("2026-W49");
    expect(resolveWeek(undefined, now).id).toBe("2026-W49");
  });
});

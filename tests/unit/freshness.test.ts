import { describe, expect, it } from "vitest";
import { freshnessOf } from "@/lib/freshness";

const now = new Date("2026-12-01T09:00:00+02:00"); // Tue 1 Dec
const imp = (dataTo: string, committedAt: string) => ({ dataTo: new Date(dataTo), committedAt: new Date(committedAt) });

describe("the freshness line", () => {
  it("says so when nothing has been imported", () => {
    expect(freshnessOf(null, now)).toMatchObject({ state: "none", text: "No data imported yet" });
  });

  it("reads as current with the data date and the import age", () => {
    const f = freshnessOf(imp("2026-11-29T23:59:00+02:00", "2026-11-29T23:59:30+02:00"), now);
    expect(f.state).toBe("current");
    expect(f.text).toBe("Data to Sun 29 Nov · imported 2 days ago");
  });

  it("is still current at exactly 8 days and due on the 9th", () => {
    expect(freshnessOf(imp("2026-11-23T12:00:00+02:00", "2026-11-24T08:00:00+02:00"), now).state).toBe("current");
    const due = freshnessOf(imp("2026-11-22T12:00:00+02:00", "2026-11-23T08:00:00+02:00"), now);
    expect(due.state).toBe("due");
    expect(due.text).toBe("Import due · data to Sun 22 Nov");
  });

  it("is due at exactly 15 days and out of date on the 16th", () => {
    expect(freshnessOf(imp("2026-11-16T12:00:00+02:00", "2026-11-17T08:00:00+02:00"), now).state).toBe("due");
    const stale = freshnessOf(imp("2026-11-15T12:00:00+02:00", "2026-11-16T08:00:00+02:00"), now);
    expect(stale.state).toBe("stale");
    expect(stale.text).toBe("Lists are out of date · data to Sun 15 Nov");
  });
});

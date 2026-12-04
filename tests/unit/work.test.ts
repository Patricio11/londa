import { describe, expect, it } from "vitest";
import { thresholdFor } from "@/lib/engine/reasons";
import { DEFAULT_RULE_SET } from "@/lib/engine/rules";
import { formatDayWithYear } from "@/lib/format";
import { clockFor, DEADLINE_WORKING_DAYS, dueDay, isWorkingDay } from "@/lib/work/clocks";
import { protectStatus } from "@/lib/work/kinds";
import { buildTrace, weeklyTotals, type TraceEvent } from "@/lib/work/trace";
import { dayFromIso } from "@/lib/week";

const at = (iso: string) => new Date(iso).getTime();
const day = dayFromIso;

describe("the clock on a Protect row", () => {
  const monday = day("2026-11-30");
  const noon = (iso: string) => new Date(`${iso}T12:00:00+02:00`);
  const clock = (level: string, today: string, firstAction: Date | null = null) => clockFor({ level, monday, firstAction, now: noon(today) })!;

  it("gives Act now one working day, Concern three and Watch five", () => {
    expect(formatDayWithYear(dueDay(monday, DEADLINE_WORKING_DAYS.act_now))).toBe("Mon 30 Nov 2026");
    expect(formatDayWithYear(dueDay(monday, DEADLINE_WORKING_DAYS.concern))).toBe("Wed 2 Dec 2026");
    expect(formatDayWithYear(dueDay(monday, DEADLINE_WORKING_DAYS.watch))).toBe("Fri 4 Dec 2026");
  });

  it("is due, then due today, then overdue, counted in working days", () => {
    expect(clock("concern", "2026-11-30")).toMatchObject({ state: "due", words: "Due by Wed 2 Dec" });
    expect(clock("concern", "2026-12-02")).toMatchObject({ state: "due_today", words: "Due today" });
    expect(clock("concern", "2026-12-03")).toMatchObject({ state: "overdue", words: "Overdue by 1 working day" });
    expect(clock("act_now", "2026-12-03")).toMatchObject({ state: "overdue", words: "Overdue by 3 working days" });
    // The weekend after a Friday deadline loses no working day.
    expect(clock("watch", "2026-12-05")).toMatchObject({ state: "overdue", words: "Overdue since Fri 4 Dec" });
    expect(clock("watch", "2026-12-07")).toMatchObject({ state: "overdue", words: "Overdue by 1 working day" });
  });

  it("stops at the first action, on time or late", () => {
    expect(clock("concern", "2026-12-03", new Date("2026-12-02T16:30:00+02:00"))).toMatchObject({ state: "on_time", words: "Acted on time" });
    const late = clock("act_now", "2026-12-03", new Date("2026-12-02T09:00:00+02:00"));
    expect(late).toMatchObject({ state: "late", words: "Acted 2 working days late" });
    expect(late.waitedMs).toBe((2 * 24 + 9) * 3_600_000);
  });

  it("skips South African public holidays, moving a Sunday holiday to the Monday", () => {
    // 16 December 2026 is a Wednesday: Concern runs to Thursday.
    expect(formatDayWithYear(dueDay(day("2026-12-14"), 3))).toBe("Thu 17 Dec 2026");
    // Christmas week: 25 and 26 December 2026 are Friday and Saturday.
    expect(formatDayWithYear(dueDay(day("2026-12-21"), 5))).toBe("Mon 28 Dec 2026");
    // Good Friday and Family Day 2027: 26 and 29 March.
    expect(isWorkingDay(day("2027-03-26"))).toBe(false);
    expect(isWorkingDay(day("2027-03-29"))).toBe(false);
    // Freedom Day 2027 is a Tuesday; Heritage Day 2028 is a Sunday, so the Monday after is off.
    expect(isWorkingDay(day("2027-04-27"))).toBe(false);
    expect(isWorkingDay(day("2028-09-25"))).toBe(false);
    expect(isWorkingDay(day("2028-09-26"))).toBe(true);
  });

  it("has no clock for a level that is not on Protect", () => {
    expect(clockFor({ level: "none", monday, firstAction: null, now: noon("2026-12-03") })).toBeNull();
  });
});

describe("where a Protect row stands", () => {
  it("is open, in hand, or reviewed", () => {
    expect(protectStatus(null)).toBe("open");
    expect(protectStatus("limit_offered")).toBe("in_hand");
    expect(protectStatus("reviewed_no_action_needed")).toBe("reviewed");
  });
});

describe("the trace", () => {
  const asOf = day("2026-11-29");
  const base = { rules: DEFAULT_RULE_SET, asOf, fromDay: asOf - 29, toDay: asOf };
  const e = (iso: string, kind: TraceEvent["kind"], cents: number | null, a: string | null = null, b: string | null = null, cents2: number | null = null): TraceEvent => ({
    at: at(iso), kind, a, b, cents, cents2,
  });

  it("keeps a running estimate: money leaves on a stake and a withdrawal request, and comes back when one is cancelled", () => {
    const { rows } = buildTrace({
      ...base,
      openingCents: 5_000,
      flags: [],
      events: [
        e("2026-11-20T10:00:00+02:00", "deposit", 20_000, "voucher", "success"),
        e("2026-11-20T10:05:00+02:00", "deposit", 9_000, "card", "declined"),
        e("2026-11-20T11:00:00+02:00", "bet", 10_000, "sports", "PSL", 30_000),
        e("2026-11-21T17:00:00+02:00", "payout", 30_000, "sports", "PSL"),
        e("2026-11-22T09:00:00+02:00", "withdrawal", 40_000),
        e("2026-11-23T09:00:00+02:00", "wd_cancelled", 40_000),
        e("2026-11-24T09:00:00+02:00", "withdrawal", 40_000),
        e("2026-11-25T09:00:00+02:00", "wd_paid", 40_000),
        e("2026-11-26T09:00:00+02:00", "bonus", 2_500, "free_bet"),
        e("2026-11-27T09:00:00+02:00", "limit", 50_000, "deposit_daily", null, 100_000),
      ],
    });
    expect(rows.map((r) => r.balanceCents)).toEqual([25_000, 25_000, 15_000, 45_000, 5_000, 45_000, 5_000, 5_000, 7_500, 7_500]);
    expect(rows.map((r) => r.moveCents)).toEqual([20_000, 0, -10_000, 30_000, -40_000, 40_000, -40_000, 0, 2_500, 0]);
  });

  it("puts a withdrawal-reversed flag beside the cancellations, and nothing else", () => {
    const { rows, unseen } = buildTrace({
      ...base,
      openingCents: 100_000,
      flags: [{ list: "protect", signalId: "P4", values: { times: 2, days: 14, cancelledDays: [day("2026-11-20"), day("2026-11-26")] } }],
      events: [
        e("2026-11-10T08:00:00+02:00", "wd_cancelled", 10_000), // outside the days the flag names
        e("2026-11-19T21:00:00+02:00", "withdrawal", 70_000),
        e("2026-11-20T08:00:00+02:00", "wd_cancelled", 70_000),
        e("2026-11-25T21:00:00+02:00", "withdrawal", 70_000),
        e("2026-11-26T08:00:00+02:00", "wd_cancelled", 70_000),
        e("2026-11-26T12:00:00+02:00", "bet", 20_000, "lucky_numbers", "UK 49s Teatime", 0),
      ],
    });
    expect(rows.filter((r) => r.marks.length > 0).map((r) => [r.kind, r.day])).toEqual([
      ["wd_cancelled", day("2026-11-20")],
      ["wd_cancelled", day("2026-11-26")],
    ]);
    expect(unseen).toEqual([]);
  });

  it("writes in the days a usual market was missed, so the flag has a row to sit beside", () => {
    const missed = [day("2026-11-18"), day("2026-11-25")];
    const { rows } = buildTrace({
      ...base,
      openingCents: 0,
      flags: [{ list: "keep", signalId: "K6", values: { market: "PSL", weekday: 2, missedDays: missed, habitDays: 6 } }],
      events: [e("2026-11-11T18:00:00+02:00", "bet", 5_000, "sports", "PSL", 0)],
    });
    const written = rows.filter((r) => r.kind === "missed");
    expect(written.map((r) => r.day)).toEqual(missed);
    expect(written.every((r) => r.marks[0]?.signalId === "K6" && r.moveCents === 0)).toBe(true);
  });

  it("marks night bets, a declined deposit with the voucher that followed, and the last bet before a silence", () => {
    const { rows } = buildTrace({
      ...base,
      openingCents: 100_000,
      flags: [
        { list: "protect", signalId: "P5", values: { nightBets: 1, bets: 2, days: 14 } },
        { list: "protect", signalId: "P6", values: { times: 1, days: 14, declinedMethod: "card" } },
        { list: "keep", signalId: "K1", values: { daysSince: 6, usualGapDays: 2, lastBetDay: day("2026-11-23") } },
      ],
      events: [
        e("2026-11-22T02:30:00+02:00", "bet", 1_000, "sports", "PSL", 0),
        e("2026-11-22T19:00:00+02:00", "deposit", 5_000, "card", "declined"),
        e("2026-11-22T19:20:00+02:00", "deposit", 5_000, "voucher", "success"),
        e("2026-11-23T14:00:00+02:00", "bet", 1_000, "sports", "PSL", 0),
        e("2026-11-23T15:00:00+02:00", "bet", 1_000, "sports", "PSL", 0),
      ],
    });
    expect(rows.map((r) => r.marks.map((m) => m.signalId).join("+"))).toEqual(["P5", "P6", "P6", "", "K1"]);
  });

  it("says when no row in the range sits behind a flag", () => {
    const { unseen } = buildTrace({ ...base, openingCents: 0, events: [], flags: [{ list: "keep", signalId: "K7", values: { registeredDay: 1, depositDay: 2, daysSince: 12 } }] });
    expect(unseen).toEqual([{ list: "keep", signalId: "K7" }]);
  });
});

describe("deposits per week", () => {
  it("adds up Monday to Sunday, oldest week first, with empty weeks as zero", () => {
    const sunday = day("2026-11-29");
    const weeks = weeklyTotals([{ day: day("2026-11-16"), cents: 100 }, { day: day("2026-11-22"), cents: 50 }, { day: day("2026-11-29"), cents: 7 }], sunday, 3);
    expect(weeks).toEqual([
      { monday: day("2026-11-09"), cents: 0 },
      { monday: day("2026-11-16"), cents: 150 },
      { monday: day("2026-11-23"), cents: 7 },
    ]);
  });
});

describe("the threshold behind a reason", () => {
  it("is written from the rule set, for every signal that is on", () => {
    expect(thresholdFor("P4", DEFAULT_RULE_SET)).toBe("2 or more withdrawals cancelled by the player in 14 days.");
    expect(thresholdFor("K3", DEFAULT_RULE_SET)).toBe("2 or more failed deposits in 7 days, with no successful deposit since.");
    expect(thresholdFor("P1", DEFAULT_RULE_SET)).toContain("up 50% or more, 3 weeks running");
    for (const id of ["K1", "K2", "K3", "K4", "K5", "K6", "K7", "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8"]) {
      expect(thresholdFor(id, DEFAULT_RULE_SET), id).toMatch(/^[A-Z0-9].+\.$/);
      expect(thresholdFor(id, DEFAULT_RULE_SET), id).not.toContain("undefined");
    }
  });
});

describe("releasing a Protect lock", () => {
  it("needs 30 days of data clear of Concern, and says from when", async () => {
    const { releasable, LOCK_RELEASE_AFTER_DAYS } = await import("@/lib/guard/locks");
    const last = day("2026-11-01");
    expect(LOCK_RELEASE_AFTER_DAYS).toBe(30);
    expect(releasable({ lastHarmAsOf: last, newestAsOf: day("2026-11-29") })).toEqual({ ok: false, clearDays: 28, from: day("2026-12-01") });
    expect(releasable({ lastHarmAsOf: last, newestAsOf: day("2026-12-01") })).toEqual({ ok: true, clearDays: 30 });
    expect(releasable({ lastHarmAsOf: last, newestAsOf: day("2026-12-06") })).toEqual({ ok: true, clearDays: 35 });
    // Harm in the newest run: zero days clear.
    expect(releasable({ lastHarmAsOf: last, newestAsOf: last })).toMatchObject({ ok: false, clearDays: 0 });
  });
});

describe("the sentence of a promo list", () => {
  it("says the filters in words, and unknown filters fall back to the first choice", async () => {
    // The module also holds the queries, so it opens a database client on import. Nothing here uses it.
    process.env.DATABASE_URL ??= "postgres://unused:unused@localhost:1/unused";
    const { parseFilters, sentenceFor } = await import("@/lib/lists/build");
    expect(parseFilters({ source: "nonsense", product: "x", level: "very_likely" })).toEqual({ source: "keep", product: "any", level: "very_likely" });
    expect(parseFilters({ source: "all", level: "likely" })).toEqual({ source: "all", product: "any", level: "any" });
    expect(sentenceFor({ source: "keep", product: "sports", level: "likely" }, 49)).toBe("Players on the Keep list for Week 49 at Likely who have bet on sports.");
    expect(sentenceFor({ source: "active30", product: "any", level: "any" }, 49)).toBe("Players active in the 30 days before the data ends.");
  });
});

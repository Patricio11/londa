import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUDIT_LABEL, subjectWords } from "@/lib/audit/words";
import type { PackDocument } from "@/lib/pack/figures";
import { monthOf, parseMonth, weeksIn } from "@/lib/pack/month";
import { renderPack, standalone } from "@/lib/pack/render";
import { packTables } from "@/lib/export/packTables";
import { dayFromIso } from "@/lib/week";

describe("a month", () => {
  it("is read from its address, and nothing else is", () => {
    expect(parseMonth("2026-11")).toMatchObject({ id: "2026-11", label: "November 2026", first: dayFromIso("2026-11-01"), last: dayFromIso("2026-11-30") });
    expect(parseMonth("2026-12")?.last).toBe(dayFromIso("2026-12-31"));
    expect(parseMonth("2028-02")?.last).toBe(dayFromIso("2028-02-29"));
    for (const bad of ["2026-13", "2026-00", "2026-1", "november", "", undefined, "2026-11-01"]) expect(parseMonth(bad), String(bad)).toBeNull();
  });

  it("owns the weeks whose Monday falls in it, so every week is in one pack", () => {
    expect(weeksIn(monthOf(2026, 11)).map((w) => w.id)).toEqual(["2026-W45", "2026-W46", "2026-W47", "2026-W48", "2026-W49"]);
    expect(weeksIn(monthOf(2026, 12)).map((w) => w.id)).toEqual(["2026-W50", "2026-W51", "2026-W52", "2026-W53"]);
    // Week 36 begins on Monday 31 August: it belongs to August.
    expect(weeksIn(monthOf(2026, 8)).at(-1)?.id).toBe("2026-W36");
    expect(weeksIn(monthOf(2026, 9))[0]?.id).toBe("2026-W37");
  });
});

const none = { flagged: 0, actedOn: 0, onTime: 0, medianMs: null, longestMs: null };
const doc: PackDocument = {
  operator: { name: "Bets & <Sons>", licenceNumber: "SAMPLE-0000", licensingBoard: null, isSample: true },
  month: { id: "2026-11", label: "November 2026", from: "2026-11-01", to: "2026-11-30" },
  dataFrom: "2026-11-01", dataTo: "2026-11-29", coversMonth: false,
  weeks: [
    { weekId: "2026-W45", week: 45, monday: "2026-11-02", sunday: "2026-11-08", asOf: "2026-11-01", ruleSetVersion: 1, byLevel: { act_now: 0, concern: 1, watch: 3 }, silenced: 2, locked: { protect_concern: 4, self_excluded: 1 }, lockedPlayers: 5 },
    { weekId: "2026-W46", week: 46, monday: "2026-11-09", sunday: "2026-11-15", asOf: null, ruleSetVersion: null, byLevel: { act_now: 0, concern: 0, watch: 0 }, silenced: 0, locked: {}, lockedPlayers: 0 },
  ],
  players: { act_now: 0, concern: 1, watch: 3, total: 4 },
  response: { flagged: 4, actedOn: 1, onTime: 0, medianMs: 80 * 3_600_000, longestMs: 80 * 3_600_000, byLevel: { act_now: none, concern: { flagged: 1, actedOn: 1, onTime: 0, medianMs: 80 * 3_600_000, longestMs: 80 * 3_600_000 }, watch: { ...none, flagged: 3 } } },
  actions: [{ action: "checked_in_by_phone", count: 1 }],
  actionsTotal: 1,
  exclusions: { requested: 3, sameDay: 2, late: 1, longestLateDays: 1, notApplied: 0 },
  breaks: 1,
  lists: { built: 0, heldBack: {}, exports: 0, droppedAtExport: 0 },
  ruleSets: [{ version: 1, createdAt: "2026-12-03T06:00:00.000Z", note: "The starting rules.", weeks: [45] }],
  skipped: [],
  imports: [{ fileName: "players.csv", kind: "players", dataFrom: null, dataTo: "2026-11-29", rows: 300, committedAt: "2026-12-03T06:00:00.000Z", by: "Lerato P" }],
};

describe("the evidence pack document", () => {
  const draft = renderPack(doc, null);
  const signed = renderPack(doc, { name: "Thandi M", at: new Date("2026-12-03T06:00:00.000Z") });

  it("is the same characters every time, so it can be signed and compared", () => {
    expect(renderPack(doc, null)).toBe(draft);
    expect(renderPack(structuredClone(doc), { name: "Thandi M", at: new Date("2026-12-03T06:00:00.000Z") })).toBe(signed);
    expect(signed).not.toBe(draft);
  });

  it("has four pages, each with the operator, the licence number, the sample notice and its page number", () => {
    const pages = signed.split('<section class="lp-page"').slice(1);
    expect(pages).toHaveLength(4);
    pages.forEach((page, i) => {
      expect(page).toContain("Licence number SAMPLE-0000");
      expect(page).toContain("Sample data. These players are not real.");
      expect(page).toContain(`Page ${i + 1} of 4`);
      expect(page).toContain("Signed by Thandi M");
    });
  });

  it("escapes what it is given, and says plainly when it is a draft or does not cover the month", () => {
    expect(draft).toContain("Bets &amp; &lt;Sons&gt;");
    expect(draft).not.toContain("<Sons>");
    expect(draft).toContain("Draft. Not signed.");
    expect(draft).toContain("They do not cover the whole month");
    expect(draft).toContain("No list was built: no import reached this week.");
    expect(signed).toContain("3 days 8 hours");
    expect(signed).toContain("the longest wait was 1 day");
  });

  it("holds no player code, and no em-dash", () => {
    expect(signed).not.toMatch(/P-\d{3,}/);
    expect(signed).not.toContain(String.fromCharCode(8212));
  });

  it("is wrapped for printing without being touched", () => {
    const page = standalone(signed, "Pack");
    expect(page.startsWith("<!doctype html>")).toBe(true);
    expect(page).toContain(signed);
    expect(page).not.toContain("window.print");
    expect(standalone(signed, "Pack", { print: true })).toContain("window.print");
  });
});

describe("the audit log in words", () => {
  it("has a label for every action the code can write", () => {
    const source = readFileSync("lib/audit/logAccess.ts", "utf8");
    const actions = [...source.matchAll(/\|\s*"([a-z_.]+)"/g)].map((m) => m[1]!);
    expect(actions.length).toBeGreaterThan(10);
    expect(Object.keys(AUDIT_LABEL).sort()).toEqual([...actions].sort());
  });

  it("says what an entry was about without printing a long identifier", () => {
    expect(subjectWords("player", "P-10134", null)).toBe("Player P-10134");
    expect(subjectWords("pack", "2026-11", null)).toBe("Pack 2026-11");
    expect(subjectWords("promo_list", "0b7c1a52-8f1e-4d7a-9a55-2f6f1d0c9e11", { name: "Week 49 win-back" })).toBe("Promo list Week 49 win-back");
    expect(subjectWords("import", "0b7c1a52-8f1e-4d7a-9a55-2f6f1d0c9e11", null)).toBe("Import");
    expect(subjectWords(null, null, null)).toBe("");
  });
});

describe("the pack's tables, read back for Excel and CSV", () => {
  const tables = packTables(renderPack(doc, { name: "Thandi M", at: new Date("2026-12-03T06:00:00.000Z") }));

  it("finds the summary and every table, under its section's title", () => {
    expect(tables.map((t) => t.title)).toEqual([
      "Summary",
      "1. Players flagged, by level",
      "2. Time from flag to first action",
      "3. Actions recorded, by type",
      "4. Self-exclusions and cooling-off breaks",
      "5. Promotions withheld by the lock",
      "6. Rule sets in force",
      "7. Imports covering the period",
    ]);
    expect(tables[0]!.rows[0]).toEqual(["players flagged for protection", 4]);
  });

  it("keeps figures as numbers, words as words, and a spanning cell in its place", () => {
    const flagged = tables[1]!;
    expect(flagged.columns.map((c) => c.header)).toEqual(["Week", "Built from the data to", "Act now", "Concern", "Watch", "All"]);
    expect(flagged.columns.map((c) => Boolean(c.num))).toEqual([false, false, true, true, true, true]);
    expect(flagged.rows[0]).toEqual(["Week 45, from Mon 2 Nov 2026", "Sun 1 Nov 2026", 0, 1, 3, 4]);
    // Week 46 had no list: one cell spans the rest of the row.
    expect(flagged.rows[1]).toEqual(["Week 46, from Mon 9 Nov 2026", "No list was built: no import reached this week.", null, null, null, null]);
    // Names are unescaped: the operator's "&" and "<" come back as written.
    expect(tables[7]!.rows[0]![0]).toBe("players.csv");
    expect(tables[7]!.rows[0]![4]).toBe(300);
  });
});

describe("the every-game page (Phase 10A)", () => {
  const withGames: PackDocument = {
    ...doc,
    lists: { built: 2, heldBack: { not_promoted: 7 }, exports: 1, droppedAtExport: 0 },
    games: { protectByGroup: { betting: 3, numbers: 1, casino: 2, other: 0 }, longSittings: { sittings: 5, players: 2 }, productRefusals: 1, notPromotedHeldBack: 7, promoted: ["sports", "horse_racing", "lucky_numbers"] },
  };
  const html = renderPack(withGames, null);

  it("adds a fifth page and moves rule sets and imports to sections 7 and 8", () => {
    expect(html.split('<section class="lp-page"').slice(1)).toHaveLength(5);
    expect(html).toContain("Page 5 of 5");
    const titles = packTables(html).map((t) => t.title);
    expect(titles).toContain("6. Every game the players play");
    expect(titles.at(-2)).toBe("7. Rule sets in force");
    expect(titles.at(-1)).toBe("8. Imports covering the period");
  });

  it("counts who on Protect plays what, the long sittings and the refused promotions", () => {
    const table = packTables(html).find((t) => t.title === "6. Every game the players play")!;
    expect(table.rows).toEqual([["Betting", 3], ["Numbers", 1], ["Casino games", 2]]);
    expect(html).toContain("5 sittings of four hours or longer ended in the month, by 2 players.");
    expect(html).toContain("7 places on lists were withheld for that reason in the month.");
    expect(html).toContain("When this pack was made the operator promoted sports, horse racing and lucky numbers. No casino product was promoted.");
    expect(html).toContain("1 request for a promotional list for a product that is not promoted was refused");
  });

  it("says time is not known without a game sessions file", () => {
    const noFile = renderPack({ ...withGames, games: { ...withGames.games!, longSittings: null } }, null);
    expect(noFile).toContain("No game sessions file has been imported");
  });

  it("leaves a pack made before Phase 10A as it was", () => {
    expect(renderPack(doc, null)).not.toContain("Every game");
    expect(renderPack(doc, null)).toContain("Page 4 of 4");
  });
});

// Phase 8: what may be changed in a rule set, the message drafts, and the plain-language adapter.

import { describe, expect, it } from "vitest";
import { DEFAULT_RULE_SET } from "@/lib/engine/rules";
import { KEEP_SIGNALS, PROTECT_SIGNALS } from "@/lib/engine/types";
import { AWAITING_REVIEW, fill, HELPLINE, keepDraft, keepTemplate, LANGUAGES, saferGamblingMessage, saferTemplate, tokensFor, usable } from "@/lib/messages/templates";
import { ALL_SIGNALS, applyChanges, changesBetween, differences, formatThreshold, THRESHOLD, thresholdValue } from "@/lib/rules/spec";

const officer = { protectionOfficer: true };
const admin = { protectionOfficer: false };

describe("changing a rule set", () => {
  it("every default sits inside its permitted range and on a step", () => {
    for (const id of ALL_SIGNALS) {
      const t = THRESHOLD[id];
      if (!t) continue;
      const value = thresholdValue(DEFAULT_RULE_SET, id)!;
      expect(value, id).toBeGreaterThanOrEqual(t.min);
      expect(value, id).toBeLessThanOrEqual(t.max);
      expect(applyChanges(DEFAULT_RULE_SET, { value: { [id]: value } }, officer).ok, id).toBe(true);
    }
    expect(THRESHOLD.P9).toBeNull();
    expect(THRESHOLD.P10).toBeNull();
  });

  it("moves a threshold and leaves the base untouched", () => {
    const result = applyChanges(DEFAULT_RULE_SET, { value: { K1: 3 } }, admin);
    expect(result.ok && result.rules.K1.gapMultiple).toBe(3);
    expect(DEFAULT_RULE_SET.K1.gapMultiple).toBe(2);
    if (result.ok) expect(differences(DEFAULT_RULE_SET, result.rules).map((d) => d.words)).toEqual(["Rhythm break: times the usual gap from 2 times to 3 times."]);
  });

  it("refuses a value outside the range or off the step", () => {
    for (const value of [1, 4.5, 2.25, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(applyChanges(DEFAULT_RULE_SET, { value: { K1: value } }, officer).ok, String(value)).toBe(false);
    }
    expect(applyChanges(DEFAULT_RULE_SET, { value: { K2: 0.55 } }, officer).ok).toBe(true);
    expect(applyChanges(DEFAULT_RULE_SET, { value: { K2: 0.75 } }, officer).ok).toBe(false);
  });

  it("only a protection officer changes a Protect signal", () => {
    for (const id of PROTECT_SIGNALS.filter((p) => THRESHOLD[p])) {
      expect(applyChanges(DEFAULT_RULE_SET, { on: { [id]: false } }, admin).ok, id).toBe(false);
      expect(applyChanges(DEFAULT_RULE_SET, { on: { [id]: false } }, officer).ok, id).toBe(true);
    }
    expect(applyChanges(DEFAULT_RULE_SET, { value: { P3: 2 } }, admin).ok).toBe(false);
    for (const id of KEEP_SIGNALS) expect(applyChanges(DEFAULT_RULE_SET, { on: { [id]: false } }, admin).ok, id).toBe(true);
    // Sending a Protect value that changes nothing is not a change.
    expect(applyChanges(DEFAULT_RULE_SET, { on: { P3: true }, value: { P3: 3 } }, admin).ok).toBe(true);
  });

  it("a signal that is off for a fixed reason cannot be switched on", () => {
    for (const id of ["P9", "P10"] as const) {
      const result = applyChanges(DEFAULT_RULE_SET, { on: { [id]: true } }, officer);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("cannot be switched on");
    }
  });

  it("the changes between two rule sets rebuild the second from the first", () => {
    const made = applyChanges(DEFAULT_RULE_SET, { on: { K3: false, P5: false }, value: { K1: 2.5, P7: 3 } }, officer);
    expect(made.ok).toBe(true);
    if (!made.ok) return;
    const again = applyChanges(DEFAULT_RULE_SET, changesBetween(DEFAULT_RULE_SET, made.rules), officer);
    expect(again.ok && again.rules).toEqual(made.rules);
    expect(differences(DEFAULT_RULE_SET, made.rules)).toHaveLength(4);
    expect(differences(DEFAULT_RULE_SET, DEFAULT_RULE_SET)).toEqual([]);
  });

  it("writes thresholds in words", () => {
    expect(formatThreshold(THRESHOLD.K2!, 0.5)).toBe("50%");
    expect(formatThreshold(THRESHOLD.P3!, 2)).toBe("twice");
    expect(formatThreshold(THRESHOLD.K5!, 7)).toBe("7 days");
    expect(formatThreshold(THRESHOLD.P1!, 1.5)).toBe("1.5 times");
  });
});

describe("message drafts", () => {
  it("English is the only language that can be used, and the rest say why", () => {
    expect(LANGUAGES.filter((l) => usable(l.id)).map((l) => l.id)).toEqual(["en"]);
    for (const l of LANGUAGES.filter((x) => x.id !== "en")) {
      expect(l.reviewer, l.id).toBeNull();
      expect(keepTemplate("K1", l.id), l.id).toBeNull();
      expect(saferTemplate(l.id), l.id).toBeNull();
      const draft = keepDraft("K1", { daysSince: 9 }, "Sample Bookmaker", l.id);
      expect(draft.ok).toBe(false);
      if (!draft.ok) expect(draft.why).toContain(AWAITING_REVIEW);
      expect(saferGamblingMessage("Sample Bookmaker", l.id).ok).toBe(false);
    }
    expect(usable("zz")).toBe(false);
  });

  it("every Keep reason has an English draft with the opt-out, the age line and the helpline", () => {
    for (const id of KEEP_SIGNALS) {
      const text = keepTemplate(id, "en")!;
      expect(text, id).toContain("{operator}");
      expect(text, id).toContain("Reply STOP to opt out.");
      expect(text, id).toContain("18+");
      expect(text, id).toContain(HELPLINE.number);
    }
  });

  it("fills every token from the reason's own values", () => {
    const cases = [
      ["K1", { daysSince: 9, usualGapDays: 2 }, "It has been 9 days since your last bet"],
      ["K3", { failed: 2, lastFailedDay: 20786 }, "did not go through on"],
      ["K6", { market: "PSL", weekday: 5, missedDays: [1, 2] }, "We missed you on PSL the last two Saturdays."],
      ["K7", { daysSince: 12 }, "It has been 12 days since your first deposit"],
      ["K2", {}, "Thank you for playing with us"],
      ["K4", {}, "Congratulations on your recent win"],
    ] as const;
    for (const [id, values, expected] of cases) {
      const draft = keepDraft(id, values, "Sample Bookmaker", "en");
      expect(draft.ok, id).toBe(true);
      if (!draft.ok) continue;
      expect(draft.text, id).toContain(expected);
      expect(draft.text, id).toContain("Hi from Sample Bookmaker.");
      expect(draft.text, id).not.toMatch(/[{}]/);
    }
  });

  it("a draft with a token it cannot fill is refused, never handed over half filled", () => {
    const draft = keepDraft("K1", {}, "Sample Bookmaker", "en");
    expect(draft.ok).toBe(false);
    expect(fill("Hello {operator}, {nothing}", { operator: "X" }).ok).toBe(false);
    expect(tokensFor("K6", { market: "PSL" }, "X")).toEqual({ operator: "X", market: "PSL" });
  });

  it("the safer-gambling message is fixed: the helpline, no offer, no opt-out line", () => {
    const one = saferGamblingMessage("Sample Bookmaker", "en");
    const two = saferGamblingMessage("Sample Bookmaker", "en");
    expect(one).toEqual(two);
    expect(one.ok).toBe(true);
    if (!one.ok) return;
    expect(HELPLINE.number).toBe("0800 006 008");
    expect(one.text).toContain("0800 006 008");
    expect(one.text).toContain("National Responsible Gambling Programme");
    expect(one.text).not.toMatch(/STOP|bonus|offer|free bet|[{}]/i);
  });
});

describe("plain-language filters", () => {
  it("the instructions hold the builder's choices and nothing about any player", async () => {
    process.env.DATABASE_URL ??= "postgres://unused:unused@localhost:1/unused";
    const { FILTER_INSTRUCTIONS } = await import("@/lib/ai/filters");
    const { LIST_SOURCES, LIST_PRODUCTS, LIST_LEVELS } = await import("@/lib/lists/build");
    for (const value of [...LIST_SOURCES, ...LIST_PRODUCTS, ...LIST_LEVELS]) expect(FILTER_INSTRUCTIONS).toContain(`"${value}"`);
    expect(FILTER_INSTRUCTIONS).not.toMatch(/P-\d|\d{4,}/);
  }, 20_000);

  it("is off without a key, and the adapter file never reads the database", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("lib/ai/filters.ts", "utf8");
    expect(source).not.toMatch(/@\/db\/|from "postgres"|buildList|loadStandings/);
    const { aiConfigured, askFilters } = await import("@/lib/ai/filters");
    const key = process.env.ANTHROPIC_API_KEY;
    const fakeFlag = process.env.LONDA_AI_FAKE;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.LONDA_AI_FAKE;
    expect(aiConfigured()).toBe(false);
    expect((await askFilters("Keep players who bet on sports")).ok).toBe(false);
    process.env.LONDA_AI_FAKE = "1";
    expect(await askFilters("Very likely Keep players who bet on sports")).toEqual({ ok: true, understood: true, filters: { source: "keep", product: "sports", level: "very_likely" } });
    // A level is dropped when the source is not the Keep list: the builder's own parser decides.
    expect(await askFilters("active in the last 30 days, lucky numbers, very likely")).toEqual({ ok: true, understood: true, filters: { source: "active30", product: "lucky_numbers", level: "any" } });
    expect((await askFilters("x")).ok).toBe(false);
    expect((await askFilters("fail the adapter please")).ok).toBe(false);
    if (key) process.env.ANTHROPIC_API_KEY = key;
    if (fakeFlag) process.env.LONDA_AI_FAKE = fakeFlag;
    else delete process.env.LONDA_AI_FAKE;
  });
});

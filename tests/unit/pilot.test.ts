// The pilot's tools, the parts that only think (ROADMAP.md Phase 13): how right a signal was
// judged to be, where each step of a pilot stands, the report, wording in another language, and
// the name a mapping template goes by.

import { describe, expect, it } from "vitest";
import { KEEP_SIGNALS } from "@/lib/engine/types";
import {
  HELPLINE, keepDraft, keepDraftTexts, keepTemplate, languagesWith, saferGamblingMessage, saferTexts, SHIPPED, tokensAllowed, usable, type Wording, WORDING_KEYS, wordingTrouble, wordingTroubles, wordingWhole,
} from "@/lib/messages/templates";
import {
  addTallies, bySignal, COMPARISON_WEEKS, judgedOf, MIN_JUDGED, NO_FIGURES, NO_RECORD, type PilotFacts, type PilotFigures, pilotReport, pilotSteps, platformKey, shareRight, shareWords, type Tally, VERDICTS,
} from "@/lib/pilot/words";

const tally = (signalId: string, version: number, flagged: number, right: number, noise: number, unsure = 0): Tally => ({ signalId, version, flagged, right, noise, unsure });

describe("how right a signal was judged to be", () => {
  it("is right out of right and noise, and leaves not sure out", () => {
    expect(shareRight(tally("P1", 1, 60, 30, 10, 20))).toEqual({ kind: "share", pct: 75 });
    expect(shareWords(shareRight(tally("P1", 1, 60, 30, 10, 20)))).toBe("75.0%");
  });

  it("gives no percentage under the minimum, and says so", () => {
    expect(shareRight(tally("P2", 1, 40, MIN_JUDGED - 2, 1))).toEqual({ kind: "too_few" });
    expect(shareWords({ kind: "too_few" })).toBe("too few to say");
    expect(shareRight(tally("P2", 1, 40, 0, 0, 7))).toEqual({ kind: "none" });
    expect(shareWords({ kind: "none" })).toBe("none judged");
  });

  it("adds versions of one signal together, in the order of the signals", () => {
    const rows = [tally("P11", 1, 10, 4, 1), tally("P2", 1, 20, 5, 5), tally("P2", 2, 8, 6, 1, 1)];
    const by = bySignal(rows, ["P1", "P2", "P11"]);
    expect(by.map((t) => t.signalId)).toEqual(["P2", "P11"]);
    expect(by[0]).toMatchObject({ flagged: 28, right: 11, noise: 6, unsure: 1 });
    expect(judgedOf(addTallies(rows))).toBe(23);
  });

  it("has three verdicts and no fourth", () => {
    expect([...VERDICTS]).toEqual(["right", "noise", "unsure"]);
  });
});

const FACTS: PilotFacts = { licenceChecked: false, pilotStarted: false, sourcePlatform: null, templatesKept: 0, noContactConfirmedBy: null, keptAgreed: false, keptDays: 14, languagesInUse: 0, languagesWanted: 4 };

describe("the steps of a pilot", () => {
  it("nothing is done before anything is on record", () => {
    const steps = pilotSteps(FACTS, NO_RECORD, NO_FIGURES);
    expect(steps).toHaveLength(9);
    expect(steps.every((s) => s.state === "waiting")).toBe(true);
  });

  it("a step is done only when everything it asks for is there", () => {
    const partly = pilotSteps({ ...FACTS, licenceChecked: true }, NO_RECORD, NO_FIGURES);
    expect(partly.find((s) => s.id === "onboard")!.state).toBe("under_way");
    const whole = pilotSteps({ ...FACTS, licenceChecked: true, pilotStarted: true }, { ...NO_RECORD, dpaSignedOn: "2026-12-01" }, NO_FIGURES);
    expect(whole.find((s) => s.id === "onboard")!.state).toBe("done");
  });

  it("the comparison group must have run for six complete weeks, and kept must be agreed", () => {
    const figures: PilotFigures = { ...NO_FIGURES, keep: { ...NO_FIGURES.keep, complete: 7, withComparison: COMPARISON_WEEKS } };
    expect(pilotSteps(FACTS, NO_RECORD, figures).find((s) => s.id === "kept")!.state).toBe("under_way");
    expect(pilotSteps({ ...FACTS, keptAgreed: true }, NO_RECORD, figures).find((s) => s.id === "kept")!.state).toBe("done");
    const short: PilotFigures = { ...figures, keep: { ...figures.keep, withComparison: COMPARISON_WEEKS - 1 } };
    expect(pilotSteps({ ...FACTS, keptAgreed: true }, NO_RECORD, short).find((s) => s.id === "kept")!.state).toBe("under_way");
  });

  it("verdicts in three weeks, and a rule change, before tuning is done", () => {
    const judged: PilotFigures = { ...NO_FIGURES, weeks: { scored: 4, first: "2026-W45", newest: "2026-W48" }, judged: { tallies: [tally("P1", 1, 30, 10, 5)], weeks: 3 } };
    expect(pilotSteps(FACTS, NO_RECORD, judged).find((s) => s.id === "verdicts")!.state).toBe("done");
    expect(pilotSteps(FACTS, NO_RECORD, judged).find((s) => s.id === "tuned")!.state).toBe("waiting");
    expect(pilotSteps(FACTS, NO_RECORD, { ...judged, rules: { version: 2 } }).find((s) => s.id === "tuned")!.state).toBe("done");
  });

  it("the last step wants both answers and a yes or no", () => {
    const answered = { ...NO_RECORD, hoursSaved: "Six hours a week.", wouldPay: "R 12 000 a month." };
    expect(pilotSteps(FACTS, answered, NO_FIGURES).find((s) => s.id === "report")!.state).toBe("under_way");
    expect(pilotSteps(FACTS, { ...answered, decision: "yes", decisionOn: "2027-02-01" }, NO_FIGURES).find((s) => s.id === "report")!.state).toBe("done");
  });
});

describe("the pilot report", () => {
  const figures: PilotFigures = {
    ...NO_FIGURES,
    imports: { committed: 42, first: "2026-10-05", newest: "2026-12-01", kinds: ["bets", "deposits", "players"] },
    weeks: { scored: 9, first: "2026-W40", newest: "2026-W48" },
    rules: { version: 3 },
    judged: { tallies: [tally("P1", 1, 40, 22, 8, 2), tally("P5", 1, 12, 3, 6)], weeks: 3 },
    keep: { days: 14, complete: 7, withComparison: 7, open: { players: 900, betAgain: 414, contacted: 520 }, comparison: { players: 100, betAgain: 38 } },
    protect: { players: 210, actedOn: 190, onTime: 170, late: 20, missed: 12, actions: 260 },
    packs: { made: 2, signed: 2 },
    lists: { built: 6, exported: 5 },
  };
  const report = pilotReport({
    operator: { name: "Example Bets", licenceNumber: "SAMPLE-0000", licensingBoard: "A board", isSample: true },
    pilot: { startedOn: "2026-10-05", endsOn: "2026-12-03", days: 60 },
    facts: { ...FACTS, licenceChecked: true, pilotStarted: true, sourcePlatform: "BetTech", keptAgreed: true },
    record: { ...NO_RECORD, dpaSignedOn: "2026-10-01", dpaSignedBy: "T Mokoena, director", dpaForLonda: "P Owner", dpaKeptAt: "Contracts folder", hoursSaved: "Six hours a week.", wouldPay: "R 12 000 a month.", decision: "yes", decisionOn: "2026-12-02", decisionNote: "Said by their director." },
    figures, countedAt: "2 Dec 2026, 09:00", signalNames: { P1: "Deposits climbing", P5: "Night play" }, signalOrder: ["P1", "P5"], madeOn: "2026-12-03", madeBy: "P Owner",
  });

  it("carries the four things the roadmap asks for, with counts", () => {
    expect(report).toContain("# Pilot report: Example Bets");
    expect(report).toContain("41 of 52 Protect flags were judged");
    expect(report).toContain("| P1 Deposits climbing | 40 | 32 | 22 | 8 | 2 | 73.3% |");
    expect(report).toContain("| P5 Night play | 12 | 9 | 3 | 6 | 0 | too few to say |");
    expect(report).toContain("414 of 900 bet again (46.0%)");
    expect(report).toContain("38 of 100 bet again (38.0%)");
    expect(report).toContain("Six hours a week.");
    expect(report).toContain("R 12 000 a month.");
    expect(report).toContain("**Yes**, on 2026-12-02.");
  });

  it("says it is sample data when the operator is generated, and names no player", () => {
    expect(report).toContain("SAMPLE DATA");
    expect(report).not.toMatch(/\bP-\d{3,}/);
    expect(report).not.toContain(String.fromCharCode(0x2014));
  });

  it("says plainly what is not there", () => {
    const empty = pilotReport({
      operator: { name: "New Op", licenceNumber: null, licensingBoard: null, isSample: false }, pilot: { startedOn: null, endsOn: null, days: null }, facts: FACTS, record: NO_RECORD, figures: NO_FIGURES,
      countedAt: null, signalNames: {}, signalOrder: [], madeOn: "2026-12-03", madeBy: "P Owner",
    });
    expect(empty).not.toContain("SAMPLE DATA");
    expect(empty).toContain("No Protect flag was raised.");
    expect(empty).toContain("No week is complete yet, so there is no result.");
    expect(empty).toContain("They have not said yet.");
    expect(empty.match(/Not recorded\./g)!.length).toBe(3);
  });
});

describe("wording in another language", () => {
  // Not real isiZulu: stand-in text with the parts a wording must carry, to test the rules it is held to.
  const whole: Wording = Object.fromEntries(
    WORDING_KEYS.map((key) => [key, key === "safer" ? `Umyalezo {operator}. Usizo: ${HELPLINE.number}.` : `Sawubona {operator}. ${tokensAllowed(key).filter((t) => t !== "operator").map((t) => `{${t}}`).join(" ")} STOP. 18+. ${HELPLINE.number}.`]),
  );

  it("English is in use as shipped, and four languages are empty slots", () => {
    expect(SHIPPED.filter((l) => l.inUse).map((l) => l.id)).toEqual(["en"]);
    expect(SHIPPED.filter((l) => !l.inUse)).toHaveLength(4);
    expect(usable("zu")).toBe(false);
    expect(keepTemplate("K1", "zu")).toBeNull();
  });

  it("a text must be fillable from the same records as the English, and carry what every message carries", () => {
    expect(wordingTrouble("K1", "")).toBe("Nothing is written.");
    expect(wordingTrouble("K1", `Sawubona {operator} {market} STOP 18+ ${HELPLINE.number}`)).toContain("{market} cannot be filled");
    expect(wordingTrouble("K1", `Sawubona {days_since} STOP 18+ ${HELPLINE.number}`)).toContain("{operator}");
    expect(wordingTrouble("K1", "Sawubona {operator} STOP 18+")).toContain(HELPLINE.number);
    expect(wordingTrouble("K1", `Sawubona {operator} STOP ${HELPLINE.number}`)).toContain("18+");
    expect(wordingTrouble("K1", `Sawubona {operator} 18+ ${HELPLINE.number}`)).toContain("STOP");
    expect(wordingTrouble("K1", `Sawubona {operator STOP 18+ ${HELPLINE.number}`)).toContain("brace");
    expect(wordingTrouble("safer", `Umyalezo {operator}. STOP. ${HELPLINE.number}`)).toContain("not marketing");
    expect(wordingTrouble("safer", whole.safer!)).toBeNull();
    for (const key of KEEP_SIGNALS) expect(wordingTrouble(key, whole[key]!), key).toBeNull();
    expect(wordingWhole(whole)).toBe(true);
  });

  it("a language is used only with whole wording, a named reviewer, and switched on", () => {
    const row = { languageId: "zu", wording: whole, reviewer: "N Dlamini", reviewedOn: "2026-12-01", inUse: true };
    expect(languagesWith([row]).find((l) => l.id === "zu")!.inUse).toBe(true);
    expect(languagesWith([{ ...row, reviewer: null }]).find((l) => l.id === "zu")!.inUse).toBe(false);
    expect(languagesWith([{ ...row, reviewer: "  " }]).find((l) => l.id === "zu")!.inUse).toBe(false);
    expect(languagesWith([{ ...row, inUse: false }]).find((l) => l.id === "zu")!.inUse).toBe(false);
    const { K3: _dropped, ...partial } = whole;
    expect(languagesWith([{ ...row, wording: partial }]).find((l) => l.id === "zu")!.inUse).toBe(false);
    expect(Object.keys(wordingTroubles(partial))).toEqual(["K3"]);
    // English is never replaced by what is stored.
    expect(languagesWith([{ ...row, languageId: "en" }]).find((l) => l.id === "en")!.wording.K1).toContain("Hi from {operator}");
  });

  it("a draft is offered in every language in use, English first, and in no other", () => {
    const set = languagesWith([{ languageId: "zu", wording: whole, reviewer: "N Dlamini", reviewedOn: "2026-12-01", inUse: true }]);
    const texts = keepDraftTexts("K1", { daysSince: 9 }, "Example Bets", set);
    expect(texts.map((t) => t.languageId)).toEqual(["en", "zu"]);
    expect(texts[1]!.text).toContain("Sawubona Example Bets. 9 STOP");
    expect(saferTexts("Example Bets", set).map((t) => t.languageId)).toEqual(["en", "zu"]);
    expect(keepDraft("K1", { daysSince: 9 }, "Example Bets", "xh", set).ok).toBe(false);
    expect(saferGamblingMessage("Example Bets", "af", set).ok).toBe(false);
    // A draft whose records cannot fill it is left out in every language.
    expect(keepDraftTexts("K1", {}, "Example Bets", set)).toEqual([]);
  });
});

describe("a mapping template's platform", () => {
  it("goes by one spelling", () => {
    expect(platformKey(" Bet Tech ")).toBe("bettech");
    expect(platformKey("BetTech")).toBe(platformKey("bet-tech"));
    expect(platformKey("Other")).not.toBe(platformKey("BetTech"));
  });
});

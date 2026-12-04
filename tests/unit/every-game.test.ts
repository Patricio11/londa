import { describe, expect, it } from "vitest";
import { groupOf, isCasino, isScheduled, productOf } from "@/lib/engine/products";
import { DEFAULT_PROMO, whyNotPromoted } from "@/lib/guard/promoted";
import { duration, reasonFor, thresholdFor } from "@/lib/engine/reasons";
import { DEFAULT_RULE_SET as RULES, type RuleSet, upgradeRuleSet } from "@/lib/engine/rules";
import { scorePlayer } from "@/lib/engine/score";
import { SIGNALS } from "@/lib/engine/signals";
import { sittingsOf } from "@/lib/engine/sittings";
import { KEEP_SIGNALS, PROTECT_SIGNALS, type Baseline, type DayFacts, type Facts, type SessionFact, type SignalId } from "@/lib/engine/types";
import { THIN } from "@/lib/format";
import type { PlayDayRow } from "@/lib/work/journey";
import { buildTrace, type TraceEvent } from "@/lib/work/trace";
import { dayFromIso } from "@/lib/week";

const E = dayFromIso("2026-11-29"); // a Sunday
const R = 100;
const MIN = 60_000;
const at = (day: number, hour: number, minute = 0) => day * 86_400_000 - 2 * 3_600_000 + (hour * 60 + minute) * MIN;
const NO_CONTEXT = { roundDays: {} };

const BASELINE: Baseline = {
  betDays: 20, betCount: 20, usualGapDays: 2, longestGapDays: 3, medianStakeCents: 2 * R,
  stakeByProduct: { slots: { median: 2 * R, count: 20 } },
  depCount: 10, depDays: 10, usualDepositCents: 200 * R, marketWeekdays: {},
};

/** A session on a slot: `minutes` long from `hour`, a spin every 6 seconds at `stake` cents, losing 4%. */
function slot(day: number, hour: number, minutes: number, stake = 2 * R, over: Partial<SessionFact> = {}): SessionFact {
  const rounds = minutes * 10;
  return { startedAt: at(day, hour), endedAt: at(day, hour) + minutes * MIN, rounds, stakedCents: rounds * stake, wonCents: Math.round(rounds * stake * 0.96), product: "slots", ...over };
}

/** A day row as the model writes it, for a day of `minutes` on slots. */
function playDay(day: number, minutes: number, over: Partial<DayFacts> = {}): DayFacts {
  const stake = minutes * 10 * 2 * R;
  return { day, depCount: 0, depCents: 0, betCount: 0, nightBets: 0, markets: [], stakeCents: stake, payoutCents: Math.round(stake * 0.96), stakeByGroup: { casino: stake }, minutes, nightMinutes: 0, ...over };
}

/** The steady slots regular: an hour every other evening at R2 a spin, for eight weeks. */
function regular(over: Partial<Facts> = {}): Facts {
  const days = Array.from({ length: 28 }, (_, i) => E - 54 + i * 2);
  return {
    asOf: E, registeredDay: E - 400, accountOpen: true, lastBetDay: days.at(-1)!, depositsEver: 30, firstDepositDay: E - 300,
    days: days.map((d) => playDay(d, 60)),
    deposits: [], bets: [], withdrawals: [], bonuses: [], limitChanges: [], openingBalanceCents: 0,
    sessions: days.filter((d) => d > E - 15).map((d) => slot(d, 19, 60)),
    baseline: BASELINE,
    ...over,
  };
}

const fire = (id: SignalId, facts: Facts, rules: RuleSet = RULES) => SIGNALS[id](facts, rules, NO_CONTEXT);
const text = (id: SignalId, values: Record<string, unknown>) => reasonFor({ signalId: id, values: values as never, observedOn: E }).replaceAll(THIN, " ");

describe("products", () => {
  it("names every game, groups it, and knows which may be promoted", () => {
    expect(groupOf("slots")).toBe("casino");
    expect(groupOf("horse_racing")).toBe("betting");
    expect(groupOf("lucky_numbers")).toBe("numbers");
    expect(productOf("poker")).toBe("other"); // a product Londa does not know is other
    expect(isCasino("crash_instant")).toBe(true);
    expect(isScheduled("virtual_sports")).toBe(false);
    expect(["sports", "horse_racing", "lucky_numbers"].every((p) => whyNotPromoted(p, DEFAULT_PROMO) === null)).toBe(true);
    expect(["slots", "live_casino", "table_games", "crash_instant", "virtual_sports", "other"].every((p) => whyNotPromoted(p, DEFAULT_PROMO) !== null)).toBe(true);
    expect(whyNotPromoted("slots", DEFAULT_PROMO)).toContain("casino product");
  });
});

describe("sittings", () => {
  it("joins sessions on any game with a break under 15 minutes, and counts overlapping time once", () => {
    const sittings = sittingsOf([
      slot(E, 19, 60),
      slot(E, 20, 30, 2 * R, { startedAt: at(E, 20, 14), endedAt: at(E, 20, 44), product: "live_casino" }), // 14 minutes later: same sitting
      slot(E, 20, 20, 2 * R, { startedAt: at(E, 20, 30), endedAt: at(E, 20, 50) }), // overlaps the last
      slot(E, 21, 30, 2 * R, { startedAt: at(E, 21, 5), endedAt: at(E, 21, 35) }), // 15 minutes after: a new sitting
    ]);
    expect(sittings).toHaveLength(2);
    expect(sittings[0]).toMatchObject({ minutes: 110, sessions: 3, products: ["slots", "live_casino"] });
    expect(sittings[1]!.minutes).toBe(30);
  });
});

describe("every-game signals", () => {
  it("the steady slots regular raises nothing on either list", () => {
    for (const id of [...KEEP_SIGNALS, ...PROTECT_SIGNALS]) expect(fire(id, regular()), id).toBeNull();
    expect(scorePlayer(regular(), RULES, NO_CONTEXT, { withinPeriod: false }).protectLevel).toBe("none");
  });

  it("P9 fires on three sittings of four hours or more in seven days", () => {
    const long = [E - 5, E - 3, E - 1].map((d) => slot(d, 18, 240));
    expect(fire("P9", regular({ sessions: long }))?.values).toMatchObject({ times: 3, longestMinutes: 240 });
    expect(fire("P9", regular({ sessions: long.slice(1) }))).toBeNull();
    expect(fire("P9", regular({ sessions: [E - 5, E - 3, E - 1].map((d) => slot(d, 18, 239)) }))).toBeNull();
    // Two games back to back with a 10 minute break are one sitting.
    const joined = [E - 5, E - 3, E - 1].flatMap((d) => [slot(d, 18, 120), slot(d, 20, 120, 2 * R, { startedAt: at(d, 20, 10), endedAt: at(d, 22, 10) })]);
    expect(fire("P9", regular({ sessions: joined }))).not.toBeNull();
    expect(fire("P9", regular({ sessions: [E - 9, E - 3, E - 1].map((d) => slot(d, 18, 240)) }))).toBeNull(); // one is outside the 7 days
  });

  it("P11 fires when a losing sitting is followed within the hour at double the stake a round, three times in 14 days", () => {
    const chase = (day: number, gap = 30, multiple = 2) => [
      slot(day, 18, 60, 2 * R, { wonCents: 0 }), // lost R1 200
      slot(day, 19, 30, 2 * R * multiple, { startedAt: at(day, 19, gap), endedAt: at(day, 19, gap) + 30 * MIN }),
    ];
    const three = [E - 10, E - 6, E - 2];
    expect(fire("P11", regular({ sessions: three.flatMap((d) => chase(d)) }))?.values).toMatchObject({ times: 3, biggestLossCents: 1200 * R });
    expect(fire("P11", regular({ sessions: [E - 6, E - 2].flatMap((d) => chase(d)) }))).toBeNull();
    expect(fire("P11", regular({ sessions: three.flatMap((d) => chase(d, 61)) }))).toBeNull(); // more than an hour later
    expect(fire("P11", regular({ sessions: three.flatMap((d) => chase(d, 30, 1.5)) }))).toBeNull(); // not double
    expect(fire("P11", regular({ sessions: three.flatMap((d) => chase(d, 10)) }))).toBeNull(); // 10 minutes is the same sitting
    expect(RULES.P11.serious).toBe(true);
  });

  it("P12 fires on three hours or more in seven days at 12 rounds a minute or faster", () => {
    const fast = (day: number, minutes: number, perMinute: number) => slot(day, 20, minutes, 2 * R, { rounds: minutes * perMinute });
    expect(fire("P12", regular({ sessions: [fast(E - 4, 100, 15), fast(E - 1, 80, 12)] }))?.values).toMatchObject({ minutes: 180, roundsPerMinute: 14 });
    expect(fire("P12", regular({ sessions: [fast(E - 4, 100, 15), fast(E - 1, 79, 12)] }))).toBeNull();
    expect(fire("P12", regular({ sessions: [fast(E - 4, 100, 15), fast(E - 1, 80, 11)] }))).toBeNull(); // too slow to count
  });

  it("P13 fires when a betting player's stake moves to casino games", () => {
    const sports = (day: number, cents: number): DayFacts => ({ day, depCount: 0, depCents: 0, betCount: 2, nightBets: 0, markets: ["PSL"], stakeCents: cents, payoutCents: 0, stakeByGroup: { betting: cents } });
    const before = Array.from({ length: 12 }, (_, i) => sports(E - 50 + i * 3, 100 * R));
    const after = [E - 10, E - 6, E - 2].map((d) => playDay(d, 60)); // R1 200 a day on slots
    const drift = regular({ days: [...before, ...after, sports(E - 4, 100 * R)] });
    expect(fire("P13", drift)?.values).toMatchObject({ priorPercent: 0, recentPercent: 97, casinoCents: 3600 * R });
    expect(fire("P13", regular())).toBeNull(); // always on slots is no drift
    expect(fire("P13", regular({ days: [...before, playDay(E - 2, 4)] }))).toBeNull(); // R80 on slots is not R1 000
  });

  it("P14 fires on a week's loss three times the usual week and at least R2 000", () => {
    const week = (to: number, loss: number): DayFacts => ({ ...playDay(to - 2, 60), stakeCents: 2000 * R, payoutCents: 2000 * R - loss });
    const usual = [1, 2, 3, 4, 5, 6].map((n) => week(E - n * 7, 500 * R));
    expect(fire("P14", regular({ days: [...usual, week(E, 2000 * R)] }))?.values).toMatchObject({ lossCents: 2000 * R, usualCents: 500 * R });
    expect(fire("P14", regular({ days: [...usual, week(E, 1499 * R)] }))).toBeNull(); // under three times
    const small = [1, 2, 3, 4, 5, 6].map((n) => week(E - n * 7, 100 * R));
    expect(fire("P14", regular({ days: [...small, week(E, 1999 * R)] }))).toBeNull(); // under R2 000
    expect(fire("P14", regular({ days: [...usual.slice(0, 2), week(E, 3000 * R)] }))).toBeNull(); // too few weeks to know the usual
    // A player who often wins has a small usual week. A loss no bigger than their worst week is their normal swing.
    const swings = [1, 2, 3, 4, 5, 6].map((n) => week(E - n * 7, n === 3 ? 6000 * R : n % 2 === 0 ? -3000 * R : 200 * R));
    expect(fire("P14", regular({ days: [...swings, week(E, 5000 * R)] }))).toBeNull();
    expect(fire("P14", regular({ days: [...swings, week(E, 6001 * R)] }))?.values).toMatchObject({ worstCents: 6000 * R });
  });

  it("P15 fires when weekly time played rises half again three weeks running, from five hours", () => {
    const weeks = (minutes: number[]) => minutes.map((m, i) => playDay(E - (3 - i) * 7, m));
    expect(fire("P15", regular({ days: weeks([300, 450, 700, 1100]) }))?.values).toMatchObject({ weeklyMinutes: [300, 450, 700, 1100] });
    expect(fire("P15", regular({ days: weeks([299, 450, 700, 1100]) }))).toBeNull();
    expect(fire("P15", regular({ days: weeks([300, 450, 600, 1100]) }))).toBeNull();
  });

  it("P5 fires on time played after midnight as well as on bets", () => {
    const nights = [E - 12, E - 9, E - 6, E - 3].map((d) => playDay(d, 120, { nightMinutes: 60 }));
    expect(fire("P5", regular({ days: nights }))?.values).toMatchObject({ nightMinutes: 240, minutes: 480 });
    expect(fire("P5", regular({ days: nights.map((d) => ({ ...d, nightMinutes: 40 })) }))).toBeNull(); // a third
    expect(fire("P5", regular({ days: nights.slice(0, 2) }))).toBeNull(); // four hours is too little to say
  });

  it("P7 holds each product against itself", () => {
    const sessions = Array.from({ length: 10 }, (_, i) => slot(E - 1 - i, 19, 30, 4 * R));
    expect(fire("P7", regular({ sessions }))?.values).toMatchObject({ product: "slots", recentCents: 4 * R, usualCents: 2 * R });
    // Moving from R200 sport bets to R2 spins is not a rise, and R100 bets are not a fall for slots.
    const sport = { ...BASELINE, stakeByProduct: { sports: { median: 200 * R, count: 20 }, slots: { median: 2 * R, count: 20 } } };
    const bets = Array.from({ length: 12 }, (_, i) => ({ at: at(E - 1 - i, 15), stakeCents: 100 * R, payoutCents: 0, settledAt: null, product: "sports" }));
    expect(fire("P7", regular({ baseline: sport, bets }))).toBeNull();
    // A product the player never played before has nothing to compare with.
    expect(fire("P7", regular({ baseline: { ...BASELINE, stakeByProduct: { sports: { median: 50 * R, count: 20 } } }, sessions }))).toBeNull();
  });

  it("a losing session that empties the balance counts for depositing after losses", () => {
    const deposit = (day: number, hour: number, minute: number) => ({ at: at(day, hour, minute), cents: 200 * R, method: "voucher", status: "success" });
    const nights = [E - 6, E - 4, E - 2];
    const facts = regular({
      // Each night's session loses the R200 on the account; ten minutes after it ends, R200 more goes in.
      deposits: [deposit(E - 6, 18, 0), ...nights.map((d) => deposit(d, 19, 10))],
      sessions: nights.map((d) => slot(d, 18, 60, 2 * R, { stakedCents: 1200 * R, wonCents: 1000 * R })),
    });
    expect(fire("P3", facts)?.values).toMatchObject({ times: 3 });
  });

  it("K4 counts a winning session as the win before a withdrawal", () => {
    const won = slot(E - 6, 18, 60, 2 * R, { wonCents: 3000 * R });
    const w = { requestedAt: at(E - 6, 20), cents: 1900 * R, status: "paid", completedAt: at(E - 5, 9) };
    const facts = regular({ sessions: [won], withdrawals: [w], lastBetDay: E - 6, openingBalanceCents: 0 });
    expect(fire("K4", facts)?.signalId).toBe("K4");
  });
});

describe("the rule set upgrade", () => {
  it("adds the every-game signals to a rule set stored before them, and keeps what was set", () => {
    const old = JSON.parse(JSON.stringify(RULES)) as Record<string, unknown>;
    for (const id of ["P11", "P12", "P13", "P14", "P15"]) delete old[id];
    old.P9 = { on: false, serious: false, offBecause: "Needs session data, which no file in Appendix A carries." };
    old.P5 = { on: true, serious: false, share: 0.3, minBets: 20, days: 14 };
    old.version = 4;
    const up = upgradeRuleSet(old as unknown as RuleSet)!;
    expect(up.rules.P9).toEqual(RULES.P9);
    expect(up.rules.P13).toEqual(RULES.P13);
    expect(up.rules.P5).toEqual({ ...RULES.P5, share: 0.3 }); // the share someone set stays
    expect(up.added).toContain("Long sittings switched on: a sessions file now carries the data it needs.");
    expect(up.added).toContain("Chasing losses added and switched on.");
    expect(upgradeRuleSet(RULES)).toBeNull();
  });
});

describe("reason lines for every game", () => {
  it("say what happened in plain words with real numbers", () => {
    expect(duration(45)).toBe("45 minutes");
    expect(duration(240)).toBe("4 hours");
    expect(duration(260)).toBe("4 hours 20 minutes");
    expect(text("P9", { times: 3, days: 7, minHours: 4, longestMinutes: 380 })).toBe("Sat for 4 hours or more 3 times in the last 7 days, the longest 6 hours 20 minutes.");
    expect(text("P11", { times: 3, days: 14, biggestLossCents: 120000 })).toBe(
      "Started again within the hour at double the stake a round or more after a losing sitting, 3 times in the last 14 days. The biggest loss before one was R 1 200.",
    );
    expect(text("P12", { minutes: 200, roundsPerMinute: 14, days: 7 })).toBe("Played 3 hours 20 minutes in the last 7 days at 14 rounds a minute.");
    expect(text("P13", { priorPercent: 5, recentPercent: 82, casinoCents: 360000, days: 14 })).toBe(
      "Casino games took 82% of the stake over the last 14 days (R 3 600), up from 5% in the six weeks before.",
    );
    expect(text("P14", { lossCents: 520000, usualCents: 90000, days: 7 })).toBe("Lost R 5 200 over the last 7 days, more than in any of the six weeks before. The usual week lost R 900.");
    expect(text("P15", { weeklyMinutes: [300, 450, 700, 1100] })).toBe("Time played rose three weeks running: 5 hours, then 7 hours 30 minutes, 11 hours 40 minutes and 18 hours 20 minutes.");
    expect(text("P5", { nightMinutes: 240, minutes: 480, days: 14 })).toBe("Played 4 hours of 8 hours between midnight and 05:00 over the last 14 days.");
    expect(text("P7", { product: "slots", recentCents: 400, usualCents: 200, days: 14, bets: 10 })).toBe(
      "Median stake on slots was R 4 a round over the last 14 days, up from R 2 in the six weeks before.",
    );
    expect(text("P7", { product: "sports", recentCents: 40000, usualCents: 20000, days: 14, bets: 10 })).toBe(
      "Median stake on sports was R 400 over the last 14 days, up from R 200 in the six weeks before.",
    );
    for (const id of ["P9", "P11", "P12", "P13", "P14", "P15"]) expect(thresholdFor(id, RULES), id).not.toBe("This signal is switched off.");
  });
});

describe("the trace for every game", () => {
  const row = (day: number, hour: number, minutes: number, over: Partial<TraceEvent> = {}): TraceEvent => ({
    at: at(day, hour) + minutes * MIN, kind: "session", a: "Golden Savanna", b: "slots", cents: 960 * R, cents2: 880 * R, startedAt: at(day, hour), rounds: 480, ...over,
  });
  it("writes a session where it ended, moves the balance by what it won or lost, and marks the long sittings", () => {
    const events = [E - 5, E - 3, E - 1].flatMap((d) => [row(d, 18, 135), row(d, 20, 135, { startedAt: at(d, 20, 25), at: at(d, 22, 40), a: "Rhino Riches" })]);
    const { rows, unseen } = buildTrace({
      events, openingCents: 1000 * R, rules: RULES, asOf: E, fromDay: E - 13, toDay: E,
      flags: [{ list: "protect", signalId: "P9", values: { times: 3, days: 7, minHours: 4, longestMinutes: 280 } }],
    });
    expect(unseen).toEqual([]);
    expect(rows[0]!.moveCents).toBe(-80 * R);
    expect(rows.at(-1)!.balanceCents).toBe(1000 * R - 6 * 80 * R);
    expect(rows.filter((r) => r.marks.some((m) => m.signalId === "P9"))).toHaveLength(6);
  });
  it("marks the sessions after a loss for chasing, and only the fast ones for fast play", () => {
    const events = [
      row(E - 4, 18, 60, { cents2: 360 * R }), // lost R600
      row(E - 4, 19, 30, { startedAt: at(E - 4, 19, 45), at: at(E - 4, 20, 15), cents: 1200 * R, cents2: 900 * R, rounds: 240 }),
      row(E - 2, 18, 60, { a: "Diamond Mines", b: "crash_instant", rounds: 900 }),
    ];
    const { rows } = buildTrace({
      events, openingCents: 2000 * R, rules: RULES, asOf: E, fromDay: E - 13, toDay: E,
      flags: [
        { list: "protect", signalId: "P11", values: { times: 3, days: 14, biggestLossCents: 600 * R } },
        { list: "protect", signalId: "P12", values: { minutes: 60, roundsPerMinute: 15, days: 7 } },
      ],
    });
    expect(rows.map((r) => r.marks.map((m) => m.signalId).join(" "))).toEqual(["P11", "P11", "P12"]);
  });
});

describe("the product journey and the play summary", () => {
  it("names the first day on each new product and the week the stake moved", async () => {
    const { playJourney } = await import("@/lib/work/journey");
    const iso = (d: number) => new Date(d * 86_400_000).toISOString().slice(0, 10);
    const days: PlayDayRow[] = [
      { day: iso(E - 27), by_product: { sports: { stake: 40000 } } },
      { day: iso(E - 20), by_product: { sports: { stake: 40000 } } },
      { day: iso(E - 12), by_product: { sports: { stake: 20000 }, crash_instant: { stake: 60000 } } },
      { day: iso(E - 5), by_product: { crash_instant: { stake: 60000 } } },
    ];
    const journey = playJourney(days);
    expect(journey.map((j) => j.what)).toEqual(["First played crash and instant games", "Most of the stake moved from betting to casino games"]);
    expect(journey[1]!.note!.replaceAll(THIN, " ")).toBe("75% of the week's stake, R 600, went on casino games.");
  });

  it("splits play by product, joins sittings, and works out the cost of an hour", async () => {
    const { summarisePlay, nightMinutesOf } = await import("@/lib/work/play-summary");
    const play = summarisePlay({
      bets: [{ product: "sports", stakeCents: 200 * R, netCents: -200 * R }],
      sessions: [slot(E - 1, 19, 60), slot(E - 1, 20, 60, 2 * R, { startedAt: at(E - 1, 20, 5), endedAt: at(E - 1, 21, 5) }), slot(E - 20, 19, 60)],
      to: at(E + 1, 0),
      hasSessionsFile: true,
    });
    expect(play.products.map((p) => p.product)).toEqual(["slots", "sports"]);
    expect(play.products[0]).toMatchObject({ sessions: 3, minutes: 180, rounds: 1800 });
    expect(play.sittings).toHaveLength(1);
    expect(play.sittings[0]).toMatchObject({ minutes: 125, sessions: 2 });
    expect(play.week).toMatchObject({ minutes: 120, nightMinutes: 0, sittings: 1, longestMinutes: 125 });
    // An hour on the slots is 600 spins at R 2, R 1 200 staked, and lost 4% of it.
    expect(play.costPerHourCents).toBe(48 * R);
    expect(nightMinutesOf(at(E, 23), at(E + 1, 2))).toBe(120);
  });
});

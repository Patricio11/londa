import { describe, expect, it } from "vitest";
import { isHarmLevel, keepLevel, protectLevel } from "@/lib/engine/levels";
import { reasonFor } from "@/lib/engine/reasons";
import { DEFAULT_RULE_SET as RULES, SIGNAL_NAME } from "@/lib/engine/rules";
import { scorePlayer, skippedSignals } from "@/lib/engine/score";
import { SIGNALS } from "@/lib/engine/signals";
import { KEEP_SIGNALS, PROTECT_SIGNALS, type Baseline, type Facts, type RunContext, type SignalId, type SignalResult } from "@/lib/engine/types";
import { THIN } from "@/lib/format";
import { dayFromIso } from "@/lib/week";

const E = dayFromIso("2026-11-29"); // a Sunday: the day every test measures back from
const R = 100;
const at = (day: number, hour: number, minute = 0) => day * 86_400_000 - 2 * 3_600_000 + (hour * 60 + minute) * 60_000;
const NO_CONTEXT: RunContext = { roundDays: {} };
const NO_HARM = { withinPeriod: false };

const BASELINE: Baseline = {
  betDays: 10, betCount: 20, usualGapDays: 4, longestGapDays: 4, medianStakeCents: 50 * R,
  depCount: 10, depDays: 10, usualDepositCents: 100 * R, marketWeekdays: {},
};

/** The steady regular: a R 100 deposit and two R 50 bets every 4 days, the last the day before E. */
function steady(over: Partial<Facts> = {}): Facts {
  const sessions = [E - 25, E - 21, E - 17, E - 13, E - 9, E - 5, E - 1];
  return {
    asOf: E,
    registeredDay: E - 400,
    accountOpen: true,
    lastBetDay: E - 1,
    depositsEver: 40,
    firstDepositDay: E - 160,
    days: sessions.map((day) => ({ day, depCount: 1, depCents: 100 * R, betCount: 2, nightBets: 0, markets: ["UK 49s Teatime"] })),
    deposits: sessions.map((day) => ({ at: at(day, 18), cents: 100 * R, method: "voucher", status: "success" })),
    bets: sessions
      .filter((day) => day > E - 14)
      .flatMap((day) => [10, 25].map((m) => ({ at: at(day, 18, m), stakeCents: 50 * R, payoutCents: 0, settledAt: at(day, 19, m) }))),
    withdrawals: [],
    bonuses: [],
    limitChanges: [],
    openingBalanceCents: 0,
    baseline: BASELINE,
    ...over,
  };
}

const fire = (id: SignalId, facts: Facts, context: RunContext = NO_CONTEXT) => SIGNALS[id](facts, RULES, context);

describe("the control", () => {
  it("the steady regular raises no signal on either list", () => {
    const score = scorePlayer(steady(), RULES, NO_CONTEXT, NO_HARM);
    expect(score).toEqual({ keep: [], protect: [], keepLevel: "none", protectLevel: "none", silenced: [] });
    for (const id of [...KEEP_SIGNALS, ...PROTECT_SIGNALS]) expect(fire(id, steady()), id).toBeNull();
  });
});

describe("Keep signals", () => {
  it("K1 fires when the silence is more than twice the usual gap, at least 5 days, and longer than any gap before", () => {
    expect(fire("K1", steady({ lastBetDay: E - 16 }))?.values).toMatchObject({ daysSince: 16, usualGapDays: 4 });
    expect(fire("K1", steady({ lastBetDay: E - 8 }))).toBeNull(); // exactly twice is not more than twice
    expect(fire("K1", steady({ lastBetDay: E - 9 }))).not.toBeNull();
    const daily = { ...BASELINE, usualGapDays: 1, longestGapDays: 1 };
    expect(fire("K1", steady({ lastBetDay: E - 4, baseline: daily }))).toBeNull(); // under 5 days
    expect(fire("K1", steady({ lastBetDay: E - 5, baseline: daily }))).not.toBeNull();
    expect(fire("K1", steady({ lastBetDay: E - 16, baseline: { ...BASELINE, betDays: 5 } }))).toBeNull(); // no rhythm to break
    expect(fire("K1", steady({ lastBetDay: E - 16, baseline: { ...BASELINE, longestGapDays: 16 } }))).toBeNull(); // has been away this long before
    expect(fire("K1", steady({ lastBetDay: E - 16, baseline: null }))).toBeNull();
  });

  it("K2 fires when the average deposit over 14 days is under half the usual", () => {
    const deposits = (cents: number, days: number[]) => days.map((d) => ({ at: at(d, 18), cents, method: "voucher", status: "success" }));
    const usual = { ...BASELINE, usualDepositCents: 150 * R };
    expect(fire("K2", steady({ deposits: deposits(60 * R, [E - 10, E - 3]), baseline: usual }))?.values).toMatchObject({ recentCents: 60 * R, usualCents: 150 * R });
    expect(fire("K2", steady({ deposits: deposits(75 * R, [E - 10, E - 3]), baseline: usual }))).toBeNull(); // exactly half
    expect(fire("K2", steady({ deposits: deposits(60 * R, [E - 3]), baseline: usual }))).toBeNull(); // one deposit says too little
    expect(fire("K2", steady({ deposits: deposits(60 * R, [E - 20, E - 15]), baseline: usual }))).toBeNull(); // outside the 14 days
  });

  it("K3 fires on two failed deposits in 7 days with no success since", () => {
    const failed = (day: number, minute: number) => ({ at: at(day, 18, minute), cents: 100 * R, method: "instant_eft", status: "failed" });
    const base = steady().deposits;
    expect(fire("K3", steady({ deposits: [...base, failed(E, 0), failed(E, 6)] }))?.values).toMatchObject({ failed: 2 });
    expect(fire("K3", steady({ deposits: [...base, failed(E, 0)] }))).toBeNull();
    const thenWorked = { at: at(E, 18, 30), cents: 100 * R, method: "voucher", status: "success" };
    expect(fire("K3", steady({ deposits: [...base, failed(E, 0), failed(E, 6), thenWorked] }))).toBeNull();
    expect(fire("K3", steady({ deposits: [failed(E - 8, 0), failed(E - 8, 6)] }))).toBeNull(); // more than 7 days ago
  });

  it("K4 fires when at least 90% of the estimated balance was withdrawn after a win and no bet followed", () => {
    const won = (over: Partial<Facts> = {}, withdrawn = 1500 * R) =>
      steady({
        lastBetDay: E - 8,
        deposits: [{ at: at(E - 8, 18), cents: 100 * R, method: "voucher", status: "success" }],
        bets: [{ at: at(E - 8, 18, 10), stakeCents: 100 * R, payoutCents: 1600 * R, settledAt: at(E - 8, 19, 10) }],
        withdrawals: [{ requestedAt: at(E - 7, 9), cents: withdrawn, status: "paid", completedAt: at(E - 6, 11) }],
        ...over,
      });
    expect(fire("K4", won())?.values).toMatchObject({ withdrawnCents: 1500 * R, sharePercent: 94, daysSinceBet: 8 });
    expect(fire("K4", won({}, 1440 * R))).not.toBeNull(); // exactly 90%
    expect(fire("K4", won({}, 1400 * R))).toBeNull(); // 87.5%
    expect(fire("K4", won({ lastBetDay: E - 2 }))).toBeNull(); // bet again within 3 days of now
    const lost = won();
    expect(fire("K4", { ...lost, bets: [{ ...lost.bets[0]!, payoutCents: 0 }], openingBalanceCents: 1600 * R })).toBeNull(); // no win came first
    const betAfter = { at: at(E - 6, 12), stakeCents: 50 * R, payoutCents: 0, settledAt: at(E - 6, 13) };
    expect(fire("K4", won({ bets: [...won().bets, betAfter], lastBetDay: E - 6 }))).toBeNull(); // played on after asking
  });

  it("K5 fires when bonus wagering was met and no deposit came in the 7 days after", () => {
    const bonus = (metDay: number) => [{ grantedAt: at(metDay - 7, 12), cents: 100 * R, wageringMetAt: at(metDay, 19, 30) }];
    const quiet = { deposits: steady().deposits.filter((d) => d.at < at(E - 9, 19, 30)) };
    expect(fire("K5", steady({ ...quiet, bonuses: bonus(E - 9) }))?.values).toMatchObject({ metDay: E - 9, daysSince: 9 });
    expect(fire("K5", steady({ ...quiet, bonuses: bonus(E - 7) }))).not.toBeNull();
    expect(fire("K5", steady({ ...quiet, bonuses: bonus(E - 6) }))).toBeNull(); // the 7 days have not passed
    expect(fire("K5", steady({ bonuses: bonus(E - 9) }))).toBeNull(); // deposited since
    expect(fire("K5", steady({ ...quiet, bonuses: [{ grantedAt: at(E - 16, 12), cents: 100 * R, wageringMetAt: null }] }))).toBeNull();
  });

  it("K6 fires when the usual round ran twice and the player bet on neither", () => {
    const habit = { ...BASELINE, marketWeekdays: { PSL: [0, 0, 0, 0, 0, 6, 0] } }; // six Saturdays out of six
    const ran: RunContext = { roundDays: { PSL: [E - 8, E - 1] } };
    const f = steady({ baseline: habit });
    expect(fire("K6", f, ran)?.values).toMatchObject({ market: "PSL", weekday: 5, missedDays: [E - 8, E - 1] });
    expect(fire("K6", f, { roundDays: { PSL: [E - 1] } })).toBeNull(); // the calendar says one of them did not run
    const betOne = f.days.map((d) => (d.day === E - 1 ? { ...d, markets: ["PSL"] } : d));
    expect(fire("K6", { ...f, days: betOne }, ran)).toBeNull(); // missed once, not twice
    expect(fire("K6", steady({ baseline: { ...BASELINE, marketWeekdays: { PSL: [0, 0, 0, 0, 0, 4, 0] } } }), ran)).toBeNull(); // not a habit
  });

  it("K7 fires for a new player with one deposit and no second in 10 days", () => {
    const fresh = (over: Partial<Facts>) => steady({ registeredDay: E - 19, depositsEver: 1, firstDepositDay: E - 19, baseline: null, ...over });
    expect(fire("K7", fresh({}))?.values).toMatchObject({ daysSince: 19 });
    expect(fire("K7", fresh({ depositsEver: 2 }))).toBeNull();
    expect(fire("K7", fresh({ registeredDay: E - 31 }))).toBeNull();
    expect(fire("K7", fresh({ firstDepositDay: E - 9 }))).toBeNull();
    expect(fire("K7", fresh({ firstDepositDay: E - 10 }))).not.toBeNull();
  });
});

describe("Protect signals", () => {
  it("P1 fires when weekly deposits rise by half or more three weeks running", () => {
    const weeks = (rands: number[]) => rands.map((r, i) => ({ day: E - (3 - i) * 7, depCount: 1, depCents: r * R, betCount: 0, nightBets: 0, markets: [] }));
    expect(fire("P1", steady({ days: weeks([400, 650, 1100, 1800]) }))?.values).toEqual({ weeklyCents: [400 * R, 650 * R, 1100 * R, 1800 * R] });
    expect(fire("P1", steady({ days: weeks([400, 600, 900, 1350]) }))).not.toBeNull(); // exactly half more each week
    expect(fire("P1", steady({ days: weeks([400, 650, 1100, 1600]) }))).toBeNull(); // the last step is 45%
    expect(fire("P1", steady({ days: weeks([50, 80, 130, 200]) }))).toBeNull(); // starts under R 100 a week
  });

  it("P2 fires on 5 or more deposits in a day that is at least 3 times the daily norm", () => {
    const burst = (count: number) => [{ day: E - 1, depCount: count, depCents: count * 100 * R, betCount: count, nightBets: 0, markets: [] }];
    expect(fire("P2", steady({ days: burst(6) }))?.values).toMatchObject({ deposits: 6, day: E - 1, usualPerDay: 1 });
    expect(fire("P2", steady({ days: burst(5) }))).not.toBeNull();
    expect(fire("P2", steady({ days: burst(4) }))).toBeNull();
    expect(fire("P2", steady({ days: burst(6), baseline: { ...BASELINE, depCount: 25, depDays: 10 } }))).toBeNull(); // 6 is under 3 times 2.5
    expect(fire("P2", steady({ days: burst(6), baseline: null }))).not.toBeNull(); // no baseline: held to one a day
    expect(fire("P2", steady({ days: [{ ...burst(6)[0]!, day: E - 7 }] }))).toBeNull(); // outside the 7 days
  });

  it("P3 fires on 3 or more deposits within 30 minutes of the estimated balance running out", () => {
    // The planted Saturday night: each deposit is lost in one bet five minutes later.
    const night = (slots: Array<[number, number, number]>) => ({
      deposits: slots.map(([h, m, r]) => ({ at: at(E - 1, h, m), cents: r * R, method: "voucher", status: "success" })),
      bets: slots.map(([h, m, r]) => ({ at: at(E - 1, h, m + 5), stakeCents: r * R, payoutCents: 0, settledAt: at(E - 1, h, m + 13) })),
    });
    const planted: Array<[number, number, number]> = [[19, 0, 100], [19, 25, 100], [19, 50, 150], [20, 20, 150], [21, 0, 200], [21, 30, 200]];
    // 19:25, 19:50, 20:20 and 21:30 follow an empty balance within 30 minutes. 21:00 comes 35 minutes after.
    expect(fire("P3", steady(night(planted)))?.values).toMatchObject({ times: 4 });
    expect(fire("P3", steady(night(planted.slice(0, 3))))).toBeNull(); // twice is not enough
    expect(fire("P3", steady(night(planted.slice(0, 4))))).not.toBeNull();
    // The same night with money still in the account never reaches near zero.
    expect(fire("P3", steady({ ...night(planted), openingBalanceCents: 5000 * R }))).toBeNull();
  });

  it("P4 fires on 2 withdrawals cancelled by the player in 14 days", () => {
    const w = (day: number, status: string) => ({ requestedAt: at(day - 1, 21), cents: 700 * R, status, completedAt: at(day, 8) });
    expect(fire("P4", steady({ withdrawals: [w(E - 9, "cancelled_by_player"), w(E - 3, "cancelled_by_player")] }))?.values).toMatchObject({ times: 2, cancelledDays: [E - 9, E - 3] });
    expect(fire("P4", steady({ withdrawals: [w(E - 3, "cancelled_by_player")] }))).toBeNull();
    expect(fire("P4", steady({ withdrawals: [w(E - 9, "rejected"), w(E - 3, "cancelled_by_player")] }))).toBeNull(); // the operator's refusal is not the player's choice
    expect(fire("P4", steady({ withdrawals: [w(E - 14, "cancelled_by_player"), w(E - 3, "cancelled_by_player")] }))).toBeNull(); // 15 days apart from now
  });

  it("P5 fires when 40% or more of at least 20 bets fell between midnight and 05:00", () => {
    const fortnight = (bets: number, night: number) => [{ day: E - 3, depCount: 0, depCents: 0, betCount: bets, nightBets: night, markets: [] }];
    expect(fire("P5", steady({ days: fortnight(24, 12) }))?.values).toMatchObject({ nightBets: 12, bets: 24 });
    expect(fire("P5", steady({ days: fortnight(20, 8) }))).not.toBeNull(); // exactly 40% of exactly 20
    expect(fire("P5", steady({ days: fortnight(24, 9) }))).toBeNull(); // 37.5%
    expect(fire("P5", steady({ days: fortnight(19, 12) }))).toBeNull(); // too few bets to say
  });

  it("P6 fires when a declined card or EFT is followed by a voucher within the hour, twice in 14 days", () => {
    const pair = (day: number, gapMinutes: number, status = "declined", method = "card") => [
      { at: at(day, 18), cents: 200 * R, method, status },
      { at: at(day, 18, gapMinutes), cents: 200 * R, method: "voucher", status: "success" },
    ];
    expect(fire("P6", steady({ deposits: [...pair(E - 9, 20), ...pair(E - 2, 20)] }))?.values).toMatchObject({ times: 2, declinedMethod: "card" });
    expect(fire("P6", steady({ deposits: [...pair(E - 9, 20), ...pair(E - 2, 60)] }))).not.toBeNull(); // exactly an hour
    expect(fire("P6", steady({ deposits: [...pair(E - 9, 20), ...pair(E - 2, 61)] }))).toBeNull();
    expect(fire("P6", steady({ deposits: [...pair(E - 9, 20), ...pair(E - 2, 20, "failed")] }))).toBeNull(); // a failure is not a decline
    expect(fire("P6", steady({ deposits: [...pair(E - 9, 20), ...pair(E - 2, 20, "declined", "wallet")] }))).toBeNull();
    expect(fire("P6", steady({ deposits: pair(E - 2, 20) }))).toBeNull();
  });

  it("P7 fires when the median stake over 14 days is at least double the usual", () => {
    const bets = (count: number, stake: number) => Array.from({ length: count }, (_, i) => ({ at: at(E - 1 - (i % 10), 12, i), stakeCents: stake, payoutCents: 0, settledAt: null }));
    const usual = { ...BASELINE, medianStakeCents: 20 * R };
    expect(fire("P7", steady({ bets: bets(16, 50 * R), baseline: usual }))?.values).toMatchObject({ recentCents: 50 * R, usualCents: 20 * R });
    expect(fire("P7", steady({ bets: bets(16, 40 * R), baseline: usual }))).not.toBeNull(); // exactly double
    expect(fire("P7", steady({ bets: bets(16, 39 * R), baseline: usual }))).toBeNull();
    expect(fire("P7", steady({ bets: bets(9, 50 * R), baseline: usual }))).toBeNull(); // too few bets to say
    expect(fire("P7", steady({ bets: bets(16, 50 * R), baseline: { ...usual, betCount: 9 } }))).toBeNull();
  });

  it("P8 fires when a deposit limit is raised or removed twice in 30 days, and needs the limits file", () => {
    const change = (day: number, oldValue: number | null, newValue: number | null, kind = "deposit_daily") => ({ at: at(day, 20), kind, oldValue, newValue });
    expect(fire("P8", steady({ limitChanges: [change(E - 25, 200 * R, 500 * R), change(E - 9, 500 * R, 1000 * R)] }))?.values).toMatchObject({ times: 2 });
    expect(fire("P8", steady({ limitChanges: [change(E - 25, 200 * R, 500 * R), change(E - 9, 500 * R, null)] }))).not.toBeNull(); // removed counts
    expect(fire("P8", steady({ limitChanges: [change(E - 25, 500 * R, 200 * R), change(E - 9, 200 * R, 100 * R)] }))).toBeNull(); // lowered
    expect(fire("P8", steady({ limitChanges: [change(E - 31, 200 * R, 500 * R), change(E - 9, 500 * R, 1000 * R)] }))).toBeNull();
    expect(fire("P8", steady({ limitChanges: [change(E - 25, 200 * R, 500 * R, "stake"), change(E - 9, 500 * R, 1000 * R)] }))).toBeNull();
    expect(fire("P8", steady({ limitChanges: null }))).toBeNull();
  });

  it("P10 is off and says why; the session signals are skipped without a sessions file", () => {
    expect(RULES.P9.on).toBe(true);
    expect(RULES.P10.on).toBe(false);
    expect(skippedSignals(RULES, true, true)).toEqual([
      { signalId: "P10", why: "Needs legal review: inferring pay or grant dates may be inferring something sensitive." },
    ]);
    expect(skippedSignals(RULES, false).map((s) => s.signalId)).toEqual(["P8", "P9", "P10", "P11", "P12", "P15"]);
    expect(skippedSignals(RULES, true, false).find((s) => s.signalId === "P11")?.why).toBe("No game sessions file has been imported.");
    expect(skippedSignals({ ...RULES, K2: { ...RULES.K2, on: false } }, true)[0]).toEqual({ signalId: "K2", why: "Switched off in the rule set." });
  });
});

describe("levels", () => {
  const r = (signalId: SignalId): SignalResult => ({ signalId, values: {}, observedOn: E });
  it("Keep is Likely with one signal and Very likely with two or more", () => {
    expect(keepLevel([])).toBe("none");
    expect(keepLevel([r("K1")])).toBe("likely");
    expect(keepLevel([r("K1"), r("K6")])).toBe("very_likely");
  });
  it("Protect is Watch, Concern or Act now by count and by seriousness", () => {
    expect(protectLevel([], RULES)).toBe("none");
    expect(protectLevel([r("P5")], RULES)).toBe("watch");
    expect(protectLevel([r("P4")], RULES)).toBe("concern"); // one serious signal is enough
    expect(protectLevel([r("P5"), r("P7")], RULES)).toBe("concern"); // two that are not serious
    expect(protectLevel([r("P5"), r("P7"), r("P8")], RULES)).toBe("concern"); // three, none serious
    expect(protectLevel([r("P2"), r("P3")], RULES)).toBe("concern");
    expect(protectLevel([r("P2"), r("P3"), r("P5")], RULES)).toBe("act_now");
    expect(["watch", "concern", "act_now", "none"].map((l) => isHarmLevel(l as never))).toEqual([false, true, true, false]);
  });
});

describe("quiet after harm (Rule 5)", () => {
  const gone = steady({ lastBetDay: E - 16 });
  it("a broken rhythm is on Keep when there is no harm on record", () => {
    const score = scorePlayer(gone, RULES, NO_CONTEXT, NO_HARM);
    expect(score.keep.map((k) => k.signalId)).toEqual(["K1"]);
    expect(score.keepLevel).toBe("likely");
  });
  it("the same player is silent on Keep after harm in the last 90 days", () => {
    const score = scorePlayer(gone, RULES, NO_CONTEXT, { withinPeriod: true });
    expect(score.keep).toEqual([]);
    expect(score.keepLevel).toBe("none");
    expect(score.silenced.map((k) => k.signalId)).toEqual(["K1"]);
  });
  it("harm this very week silences Keep too", () => {
    const w = (day: number) => ({ requestedAt: at(day - 1, 21), cents: 700 * R, status: "cancelled_by_player", completedAt: at(day, 8) });
    const score = scorePlayer({ ...gone, withdrawals: [w(E - 9), w(E - 3)] }, RULES, NO_CONTEXT, NO_HARM);
    expect(score.protectLevel).toBe("concern");
    expect(score.keep).toEqual([]);
    expect(score.silenced.map((k) => k.signalId)).toEqual(["K1"]);
  });
  it("Protect at Watch does not silence Keep: the player is on both lists", () => {
    const change = (day: number, o: number, nw: number) => ({ at: at(day, 20), kind: "deposit_daily", oldValue: o, newValue: nw });
    const score = scorePlayer({ ...gone, limitChanges: [change(E - 25, 200, 500), change(E - 20, 500, 1000)] }, RULES, NO_CONTEXT, NO_HARM);
    expect([score.keepLevel, score.protectLevel]).toEqual(["likely", "watch"]);
  });
  it("a closed account raises no Keep signal at all", () => {
    const score = scorePlayer({ ...gone, accountOpen: false }, RULES, NO_CONTEXT, NO_HARM);
    expect([score.keep, score.silenced]).toEqual([[], []]);
  });
  it("a signal switched off in the rule set does not run", () => {
    const score = scorePlayer(gone, { ...RULES, K1: { ...RULES.K1, on: false } }, NO_CONTEXT, NO_HARM);
    expect(score.keep).toEqual([]);
  });
});

describe("reason lines", () => {
  // Money is printed with a thin space that never wraps. The tests read easier with a plain one.
  const reason = (signalId: SignalId, values: SignalResult["values"]) => reasonFor({ signalId, values, observedOn: E }).replaceAll(THIN, " ");
  it("are whole sentences with real numbers and dates", () => {
    expect(reason("K1", { daysSince: 16, usualGapDays: 4 })).toBe("Has not bet for 16 days. Usually bets every 4 days.");
    expect(reason("K2", { recentCents: 6000, usualCents: 15000, days: 14 })).toBe("Deposits averaged R 60 over the last 14 days, down from R 150 in the six weeks before.");
    expect(reason("K6", { market: "PSL", weekday: 5, missedDays: [E - 8, E - 1] })).toBe("Bet on PSL most Saturdays, and missed the last two: Sat 21 Nov and Sat 28 Nov.");
    expect(reason("P1", { weeklyCents: [40000, 65000, 110000, 180000] })).toBe("Deposits rose three weeks running: R 400, then R 650, R 1 100 and R 1 800.");
    expect(reason("P4", { times: 2, days: 14, cancelledDays: [E - 9, E - 3] })).toBe("Cancelled 2 withdrawals in the last 14 days, on Fri 20 Nov and Thu 26 Nov.");
    expect(reason("P5", { nightBets: 12, bets: 24, days: 14 })).toBe("Placed 12 of 24 bets between midnight and 05:00 over the last 14 days.");
    expect(reason("P6", { times: 2, days: 14, declinedMethod: "instant_eft" })).toBe("An instant EFT deposit was declined and a voucher deposit followed within the hour, twice in the last 14 days.");
  });
  it("say the balance is an estimate where they rest on it", () => {
    expect(reason("K4", { withdrawnCents: 150000, sharePercent: 94, withdrawnDay: E - 7, daysSinceBet: 8 })).toBe(
      "Withdrew R 1 500 on Sun 22 Nov after a win, about 94% of the estimated balance, and has not bet for 8 days.",
    );
    expect(reason("P3", { times: 4, days: 7, withinMinutes: 30 })).toBe("Deposited within 30 minutes of the estimated balance running out, 4 times in the last 7 days.");
  });
  it("every signal has a name and a reason that ends in a full stop and carries no dash", () => {
    for (const id of [...KEEP_SIGNALS, ...PROTECT_SIGNALS]) {
      expect(SIGNAL_NAME[id].length, id).toBeGreaterThan(3);
      const text = reason(id, { market: "PSL", weekday: 5, missedDays: [E - 8, E - 1], weeklyCents: [1, 2, 3, 4], cancelledDays: [E], raisedDays: [E] });
      expect(text.endsWith("."), id).toBe(true);
      expect(text.includes(String.fromCharCode(8212)) || text.includes(String.fromCharCode(8211)), id).toBe(false);
    }
  });
});

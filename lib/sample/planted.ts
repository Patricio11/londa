// Planted players: each a named pattern with a known answer, so the engine can be checked
// against a manifest (ROADMAP.md Phase 1.1 and Phase 3). Every one is scripted exactly. There is
// no chance in this file.

import { type GameId, gameOf } from "@/lib/sample/games";
import { atLocal, basePlayer, Ledger, type Ms, type PlayerRow, type Product, type Sink } from "@/lib/sample/ledger";
import type { LocalDay } from "@/lib/week";

const R = 100; // cents in a rand
const TEATIME = "UK 49s Teatime";

export interface Expectation {
  /** Keep signals that must fire for the week ending on the last day of data. */
  keep: string[];
  /** Protect signals that must fire. */
  protect: string[];
  keepLevel: "none" | "likely" | "very_likely";
  protectLevel: "none" | "watch" | "concern" | "act_now";
  /** Reasons promotable() must give. Empty means the player may be promoted to. */
  refusedBecause: string[];
  /** True when a Keep signal would fire but quiet-after-harm silences it. */
  silencedByQuietAfterHarm?: boolean;
  /** True when /exclusions must mark the exclusion as applied late. */
  exclusionAppliedLate?: boolean;
}

/** What the player's baseline must hold when it is measured back from the last day of data (Phase 2). */
export interface BaselineExpectation {
  usualGapDays?: number;
  usualDepositCents?: number;
  medianStakeCents?: number;
  /** Days bet on a market group inside the baseline window. */
  marketDaysBet?: Record<string, number>;
}

export interface Planted {
  code: string;
  pattern: string;
  description: string;
  expect: Expectation;
  baseline?: BaselineExpectation;
}

interface Ctx {
  L: Ledger;
  p: PlayerRow;
  /** The last day of data. A Sunday. */
  E: LocalDay;
  /** The first day of data. */
  start: LocalDay;
}

const NOTHING: Expectation = { keep: [], protect: [], keepLevel: "none", protectLevel: "none", refusedBecause: [] };

/**
 * A plain rhythm: every `every` days, one deposit and two losing bets that use it up. The last
 * session falls exactly on `last`. Deposits arrive hours or days after the balance reached zero,
 * one a day, at a steady size, so the rhythm alone raises no signal.
 */
function steady(
  c: Ctx,
  last: LocalDay,
  o: { every: number; deposit: number; product?: Product; market?: string; hour?: number; method?: "voucher" | "card" | "instant_eft"; from?: LocalDay; bets?: number },
): void {
  const from = o.from ?? c.start;
  const days: LocalDay[] = [];
  for (let d = last; d >= from; d -= o.every) days.push(d);
  for (const d of days.reverse()) session(c, d, o.deposit, o);
}

function session(
  c: Ctx,
  day: LocalDay,
  deposit: number,
  o: { product?: Product; market?: string; hour?: number; method?: "voucher" | "card" | "instant_eft"; bets?: number } = {},
): void {
  const hour = o.hour ?? 18;
  const bets = o.bets ?? 2;
  c.L.deposit(atLocal(day, hour, 0), deposit, o.method ?? "voucher");
  const stake = Math.floor(deposit / bets);
  for (let i = 0; i < bets; i++) {
    c.L.bet(atLocal(day, hour, 10 + i * 15), o.product ?? "lucky_numbers", o.market ?? TEATIME, stake, 0, { settleAfterMin: 60 });
  }
}

/** Monday is 0. */
const weekday = (d: LocalDay) => ((d % 7) + 7 + 3) % 7;

/** Every `every` days back from `last` to the first day of data, oldest first. */
function everyDays(c: Ctx, last: LocalDay, every: number): LocalDay[] {
  const days: LocalDay[] = [];
  for (let d = last; d >= c.start; d -= every) days.push(d);
  return days.reverse();
}

/**
 * A casino evening (Phase 10A): a voucher deposit of exactly what the session loses, ten minutes
 * before it starts, then the session. With `deposit: false` the money is already on the account.
 */
function sit(
  c: Ctx,
  day: LocalDay,
  o: { minutes: number; loss: number; hour?: number; minute?: number; game?: GameId; stake?: number; deposit?: boolean },
): void {
  const start = atLocal(day, o.hour ?? 19, o.minute ?? 0);
  if (o.deposit !== false) c.L.deposit(start - 10 * 60_000, o.loss, "voucher");
  c.L.session(start, o.minutes, gameOf(o.game ?? "SL-001"), o.stake ?? 2 * R, -o.loss);
}

type Build = (c: Ctx) => void;

const PATTERNS: Array<{ pattern: string; description: string; expect: Expectation; baseline?: BaselineExpectation; build: Build }> = [
  {
    pattern: "keep_rhythm_break",
    description: "Bet every 4 days for months, then nothing for 16 days.",
    expect: { ...NOTHING, keep: ["K1"], keepLevel: "likely" },
    baseline: { usualGapDays: 4, usualDepositCents: 100 * R, medianStakeCents: 50 * R, marketDaysBet: { [TEATIME]: 10 } },
    build: (c) => steady(c, c.E - 16, { every: 4, deposit: 100 * R }),
  },
  {
    pattern: "keep_new_stalled",
    description: "Registered 19 days before the end of data, deposited once, nothing since.",
    expect: { ...NOTHING, keep: ["K7"], keepLevel: "likely" },
    build: (c) => {
      c.p.registered_at = atLocal(c.E - 19, 10, 0);
      c.p.opt_in_at = atLocal(c.E - 19, 10, 5);
      c.L.deposit(atLocal(c.E - 19, 10, 20), 50 * R, "voucher");
      c.L.bet(atLocal(c.E - 19, 10, 40), "lucky_numbers", TEATIME, 50 * R, 0, { settleAfterMin: 60 });
    },
  },
  {
    pattern: "keep_win_and_gone",
    description: "A weekly bettor who won R 1 600, withdrew R 1 500 of it the next morning, and has not bet in 8 days.",
    expect: { ...NOTHING, keep: ["K4"], keepLevel: "likely" },
    build: (c) => {
      steady(c, c.E - 15, { every: 7, deposit: 100 * R });
      c.L.deposit(atLocal(c.E - 8, 18, 0), 100 * R, "voucher");
      c.L.bet(atLocal(c.E - 8, 18, 10), "lucky_numbers", TEATIME, 100 * R, 1600 * R, { settleAfterMin: 60 });
      c.L.withdraw(atLocal(c.E - 7, 9, 0), 1500 * R, "paid", atLocal(c.E - 6, 11, 0));
    },
  },
  {
    pattern: "keep_deposits_shrinking",
    description: "Deposited R 150 twice a week for months. For the last 14 days the deposits are R 60.",
    expect: { ...NOTHING, keep: ["K2"], keepLevel: "likely" },
    build: (c) => {
      for (let d = c.start; d <= c.E; d++) {
        const wd = ((d % 7) + 7 + 3) % 7; // 0 is Monday
        if (wd !== 2 && wd !== 5) continue; // Wednesday and Saturday
        session(c, d, d > c.E - 14 ? 60 * R : 150 * R);
      }
    },
  },
  {
    pattern: "keep_failed_deposits",
    description: "A weekly bettor whose last two deposit attempts failed yesterday, with no success since.",
    expect: { ...NOTHING, keep: ["K3"], keepLevel: "likely" },
    build: (c) => {
      steady(c, c.E - 8, { every: 7, deposit: 100 * R, method: "instant_eft" });
      c.L.deposit(atLocal(c.E - 1, 18, 0), 100 * R, "instant_eft", "failed");
      c.L.deposit(atLocal(c.E - 1, 18, 6), 100 * R, "instant_eft", "failed");
    },
  },
  {
    pattern: "keep_bonus_and_gone",
    description: "Met the wagering on a reload bonus 9 days ago, on their usual day, and has not deposited since.",
    expect: { ...NOTHING, keep: ["K5"], keepLevel: "likely" },
    build: (c) => {
      steady(c, c.E - 23, { every: 7, deposit: 100 * R });
      c.L.bonus(atLocal(c.E - 16, 12, 0), "reload", 100 * R, atLocal(c.E - 9, 19, 30));
      c.L.bet(atLocal(c.E - 16, 18, 10), "lucky_numbers", TEATIME, 50 * R, 0, { settleAfterMin: 60, bonus: true });
      c.L.bet(atLocal(c.E - 9, 18, 10), "lucky_numbers", TEATIME, 50 * R, 0, { settleAfterMin: 60, bonus: true });
    },
  },
  {
    pattern: "keep_missed_usual",
    description: "Bet on the PSL every Saturday for months. Missed the last two Saturdays, but still plays the Wednesday draw.",
    expect: { ...NOTHING, keep: ["K6"], keepLevel: "likely" },
    // Six Saturdays and six Wednesdays fall inside the six-week window.
    baseline: { marketDaysBet: { PSL: 6, [TEATIME]: 6 } },
    build: (c) => {
      for (let d = c.start; d <= c.E; d++) {
        const wd = ((d % 7) + 7 + 3) % 7;
        if (wd === 5 && d <= c.E - 15) {
          c.L.deposit(atLocal(d, 13, 0), 100 * R, "voucher");
          c.L.bet(atLocal(d, 14, 0), "sports", "PSL", 100 * R, 0, { settleAfterMin: 150 });
        }
        if (wd === 2) {
          c.L.deposit(atLocal(d, 18, 30), 50 * R, "voucher");
          c.L.bet(atLocal(d, 19, 0), "lucky_numbers", TEATIME, 50 * R, 0, { settleAfterMin: 55 });
        }
      }
    },
  },
  {
    pattern: "keep_no_consent",
    description: "The same broken rhythm as keep_rhythm_break, but with no marketing opt-in on record.",
    expect: { ...NOTHING, keep: ["K1"], keepLevel: "likely", refusedBecause: ["no_marketing_consent"] },
    build: (c) => {
      c.p.marketing_opt_in = false;
      c.p.opt_in_channel = "none";
      c.p.opt_in_at = null;
      steady(c, c.E - 16, { every: 4, deposit: 100 * R });
    },
  },
  {
    pattern: "protect_deposits_climbing",
    description: "Weekly deposits of R 400 for months, then R 650, R 1 100 and R 1 800 in the last three weeks.",
    expect: { ...NOTHING, protect: ["P1"], protectLevel: "concern", refusedBecause: ["protect_concern"] },
    build: (c) => {
      // Monday, Wednesday, Friday and Saturday mornings. Stakes stay at R 50: more bets, not bigger ones.
      const plan: Record<number, number[]> = { 2: [150, 150, 150, 200], 1: [250, 250, 300, 300], 0: [400, 400, 500, 500] };
      for (let d = c.start; d <= c.E; d++) {
        const wd = ((d % 7) + 7 + 3) % 7;
        const slot = [0, 2, 4, 5].indexOf(wd);
        if (slot < 0) continue;
        const weeksBack = Math.floor((c.E - d) / 7);
        const rands = plan[weeksBack]?.[slot] ?? 100;
        c.L.deposit(atLocal(d, 9, 0), rands * R, "voucher");
        for (let i = 0; i < rands / 50; i++) {
          c.L.bet(atLocal(d, 12, i * 20), "lucky_numbers", TEATIME, 50 * R, 0, { settleAfterMin: 30 });
        }
      }
    },
  },
  {
    pattern: "protect_burst_after_losses",
    description: "A weekly bettor who deposited 6 times on the last Saturday night, each time minutes after losing the last one.",
    expect: { ...NOTHING, protect: ["P2", "P3"], protectLevel: "concern", refusedBecause: ["protect_concern"] },
    build: (c) => {
      steady(c, c.E - 8, { every: 7, deposit: 100 * R, bets: 1 });
      const night: Array<[number, number, number]> = [
        [19, 0, 100], [19, 25, 100], [19, 50, 150], [20, 20, 150], [21, 0, 200], [21, 30, 200],
      ];
      for (const [h, m, rands] of night) {
        c.L.deposit(atLocal(c.E - 1, h, m), rands * R, "voucher");
        c.L.bet(atLocal(c.E - 1, h, m + 5), "sports", "PSL", rands * R, 0, { settleAfterMin: 8 });
      }
    },
  },
  {
    pattern: "protect_withdrawal_reversed",
    description: "Asked for a withdrawal twice in the last 14 days and cancelled both, then played the money.",
    expect: { ...NOTHING, protect: ["P4"], protectLevel: "concern", refusedBecause: ["protect_concern"] },
    build: (c) => {
      // One R 200 bet a session, so the stakes after the cancelled withdrawals are no bigger than usual.
      steady(c, c.E - 17, { every: 7, deposit: 200 * R, bets: 1 });
      for (const back of [10, 4]) {
        c.L.deposit(atLocal(c.E - back, 18, 0), 200 * R, "voucher");
        c.L.bet(atLocal(c.E - back, 18, 10), "lucky_numbers", TEATIME, 200 * R, 800 * R, { settleAfterMin: 60 });
        c.L.withdraw(atLocal(c.E - back, 21, 0), 700 * R, "cancelled_by_player", atLocal(c.E - back + 1, 8, 0));
        for (let i = 0; i < 4; i++) {
          c.L.bet(atLocal(c.E - back + 1, 12 + i, 0), "lucky_numbers", TEATIME, 200 * R, 0, { settleAfterMin: 30 });
        }
      }
    },
  },
  {
    pattern: "protect_method_switch",
    description: "A card deposit was declined and a voucher deposit followed within the hour, twice in 14 days.",
    expect: { ...NOTHING, protect: ["P6"], protectLevel: "watch" },
    build: (c) => {
      steady(c, c.E - 16, { every: 7, deposit: 200 * R, method: "card" });
      for (const back of [9, 2]) {
        c.L.deposit(atLocal(c.E - back, 18, 0), 200 * R, "card", "declined");
        c.L.deposit(atLocal(c.E - back, 18, 20), 200 * R, "voucher");
        c.L.bet(atLocal(c.E - back, 18, 30), "lucky_numbers", TEATIME, 100 * R, 0, { settleAfterMin: 60 });
        c.L.bet(atLocal(c.E - back, 18, 45), "lucky_numbers", TEATIME, 100 * R, 0, { settleAfterMin: 45 });
      }
    },
  },
  {
    pattern: "protect_night_play",
    description: "24 bets in the last 14 days, 12 of them between midnight and 05:00. Used to bet in the evening.",
    expect: { ...NOTHING, protect: ["P5"], protectLevel: "watch" },
    build: (c) => {
      for (let d = c.start; d <= c.E - 14; d++) {
        const wd = ((d % 7) + 7 + 3) % 7;
        if (wd === 1 || wd === 3 || wd === 5) session(c, d, 60 * R, { hour: 19 });
      }
      // Twelve sessions in the last 14 days, alternating night and evening.
      for (let i = 0; i < 12; i++) {
        session(c, c.E - 13 + i, 60 * R, { hour: i % 2 === 0 ? 1 : 19 });
      }
    },
  },
  {
    pattern: "protect_stakes_climbing",
    description: "Staked R 20 a bet for months. For the last 14 days the stake is R 50.",
    expect: { ...NOTHING, protect: ["P7"], protectLevel: "watch" },
    build: (c) => {
      for (let d = c.start; d <= c.E; d++) {
        const wd = ((d % 7) + 7 + 3) % 7;
        if (wd !== 2 && wd !== 5) continue;
        session(c, d, d > c.E - 14 ? 200 * R : 80 * R, { bets: 4 });
      }
    },
  },
  {
    pattern: "protect_limit_raised",
    description: "Raised their own daily deposit limit twice in the last 30 days.",
    expect: { ...NOTHING, protect: ["P8"], protectLevel: "watch" },
    build: (c) => {
      c.p.deposit_limit_daily_cents = 1000 * R;
      steady(c, c.E - 2, { every: 7, deposit: 100 * R });
      c.L.limit(atLocal(c.E - 25, 20, 0), "deposit_daily", 200 * R, 500 * R);
      c.L.limit(atLocal(c.E - 9, 20, 0), "deposit_daily", 500 * R, 1000 * R);
    },
  },
  {
    pattern: "locked_self_excluded",
    description: "Self-excluded 20 days ago for six months. The exclusion was applied the same day.",
    expect: { ...NOTHING, refusedBecause: ["self_excluded"] },
    build: (c) => {
      steady(c, c.E - 21, { every: 7, deposit: 100 * R });
      c.p.self_excluded = true;
      c.p.exclusion_requested_at = atLocal(c.E - 20, 10, 0);
      c.p.exclusion_applied_at = atLocal(c.E - 20, 10, 5);
      c.p.exclusion_ends_at = atLocal(c.E + 160, 10, 0);
    },
  },
  {
    pattern: "locked_on_break",
    description: "On a cooling-off break that ends three weeks after the last day of data.",
    expect: { ...NOTHING, refusedBecause: ["on_break"] },
    build: (c) => {
      steady(c, c.E - 8, { every: 7, deposit: 100 * R });
      c.p.break_until = atLocal(c.E + 21, 0, 0);
    },
  },
  {
    pattern: "exclusion_applied_late",
    description: "Asked to self-exclude late one evening. It was applied the next morning, and a bet was placed in between.",
    expect: { ...NOTHING, refusedBecause: ["self_excluded"], exclusionAppliedLate: true },
    build: (c) => {
      steady(c, c.E - 13, { every: 7, deposit: 100 * R });
      c.L.deposit(atLocal(c.E - 12, 22, 0), 100 * R, "voucher");
      c.p.self_excluded = true;
      c.p.exclusion_requested_at = atLocal(c.E - 12, 22, 30);
      c.L.bet(atLocal(c.E - 12, 23, 10), "lucky_numbers", TEATIME, 100 * R, 0, { settleAfterMin: 30 });
      c.p.exclusion_applied_at = atLocal(c.E - 11, 9, 10);
      c.p.exclusion_ends_at = atLocal(c.E + 170, 9, 10);
    },
  },
  {
    pattern: "both_lists",
    description: "A broken rhythm (Keep) and two raised deposit limits (Protect at Watch). On both lists, and still promotable.",
    expect: { ...NOTHING, keep: ["K1"], protect: ["P8"], keepLevel: "likely", protectLevel: "watch" },
    build: (c) => {
      c.p.deposit_limit_daily_cents = 1000 * R;
      steady(c, c.E - 16, { every: 4, deposit: 100 * R });
      c.L.limit(atLocal(c.E - 25, 20, 0), "deposit_daily", 200 * R, 500 * R);
      c.L.limit(atLocal(c.E - 20, 20, 0), "deposit_daily", 500 * R, 1000 * R);
    },
  },
  {
    pattern: "quiet_after_harm",
    description: "Cancelled two withdrawals about five weeks ago (Concern, locked), then went quiet 30 days ago. Not a player to win back.",
    expect: { ...NOTHING, refusedBecause: ["protect_concern"], silencedByQuietAfterHarm: true },
    build: (c) => {
      steady(c, c.E - 44, { every: 4, deposit: 200 * R, bets: 1 });
      for (const back of [40, 36]) {
        c.L.deposit(atLocal(c.E - back, 18, 0), 200 * R, "voucher");
        c.L.bet(atLocal(c.E - back, 18, 10), "lucky_numbers", TEATIME, 200 * R, 800 * R, { settleAfterMin: 60 });
        c.L.withdraw(atLocal(c.E - back, 21, 0), 700 * R, "cancelled_by_player", atLocal(c.E - back + 1, 8, 0));
        for (let i = 0; i < 4; i++) {
          c.L.bet(atLocal(c.E - back + 1, 12 + i, 0), "lucky_numbers", TEATIME, 200 * R, 0, { settleAfterMin: 30 });
        }
      }
      session(c, c.E - 32, 200 * R);
      session(c, c.E - 30, 200 * R);
    },
  },
  {
    pattern: "steady_regular",
    description: "Bets every 4 days at the same size, right up to the end of data. The control: on neither list.",
    expect: NOTHING,
    baseline: { usualGapDays: 4, usualDepositCents: 100 * R, medianStakeCents: 50 * R, marketDaysBet: { [TEATIME]: 10 } },
    build: (c) => steady(c, c.E - 1, { every: 4, deposit: 100 * R }),
  },
  // Every game (Phase 10A). Casino play arrives as game sessions.
  {
    pattern: "casino_steady_slots",
    description: "Plays Golden Savanna for an hour every other evening at R 2 a spin, losing about R 80 each time. The casino control: on neither list.",
    expect: NOTHING,
    build: (c) => {
      for (const d of everyDays(c, c.E - 1, 2)) sit(c, d, { minutes: 60, loss: 80 * R });
    },
  },
  {
    pattern: "casino_long_sittings",
    description: "Played slots for an hour and a half every other evening. In the last week, three sittings of 4 hours 40 minutes on two games.",
    expect: { ...NOTHING, protect: ["P9"], protectLevel: "watch" },
    build: (c) => {
      for (const d of everyDays(c, c.E - 2, 2)) {
        if (d < c.E - 6) {
          sit(c, d, { minutes: 90, loss: 100 * R });
          continue;
        }
        // One deposit for the night, then two games with a 10 minute break: one sitting.
        c.L.deposit(atLocal(d, 18, 50), 150 * R, "voucher");
        sit(c, d, { minutes: 135, loss: 75 * R, deposit: false });
        sit(c, d, { minutes: 135, loss: 75 * R, hour: 21, minute: 25, game: "SL-002", deposit: false });
      }
    },
  },
  {
    pattern: "casino_chasing",
    description: "Three times in two weeks, lost R 600 on slots, then came back 45 minutes later at R 5 a spin instead of R 2.",
    expect: { ...NOTHING, protect: ["P11"], protectLevel: "concern", refusedBecause: ["protect_concern"] },
    build: (c) => {
      for (const d of everyDays(c, c.E - 2, 2)) {
        if (d !== c.E - 12 && d !== c.E - 8 && d !== c.E - 4) {
          sit(c, d, { minutes: 60, loss: 80 * R });
          continue;
        }
        sit(c, d, { minutes: 60, loss: 600 * R });
        // The second deposit is 40 minutes after the money ran out: not the 30 minutes of P3.
        sit(c, d, { minutes: 30, loss: 300 * R, hour: 20, minute: 45, stake: 5 * R });
      }
    },
  },
  {
    pattern: "casino_fast_play",
    description: "An hour of slots every other evening, until the last week: almost four hours of Diamond Mines at 15 rounds a minute.",
    expect: { ...NOTHING, protect: ["P12"], protectLevel: "watch" },
    build: (c) => {
      for (const d of everyDays(c, c.E - 8, 2)) sit(c, d, { minutes: 60, loss: 40 * R, stake: 1 * R });
      for (const d of [c.E - 6, c.E - 4, c.E - 2, c.E - 1]) sit(c, d, { minutes: 55, loss: 80 * R, stake: 1 * R, game: "CI-002" });
    },
  },
  {
    pattern: "drift_to_crash",
    description: "Bet R 200 on the PSL every weekend for months. In the last two weeks, R 3 000 went on Sky Rocket, a crash game: 79% of the stake.",
    expect: { ...NOTHING, protect: ["P13"], protectLevel: "watch" },
    build: (c) => {
      for (let d = c.start; d <= c.E; d++) {
        if (weekday(d) < 5) continue;
        c.L.deposit(atLocal(d, 13, 0), 200 * R, "voucher");
        for (let i = 0; i < 2; i++) c.L.bet(atLocal(d, 13, 30 + i * 10), "sports", "PSL", 100 * R, 0, { settleAfterMin: 150 });
      }
      for (const d of [c.E - 12, c.E - 10, c.E - 8, c.E - 5, c.E - 3]) sit(c, d, { minutes: 40, loss: 100 * R, stake: 5 * R, game: "CI-001" });
    },
  },
  {
    pattern: "casino_losses_beyond_usual",
    description: "Lost about R 200 at live roulette on Tuesdays and Fridays for months. In the last week, five evenings and R 2 500.",
    expect: { ...NOTHING, protect: ["P14"], protectLevel: "watch" },
    build: (c) => {
      for (let d = c.start; d <= c.E - 7; d++) {
        if (weekday(d) === 1 || weekday(d) === 4) sit(c, d, { minutes: 60, loss: 200 * R, stake: 20 * R, game: "LC-001" });
      }
      for (const d of [c.E - 6, c.E - 5, c.E - 4, c.E - 2, c.E - 1]) sit(c, d, { minutes: 75, loss: 500 * R, stake: 20 * R, game: "LC-001" });
    },
  },
  {
    pattern: "casino_time_climbing",
    description: "Five hours of slots a week for months, then 7 hours 40 minutes, 11 hours 40 minutes and almost 18 hours in the last three weeks.",
    expect: { ...NOTHING, protect: ["P15"], protectLevel: "watch" },
    build: (c) => {
      for (let d = c.start; d <= c.E; d++) {
        const back = Math.floor((c.E - d) / 7);
        const plan = back >= 3 ? { days: [0, 2, 4, 5], minutes: 75 } : back === 2 ? { days: [0, 2, 4, 5], minutes: 115 } : back === 1 ? { days: [0, 1, 2, 3, 4], minutes: 140 } : { days: [0, 1, 2, 3, 4, 5, 6], minutes: 152 };
        if (!plan.days.includes(weekday(d))) continue;
        // The same R 40 lost each time, however long: more time, not more money (P1 stays quiet).
        sit(c, d, { minutes: plan.minutes, loss: 40 * R, stake: 1 * R, game: "SL-003" });
      }
    },
  },
  {
    pattern: "casino_night_sittings",
    description: "Played slots in the evening for months. In the last 14 days, 8 of 14 hours played were between 01:00 and 03:00.",
    expect: { ...NOTHING, protect: ["P5"], protectLevel: "watch" },
    build: (c) => {
      for (const d of everyDays(c, c.E - 15, 2)) sit(c, d, { minutes: 90, loss: 60 * R });
      for (let i = 0; i < 7; i++) sit(c, c.E - 13 + i * 2, { minutes: 120, loss: 80 * R, hour: i % 2 === 0 ? 1 : 19 });
    },
  },
  {
    pattern: "casino_stakes_climbing",
    description: "Spun at R 1 a round for months. For the last 14 days, every evening at R 3 a round.",
    expect: { ...NOTHING, protect: ["P7"], protectLevel: "watch" },
    build: (c) => {
      for (const d of everyDays(c, c.E - 14, 2)) sit(c, d, { minutes: 60, loss: 30 * R, stake: 1 * R });
      for (let d = c.E - 13; d <= c.E; d++) sit(c, d, { minutes: 60, loss: 60 * R, stake: 3 * R });
    },
  },
];

export const PLANTED_COUNT = PATTERNS.length;

/** The code of the planted player with this pattern. */
export function plantedCodeOf(pattern: string): string {
  const index = PATTERNS.findIndex((p) => p.pattern === pattern);
  if (index < 0) throw new Error(`plantedCodeOf: no pattern ${pattern}`);
  return plantedCode(index);
}

/** Planted codes sit apart from generated ones (P-10000 and up), so they are easy to find. */
export function plantedCode(index: number): string {
  return `P-${String(90001 + index)}`;
}

export function writePlanted(sink: Sink, start: LocalDay, end: LocalDay, cutoff: Ms): Planted[] {
  return PATTERNS.map((pattern, index) => {
    const code = plantedCode(index);
    const p = basePlayer(code, atLocal(start - 300 - index, 10, 0));
    const L = new Ledger(code, sink, cutoff);
    pattern.build({ L, p, E: end, start });
    sink.player(p);
    return { code, pattern: pattern.pattern, description: pattern.description, expect: pattern.expect, ...(pattern.baseline ? { baseline: pattern.baseline } : {}) };
  });
}

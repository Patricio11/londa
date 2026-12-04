// The sample bookmaker (ROADMAP.md Phase 1.1). Pure: a seed, a size and an end day go in, rows
// come out. It reads no clock and no file. Every player here is invented.

import { CASUAL_SLOTS, GAMES, gameOf, LIVE_AND_TABLES } from "@/lib/sample/games";
import { atLocal, basePlayer, Ledger, type DepositMethod, type Ms, type PlayerRow, type Product, type Sink } from "@/lib/sample/ledger";
import { PLANTED_COUNT, writePlanted, type Planted } from "@/lib/sample/planted";
import { makeRng, mix, type Rng } from "@/lib/sample/rng";
import { writeSends, type PlantedSend } from "@/lib/sample/sends";
import { formatDayWithYear } from "@/lib/format";
import { isoOfDay, type LocalDay, weekdayOf, ymdOf } from "@/lib/week";

export interface GenOptions {
  seed: number;
  /** Total players, planted ones included. */
  players: number;
  weeks: number;
  /** The last day of data. Must be a Sunday. */
  end: LocalDay;
}

export interface Manifest {
  generator: "londa-sample";
  note: string;
  seed: number;
  players: number;
  weeks: number;
  dataFrom: string;
  dataTo: string;
  planted: Planted[];
  /**
   * Generated players whose activity the generator ended before the last day of data, with the
   * last day they could be active. A Keep flag on one of these is a true catch. A Keep flag on
   * anyone else nobody planted is a false alarm.
   */
  stopped: Record<string, string>;
  /** Planted messages in the sent file, each with what the sent-campaign check must say. */
  sends: PlantedSend[];
}

const R = 100;
const round10 = (cents: number) => Math.max(10 * R, Math.round(cents / (10 * R)) * 10 * R);

type Archetype = "occasional" | "weekend_football" | "lucky_daily" | "mixed" | "high" | "slots_evening" | "sports_and_slots" | "live_tables";

// Players choose what they play. Most bet on sport or numbers; a good share play casino games,
// on their own or beside their betting (ROADMAP.md Phase 10A).
const ARCHETYPES: ReadonlyArray<readonly [Archetype, number]> = [
  ["occasional", 45],
  ["weekend_football", 17],
  ["lucky_daily", 10],
  ["mixed", 8],
  ["high", 3],
  ["slots_evening", 9],
  ["sports_and_slots", 6],
  ["live_tables", 2],
];

/** Archetypes that play casino games, and on which weekdays (Monday first) a session is casino. */
const CASINO_DAYS: Partial<Record<Archetype, readonly boolean[]>> = {
  slots_evening: [true, true, true, true, true, true, true],
  sports_and_slots: [true, true, true, true, false, false, false],
  live_tables: [true, true, true, true, true, true, true],
};

// Vouchers and instant EFT are the main ways money arrives.
const METHODS: ReadonlyArray<readonly [DepositMethod, number]> = [
  ["voucher", 45],
  ["instant_eft", 30],
  ["card", 12],
  ["wallet", 6],
  ["bank_transfer", 4],
  ["branch_cash", 3],
];

const DEPOSIT_RANGE: Record<Archetype, readonly [number, number]> = {
  occasional: [20, 100],
  weekend_football: [50, 200],
  lucky_daily: [20, 60],
  mixed: [50, 300],
  high: [500, 3000],
  slots_evening: [50, 250],
  sports_and_slots: [50, 250],
  live_tables: [200, 1000],
};

/** Chance of a session on each weekday, Monday first. */
const ACTIVE: Record<Archetype, readonly number[]> = {
  occasional: [0.03, 0.03, 0.03, 0.03, 0.08, 0.18, 0.18],
  weekend_football: [0.04, 0.15, 0.15, 0.03, 0.15, 0.8, 0.6],
  lucky_daily: [0.6, 0.6, 0.6, 0.6, 0.6, 0.6, 0.6],
  mixed: [0.2, 0.2, 0.2, 0.2, 0.25, 0.5, 0.5],
  high: [0.45, 0.45, 0.45, 0.45, 0.45, 0.5, 0.5],
  slots_evening: [0.3, 0.3, 0.3, 0.3, 0.4, 0.45, 0.4],
  sports_and_slots: [0.25, 0.25, 0.25, 0.25, 0.15, 0.8, 0.6],
  live_tables: [0.2, 0.2, 0.2, 0.2, 0.3, 0.35, 0.3],
};

/** Which leagues have fixtures on each weekday, Monday first. Thursday has none. */
const FIXTURES: readonly string[][] = [
  ["EPL"],
  ["PSL", "Champions League"],
  ["PSL", "Champions League"],
  [],
  ["URC Rugby"],
  ["PSL", "EPL", "URC Rugby"],
  ["PSL", "EPL"],
];

interface Draw { name: string; hour: number; minute: number; days: readonly number[] }
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const DRAWS: readonly Draw[] = [
  { name: "UK 49s Lunchtime", hour: 14, minute: 49, days: EVERY_DAY },
  { name: "UK 49s Teatime", hour: 19, minute: 49, days: EVERY_DAY },
  { name: "SA Lotto", hour: 20, minute: 56, days: [2, 5] },
  { name: "Powerball", hour: 20, minute: 58, days: [1, 4] },
];

/** Money arrives around month end and mid-month. */
function paydayBump(day: LocalDay): number {
  const dom = ymdOf(day).day;
  if (dom >= 25 || dom === 1) return 1.35;
  if (dom === 15 || dom === 16) return 1.2;
  return 1;
}

/** Writes one generated player. Returns the last day they were allowed to be active. */
function regular(index: number, o: GenOptions, start: LocalDay, cutoff: Ms, sink: Sink): { code: string; lastActive: LocalDay } {
  const rng = makeRng(mix(o.seed, index));
  const code = `P-${String(10000 + index)}`;
  const archetype = rng.weighted(ARCHETYPES);

  const registeredDay = rng.chance(0.25) ? rng.int(start, o.end) : start - rng.int(1, 700);
  const p = basePlayer(code, atLocal(registeredDay, rng.int(8, 21), rng.int(0, 59)));

  p.marketing_opt_in = rng.chance(0.43);
  if (p.marketing_opt_in) {
    p.opt_in_channel = rng.weighted([["sms", 45], ["whatsapp", 30], ["email", 15], ["app", 10]] as const);
    p.opt_in_at = p.registered_at + rng.int(1, 30) * 60_000;
  } else {
    p.opt_in_channel = "none";
    p.opt_in_at = null;
  }

  const [lo, hi] = DEPOSIT_RANGE[archetype];
  const typicalDeposit = round10(rng.between(lo, hi) * R);
  const typicalStake = Math.max(5 * R, Math.round(typicalDeposit / rng.int(2, 4) / (5 * R)) * 5 * R);
  const method = rng.weighted(METHODS);
  const favouriteDraw = rng.pick(DRAWS);
  const nightOwl = rng.chance(0.02);
  // A casino player has a couple of favourite games and a usual stake a round.
  const live = archetype === "live_tables";
  const favourites = [rng.pick(live ? LIVE_AND_TABLES : CASUAL_SLOTS), rng.pick(live ? LIVE_AND_TABLES : CASUAL_SLOTS)];
  const roundStake = live ? rng.pick([500, 1000, 2000]) : rng.pick([50, 100, 100, 200, 500]);

  if (rng.chance(0.06)) p.deposit_limit_daily_cents = round10(typicalDeposit * rng.int(2, 5));

  // When activity stops: an account closed or suspended, a break, an exclusion, or just drifting off.
  let lastActive = o.end;
  const fate = rng.next();
  if (fate < 0.03) {
    p.status = "closed";
    lastActive = rng.int(Math.max(start, registeredDay), o.end);
  } else if (fate < 0.05) {
    p.status = "suspended";
    lastActive = rng.int(Math.max(start, registeredDay), o.end);
  } else if (fate < 0.054) {
    lastActive = rng.int(start + 20, o.end - 1);
    p.self_excluded = true;
    p.exclusion_requested_at = atLocal(lastActive, rng.int(8, 20), rng.int(0, 59));
    // Most are applied within minutes. A few wait for the next morning.
    p.exclusion_applied_at = rng.chance(0.15) ? atLocal(lastActive + 1, 9, rng.int(0, 59)) : p.exclusion_requested_at + rng.int(1, 40) * 60_000;
    p.exclusion_ends_at = p.exclusion_applied_at + rng.pick([180, 365]) * 86_400_000;
  } else if (fate < 0.058) {
    lastActive = rng.int(o.end - 25, o.end - 1);
    p.break_until = atLocal(lastActive + rng.pick([7, 30, 42]), 0, 0);
  } else if (fate < 0.12) {
    lastActive = rng.int(start + Math.floor((o.end - start) * 0.4), o.end);
  }

  const L = new Ledger(code, sink, cutoff);
  let bonusLeft = 0;

  if (registeredDay >= start && rng.chance(0.5)) {
    const amount = round10(typicalDeposit * 0.5);
    const met = rng.chance(0.6) ? atLocal(registeredDay + rng.int(2, 12), rng.int(12, 21), rng.int(0, 59)) : null;
    L.bonus(p.registered_at + 10 * 60_000, "welcome", amount, met);
    bonusLeft = amount;
  }

  for (let day = Math.max(start, registeredDay); day <= lastActive; day++) {
    const wd = weekdayOf(day);
    const bump = paydayBump(day);
    if (!rng.chance(Math.min(0.95, (ACTIVE[archetype][wd] ?? 0) * bump))) continue;

    // A casino evening: a session or two on favourite games, rarely past midnight.
    if (CASINO_DAYS[archetype]?.[wd]) {
      let t = atLocal(day, rng.int(17, 22), rng.int(0, 59));
      if (nightOwl && rng.chance(0.3)) t = atLocal(day, rng.int(0, 3), rng.int(0, 59));
      if (L.balance < roundStake * 50) {
        L.deposit(t, round10(typicalDeposit * rng.between(0.6, 1.6) * bump), method);
        t += rng.int(2, 8) * 60_000;
      }
      const sessions = rng.chance(0.25) ? 2 : 1;
      for (let i = 0; i < sessions; i++) {
        const game = gameOf(favourites[i % favourites.length]!);
        const minutes = rng.int(live ? 25 : 15, live ? 90 : 100);
        const staked = Math.round(minutes * game.pace) * roundStake;
        // Most sessions return a little under the stake. Some win, a few win big.
        const roll = rng.next();
        const back = roll < 0.03 ? rng.between(2, 5) : roll < 0.2 ? rng.between(1, 1.5) : rng.between(0.8, 1);
        L.session(t, minutes, game, roundStake, Math.round(staked * back) - staked);
        t += (minutes + rng.int(16, 40)) * 60_000;
      }
      if (L.balance > typicalDeposit * 4 && rng.chance(0.6)) {
        const requested = atLocal(day + 1, rng.int(8, 11), rng.int(0, 59));
        const amount = Math.max(10 * R, Math.floor((L.balance * rng.between(0.6, 1)) / (10 * R)) * 10 * R);
        L.withdraw(requested, amount, rng.weighted([["paid", 93], ["cancelled_by_player", 4], ["rejected", 3]] as const), requested + rng.int(4, 30) * 3_600_000);
      }
      continue;
    }

    // What is on today for this player.
    const fixtures = FIXTURES[wd] ?? [];
    const drawsToday = DRAWS.filter((d) => d.days.includes(wd));
    const wantsSports =
      archetype === "weekend_football" || archetype === "sports_and_slots" || (archetype !== "lucky_daily" && rng.chance(archetype === "occasional" ? 0.6 : 0.5));
    let product: Product;
    let market: string;
    let minute: number; // minutes into the day
    let settleAfter: number;
    let gameId: string | undefined;
    if (wantsSports && fixtures.length > 0) {
      product = "sports";
      market = rng.pick(fixtures);
      minute = wd >= 5 ? rng.int(11 * 60, 20 * 60) : rng.int(17 * 60, 21 * 60);
      settleAfter = rng.int(110, 180);
    } else if (archetype === "weekend_football" || archetype === "sports_and_slots" || archetype === "slots_evening" || archetype === "live_tables") {
      continue; // No fixtures, no session.
    } else if (archetype === "high" && rng.chance(0.15)) {
      const game = gameOf(rng.pick(["VS-001", "VS-002"] as const));
      product = "virtual_sports";
      market = game.game_name;
      gameId = game.game_id;
      minute = rng.int(18 * 60, 23 * 60);
      settleAfter = 5;
    } else {
      const draw = drawsToday.includes(favouriteDraw) && rng.chance(0.8) ? favouriteDraw : rng.pick(drawsToday);
      const drawMinute = draw.hour * 60 + draw.minute;
      product = "lucky_numbers";
      market = draw.name;
      minute = drawMinute - rng.int(15, 150);
      settleAfter = drawMinute - minute + 10;
    }
    if (nightOwl && rng.chance(0.3)) minute = rng.int(10, 4 * 60 + 40);

    let t = atLocal(day, 0, minute);

    if (L.balance < typicalStake) {
      const amount = round10(typicalDeposit * rng.between(0.6, 1.6) * bump);
      if (rng.chance(0.04)) {
        L.deposit(t, amount, method, method === "card" || method === "instant_eft" ? "declined" : "failed");
        t += rng.int(3, 10) * 60_000;
        if (rng.chance(0.15)) continue; // Gave up for today.
      }
      L.deposit(t, amount, method);
      t += rng.int(2, 8) * 60_000;
    }

    const betCount = archetype === "high" ? rng.int(2, 6) : rng.int(1, 3);
    for (let i = 0; i < betCount; i++) {
      const stake = Math.min(L.balance, Math.max(5 * R, Math.round((typicalStake * rng.between(0.5, 1.5)) / (5 * R)) * 5 * R));
      if (stake < 5 * R) break;
      const win = rng.chance(product === "lucky_numbers" ? 0.07 : 0.38);
      const multiple = product === "lucky_numbers" ? rng.between(7, 18) : rng.between(1.6, 3.2);
      const payout = win ? Math.round((stake * multiple) / R) * R : 0;
      const fromBonus = bonusLeft > 0;
      if (fromBonus) bonusLeft = Math.max(0, bonusLeft - stake);
      L.bet(t, product, market, stake, payout, { settleAfterMin: Math.max(5, settleAfter - i * 2), bonus: fromBonus, gameId });
      t += rng.int(3, 20) * 60_000;
    }

    // A good win usually leaves the next morning.
    if (L.balance > typicalDeposit * 4 && rng.chance(0.6)) {
      const requested = atLocal(day + 1, rng.int(8, 11), rng.int(0, 59));
      const amount = Math.max(10 * R, Math.floor((L.balance * rng.between(0.6, 1)) / (10 * R)) * 10 * R);
      const outcome = rng.weighted([["paid", 93], ["cancelled_by_player", 4], ["rejected", 3]] as const);
      L.withdraw(requested, amount, outcome, requested + rng.int(4, 30) * 3_600_000);
    }
  }

  // A small share change a limit once. Lowering is as common as raising.
  if (p.deposit_limit_daily_cents !== null && rng.chance(0.15)) {
    const at = atLocal(rng.int(start, o.end), rng.int(9, 21), rng.int(0, 59));
    const factor = rng.chance(0.5) ? 2 : 0.5;
    L.limit(at, "deposit_daily", round10(p.deposit_limit_daily_cents / factor), p.deposit_limit_daily_cents);
  }

  sink.player(p);
  return { code, lastActive };
}

export function generateBookmaker(o: GenOptions, out: Sink): Manifest {
  if (weekdayOf(o.end) !== 6) throw new Error("generateBookmaker: the last day of data must be a Sunday");
  if (o.players < PLANTED_COUNT + 1) throw new Error(`generateBookmaker: needs at least ${PLANTED_COUNT + 1} players`);
  if (o.players > 79_000) throw new Error("generateBookmaker: at most 79 000 players, so codes never meet the planted ones");
  if (o.weeks < 12) throw new Error("generateBookmaker: needs at least 12 weeks, or the baselines have nothing to stand on");

  // Every player row is kept, so the campaigns can go to those who opted in.
  const players: PlayerRow[] = [];
  const sink: Sink = { ...out, player: (row) => { players.push(row); out.player(row); } };

  const start = o.end - o.weeks * 7 + 1;
  const cutoff = atLocal(o.end, 23, 59) + 59_000;

  // The operator's game list comes first: every session and virtual bet names a game on it.
  for (const g of GAMES) out.game({ game_id: g.game_id, game_name: g.game_name, product: g.product, provider: g.provider });

  const planted = writePlanted(sink, start, o.end, cutoff);
  const stopped: Record<string, string> = {};
  for (let i = 0; i < o.players - PLANTED_COUNT; i++) {
    const made = regular(i, o, start, cutoff, sink);
    if (made.lastActive < o.end) stopped[made.code] = isoOfDay(made.lastActive);
  }
  const sends = writeSends(out, players, o.end, o.seed);

  return {
    generator: "londa-sample",
    note: "Sample data. These players are not real.",
    seed: o.seed,
    players: o.players,
    weeks: o.weeks,
    dataFrom: formatDayWithYear(start),
    dataTo: formatDayWithYear(o.end),
    planted,
    stopped,
    sends,
  };
}

export type { Rng };

// The player model, checked against the database (ROADMAP.md Phase 2). No browser is needed:
// these tests call the same functions the import calls.

import { expect, test } from "@playwright/test";
import { createReadStream, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as WebStream } from "node:stream/web";
import postgres from "postgres";
import { SAMPLE_FILES } from "@/lib/sample/csv";
import type { Who } from "@/lib/import/flow";
import { FIXED_NOW } from "../../playwright.config";
import { DB, resetDb, sampleOperator, writeSmallSample } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const DIR = "test-results/model";
const END = "2026-11-29"; // the last day of data, a Sunday
const sql = postgres(DB, { max: 1 });
let files: ReturnType<typeof writeSmallSample>;
let who: Who;
let orgId: string;

test.describe.configure({ mode: "serial" });

/** Uploads, checks and commits one file through the import pipeline, leaving the model alone. */
async function importFile(path: string, name: string, kind: string) {
  const flow = await import("@/lib/import/flow");
  const { getImport } = await import("@/db/queries/imports");
  const { isFileKind } = await import("@/lib/import/kinds");
  const id = await flow.receiveUpload(who, name, kind, Readable.toWeb(createReadStream(path)) as WebStream<Uint8Array>);
  const record = await getImport(orgId, id);
  if (record?.status === "uploaded" && isFileKind(record.kind) && record.mapping) await flow.runCheck(who, id, record.kind, record.mapping);
  return flow.runCommit(who, id, { rebuild: false });
}

async function rebuild(full = false) {
  const { rebuildModel } = await import("@/lib/model/rebuild");
  return rebuildModel(orgId, { full });
}

/** One fingerprint for everything the model holds. */
async function fingerprint(): Promise<string> {
  const [row] = await sql`
    select md5(
      (select coalesce(md5(string_agg(t::text, '|' order by player_code, day)), '') from player_days t) ||
      (select coalesce(md5(string_agg(t::text, '|' order by market_group, day)), '') from market_days t) ||
      (select coalesce(md5(string_agg(t::text, '|' order by player_code)), '') from player_facts t) ||
      (select coalesce(md5(string_agg(t::text, '|' order by player_code)), '') from player_baselines t)
    ) as print`;
  return row!.print as string;
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  files = writeSmallSample(DIR);
  const { listMembers } = await import("@/db/queries/orgs");
  const org = await sampleOperator();
  orgId = org.id;
  who = { orgId, member: (await listMembers(orgId)).find((m) => m.roles.includes("operator_admin"))! };
  for (const kind of SAMPLE_FILES) await importFile(files[kind].path, `${kind}.csv`, kind);
});

test.afterAll(async () => {
  // The app's own pool is shared by every spec in this worker, so it is left open.
  await sql.end();
});

test("an import marks the player days it touched, and the rebuild clears them", async () => {
  const [before] = await sql`select count(*)::int as n from rollup_dirty`;
  expect(before!.n).toBeGreaterThan(0);
  const result = await rebuild();
  expect(result.playerDays).toBeGreaterThan(1000);
  expect(result.asOf).toBe(END);
  const [after] = await sql`select count(*)::int as n from rollup_dirty`;
  expect(after!.n).toBe(0);
});

test("the daily rollups add up to the raw rows", async () => {
  const [raw] = await sql`
    select
      (select count(*)::int from deposits where status = 'success') as dep_count,
      (select sum(amount_cents)::bigint from deposits where status = 'success') as dep_cents,
      (select count(*)::int from deposits where status <> 'success') as dep_failed,
      (select count(*)::int from bets) as bet_count,
      -- Bets and game sessions both: a session's stake and wins count on the day it was played.
      ((select sum(stake_cents) from bets) + (select coalesce(sum(staked_cents), 0) from game_sessions))::bigint as stake,
      ((select sum(payout_cents) from bets) + (select coalesce(sum(won_cents), 0) from game_sessions))::bigint as payout,
      (select count(*)::int from withdrawals) as wd_count,
      (select sum(amount_cents)::bigint from withdrawals where status = 'paid') as wd_paid,
      (select count(*)::int from withdrawals where status = 'cancelled_by_player') as wd_cancelled,
      (select sum(amount_cents)::bigint from bonuses) as bonus,
      (select count(*)::int from limit_changes) as limits`;
  const [rolled] = await sql`
    select sum(dep_count)::int as dep_count, sum(dep_cents)::bigint as dep_cents, sum(dep_failed_count)::int as dep_failed,
      sum(bet_count)::int as bet_count, sum(stake_cents)::bigint as stake, sum(payout_cents)::bigint as payout,
      sum(wd_requested_count)::int as wd_count, sum(wd_paid_cents)::bigint as wd_paid, sum(wd_cancelled_count)::int as wd_cancelled,
      sum(bonus_cents)::bigint as bonus, sum(limit_changes)::int as limits
    from player_days`;
  expect(rolled).toEqual(raw);
  // The market calendar reads scheduled products only: sport, racing and numbers (Phase 10A).
  const [scheduled] = await sql`select count(*)::int as n from bets where product in ('sports', 'horse_racing', 'lucky_numbers')`;

  // The breakdowns hold the same totals as the plain columns.
  const [parts] = await sql`
    select
      (select sum((e.value ->> 'cents')::bigint)::bigint from player_days, jsonb_each(dep_by_method) e) as by_method,
      (select sum((e.value ->> 'stake')::bigint)::bigint from player_days, jsonb_each(bets_by_product) e) as by_product,
      (select sum(e.value::int)::int from player_days, jsonb_each_text(bets_by_band) e) as by_band,
      (select sum(e.value::int)::int from player_days, jsonb_each_text(bets_by_market) e) as by_market`;
  expect(parts).toEqual({ by_method: raw!.dep_cents, by_product: raw!.stake, by_band: raw!.bet_count, by_market: scheduled!.n });
});

test("the balance is rebuilt from the rows, day by day", async () => {
  // Every player's latest estimate equals money in less money out, worked out a second way.
  const wrong = await sql`
    with money as (
      select player_code, sum(c)::bigint as cents from (
        select player_code, amount_cents as c from deposits where status = 'success'
        union all select player_code, payout_cents - stake_cents from bets
        union all select player_code, won_cents - staked_cents from game_sessions
        union all select player_code, amount_cents from bonuses
        union all select player_code, -amount_cents from withdrawals where status in ('paid', 'pending')
      ) x group by 1
    )
    select f.player_code, f.balance_est_cents, money.cents
    from player_facts f join money using (player_code)
    where f.balance_est_cents <> money.cents`;
  expect(wrong).toEqual([]);

  // The planted player who won R 1 600 eight days before the end and withdrew R 1 500 the next morning.
  const winner = files.manifest.planted.find((p) => p.pattern === "keep_win_and_gone")!;
  const days = await sql`
    select day::text as day, balance_est_cents::int as balance, wd_requested_cents::int as asked, wd_paid_cents::int as paid
    from player_days where player_code = ${winner.code} and day >= '2026-11-21' order by day`;
  expect(days).toEqual([
    { day: "2026-11-21", balance: 160_000, asked: 0, paid: 0 },
    { day: "2026-11-22", balance: 10_000, asked: 150_000, paid: 0 },
    { day: "2026-11-23", balance: 10_000, asked: 0, paid: 150_000 },
  ]);
});

test("the market calendar is inferred from the bets", async () => {
  const [mine] = await sql`select players, bets from market_days where market_group = 'UK 49s Teatime' and day = '2026-11-18'`;
  const [raw] = await sql`
    select count(distinct player_code)::int as players, count(*)::int as bets from bets
    where market_group = 'UK 49s Teatime' and (placed_at at time zone 'Africa/Johannesburg')::date = '2026-11-18'`;
  expect(mine).toEqual(raw);
  expect(raw!.players).toBeGreaterThanOrEqual(5);
  // A daily draw has a round on nearly every one of the 98 days.
  const [rounds] = await sql`select count(*)::int as n from market_days where market_group = 'UK 49s Teatime' and players >= 5`;
  expect(rounds!.n).toBeGreaterThan(90);
});

test("a planted player's baseline matches the manifest", async () => {
  const expected = files.manifest.planted.filter((p) => p.baseline);
  expect(expected.map((p) => p.pattern).sort()).toEqual(["keep_missed_usual", "keep_rhythm_break", "steady_regular"]);
  for (const planted of expected) {
    const [b] = await sql`
      select as_of::text, window_from::text, window_to::text, usual_gap_days, usual_deposit_cents::int, median_stake_cents::int, markets
      from player_baselines where player_code = ${planted.code}`;
    expect(b, planted.pattern).toBeTruthy();
    // Measured back from the last day of data, leaving out the 14 days before it.
    expect([b!.as_of, b!.window_from, b!.window_to]).toEqual([END, "2026-10-05", "2026-11-15"]);
    const want = planted.baseline!;
    if (want.usualGapDays !== undefined) expect(b!.usual_gap_days, planted.pattern).toBe(want.usualGapDays);
    if (want.usualDepositCents !== undefined) expect(b!.usual_deposit_cents, planted.pattern).toBe(want.usualDepositCents);
    if (want.medianStakeCents !== undefined) expect(b!.median_stake_cents, planted.pattern).toBe(want.medianStakeCents);
    for (const [market, daysBet] of Object.entries(want.marketDaysBet ?? {})) {
      expect(b!.markets[market]?.daysBet, `${planted.pattern} ${market}`).toBe(daysBet);
    }
  }
  // The steady regular bet on the evening draw and nothing else.
  const steady = files.manifest.planted.find((p) => p.pattern === "steady_regular")!;
  const [habits] = await sql`select products, hours, bet_days, dep_count from player_baselines where player_code = ${steady.code}`;
  expect(habits).toEqual({ products: { lucky_numbers: 20 }, hours: { evening: 20 }, bet_days: 10, dep_count: 10 });
});

test("re-running changes nothing", async () => {
  const before = await fingerprint();
  expect((await rebuild()).playerDays).toBe(0);
  expect(await fingerprint()).toBe(before);
  // Even when every player day is rebuilt from the raw rows.
  const full = await rebuild(true);
  expect(full.playerDays).toBeGreaterThan(1000);
  expect(await fingerprint()).toBe(before);
  // And importing the same file again marks nothing.
  await importFile(files.bets.path, "bets.csv", "bets");
  const [dirty] = await sql`select count(*)::int as n from rollup_dirty`;
  expect(dirty!.n).toBe(0);
});

test("only the days an import touched are rebuilt", async () => {
  const steady = files.manifest.planted.find((p) => p.pattern === "steady_regular")!;
  const header = "deposit_id,player_code,at,amount_cents,method,status";
  const path = join(DIR, "one_new_deposit.csv");

  // One new deposit on the last day: one player day.
  writeFileSync(path, `${header}\nNEW-1,${steady.code},${END}T09:00:00+02:00,7000,voucher,success\n`);
  await importFile(path, "one_new_deposit.csv", "deposits");
  expect(await sql`select player_code, day::text as day from rollup_dirty`).toEqual([{ player_code: steady.code, day: END }]);
  const one = await rebuild();
  expect([one.playerDays, one.players]).toEqual([1, 1]);
  const [day] = await sql`select dep_count, dep_cents::int, balance_est_cents::int as balance from player_days where player_code = ${steady.code} and day = ${END}`;
  expect(day).toEqual({ dep_count: 1, dep_cents: 7000, balance: 7000 });

  // The same deposit with a different time: the old day is not known, so the whole player is rebuilt.
  writeFileSync(path, `${header}\nNEW-1,${steady.code},2026-11-27T09:00:00+02:00,7000,voucher,success\n`);
  await importFile(path, "one_new_deposit.csv", "deposits");
  expect(await sql`select player_code, day from rollup_dirty`).toEqual([{ player_code: steady.code, day: null }]);
  const whole = await rebuild();
  expect(whole.players).toBe(1);
  expect(whole.playerDays).toBeGreaterThan(20);
  // The last day no longer has a row, and the deposit sits on its new day.
  const rows = await sql`select day::text as day, dep_cents::int from player_days where player_code = ${steady.code} and day >= '2026-11-27' order by day`;
  expect(rows).toEqual([{ day: "2026-11-27", dep_cents: 7000 }, { day: "2026-11-28", dep_cents: 10_000 }]);
  const [facts] = await sql`select last_active_day::text as last, balance_est_cents::int as balance, products from player_facts where player_code = ${steady.code}`;
  expect(facts).toEqual({ last: "2026-11-28", balance: 7000, products: ["lucky_numbers"] });
});

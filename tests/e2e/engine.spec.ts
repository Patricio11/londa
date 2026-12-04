// The weekly run, checked against the manifest on a real database (ROADMAP.md Phase 3).

import { expect, test } from "@playwright/test";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import type { ReadableStream as WebStream } from "node:stream/web";
import postgres from "postgres";
import type { SignalResult } from "@/lib/engine/types";
import type { Who } from "@/lib/import/flow";
import type { RunSummary } from "@/lib/run/run";
import { SAMPLE_FILES } from "@/lib/sample/csv";
import { FIXED_NOW } from "../../playwright.config";
import { DB, resetDb, sampleOperator, writeSmallSample } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const sql = postgres(DB, { max: 1 });
const NOW = new Date(FIXED_NOW);
let files: ReturnType<typeof writeSmallSample>;
let orgId: string;
let runs: RunSummary[];

test.describe.configure({ mode: "serial" });

const planted = (pattern: string) => files.manifest.planted.find((p) => p.pattern === pattern)!;

async function fingerprint(): Promise<string> {
  const [row] = await sql`
    select md5(
      (select coalesce(md5(string_agg(concat_ws('|', r.week_id, r.as_of, r.rule_set_version, r.players_scored, r.stats), ';' order by r.week_id)), '') from runs r) ||
      (select coalesce(md5(string_agg(concat_ws('|', r.week_id, p.player_code, p.keep_level, p.protect_level, p.keep_silenced), ';' order by r.week_id, p.player_code)), '')
        from run_players p join runs r on r.id = p.run_id) ||
      (select coalesce(md5(string_agg(concat_ws('|', r.week_id, f.player_code, f.signal_id, f.list, f.values, f.observed_on, f.silenced), ';' order by r.week_id, f.player_code, f.signal_id)), '')
        from flags f join runs r on r.id = f.run_id)
    ) as print`;
  return row!.print as string;
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  files = writeSmallSample("test-results/engine");
  const { listMembers } = await import("@/db/queries/orgs");
  const flow = await import("@/lib/import/flow");
  const { getImport } = await import("@/db/queries/imports");
  const { isFileKind } = await import("@/lib/import/kinds");
  const org = await sampleOperator();
  orgId = org.id;
  const who: Who = { orgId, member: (await listMembers(orgId)).find((m) => m.roles.includes("operator_admin"))! };
  for (const kind of SAMPLE_FILES) {
    const id = await flow.receiveUpload(who, `${kind}.csv`, kind, Readable.toWeb(createReadStream(files[kind].path)) as WebStream<Uint8Array>);
    const record = await getImport(orgId, id);
    if (record?.status === "uploaded" && isFileKind(record.kind) && record.mapping) await flow.runCheck(who, id, record.kind, record.mapping);
    // The last file brings the model up to date and scores the weeks, as an import from the screens does.
    await flow.runCommit(who, id, { rebuild: kind === "limits" });
  }
  const [stored] = await sql`select count(*)::int as n from runs`;
  expect(stored!.n).toBeGreaterThan(5);
  const { runRecentWeeks } = await import("@/lib/run/run");
  runs = await runRecentWeeks(orgId, NOW);
});

test.afterAll(async () => {
  await sql.end();
});

test("the weeks are scored oldest first, each from the data up to the Sunday before it", async () => {
  // 14 weeks of data: the newest week is the one after the last Sunday, and 7 weeks have six weeks of history behind them or less.
  expect(runs.at(-1)).toMatchObject({ weekId: "2026-W49", asOf: "2026-11-29", ruleSetVersion: 1 });
  expect(runs.map((r) => r.asOf)).toEqual([...runs.map((r) => r.asOf)].sort());
  expect(runs.length).toBe(14);
  const [rules] = await sql`select version, note, document -> 'P1' ->> 'serious' as p1_serious from rule_sets`;
  expect(rules).toEqual({ version: 1, note: "The defaults shipped with Londa.", p1_serious: "true" });
});

test("every planted player lands on the right list at the right level", async () => {
  const { checkAgainstManifest } = await import("@/lib/run/check");
  const check = await checkAgainstManifest(orgId, "2026-W49", files.manifest.planted, files.manifest.stopped);
  expect(check.wrong).toEqual([]);
  expect(check.planted).toBe(30);
  // Every signal that is on has a planted player it fired for.
  const fired = await sql`
    select distinct f.signal_id from flags f join runs r on r.id = f.run_id
    where r.week_id = '2026-W49' and f.player_code like 'P-900%' order by 1`;
  expect(fired.map((f) => f.signal_id)).toEqual(["K1", "K2", "K3", "K4", "K5", "K6", "K7", "P1", "P11", "P12", "P13", "P14", "P15", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9"]);
});

test("the steady regular and the steady slots regular are on neither list, in any week", async () => {
  for (const pattern of ["steady_regular", "casino_steady_slots"]) {
    const rows = await sql`select count(*)::int as n from run_players where player_code = ${planted(pattern).code}`;
    expect(rows[0]!.n, pattern).toBe(0);
  }
});

test("every flag carries a readable reason and a rule version", async () => {
  const { reasonFor } = await import("@/lib/engine/reasons");
  const { dayFromIso } = await import("@/lib/week");
  const { THIN } = await import("@/lib/format");
  const flags = await sql`
    select f.player_code, f.signal_id, f.values, f.observed_on::text as observed_on, r.rule_set_version
    from flags f join runs r on r.id = f.run_id where r.week_id = '2026-W49'`;
  expect(flags.length).toBeGreaterThan(20);
  const reasons = new Map<string, string>();
  for (const f of flags) {
    expect(f.rule_set_version).toBe(1);
    const text = reasonFor({ signalId: f.signal_id, values: f.values, observedOn: dayFromIso(f.observed_on) } as SignalResult).replaceAll(THIN, " ");
    expect(text, `${f.player_code} ${f.signal_id}`).toMatch(/^[A-Z].*\d.*\.$/);
    expect(text).not.toMatch(/undefined|NaN|null/);
    reasons.set(`${f.player_code} ${f.signal_id}`, text);
  }
  const of = (pattern: string, signal: string) => reasons.get(`${planted(pattern).code} ${signal}`);
  expect(of("keep_rhythm_break", "K1")).toBe("Has not bet for 16 days. Usually bets every 4 days.");
  expect(of("keep_deposits_shrinking", "K2")).toBe("Deposits averaged R 60 over the last 14 days, down from R 150 in the six weeks before.");
  expect(of("keep_failed_deposits", "K3")).toBe("Had 2 deposits fail, the last on Sat 28 Nov, with no successful deposit since.");
  expect(of("keep_win_and_gone", "K4")).toBe("Withdrew R 1 500 on Sun 22 Nov after a win, about 94% of the estimated balance, and has not bet for 8 days.");
  expect(of("keep_bonus_and_gone", "K5")).toBe("Met the wagering on a bonus on Fri 20 Nov and has not deposited in the 9 days since.");
  expect(of("keep_missed_usual", "K6")).toBe("Bet on PSL most Saturdays, and missed the last two: Sat 21 Nov and Sat 28 Nov.");
  expect(of("keep_new_stalled", "K7")).toBe("Registered on Tue 10 Nov, deposited once, and has not deposited again in 19 days.");
  expect(of("protect_deposits_climbing", "P1")).toBe("Deposits rose three weeks running: R 400, then R 650, R 1 100 and R 1 800.");
  expect(of("protect_burst_after_losses", "P2")).toBe("Made 6 deposits on Sat 28 Nov. The usual is 1 on a day with deposits.");
  expect(of("protect_burst_after_losses", "P3")).toBe("Deposited within 30 minutes of the estimated balance running out, 4 times in the last 7 days.");
  expect(of("protect_withdrawal_reversed", "P4")).toBe("Cancelled 2 withdrawals in the last 14 days, on Fri 20 Nov and Thu 26 Nov.");
  expect(of("protect_night_play", "P5")).toBe("Placed 12 of 24 bets between midnight and 05:00 over the last 14 days.");
  expect(of("protect_method_switch", "P6")).toBe("A card deposit was declined and a voucher deposit followed within the hour, twice in the last 14 days.");
  expect(of("protect_stakes_climbing", "P7")).toBe("Median stake on lucky numbers was R 50 over the last 14 days, up from R 20 in the six weeks before.");
  expect(of("protect_limit_raised", "P8")).toBe("Raised or removed a deposit limit twice in the last 30 days, on Wed 4 Nov and Fri 20 Nov.");
  // Every game (Phase 10A).
  expect(of("casino_long_sittings", "P9")).toBe("Sat for 4 hours or more 3 times in the last 7 days, the longest 4 hours 40 minutes.");
  expect(of("casino_chasing", "P11")).toBe(
    "Started again within the hour at double the stake a round or more after a losing sitting, 3 times in the last 14 days. The biggest loss before one was R 600.",
  );
  expect(of("casino_fast_play", "P12")).toBe("Played 3 hours 40 minutes in the last 7 days at 15 rounds a minute.");
  expect(of("drift_to_crash", "P13")).toBe("Casino games took 79% of the stake over the last 14 days (R 3 000), up from 0% in the six weeks before.");
  expect(of("casino_losses_beyond_usual", "P14")).toBe("Lost R 2 500 over the last 7 days, more than in any of the six weeks before. The usual week lost R 400.");
  expect(of("casino_time_climbing", "P15")).toBe("Time played rose three weeks running: 5 hours, then 7 hours 40 minutes, 11 hours 40 minutes and 17 hours 44 minutes.");
  expect(of("casino_night_sittings", "P5")).toBe("Played 8 hours of 14 hours between midnight and 05:00 over the last 14 days.");
  expect(of("casino_stakes_climbing", "P7")).toBe("Median stake on slots was R 3 a round over the last 14 days, up from R 1 in the six weeks before.");
});

test("quiet after harm: the player who went quiet at Concern is never a player to win back", async () => {
  const code = planted("quiet_after_harm").code;
  const weeks = await sql`
    select r.week_id, p.keep_level, p.protect_level, p.keep_silenced
    from run_players p join runs r on r.id = p.run_id where p.player_code = ${code} order by r.week_id`;
  // The two cancelled withdrawals put them at Concern five and six weeks back.
  const concern = weeks.filter((w) => w.protect_level === "concern").map((w) => w.week_id);
  expect(concern).toEqual(["2026-W44", "2026-W45"]);
  // They have not bet for 30 days. A Keep signal fires and is silenced, and they are on no Keep list in any week.
  expect(weeks.at(-1)).toEqual({ week_id: "2026-W49", keep_level: "none", protect_level: "none", keep_silenced: true });
  expect(weeks.every((w) => w.keep_level === "none")).toBe(true);
  const silenced = await sql`
    select f.signal_id from flags f join runs r on r.id = f.run_id
    where r.week_id = '2026-W49' and f.player_code = ${code} and f.silenced order by 1`;
  expect(silenced.map((s) => s.signal_id)).toContain("K1");
  // The run records how many players this silenced.
  expect(runs.at(-1)!.stats.silencedPlayers).toBeGreaterThanOrEqual(1);
  const [counted] = await sql`
    select count(*)::int as n from run_players p join runs r on r.id = p.run_id where r.week_id = '2026-W49' and p.keep_silenced`;
  expect(counted!.n).toBe(runs.at(-1)!.stats.silencedPlayers);

  // A self-excluded player whose rhythm broke is silenced the same way.
  const [excluded] = await sql`
    select p.keep_level, p.keep_silenced from run_players p join runs r on r.id = p.run_id
    where r.week_id = '2026-W49' and p.player_code = ${planted("locked_self_excluded").code}`;
  expect(excluded).toEqual({ keep_level: "none", keep_silenced: true });
});

test("signals that are off are recorded as skipped, with why", async () => {
  const [run] = await sql`select stats -> 'skipped' as skipped from runs where week_id = '2026-W49'`;
  // A sessions file was imported, so the session signals ran.
  expect(run!.skipped).toEqual([{ signalId: "P10", why: "Needs legal review: inferring pay or grant dates may be inferring something sensitive." }]);
  const off = await sql`select count(*)::int as n from flags where signal_id = 'P10'`;
  expect(off[0]!.n).toBe(0);
});

test("a past week sees only what was known then", async () => {
  // The night-play player changed habits 13 days before the end. One week in, 8 of their 20 bets were at
  // night, which is already 40%. In the weeks before that there was nothing to see.
  const code = planted("protect_night_play").code;
  const weeks = await sql`
    select r.week_id from run_players p join runs r on r.id = p.run_id where p.player_code = ${code} and p.protect_level <> 'none' order by 1`;
  expect(weeks.map((w) => w.week_id)).toEqual(["2026-W48", "2026-W49"]);
  // The win-and-gone player won on Sat 21 Nov: in the week scored from Sun 15 Nov they are on no list.
  const before = await sql`
    select count(*)::int as n from run_players p join runs r on r.id = p.run_id
    where p.player_code = ${planted("keep_win_and_gone").code} and r.week_id = '2026-W47'`;
  expect(before[0]!.n).toBe(0);
});

test("scoring the same weeks again stores exactly the same thing", async () => {
  const before = await fingerprint();
  const { runRecentWeeks } = await import("@/lib/run/run");
  await runRecentWeeks(orgId, NOW);
  expect(await fingerprint()).toBe(before);
  const [count] = await sql`select count(*)::int as runs, count(distinct week_id)::int as weeks from runs`;
  expect(count!.runs).toBe(count!.weeks);
});

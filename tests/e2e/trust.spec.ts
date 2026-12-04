// Three things that let a regulator rely on Londa: a player's whole history in one line of
// time, weeks that are frozen once they are over, and an audit log that shows when it has been
// altered. On the 300 player set imported through the real pipeline.

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/trust";
const sql = postgres(DB, { max: 1 });
let sample: Awaited<ReturnType<typeof importSmallSample>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  sample = await importSmallSample("test-results/trust-sample");
});

test.afterAll(async () => {
  await sql.end();
});

async function signInAs(page: Page, name: string, role: string | RegExp) {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: new RegExp(name) }).click();
  await expect(page.getByTestId("current-role")).toHaveText(role);
}

test("a player's timeline holds the lists, the lock, the work and who looked, and each role sees its own part", async ({ page }) => {
  const locked = (await sql`select subject_id from audit_log where action = 'lock.placed' and reason like '%Week 49%' order by subject_id limit 1`)[0]!.subject_id as string;

  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto(`/players/${locked}`);
  const timeline = page.getByTestId("timeline");
  const entries = timeline.getByTestId("timeline-entry");
  await expect(timeline).toBeVisible();
  // What the rules did, by name, and the visit just made.
  await expect(entries.filter({ hasText: "Joined Protect at Concern" })).toContainText("Lists for Week 49");
  await expect(entries.filter({ hasText: "Joined Protect at Concern" })).toContainText("Rule set version 1.");
  await expect(entries.filter({ hasText: "Locked by the rules" })).toContainText("Londa");
  await expect(entries.filter({ hasText: "Opened this page" })).toHaveCount(1);
  await expect(entries.filter({ hasText: "Opened this page" })).toContainText("Thandi M");

  // Work recorded now is on the timeline with its note.
  await page.getByTestId("place-review").click();
  const review = page.getByRole("dialog", { name: `Place ${locked} under review` });
  await review.getByRole("textbox", { name: /Note/ }).fill("Called the helpline with the player on the line.");
  await review.getByRole("button", { name: "Place under review" }).click();
  await expect(review).toBeHidden();
  await expect(entries.filter({ hasText: "Placed under review" })).toContainText("Called the helpline with the player on the line.");
  await timeline.screenshot({ path: `${SHOTS}/01-timeline.png`, animations: "disabled" });

  // The timeline is the audit log and the runs read again: every audit entry about the player is on it.
  const about = (await sql`select count(*)::int as n from audit_log where subject_type = 'player' and subject_id = ${locked}`)[0]!.n as number;
  const changes = await entries.evaluateAll((els) => els.filter((e) => e.getAttribute("data-kind") === "lists").length);
  await expect(entries).toHaveCount(about + changes);

  // The views narrow it.
  await timeline.getByRole("link", { name: "Work" }).click();
  await expect(page).toHaveURL(/timeline=work/);
  await expect(entries.filter({ hasText: "Placed under review" })).toHaveCount(1);
  await expect(entries.filter({ hasText: "Opened this page" })).toHaveCount(0);
  await timeline.getByRole("link", { name: "Access" }).click();
  await expect(entries.first()).toContainText("Opened this page");
  expect(await entries.evaluateAll((els) => els.every((e) => e.getAttribute("data-kind") === "access"))).toBe(true);

  // A phone: nothing scrolls sideways.
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto(`/players/${locked}`);
  await expect(timeline).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 800 });

  // A retention lead: the locked player's page is the head and the lock, with no timeline.
  await signInAs(page, "Sipho D", "Retention lead");
  await page.goto(`/players/${locked}`);
  await expect(page.getByTestId("player-reduced")).toBeVisible();
  await expect(page.getByTestId("timeline")).toHaveCount(0);

  // On a Keep player they see the Keep side only: no Protect entry, and no record of who looked.
  const both = await sql`
    select rp.player_code from run_players rp join runs r on r.id = rp.run_id
    where r.week_id = '2026-W49' and rp.keep_level <> 'none' and rp.protect_level = 'watch'
      and not exists (select 1 from locks l where l.player_code = rp.player_code and l.ended_at is null)
    order by rp.player_code limit 1`;
  const keep = await sql`
    select rp.player_code from run_players rp join runs r on r.id = rp.run_id join players p on p.player_code = rp.player_code
    where r.week_id = '2026-W49' and rp.keep_level <> 'none' and not p.self_excluded and p.break_until is null
      and not exists (select 1 from locks l where l.player_code = rp.player_code and l.ended_at is null)
    order by rp.player_code limit 1`;
  const code = (both[0] ?? keep[0])!.player_code as string;
  await page.goto(`/players/${code}?timeline=access`);
  await expect(entries.filter({ hasText: /Joined Keep/ }).first()).toBeVisible();
  await expect(timeline.getByRole("link", { name: "Access" })).toHaveCount(0);
  await expect(timeline.getByRole("link", { name: "Everything" })).toHaveAttribute("aria-current", /.+/);
  await expect(entries.filter({ hasText: "Protect" })).toHaveCount(0);
  await expect(entries.filter({ hasText: "Opened this page" })).toHaveCount(0);
});

test("a week that is over is frozen: a rule change and a new scoring leave it exactly as it was", async ({ page }) => {
  const picture = async (weekId: string) => {
    const [run] = await sql`select id, rule_set_version, ran_at, stats from runs where week_id = ${weekId}`;
    const players = await sql`select player_code, keep_level, protect_level, keep_silenced from run_players where run_id = ${run!.id} order by player_code`;
    const flags = await sql`select player_code, list, signal_id, values, silenced from flags where run_id = ${run!.id} order by player_code, list, signal_id`;
    return JSON.stringify({ version: run!.rule_set_version, ranAt: run!.ran_at, stats: run!.stats, players, flags });
  };

  // Every week was first built today, so none is frozen yet, and no screen says so.
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/keep?week=2026-W48");
  await expect(page.getByRole("main")).not.toContainText("Frozen");

  // Time passes for the earlier weeks: they were first built a week ago. Week 49 was built this week.
  await sql`update runs set first_scored_at = '2026-11-26T09:00:00+02:00', ran_at = '2026-11-26T09:00:00+02:00' where week_id <> '2026-W49'`;
  const before48 = await picture("2026-W48");
  const before36 = await picture("2026-W36");
  const k1Before = (await sql`select count(*)::int as n from flags f join runs r on r.id = f.run_id where r.week_id = '2026-W48' and f.signal_id = 'K1'`)[0]!.n as number;
  expect(k1Before).toBeGreaterThan(0);

  // The rules change: Rhythm break is switched off, as version 2.
  await sql`
    insert into rule_sets (org_id, version, document, note, created_at)
    select org_id, 2, jsonb_set(jsonb_set(document, '{version}', '2'), '{K1,on}', 'false'), 'Rhythm break off for the frozen weeks test.', ${FIXED_NOW}::timestamptz
    from rule_sets where version = 1`;

  // The weeks are scored again, as an import would.
  const { runRecentWeeks } = await import("@/lib/run/run");
  const { logScored } = await import("@/lib/import/flow");
  const [lerato] = await sql`select id, display_name from org_members where display_name = 'Lerato P'`;
  const runs = await runRecentWeeks(sample.orgId, new Date(FIXED_NOW));
  await logScored({ orgId: sample.orgId, member: { id: lerato!.id, displayName: lerato!.display_name } }, runs, "Frozen weeks test");
  expect(runs.filter((r) => r.frozen).map((r) => r.weekId)).not.toContain("2026-W49");
  expect(runs.filter((r) => !r.frozen).map((r) => r.weekId)).toEqual(["2026-W49"]);

  // The frozen weeks are the same to the last flag, still under version 1.
  expect(await picture("2026-W48")).toBe(before48);
  expect(await picture("2026-W36")).toBe(before36);
  // The open week took the new rules: version 2, and no Rhythm break flag.
  const [now49] = await sql`select rule_set_version from runs where week_id = '2026-W49'`;
  expect(now49!.rule_set_version).toBe(2);
  expect((await sql`select count(*)::int as n from flags f join runs r on r.id = f.run_id where r.week_id = '2026-W49' and f.signal_id = 'K1'`)[0]!.n).toBe(0);

  // The audit log says one week was scored and thirteen were left alone.
  const [scored] = await sql`select subject_id, meta from audit_log where action = 'weeks.scored' order by id desc limit 1`;
  expect(scored!.subject_id).toBe("2026-W49");
  expect(scored!.meta).toMatchObject({ weeks: 1, frozenLeftAlone: runs.length - 1, ruleSetVersion: 2 });

  // The screens say which is which.
  await page.goto("/keep?week=2026-W48");
  await expect(page.getByRole("main")).toContainText("Frozen: these lists were last scored on Thu 26 Nov 2026, 09:00 with rule set version 1, and no import or rule change alters them now.");
  await page.screenshot({ path: `${SHOTS}/02-frozen-week.png` });
  await page.goto("/desk?week=2026-W48");
  await expect(page.getByTestId("run-line")).toContainText("Frozen:");
  await page.goto("/desk");
  await expect(page.getByTestId("run-line")).toContainText("rule set version 2");
  await expect(page.getByTestId("run-line")).not.toContainText("Frozen");
});

test("the audit log is sealed: the database refuses a change, and a forced one is found and placed", async ({ page }) => {
  // Every entry carries a seal, and each points at the one before.
  const chain = await sql`select hash, prev_hash from audit_log order by id`;
  expect(chain.length).toBeGreaterThan(20);
  chain.forEach((row, i) => {
    expect(row.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.prev_hash).toBe(i === 0 ? null : chain[i - 1]!.hash);
  });

  // The database refuses a change or a removal, whoever asks.
  await expect(sql`update audit_log set reason = 'Nothing happened.' where action = 'lock.placed'`).rejects.toThrow("The audit log is only ever added to.");
  await expect(sql`delete from audit_log where action = 'import.committed'`).rejects.toThrow("The audit log is only ever added to.");
  await expect(sql`truncate audit_log`).rejects.toThrow("The audit log is only ever added to.");

  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/audit");
  const head = (await sql`select hash from audit_log order by id desc limit 1`)[0]!.hash as string;
  await expect(page.getByTestId("seal-head")).toHaveText(head);
  await page.getByTestId("check-seal").click();
  const result = page.getByTestId("seal-result");
  await expect(result).toHaveAttribute("data-intact", "true");
  await expect(result).toContainText(/Intact\. All \d+ entries were worked out again and every seal holds\./);
  await page.screenshot({ path: `${SHOTS}/03-seal-intact.png`, animations: "disabled" });
  // The check is itself an entry.
  const [checked] = await sql`select actor_label, meta from audit_log where action = 'audit.checked' order by id desc limit 1`;
  expect(checked!.actor_label).toBe("Thandi M");
  expect(checked!.meta).toMatchObject({ intact: true });

  // A signed pack prints the seal of its day.
  await page.goto("/evidence/2026-11");
  await page.getByTestId("generate-pack").click();
  await page.getByTestId("sign-pack").click();
  await page.getByTestId("confirm-sign").click();
  await expect(page.getByTestId("pack-document")).toHaveAttribute("data-signed", "true");
  const [pack] = await sql`select audit_entries, audit_seal from packs where month = '2026-11'`;
  expect(pack!.audit_seal).toMatch(/^[0-9a-f]{64}$/);
  const sealed = await sql`select id from audit_log where hash = ${pack!.audit_seal}`;
  expect(sealed.length).toBe(1);
  expect((await sql`select count(*)::int as n from audit_log where id <= ${sealed[0]!.id}`)[0]!.n).toBe(pack!.audit_entries);
  await expect(page.getByTestId("pack-document")).toContainText(`Seal of the newest: ${pack!.audit_seal}`);

  // Someone with the database password switches the guard off and rewrites one entry.
  const [victim] = await sql`select id, reason from audit_log where action = 'lock.placed' order by id limit 1`;
  await sql`alter table audit_log disable trigger audit_log_no_change`;
  await sql`update audit_log set reason = 'Nothing happened.' where id = ${victim!.id}`;
  await page.goto("/audit");
  await page.getByTestId("check-seal").click();
  await expect(result).toHaveAttribute("data-intact", "false");
  await expect(result).toContainText("Broken at the entry of Thu 3 Dec 2026, 08:00: Londa, Locked a player.");
  await page.screenshot({ path: `${SHOTS}/04-seal-broken.png`, animations: "disabled" });

  // Put back as it was, the seals hold again.
  await sql`update audit_log set reason = ${victim!.reason} where id = ${victim!.id}`;
  await page.reload();
  await page.getByTestId("check-seal").click();
  await expect(result).toHaveAttribute("data-intact", "true");

  // An entry removed from the middle is found too.
  await sql`delete from audit_log where id = ${victim!.id}`;
  await page.reload();
  await page.getByTestId("check-seal").click();
  await expect(result).toHaveAttribute("data-intact", "false");
  await expect(result).toContainText("Broken at the entry of");

  // The end of the log cut off, back past the pack's signing: the chain that is left still holds,
  // but the seal the pack printed is gone, and the check says so.
  await sql`delete from audit_log where id >= ${victim!.id}`;
  await sql`alter table audit_log enable trigger audit_log_no_change`;
  await page.reload();
  await page.getByTestId("check-seal").click();
  await expect(result).toHaveAttribute("data-intact", "false");
  await expect(result).not.toContainText("Broken at the entry");
  await expect(result).toContainText("The signed pack for 2026-11 printed a seal that this log no longer holds");
});

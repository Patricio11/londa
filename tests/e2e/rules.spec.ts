// Rules, message drafts and plain-language filters (ROADMAP.md Phase 8), on the 300 player set
// imported through the real pipeline. The server under test runs with LONDA_AI_FAKE=1: a
// stand-in for the assistant, so everything around the model is tested without a key.

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-8";
const sql = postgres(DB, { max: 1 });
const now = new Date(FIXED_NOW);
let sample: Awaited<ReturnType<typeof importSmallSample>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  sample = await importSmallSample("test-results/rules-sample");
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

/** The lists of week 49 as stored: how many players are on each. */
async function stored() {
  const [r] = await sql`
    select r.rule_set_version as version,
      count(*) filter (where rp.keep_level <> 'none')::int as keep,
      count(*) filter (where rp.protect_level <> 'none')::int as protect,
      count(*) filter (where rp.protect_level in ('concern', 'act_now'))::int as locked
    from runs r left join run_players rp on rp.run_id = r.id
    where r.week_id = '2026-W49' group by r.rule_set_version`;
  const [k1] = await sql`
    select count(*)::int as n from flags f join runs r on r.id = f.run_id
    where r.week_id = '2026-W49' and f.signal_id = 'K1' and not f.silenced`;
  return { version: r!.version as number, keep: r!.keep as number, protect: r!.protect as number, locked: r!.locked as number, k1: k1!.n as number };
}

const cells = async (page: Page, testId: string) => (await page.getByTestId(testId).locator("td").allTextContents()).slice(1, 5).map(Number);

test("roles: Rules is for those who may change them, and only a protection officer moves a Protect signal", async ({ page }) => {
  for (const [name, role] of [["Sipho D", "Retention lead"], ["Nomsa K", "Viewer"]] as const) {
    await signInAs(page, name, role);
    await page.goto("/rules");
    await expect(page.getByRole("heading", { name: "Rules is not part of your role" })).toBeVisible();
  }

  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/rules");
  await expect(page.getByTestId("signal-K1")).toBeVisible();
  // Every signal is listed, with its definition and this week's count from the stored run.
  const [run] = await sql`select stats from runs where week_id = '2026-W49'`;
  const counts = (run!.stats as { flaggedBySignal: Record<string, number> }).flaggedBySignal;
  for (const id of ["K1", "K2", "K3", "K4", "K5", "K6", "K7", "P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "P11", "P12", "P13", "P14", "P15"]) {
    const n = counts[id] ?? 0;
    await expect(page.getByTestId(`count-${id}`), id).toHaveText(`${n} ${n === 1 ? "player" : "players"} flagged in Week 49`);
    await expect(page.getByTestId(`definition-${id}`), id).not.toBeEmpty();
  }
  await expect(page.getByTestId("signal-P10")).toContainText("Off, and cannot be switched on");
  await expect(page.getByTestId("signal-P10")).toContainText("Needs legal review");
  await expect(page.getByTestId("switch-P10")).toHaveCount(0);
  // The every-game signals (Phase 10A) are on, each with one threshold a protection officer can move.
  await expect(page.getByTestId("switch-P9")).toHaveCount(1);
  await expect(page.getByTestId("threshold-P13")).toContainText("60%");
  // An admin may move a Keep signal and not a Protect one.
  await expect(page.getByTestId("switch-K1")).toBeEnabled();
  await expect(page.getByTestId("switch-P3")).toBeDisabled();
  await expect(page.getByTestId("threshold-P3").getByRole("button", { name: /Raise/ })).toBeDisabled();
  await expect(page.locator("main")).toContainText("Only a protection officer changes a Protect signal.");
  await expect(page.getByTestId("rule-changes")).toHaveCount(0);
});

test("a threshold change previews, writes nothing, then saves as a new version that the next run uses", async ({ page }) => {
  const before = await stored();
  expect(before.version).toBe(1);
  expect(before.k1).toBeGreaterThan(0);

  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/rules");
  await expect(page.getByTestId("rules-version")).toContainText("version 1");
  await page.screenshot({ path: `${SHOTS}/01-rules.png`, fullPage: true });

  // The stepper stops at the ends of the permitted range.
  const k1 = page.getByTestId("threshold-K1");
  const value = k1.getByRole("spinbutton");
  await expect(value).toHaveText("2 times");
  for (let i = 0; i < 4; i += 1) await k1.getByRole("button", { name: /Raise/ }).click();
  await expect(value).toHaveText("4 times");
  await expect(k1.getByRole("button", { name: /Raise/ })).toBeDisabled();
  await value.press("Home");
  await expect(value).toHaveText("1.5 times");
  await expect(k1.getByRole("button", { name: /Lower/ })).toBeDisabled();
  await value.press("End");
  await expect(value).toHaveText("4 times");
  await expect(k1).toHaveAttribute("data-changed", "true");
  // The definition is written from the draft, so it reads as it would be saved.
  await expect(page.getByTestId("definition-K1")).toContainText("more than 4 times the usual gap");

  // A Protect signal switched off as well: the officer may.
  await page.getByTestId("switch-P5").click();
  await expect(page.getByTestId("signal-P5")).toHaveAttribute("data-on", "false");
  await expect(page.getByTestId("change-words").locator("li")).toHaveText(["Rhythm break: times the usual gap from 2 times to 4 times.", "Night play: switched off."]);
  await page.screenshot({ path: `${SHOTS}/02-changes.png`, animations: "disabled" });

  await page.getByTestId("preview-rules").click();
  await expect(page.getByTestId("rule-preview")).toBeVisible();
  // "Now" is the stored lists. The preview wrote nothing.
  const keep = await cells(page, "preview-keep");
  const protect = await cells(page, "preview-protect");
  const locked = await cells(page, "preview-locked");
  expect(keep[0]).toBe(before.keep);
  expect(protect[0]).toBe(before.protect);
  expect(locked[0]).toBe(before.locked);
  // A higher bar can only take players off Keep, and by exactly the count it says.
  expect(keep[2]).toBe(0);
  expect(keep[3]).toBeGreaterThan(0);
  expect(keep[1]).toBe(keep[0]! + keep[2]! - keep[3]!);
  expect(protect[1]).toBe(protect[0]! + protect[2]! - protect[3]!);
  expect(await stored()).toEqual(before);
  expect((await sql`select count(*)::int as n from rule_sets`)[0]!.n).toBe(1);
  await page.getByTestId("rule-changes").screenshot({ path: `${SHOTS}/03-preview.png` });

  // Changing the draft after a preview takes the preview away: what is saved is what was previewed.
  await page.getByTestId("switch-P5").click();
  await expect(page.getByTestId("rule-preview")).toHaveCount(0);
  await expect(page.getByTestId("save-rules")).toHaveCount(0);
  await page.getByTestId("switch-P5").click();
  await expect(page.getByTestId("rule-preview")).toBeVisible();

  // A note is needed to save.
  await expect(page.getByTestId("save-rules")).toBeDisabled();
  await page.getByRole("textbox", { name: "Why the rules are changing" }).fill("Too many regulars on Keep after one quiet week. Night play is being reviewed.");
  await expect(page.getByTestId("save-rules")).toHaveText("Save as version 2");
  await page.getByTestId("save-rules").click();
  await expect(page.getByTestId("rules-saved")).toContainText("Version 2 is saved.");
  await expect(page.getByTestId("rules-version")).toContainText("The rules are at version 2. Week 49, the newest, was built with version 1.");
  await expect(page.getByTestId("threshold-K1").getByRole("spinbutton")).toHaveText("4 times");
  await expect(page.getByTestId("threshold-K1")).toHaveAttribute("data-changed", "false");
  await expect(page.getByTestId("rule-versions").locator('tr[data-version="2"]')).toContainText("Thandi M");
  await expect(page.getByTestId("rule-versions").locator('tr[data-version="2"]')).toContainText("Too many regulars on Keep");
  await page.screenshot({ path: `${SHOTS}/04-saved.png`, fullPage: true });

  // Stored as a new version, the old one untouched, and audited with the note and the changes.
  const sets = await sql`select version, document, note from rule_sets order by version`;
  expect(sets.map((s) => s.version)).toEqual([1, 2]);
  expect((sets[0]!.document as { K1: { gapMultiple: number } }).K1.gapMultiple).toBe(2);
  const two = sets[1]!.document as { version: number; K1: { gapMultiple: number }; P5: { on: boolean } };
  expect([two.version, two.K1.gapMultiple, two.P5.on]).toEqual([2, 4, false]);
  const audit = await sql`select actor_label, reason, meta from audit_log where action = 'rules.changed'`;
  expect(audit.length).toBe(1);
  expect(audit[0]!.actor_label).toBe("Thandi M");
  expect(audit[0]!.reason).toContain("Too many regulars");
  expect((audit[0]!.meta as { changes: string[] }).changes).toEqual(["Rhythm break: times the usual gap from 2 times to 4 times.", "Night play: switched off."]);
  // Saving did not touch the lists.
  expect(await stored()).toEqual(before);

  // The next run uses it, and lands exactly where the preview said.
  const { runRecentWeeks } = await import("@/lib/run/run");
  await runRecentWeeks(sample.orgId, now);
  const after = await stored();
  expect(after.version).toBe(2);
  expect(after.keep).toBe(keep[1]);
  expect(after.protect).toBe(protect[1]);
  expect(after.locked).toBe(locked[1]);
  // Every Rhythm break flag now clears the new bar, and Night play raised nothing.
  const weak = await sql`
    select count(*)::int as n from flags f join runs r on r.id = f.run_id
    where r.week_id = '2026-W49' and f.signal_id = 'K1'
      and (f."values"->>'daysSince')::numeric <= 4 * (f."values"->>'usualGapDays')::numeric`;
  expect(weak[0]!.n).toBe(0);
  expect((await sql`select count(*)::int as n from flags f join runs r on r.id = f.run_id where r.week_id = '2026-W49' and f.signal_id = 'P5'`)[0]!.n).toBe(0);
  await page.goto("/rules");
  await expect(page.getByTestId("rules-version")).toContainText("Week 49, the newest, was built with version 2.");
  await expect(page.getByTestId("count-P5")).toHaveText("Off when the newest week was scored");
  // A player's reason now names the version it was raised under.
  await page.goto("/audit?action=rules.changed");
  await expect(page.getByTestId("audit-table").locator("tbody tr")).toContainText("Changed the rules");
  await expect(page.getByTestId("audit-table").locator("tbody tr")).toContainText("Rule set version 2");
});

test("an English draft copies with its tokens filled, an unreviewed language cannot be used, and a locked player has none", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  // A Keep player who may be contacted, found here in plain SQL: opted in, not locked, not in the comparison group.
  const open = await sql`
    select f.player_code, f.signal_id, f."values" from flags f
    join runs r on r.id = f.run_id
    join run_players rp on rp.run_id = r.id and rp.player_code = f.player_code
    join players p on p.player_code = f.player_code
    where r.week_id = '2026-W49' and f.list = 'keep' and not f.silenced and f.signal_id in ('K1', 'K7')
      and p.marketing_opt_in and not p.self_excluded and p.break_until is null and rp.protect_level in ('none', 'watch')
      and not exists (select 1 from locks l where l.player_code = f.player_code and l.ended_at is null)
      and (('x' || substr(md5(f.player_code || ':2026-W49'), 1, 8))::bit(32)::bigint % 100) >= 10
    order by f.signal_id, f.player_code limit 1`;
  expect(open.length).toBe(1);
  const code = open[0]!.player_code as string;
  const signal = open[0]!.signal_id as string;
  const days = (open[0]!.values as { daysSince: number }).daysSince;

  await signInAs(page, "Sipho D", "Retention lead");
  await page.goto(`/players/${code}`);
  const draft = page.getByTestId(`keep-draft-${signal}`);
  await expect(draft).toBeVisible();
  const text = (await draft.getByTestId("draft-text").textContent())!;
  expect(text).toContain("Hi from Sample Bookmaker.");
  expect(text).toContain(`It has been ${days} days since your ${signal === "K1" ? "last bet with us" : "first deposit"}`);
  expect(text).toContain("Reply STOP to opt out. 18+. National Responsible Gambling Programme helpline 0800 006 008.");
  expect(text).not.toMatch(/[{}]/);
  // Only English can be used. The rest are named, with the reason.
  await expect(draft.locator('[data-language="en"]')).toHaveAttribute("data-usable", "true");
  for (const id of ["zu", "xh", "af", "st"]) {
    await expect(draft.locator(`[data-language="${id}"]`)).toHaveAttribute("data-usable", "false");
    await expect(draft.locator(`[data-language="${id}"]`)).toContainText("awaiting review by a first-language speaker");
  }
  await draft.getByTestId("copy-draft").click();
  await expect(draft.getByTestId("copy-draft")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
  // A retention lead is offered no safer-gambling message: that is Protect work.
  await expect(page.getByTestId("safer-draft")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/05-keep-draft.png`, fullPage: true });

  // No draft for a Keep player without consent, or for a locked one.
  const planted = (pattern: string) => sample.manifest.planted.find((p) => p.pattern === pattern)!.code;
  for (const pattern of ["keep_no_consent", "locked_self_excluded", "both_lists"]) {
    await page.goto(`/players/${planted(pattern)}`);
    await expect(page.locator("main")).toContainText(planted(pattern));
    await expect(page.getByTestId("message-drafts"), pattern).toHaveCount(0);
  }

  // A Protect player, for the protection officer: the fixed safer-gambling message and nothing else.
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto(`/players/${planted("protect_withdrawal_reversed")}`);
  const safer = page.getByTestId("safer-draft");
  await expect(safer).toBeVisible();
  const saferText = (await safer.getByTestId("draft-text").textContent())!;
  expect(saferText).toContain("A message from Sample Bookmaker.");
  expect(saferText).toContain("National Responsible Gambling Programme on 0800 006 008");
  expect(saferText).not.toMatch(/STOP|offer|bonus|[{}]/);
  await expect(page.getByTestId("message-drafts").locator('[data-testid^="keep-draft-"]')).toHaveCount(0);
  await safer.getByTestId("copy-draft").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(saferText);
  await page.screenshot({ path: `${SHOTS}/06-safer-draft.png`, fullPage: true });

  // The templates, as the Rules screen lists them.
  await page.goto("/rules");
  await page.getByTestId("rules-tabs").getByRole("link", { name: "Message drafts" }).click();
  await expect(page.getByTestId("keep-templates").locator("li")).toHaveCount(7);
  await expect(page.getByTestId("keep-templates").locator('li[data-signal="K1"]')).toContainText("{days_since}");
  await expect(page.getByTestId("languages").locator('li[data-usable="true"]')).toHaveCount(1);
  await expect(page.getByTestId("languages").locator('li[data-language="zu"]')).toContainText("Awaiting review by a first-language speaker. No wording, and it cannot be used.");
  await expect(page.getByTestId("safer-template")).toContainText("0800 006 008");
  await page.screenshot({ path: `${SHOTS}/07-templates.png`, fullPage: true });
});

test("plain-language filters are off by default, switched on only by an admin, and show their reading before anything is built", async ({ page }) => {
  // Off: the builder is whole and has no box.
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/lists/new");
  await expect(page.getByTestId("list-preview")).toBeVisible();
  await expect(page.getByTestId("list-sentence")).toBeVisible();
  await expect(page.getByTestId("ask-filters")).toHaveCount(0);

  // A protection officer sees the setting and cannot move it.
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/rules?tab=assistant");
  await expect(page.getByTestId("assistant-state")).toContainText("Off.");
  await expect(page.getByTestId("assistant-switch")).toBeDisabled();
  await expect(page.locator("main")).toContainText("Only an operator admin switches this on or off.");

  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/rules?tab=assistant");
  await page.getByTestId("assistant-switch").click();
  await expect(page.getByTestId("assistant-panel")).toHaveAttribute("data-on", "true");
  await expect(page.getByTestId("assistant-state")).toContainText("On.");
  await page.screenshot({ path: `${SHOTS}/08-assistant.png`, animations: "disabled" });
  const switched = await sql`select actor_label, reason, subject_id from audit_log where action = 'settings.changed'`;
  expect(switched.map((r) => [r.actor_label, r.reason, r.subject_id])).toEqual([["Lerato P", "Switched on", "Plain-language filters"]]);

  await page.goto("/lists/new");
  const ask = page.getByTestId("ask-filters");
  await expect(ask).toBeVisible();
  const includedBefore = await page.getByTestId("list-included").textContent();
  await ask.getByRole("textbox", { name: "Describe who the list is for" }).fill("Very likely Keep players who bet on sports");
  await page.getByTestId("ask-submit").click();
  await expect(page.getByTestId("ask-sentence")).toHaveText("Players on the Keep list for Week 49 at Very likely who have bet on sports.");
  // Nothing has run: the address and the list are as they were.
  await expect(page).toHaveURL(/\/lists\/new$/);
  await expect(page.getByTestId("list-included")).toHaveText(includedBefore!);
  await page.screenshot({ path: `${SHOTS}/09-ask-reading.png`, animations: "disabled" });

  // The reading can be changed before it is used.
  await page.getByTestId("ask-product").click();
  await page.getByRole("option", { name: "Lucky numbers" }).click();
  await expect(page.getByTestId("ask-sentence")).toHaveText("Players on the Keep list for Week 49 at Very likely who have bet on lucky numbers.");
  await page.getByTestId("ask-use").click();
  await expect(page).toHaveURL(/product=lucky_numbers/);
  await expect(page).toHaveURL(/level=very_likely/);
  await expect(page.getByTestId("list-sentence")).toHaveText("Players on the Keep list for Week 49 at Very likely who have bet on lucky numbers.");
  await expect(page.getByTestId("ask-reading")).toHaveCount(0);
  // The held-back panel is still there: the lock decided this list like any other.
  await expect(page.getByTestId("held-back")).toBeVisible();

  // Something the filters cannot say is flagged, not guessed at silently.
  await ask.getByRole("textbox", { name: "Describe who the list is for" }).fill("Active players who spent over 500 rand");
  await page.getByTestId("ask-submit").click();
  await expect(page.getByTestId("ask-partial")).toContainText("not something the filters can say");
  await expect(page.getByTestId("ask-sentence")).toHaveText("Players active in the 30 days before the data ends.");
  // When the assistant fails, the builder says so and still works by hand.
  await ask.getByRole("textbox", { name: "Describe who the list is for" }).fill("fail the adapter");
  await page.getByTestId("ask-submit").click();
  await expect(page.getByTestId("ask-error")).toHaveText("The assistant could not be reached. Set the filters by hand below.");
  await expect(page.getByTestId("ask-reading")).toHaveCount(0);

  // Switched off again, the box is gone, and the server refuses a question from a page that still has it.
  await page.goto("/rules?tab=assistant");
  await page.getByTestId("assistant-switch").click();
  await expect(page.getByTestId("assistant-panel")).toHaveAttribute("data-on", "false");
  await page.goto("/lists/new");
  await expect(page.getByTestId("ask-filters")).toHaveCount(0);
  await expect(page.getByTestId("list-preview")).toBeVisible();
});

test("a question from a page left open is refused once the setting is off", async ({ page, context }) => {
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/rules?tab=assistant");
  await page.getByTestId("assistant-switch").click();
  await expect(page.getByTestId("assistant-panel")).toHaveAttribute("data-on", "true");
  await page.goto("/lists/new");
  await expect(page.getByTestId("ask-filters")).toBeVisible();
  const other = await context.newPage();
  await other.goto("/rules?tab=assistant");
  await other.getByTestId("assistant-switch").click();
  await expect(other.getByTestId("assistant-panel")).toHaveAttribute("data-on", "false");
  await other.close();
  await page.getByTestId("ask-filters").getByRole("textbox", { name: "Describe who the list is for" }).fill("Keep players who bet on sports");
  await page.getByTestId("ask-submit").click();
  await expect(page.getByTestId("ask-error")).toHaveText("Plain-language filters are switched off.");
});

test("nothing scrolls sideways at 1280px, 820px and 360px, and the screens hold in the dark theme", async ({ page }) => {
  await signInAs(page, "Thandi M", "Protection officer");
  for (const width of [1280, 820, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of ["/rules", "/rules?tab=messages", "/rules?tab=assistant"]) {
      await page.goto(route);
      await expect(page.getByTestId("rules-tabs")).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `sideways scroll on ${route} at ${width}px`).toBe(0);
    }
  }
  await page.goto("/rules");
  await page.getByTestId("threshold-K3").getByRole("button", { name: /Raise/ }).click();
  await page.getByTestId("preview-rules").click();
  await expect(page.getByTestId("rule-preview")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "sideways scroll with the preview open at 360px").toBe(0);
  await page.screenshot({ path: `${SHOTS}/10-rules-360.png`, fullPage: true });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => localStorage.setItem("londa-theme", "dark"));
  await page.goto("/rules");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByTestId("switch-K2").click();
  await page.getByTestId("threshold-K1").getByRole("button", { name: /Lower/ }).click();
  await page.screenshot({ path: `${SHOTS}/11-dark-rules.png`, animations: "disabled" });
  await page.getByTestId("preview-rules").click();
  await expect(page.getByTestId("rule-preview")).toBeVisible();
  await page.getByTestId("rule-changes").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/12-dark-preview.png`, animations: "disabled" });
  await page.goto("/rules?tab=messages");
  await expect(page.getByTestId("keep-templates")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/13-dark-templates.png` });
  await page.goto(`/players/${sample.manifest.planted.find((p) => p.pattern === "protect_withdrawal_reversed")!.code}`);
  await expect(page.getByTestId("safer-draft")).toBeVisible();
  await page.getByTestId("safer-draft").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/14-dark-safer-draft.png` });
});

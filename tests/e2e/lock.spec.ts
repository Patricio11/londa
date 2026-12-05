// The lock, consent, exclusions and promo lists on screen (ROADMAP.md Phase 5), on a 300 player
// set imported through the real pipeline. The last test is the one that tries every door.

import { readFileSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, downloadAs, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-5";
const DIR = "test-results/lock";
const sql = postgres(DB, { max: 1 });
const now = new Date(FIXED_NOW);
let sample: Awaited<ReturnType<typeof importSmallSample>>;
let listId = "";

test.describe.configure({ mode: "serial" });

const planted = (pattern: string) => sample.manifest.planted.find((p) => p.pattern === pattern)!.code;

async function signInAs(page: Page, name: string, role: string | RegExp) {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: new RegExp(name) }).click();
  await expect(page.getByTestId("current-role")).toHaveText(role);
}

async function audits(action: string, subject: string, actor?: string): Promise<Array<{ reason: string | null; meta: Record<string, unknown> | null }>> {
  return sql`
    select reason, meta from audit_log
    where action = ${action} and subject_id = ${subject} and (${actor ?? null}::text is null or actor_label = ${actor ?? null})
    order by id`;
}

/** Fills the note of the open dialog and sends it. */
async function sendNote(page: Page, note: string, button: string) {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Note/).fill(note);
  await dialog.getByRole("button", { name: button }).click();
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  sample = await importSmallSample(DIR);
});

test.afterAll(async () => {
  await sql.end();
});

test("the weekly run locks a player at Concern, and the lock outlasts the flags", async ({ page }) => {
  const concern = planted("protect_withdrawal_reversed");
  const quiet = planted("quiet_after_harm");
  const locks = await sql`select player_code, since::text, last_harm_as_of::text as last from locks where kind = 'protect' and ended_at is null`;
  const byCode = new Map(locks.map((l) => [l.player_code as string, l]));
  expect(byCode.get(concern)).toMatchObject({ last: "2026-11-29" });
  // Flags stopped four weeks ago. The lock is still there, because nobody released it.
  expect(byCode.get(quiet)).toMatchObject({ last: "2026-11-01" });
  const [level] = await sql`
    select rp.protect_level from runs r left join run_players rp on rp.run_id = r.id and rp.player_code = ${quiet} where r.week_id = '2026-W49'`;
  expect(["none", "watch", null]).toContain(level?.protect_level ?? null);

  // One open Protect lock for every player at Concern or above in the newest run, at least.
  const harmed = await sql`
    select rp.player_code from run_players rp join runs r on r.id = rp.run_id
    where r.week_id = '2026-W49' and rp.protect_level in ('concern', 'act_now')`;
  for (const h of harmed) expect(byCode.has(h.player_code as string), h.player_code as string).toBe(true);

  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto(`/players/${quiet}`);
  const panel = page.getByTestId("lock-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("lock-line")).toHaveAttribute("data-locked", "true");
  // Already locked when the page opened: the final state, no animation.
  await expect(panel.getByTestId("lock-line")).toHaveAttribute("data-played", "false");
  await expect(panel.getByTestId("protect-lock")).toContainText("On Protect at Concern");
  await expect(panel.getByTestId("protect-lock")).toContainText("1 Nov 2026");
  await page.screenshot({ path: `${SHOTS}/01-player-locked-long-after-the-flags.png`, fullPage: true });
});

test("a protection officer places a player under review with a note, and ends it with another", async ({ page }) => {
  const code = planted("keep_rhythm_break");
  await page.goto("/keep");
  await expect(page.getByTestId("list-keep").locator(`[data-code="${code}"]`)).toHaveCount(1);

  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto(`/players/${code}`);
  const line = page.getByTestId("lock-line");
  await expect(line).toHaveAttribute("data-locked", "false");
  await expect(line).toHaveText("Open to promotions.");

  // No note, no review.
  await page.getByTestId("place-review").click();
  await page.getByRole("dialog").getByRole("button", { name: "Place under review" }).click();
  await expect(page.getByRole("alert")).toContainText("Write a note");
  expect(await audits("review.placed", code)).toHaveLength(0);

  await sendNote(page, "Called in distressed on Tuesday. Holding all promotions until we have spoken again.", "Place under review");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The lock moment: the line is struck through and the tag presses in, because it happened here.
  await expect(line).toHaveAttribute("data-locked", "true");
  await expect(line).toHaveAttribute("data-played", "true");
  await expect(line.getByTestId("lock-tag")).toBeVisible();
  await expect(page.getByTestId("review-lock")).toContainText("Called in distressed on Tuesday");
  await expect(page.getByTestId("review-lock")).toContainText("Placed by Thandi M");
  await page.screenshot({ path: `${SHOTS}/02-player-under-review.png`, fullPage: true, animations: "disabled" });
  const placed = await audits("review.placed", code, "Thandi M");
  expect(placed).toHaveLength(1);
  expect(placed[0]!.reason).toContain("Called in distressed");

  // Locked everywhere at once: off the Keep list, on the Desk among this week's locked, on Exclusions.
  await page.goto("/keep");
  await expect(page.getByTestId("list-keep")).toBeVisible();
  await expect(page.getByTestId("list-keep").locator(`[data-code="${code}"]`)).toHaveCount(0);
  await page.goto("/desk");
  await expect(page.getByTestId("tray-locked").getByTestId("locked-row").filter({ hasText: code })).toContainText("Under review");
  await page.goto("/exclusions");
  await expect(page.getByTestId("reviews").getByTestId("review-row").filter({ hasText: code })).toHaveAttribute("data-open", "true");
  await page.screenshot({ path: `${SHOTS}/03-exclusions.png`, fullPage: true });

  // The builder holds them back and says why.
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/lists/new");
  await expect(page.getByTestId("held-back").locator('[data-testid="held-line"][data-reason="under_review"]')).toContainText("1");
  await page.getByTestId("held-who").getByRole("button").click();
  await expect(page.locator(`[data-testid="held-player"][data-code="${code}"]`)).toContainText("Under review");
  await expect(page.getByTestId("list-preview").getByText(code, { exact: true })).toHaveCount(0);

  // An operator admin is not a protection officer: no way to end the review.
  await page.goto(`/players/${code}`);
  await expect(page.getByTestId("review-lock")).toBeVisible();
  await expect(page.getByTestId("end-review")).toHaveCount(0);
  await expect(page.getByTestId("place-review")).toHaveCount(0);

  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto(`/players/${code}`);
  await page.getByTestId("end-review").click();
  await sendNote(page, "Spoke on Thursday. Player is fine and asked to keep getting offers.", "End the review");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("lock-line")).toHaveAttribute("data-locked", "false");
  await expect(page.getByTestId("past-locks")).toContainText("Review ended");
  await expect(page.getByTestId("past-locks")).toContainText("Spoke on Thursday");
  expect(await audits("review.ended", code, "Thandi M")).toHaveLength(1);
  await page.goto("/keep");
  await expect(page.getByTestId("list-keep").locator(`[data-code="${code}"]`)).toHaveCount(1);
});

test("a Protect lock is released only after 30 clear days of data, with a note, and stays released", async ({ page }) => {
  const code = planted("quiet_after_harm");
  const setLastHarm = (iso: string) => sql`update locks set last_harm_as_of = ${iso}::date where player_code = ${code} and kind = 'protect' and ended_at is null`;

  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto(`/players/${code}`);
  // 1 Nov to 29 Nov is 28 days of data: not yet.
  await expect(page.getByTestId("release-wait")).toContainText("the data shows 28");
  await expect(page.getByTestId("release-wait")).toContainText("1 Dec 2026");
  await expect(page.getByTestId("release-lock")).toHaveCount(0);
  await page.goto("/exclusions");
  await expect(page.getByTestId("protect-locks").locator(`tr[data-code="${code}"]`)).toHaveAttribute("data-releasable", "false");

  // The sample has no lock old enough to release, so the test moves this one's last harm back
  // a week by hand to reach the other side of the rule.
  await setLastHarm("2026-10-25");
  await page.goto(`/players/${code}`);
  await expect(page.getByTestId("release-lock")).toBeVisible();

  // The server decides, not the button: with the date put back, the open dialog is refused.
  await setLastHarm("2026-11-01");
  await page.getByTestId("release-lock").click();
  await sendNote(page, "Five weeks clear.", "Release the lock");
  await expect(page.getByRole("alert")).toContainText("cannot be released yet");
  expect(await audits("lock.released", code)).toHaveLength(0);

  await setLastHarm("2026-10-25");
  await page.getByRole("dialog").getByLabel(/Note/).fill("");
  await page.getByRole("dialog").getByRole("button", { name: "Release the lock" }).click();
  await expect(page.getByRole("alert")).toContainText("Write a note");
  await sendNote(page, "Five weeks clear of Concern. Reviewed the trace: no deposits since October.", "Release the lock");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("lock-line")).toHaveAttribute("data-locked", "false");
  await expect(page.getByTestId("past-locks")).toContainText("Protect lock released");
  await expect(page.getByTestId("past-locks")).toContainText("Five weeks clear of Concern");
  await page.screenshot({ path: `${SHOTS}/04-player-lock-released.png`, fullPage: true });

  const released = await audits("lock.released", code, "Thandi M");
  expect(released).toHaveLength(1);
  expect(released[0]!.reason).toContain("Five weeks clear of Concern");
  expect(released[0]!.meta).toMatchObject({ clearDays: 35 });

  await page.goto("/exclusions");
  const row = page.getByTestId("protect-locks").locator(`tr[data-code="${code}"]`);
  await expect(row).toHaveAttribute("data-open", "false");
  await expect(row).toContainText("Released by Thandi M");

  // Scoring the weeks again does not bring the lock back: the harm it covered is old. The date
  // moved by hand above goes back to the true one first, or the run would rightly see harm on
  // 1 Nov that the released lock never covered.
  await sql`update locks set last_harm_as_of = '2026-11-01' where player_code = ${code} and kind = 'protect' and ended_at is not null`;
  const { runRecentWeeks } = await import("@/lib/run/run");
  await runRecentWeeks(sample.orgId, now);
  const open = await sql`select 1 from locks where player_code = ${code} and kind = 'protect' and ended_at is null`;
  expect(open).toHaveLength(0);
  // And a released player is still not one to win back this week.
  await page.goto("/keep");
  await expect(page.getByTestId("list-keep")).toBeVisible();
  await expect(page.getByTestId("list-keep").locator(`[data-code="${code}"]`)).toHaveCount(0);
});

test("a self-exclusion and a break cannot be released here", async ({ page }) => {
  await signInAs(page, "Thandi M", "Protection officer");
  for (const pattern of ["locked_self_excluded", "locked_on_break"]) {
    await page.goto(`/players/${planted(pattern)}`);
    await expect(page.getByTestId("lock-panel")).toContainText("It cannot be released here.");
    await expect(page.getByTestId("release-lock")).toHaveCount(0);
  }
});

test("the consent ledger counts opt-ins from the players file and names the import", async ({ page }) => {
  const [counts] = await sql`select count(*)::int as players, count(*) filter (where marketing_opt_in)::int as opted from players`;
  await page.goto("/consent");
  await expect(page.getByTestId("consent-figure")).toHaveText(`${counts!.opted} of ${counts!.players} players have opted in to marketing.`);
  await expect(page.getByTestId("count-not-opted-in")).toHaveText(String(counts!.players - counts!.opted));
  await page.screenshot({ path: `${SHOTS}/05-consent.png`, fullPage: true });

  const silent = planted("keep_no_consent");
  await page.goto(`/consent?q=${silent}`);
  const row = page.getByTestId("consent-table").locator(`tr[data-code="${silent}"]`);
  await expect(row).toHaveAttribute("data-opted-in", "false");
  await expect(row).toContainText("Not opted in");
  await expect(row).toContainText("players.csv");

  await page.goto("/consent?state=out");
  const shown = await page.getByTestId("consent-table").locator("tbody tr").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-opted-in")));
  expect(shown.length).toBeGreaterThan(0);
  expect(new Set(shown)).toEqual(new Set(["false"]));
});

test("exclusions show when each was requested and applied, and mark the late one", async ({ page }) => {
  const late = planted("exclusion_applied_late");
  const onTime = planted("locked_self_excluded");
  await page.goto("/exclusions");
  const table = page.getByTestId("exclusions-table");
  await expect(table.locator(`tr[data-code="${late}"]`)).toHaveAttribute("data-late", "true");
  await expect(table.locator(`tr[data-code="${late}"]`).getByTestId("late-mark")).toHaveText("Applied 1 day after it was requested");
  await expect(table.locator(`tr[data-code="${onTime}"]`)).toHaveAttribute("data-late", "false");
  await expect(table.locator(`tr[data-code="${onTime}"]`)).toContainText("players.csv");
  await expect(page.getByTestId("breaks-table").locator(`tr[data-code="${planted("locked_on_break")}"]`)).toContainText("Running");
  expect(Number(await page.getByTestId("count-late").innerText())).toBeGreaterThanOrEqual(1);
  // The file does not say who applied an exclusion, and neither does the screen.
  await expect(table).not.toContainText(/applied by/i);
});

test("a promo list is built, saved and exported: codes only, no locked player, audited", async ({ page }) => {
  await page.goto("/lists");
  await expect(page.getByTestId("lists-empty")).toBeVisible();

  const concern = planted("protect_withdrawal_reversed");
  await page.goto("/lists/new?source=all");
  await expect(page.getByTestId("list-sentence")).toHaveText("Every player in the players file.");
  const held = page.getByTestId("held-back");
  for (const reason of ["protect_concern", "self_excluded", "on_break", "no_marketing_consent"]) {
    await expect(held.locator(`[data-testid="held-line"][data-reason="${reason}"]`), reason).toBeVisible();
  }
  // The panel has no control that closes it: the only button in it opens the names.
  await expect(held.getByRole("button")).toHaveCount(1);
  await held.getByTestId("held-who").getByRole("button").click();
  await expect(page.locator(`[data-testid="held-player"][data-code="${concern}"]`)).toContainText("On Protect at Concern");
  await expect(page.locator(`[data-testid="held-player"][data-code="${planted("locked_self_excluded")}"]`)).toContainText("Self-excluded");
  await page.screenshot({ path: `${SHOTS}/06-list-builder.png`, fullPage: true });

  // The filter is a real control: choosing the Keep list changes the address and the sentence.
  await page.getByTestId("filter-source").click();
  await page.getByRole("option", { name: "On this week's Keep list" }).click();
  await expect(page).toHaveURL(/source=keep|\/lists\/new$/);
  await expect(page.getByTestId("list-sentence")).toHaveText("Players on the Keep list for Week 49.");
  await expect(page.getByTestId("filter-level")).toBeVisible();

  // A list needs a name.
  await page.getByTestId("save-list").getByRole("button").click();
  await expect(page.getByTestId("save-list").getByRole("alert")).toContainText("Give the list a name");
  const size = Number(await page.getByTestId("list-included").innerText());
  expect(size).toBeGreaterThan(0);
  await page.getByLabel("Name of the list").fill("Week 49 win-back");
  await page.getByTestId("save-list").getByRole("button").click();
  await expect(page).toHaveURL(/\/lists\/[0-9a-f-]{36}$/);
  listId = page.url().split("/").pop()!;
  await expect(page.getByTestId("list-name")).toHaveText("Week 49 win-back");
  await expect(page.getByTestId("list-size")).toHaveText(String(size));
  await expect(page.getByTestId("export-summary")).toContainText(String(size));
  await page.screenshot({ path: `${SHOTS}/07-saved-list.png`, fullPage: true });
  expect(await audits("list.saved", listId, "Lerato P")).toHaveLength(1);

  // Export: a file of codes, named with the day the data runs to.
  const download = await downloadAs(page, "export-link", "csv");
  expect(download.suggestedFilename()).toBe("londa-week-49-win-back-data-to-2026-11-29.csv");
  const path = `${DIR}/export-1.csv`;
  await download.saveAs(path);
  const lines = readFileSync(path, "utf8").trim().split("\n");
  expect(lines[0]).toBe("player_code");
  expect(lines).toHaveLength(size + 1);
  for (const line of lines.slice(1)) expect(line).toMatch(/^P-\d+$/);
  const exported = await audits("list.exported", listId, "Lerato P");
  expect(exported).toHaveLength(1);
  expect(exported[0]!.meta).toMatchObject({ players: size, droppedSinceBuilt: 0 });

  await page.goto("/lists");
  const row = page.getByTestId("lists-table").locator('tr[data-list="Week 49 win-back"]');
  await expect(row).toContainText("Players on the Keep list for Week 49.");
  await expect(row).toContainText("Once");
  await page.screenshot({ path: `${SHOTS}/08-saved-lists.png`, fullPage: true });
});

test("a player locked after the list was saved is left out of the export, and stale data stops it", async ({ page }) => {
  const [list] = await sql`select codes from promo_lists where id = ${listId}`;
  const codes = list!.codes as string[];
  const victim = codes[0]!;
  const [officer] = await sql`select id from org_members where display_name = 'Thandi M'`;
  await sql`
    insert into locks (org_id, player_code, kind, since, created_at, placed_by_member_id, placed_by_label, place_note)
    values (${sample.orgId}, ${victim}, 'under_review', '2026-12-03', ${now.toISOString()}::timestamptz, ${officer!.id}, 'Thandi M', 'Placed after the list was saved.')`;

  await page.goto(`/lists/${listId}`);
  await expect(page.getByTestId("export-dropped")).toContainText("1 player has been locked");
  await expect(page.getByTestId("export-summary")).toContainText(String(codes.length - 1));
  const download = await downloadAs(page, "export-link", "csv");
  const path = `${DIR}/export-2.csv`;
  await download.saveAs(path);
  const sent = readFileSync(path, "utf8").trim().split("\n").slice(1);
  expect(sent).not.toContain(victim);
  expect(sent).toHaveLength(codes.length - 1);
  const exported = await audits("list.exported", listId);
  expect(exported.at(-1)!.meta).toMatchObject({ droppedSinceBuilt: 1 });
  await sql`delete from locks where player_code = ${victim} and kind = 'under_review'`;

  // Data more than 15 days old: no export, on the screen or straight from the address.
  await sql`update imports set data_to = data_to - interval '20 days' where data_to is not null`;
  try {
    await page.goto(`/lists/${listId}`);
    await expect(page.getByTestId("export-blocked")).toContainText("cannot be exported because the data is");
    await expect(page.getByTestId("export-link")).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/09-export-refused-stale.png`, fullPage: true });
    const refused = await page.request.get(`/lists/${listId}/export`);
    expect(refused.status()).toBe(409);
    expect(await refused.text()).toContain("cannot be exported");
  } finally {
    await sql`update imports set data_to = data_to + interval '20 days' where data_to is not null`;
  }
  expect(await audits("list.exported", listId)).toHaveLength(2);
});

test("each role reaches only its own part of this", async ({ page }) => {
  // Retention lead: builds lists, reads consent, cannot touch a lock or read exclusions.
  await signInAs(page, "Sipho D", "Retention lead");
  await page.goto("/lists/new");
  await expect(page.getByTestId("held-back")).toBeVisible();
  await page.goto("/consent");
  await expect(page.getByTestId("consent-figure")).toBeVisible();
  await page.goto("/exclusions");
  await expect(page.getByRole("heading", { name: "Exclusions is not part of your role" })).toBeVisible();
  await page.goto(`/players/${planted("keep_rhythm_break")}`);
  await expect(page.getByTestId("place-review")).toHaveCount(0);

  // Protection officer: the locks, not the lists.
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/lists");
  await expect(page.getByRole("heading", { name: "Promo lists is not part of your role" })).toBeVisible();
  await page.goto("/lists/new");
  await expect(page.getByTestId("held-back")).toHaveCount(0);
  await page.goto(`/lists/${listId}`);
  await expect(page.getByTestId("export-link")).toHaveCount(0);
  expect((await page.request.get(`/lists/${listId}/export`)).status()).toBe(403);

  // Viewer: none of it.
  await signInAs(page, "Nomsa K", "Viewer");
  for (const [route, title] of [["/lists", "Promo lists"], ["/consent", "Consent"], ["/exclusions", "Exclusions"]] as const) {
    await page.goto(route);
    await expect(page.getByRole("heading", { name: `${title} is not part of your role` })).toBeVisible();
  }
  expect((await page.request.get(`/lists/${listId}/export`)).status()).toBe(403);
  expect(await audits("list.exported", listId)).toHaveLength(2);
});

test("nothing scrolls sideways at 1280px, 820px and 360px", async ({ page }) => {
  await signInAs(page, "Pieter V", /Retention lead/);
  const routes = ["/consent", "/exclusions", "/lists", "/lists/new?source=all", `/lists/${listId}`, `/players/${planted("protect_withdrawal_reversed")}`];
  for (const width of [1280, 820, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of routes) {
      await page.goto(route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `sideways scroll on ${route} at ${width}px`).toBe(0);
    }
  }
  await page.goto("/lists/new?source=all");
  await expect(page.getByTestId("held-back")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/10-list-builder-phone.png`, fullPage: true });
  await page.goto("/exclusions");
  await page.screenshot({ path: `${SHOTS}/11-exclusions-phone.png`, fullPage: true });
  await page.goto("/consent");
  await page.screenshot({ path: `${SHOTS}/12-consent-phone.png`, fullPage: true });
});

test("the next players file shows what changed, and each change keeps its import", async ({ page }) => {
  const optsOut = planted("keep_win_and_gone");
  const optsIn = planted("keep_no_consent");
  const excluded = planted("locked_self_excluded");
  const onBreak = planted("locked_on_break");
  const newlyExcluded = planted("steady_regular");

  // The same file a week on, with five players changed.
  const [header, ...rows] = readFileSync(sample.players.path, "utf8").trim().split("\n");
  const col = Object.fromEntries(header!.split(",").map((name, i) => [name, i]));
  const next = rows.map((row) => {
    const f = row.split(",");
    const set = (name: string, value: string) => (f[col[name]!] = value);
    if (f[0] === optsOut) { set("marketing_opt_in", "false"); set("opt_in_channel", "none"); set("opt_in_at", ""); }
    if (f[0] === optsIn) { set("marketing_opt_in", "true"); set("opt_in_channel", "sms"); set("opt_in_at", "2026-12-01T09:00:00+02:00"); }
    if (f[0] === excluded) { set("self_excluded", "false"); set("exclusion_requested_at", ""); set("exclusion_applied_at", ""); set("exclusion_ends_at", ""); }
    if (f[0] === onBreak) set("break_until", "");
    if (f[0] === newlyExcluded) {
      set("self_excluded", "true"); set("exclusion_requested_at", "2026-11-30T09:00:00+02:00");
      set("exclusion_applied_at", "2026-12-02T09:00:00+02:00"); set("exclusion_ends_at", "2027-05-30T09:00:00+02:00");
    }
    return f.join(",");
  });
  const path = `${DIR}/players-week-50.csv`;
  writeFileSync(path, `${[header, ...next].join("\n")}\n`);

  const { createReadStream } = await import("node:fs");
  const { Readable } = await import("node:stream");
  const { listMembers } = await import("@/db/queries/orgs");
  const flow = await import("@/lib/import/flow");
  const { getImport } = await import("@/db/queries/imports");
  const who = { orgId: sample.orgId, member: (await listMembers(sample.orgId)).find((m) => m.roles.includes("operator_admin"))! };
  const id = await flow.receiveUpload(who, "players-week-50.csv", "players", Readable.toWeb(createReadStream(path)) as Parameters<typeof flow.receiveUpload>[3]);
  const record = await getImport(sample.orgId, id);
  if (record?.status === "uploaded" && record.mapping) await flow.runCheck(who, id, "players", record.mapping);
  await flow.runCommit(who, id, { rebuild: false });
  expect((await getImport(sample.orgId, id))?.status).toBe("committed");

  const events = await sql`select player_code, kind from standing_events where import_id = ${id} order by player_code, kind`;
  expect(events.map((e) => `${e.player_code} ${e.kind}`).sort()).toEqual(
    [`${optsOut} consent_not_opted_in`, `${optsIn} consent_opted_in`, `${excluded} exclusion_ended`, `${onBreak} break_ended`, `${newlyExcluded} exclusion_started`].sort(),
  );

  // Consent: the change is on the ledger, and the lock follows the file at once.
  await page.goto(`/consent?q=${optsOut}`);
  const row = page.getByTestId("consent-table").locator(`tr[data-code="${optsOut}"]`);
  await expect(row).toContainText("Not opted in");
  await expect(row).toContainText("changed once");
  await expect(row).toContainText("players-week-50.csv");
  await page.screenshot({ path: `${SHOTS}/13-consent-after-a-change.png`, fullPage: true });

  await page.goto("/exclusions");
  const table = page.getByTestId("exclusions-table");
  await expect(table.locator(`tr[data-code="${newlyExcluded}"]`).getByTestId("late-mark")).toHaveText("Applied 2 days after it was requested");
  await expect(table.locator(`tr[data-code="${newlyExcluded}"]`)).toContainText("players-week-50.csv");
  await expect(table.locator(`tr[data-code="${excluded}"]`)).toContainText("Ended. Gone from the file imported");
  await page.screenshot({ path: `${SHOTS}/14-exclusions-after-a-change.png`, fullPage: true });

  await page.goto(`/players/${newlyExcluded}`);
  await expect(page.getByTestId("lock-line")).toHaveAttribute("data-locked", "true");
  await page.goto(`/players/${excluded}`);
  await expect(page.getByTestId("lock-tag")).toHaveCount(0);
});

test("every door: no locked or unconsented player comes out of any of them", async () => {
  test.setTimeout(180_000);
  const { DOORS } = await import("@/lib/guard/doors");
  const { saveList } = await import("@/lib/lists/saved");
  const { getRun } = await import("@/db/queries/work");
  const { newestRunnableWeek } = await import("@/lib/run/run");
  const { LIST_SOURCES } = await import("@/lib/lists/build");
  const orgId = sample.orgId;

  // One of each kind of lock is open: a review is placed here, the rest come from the data.
  const reviewed = planted("keep_deposits_shrinking");
  const [officer] = await sql`select id, display_name from org_members where display_name = 'Thandi M'`;
  // A saved list for every source, built before the review, so the export has something to drop.
  for (const source of LIST_SOURCES) {
    const saved = await saveList({ orgId, member: { id: officer!.id as string, displayName: "Thandi M" }, name: `Door ${source}`, filters: { source, product: "any", level: "any" }, now });
    expect(saved.ok, source).toBe(true);
  }
  await sql`
    insert into locks (org_id, player_code, kind, since, created_at, placed_by_member_id, placed_by_label, place_note)
    values (${orgId}, ${reviewed}, 'under_review', '2026-12-03', ${now.toISOString()}::timestamptz, ${officer!.id}, 'Thandi M', 'For the every-door test.')`;

  const week = (await newestRunnableWeek(orgId))!;
  const run = (await getRun(orgId, week.id))!;

  // Who must never come out, worked out here in plain SQL, not by the code under test.
  const forbiddenRows = await sql`
    select player_code, 'no opt-in' as why from players where not marketing_opt_in
    union all select player_code, 'self-excluded' from players where self_excluded and (exclusion_ends_at is null or exclusion_ends_at > ${now.toISOString()}::timestamptz)
    union all select player_code, 'on a break' from players where break_until > ${now.toISOString()}::timestamptz
    union all select player_code, 'under review' from locks where kind = 'under_review' and ended_at is null
    union all select player_code, 'Protect lock' from locks where kind = 'protect' and ended_at is null
    union all select rp.player_code, 'at Concern' from run_players rp where rp.run_id = ${run.id} and rp.protect_level in ('concern', 'act_now')
    union all select player_code, 'plays nothing promoted' from player_facts
      where products <> '{}' and not (products && array['sports', 'horse_racing', 'lucky_numbers'])`;
  const forbidden = new Map<string, string>();
  for (const r of forbiddenRows) forbidden.set(r.player_code as string, r.why as string);
  const known = new Set((await sql`select player_code from players`).map((r) => r.player_code as string));

  // The check is not empty: every kind of refusal has a planted player in it.
  for (const [code, why] of [
    [planted("protect_withdrawal_reversed"), "a Protect player at Concern"],
    [planted("steady_regular"), "self-excluded in the second file"],
    [planted("exclusion_applied_late"), "self-excluded"],
    [planted("keep_win_and_gone"), "opted out in the second file"],
    [reviewed, "under review"],
    [planted("casino_steady_slots"), "a player who plays nothing promoted"],
  ] as const) {
    expect(forbidden.has(code), `${why} should be forbidden`).toBe(true);
  }
  const whys = new Set(forbiddenRows.map((r) => r.why as string));
  for (const why of ["no opt-in", "self-excluded", "under review", "Protect lock", "at Concern", "plays nothing promoted"]) expect(whys, why).toContain(why);

  expect(DOORS.map((d) => d.id)).toEqual(["keep.rows", "keep.mark_contacted", "lists.preview", "lists.export", "api.promotable", "messages.draft"]);
  for (const door of DOORS) {
    const out = await door.codes(orgId, week, run, now);
    expect(out.length, `${door.id} lets nobody out, so it proves nothing`).toBeGreaterThan(0);
    const wrong = out.filter((code) => forbidden.has(code)).map((code) => `${code}: ${forbidden.get(code)}`);
    expect(wrong, `${door.id} let out players who may not be contacted`).toEqual([]);
    expect(out.filter((code) => !known.has(code)), `${door.id} let out codes the players file does not hold`).toEqual([]);
  }

  // The saved lists really did hold players who are now forbidden: the export dropped them.
  const stored = await sql`select codes from promo_lists where name = 'Door all'`;
  const before = stored[0]!.codes as string[];
  expect(before).toContain(reviewed);
});

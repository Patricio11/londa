// The daily work on screen (ROADMAP.md Phase 4): the Desk, the two lists and the player page,
// on a 300 player set imported through the real pipeline.

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-4";
const sql = postgres(DB, { max: 1 });
let sample: Awaited<ReturnType<typeof importSmallSample>>;

test.describe.configure({ mode: "serial" });

const planted = (pattern: string) => sample.manifest.planted.find((p) => p.pattern === pattern)!.code;

async function signInAs(page: Page, name: string, role: string) {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: new RegExp(name) }).click();
  await expect(page.getByTestId("current-role")).toHaveText(role);
}

async function audits(action: string, code: string, actor?: string): Promise<number> {
  const [row] = await sql`
    select count(*)::int as n from audit_log
    where action = ${action} and subject_id = ${code} and (${actor ?? null}::text is null or actor_label = ${actor ?? null})`;
  return row!.n as number;
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  sample = await importSmallSample("test-results/work");
});

test.afterAll(async () => {
  await sql.end();
});

test("the Desk shows the week: the ledger line, both trays, who was locked, and last week's line", async ({ page }) => {
  await page.goto("/desk");
  const [counts] = await sql`
    select count(*) filter (where rp.protect_level <> 'none')::int as protect,
           count(*) filter (where rp.protect_level in ('concern', 'act_now'))::int as harmed
    from run_players rp join runs r on r.id = rp.run_id where r.week_id = '2026-W49'`;
  await expect(page.getByTestId("count-protect")).toHaveText(String(counts!.protect));
  expect(Number(await page.getByTestId("count-keep").innerText())).toBeGreaterThan(5);
  expect(Number(await page.getByTestId("count-locked").innerText())).toBeGreaterThanOrEqual(counts!.harmed);
  // Thursday of Week 49: Act now was due Monday and Concern Wednesday, and nobody has acted yet. Watch is due Friday.
  await expect(page.getByTestId("count-overdue")).toHaveText(String(counts!.harmed));
  await expect(page.getByTestId("run-line")).toHaveText("Lists for Week 49, built from the data up to Sun 29 Nov 2026 with rule set version 1.");

  // The row: the code, the reason in full, the level word, the lock tag, and the one action.
  const row = page.getByTestId("tray-protect").locator(`[data-code="${planted("protect_withdrawal_reversed")}"]`);
  await expect(row.getByTestId("reason-line")).toHaveText("Cancelled 2 withdrawals in the last 14 days, on Fri 20 Nov and Thu 26 Nov.");
  await expect(row.getByTestId("level-word")).toHaveText("Concern");
  await expect(row.getByTestId("lock-tag")).toBeVisible();
  await expect(row.getByTestId("record-action")).toBeVisible();
  // Protect is sorted by level: nothing at Watch sits above a row at Concern.
  const levels = await page.getByTestId("tray-protect").getByTestId("player-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-level")));
  expect(levels.lastIndexOf("concern")).toBeLessThan(levels.includes("watch") ? levels.indexOf("watch") : levels.length);

  await expect(page.getByTestId("tray-keep").getByTestId("player-row").first()).toBeVisible();
  await expect(page.getByTestId("tray-locked")).toContainText("locked in total");
  await expect(page.getByTestId("tray-overdue").getByTestId("player-row")).toHaveCount(counts!.harmed);
  await expect(page.getByTestId("tray-overdue").getByTestId("row-clock").first()).toHaveAttribute("data-state", "overdue");
  await expect(page.getByTestId("last-week")).toContainText("Week 48.");
  await page.screenshot({ path: `${SHOTS}/1-desk.png`, fullPage: true });
});

test("Desk, to a Protect row, to the player page: the rows that raised the flag, an action recorded, and the Desk shows it", async ({ page }) => {
  const code = planted("protect_withdrawal_reversed");
  await page.goto("/desk");
  await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
  await page.getByTestId("tray-protect").locator(`[data-code="${code}"]`).getByRole("link", { name: code }).click();
  await expect(page).toHaveURL(new RegExp(`/players/${code}$`));

  // The head.
  await expect(page.getByTestId("player-code")).toHaveText(code);
  await expect(page.getByTestId("player-head").getByTestId("lock-tag")).toContainText("On Protect at Concern");
  await expect(page.getByTestId("player-levels")).toHaveText("Protect: Concern");
  await expect(page.getByTestId("consent-state")).toBeVisible();

  // The reason, and the exact rows that raised it: the two cancelled withdrawals, and no other row.
  await expect(page.getByTestId("reason")).toHaveCount(1);
  await expect(page.getByTestId("reason")).toContainText("Cancelled 2 withdrawals in the last 14 days, on Fri 20 Nov and Thu 26 Nov.");
  const marked = page.locator('[data-testid="trace-row"]:not([data-marks=""])');
  await expect(marked).toHaveCount(2);
  for (const row of await marked.all()) {
    await expect(row).toHaveAttribute("data-kind", "wd_cancelled");
    await expect(row).toHaveAttribute("data-marks", "P4");
    await expect(row).toContainText("Withdrawal cancelled");
    await expect(row.getByTestId("trace-mark")).toHaveText("Withdrawal reversed");
    await expect(row).toContainText("+R 700.00");
  }
  await expect(page.getByTestId("trace").getByText("Est. balance", { exact: true }).first()).toBeVisible();

  // The reason opens to its rule, its version and the threshold it crossed.
  const rule = page.getByTestId("reason-rule");
  await expect(rule.getByText("Threshold")).toBeHidden();
  await rule.getByRole("button", { name: "Rule P4" }).click();
  await expect(rule).toContainText("P4 Withdrawal reversed, rule set version 1. Marked serious: one alone means Concern.");
  await expect(rule).toContainText("2 or more withdrawals cancelled by the player in 14 days.");
  await expect(rule).toContainText("Thu 26 Nov 2026");

  // The chart and its usual range.
  await expect(page.getByTestId("rhythm-chart")).toBeVisible();
  await expect(page.getByTestId("rhythm-usual")).toContainText("usual range");

  // Opening the page was audited, and the page says so.
  await expect(page.getByTestId("audit-foot")).toHaveText("Opening this page was written to the audit log: Lerato P, Thu 3 Dec 2026, 08:00.");
  expect(await audits("player.opened", code, "Lerato P")).toBe(1);
  await page.screenshot({ path: `${SHOTS}/2-player-page.png`, fullPage: true });

  // Record an action: an action from the fixed list and a note, both required.
  await expect(page.getByTestId("action-log")).toContainText("Nothing has been recorded about this player yet.");
  await page.getByTestId("record-action").click();
  const dialog = page.getByRole("dialog", { name: `Record action for ${code}` });
  await dialog.getByRole("button", { name: "Save the action" }).click();
  await expect(dialog.locator("p[role=alert]")).toHaveText("Choose what was done.");
  await dialog.getByTestId("action-select").click();
  await expect(page.getByRole("option")).toHaveText([
    "Checked in by phone", "Sent safer-gambling message", "Limit offered", "Limit set", "Break applied", "Referred to the helpline", "Reviewed, no action needed",
  ]);
  await page.getByRole("option", { name: "Checked in by phone" }).click();
  await dialog.getByRole("button", { name: "Save the action" }).click();
  await expect(dialog.locator("p[role=alert]")).toContainText("Write a note.");
  // A refused save keeps what was already chosen.
  await expect(dialog.getByTestId("action-select")).toContainText("Checked in by phone");
  await dialog.getByRole("textbox", { name: /Note/ }).fill("Called at 10:00. Said the cancellations were a mistake. Will call again on Friday.");
  await page.screenshot({ path: `${SHOTS}/3-record-action.png` });
  await dialog.getByRole("button", { name: "Save the action" }).click();
  await expect(dialog).toBeHidden();

  // The log has the entry at once: who, when, what, and the note.
  const entry = page.getByTestId("log-entry");
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText("Checked in by phone");
  await expect(entry).toContainText("Said the cancellations were a mistake.");
  await expect(entry).toContainText("Lerato P, Thu 3 Dec 2026, 08:00");
  expect(await audits("protect.action_recorded", code)).toBe(1);
  // Saving did not count as opening the page a second time.
  expect(await audits("player.opened", code, "Lerato P")).toBe(1);
  await page.screenshot({ path: `${SHOTS}/4-action-logged.png`, fullPage: true });

  // Back on the Desk, with no reload anywhere on the way, the row is in hand.
  await page.getByTestId("rail").getByRole("link", { name: "Desk", exact: true }).click();
  await expect(page.getByTestId("tray-protect").locator(`[data-code="${code}"]`).getByTestId("status")).toHaveText("In hand");
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);

  // And from the Desk itself: the row changes where it stands.
  const other = page.getByTestId("tray-protect").locator(`[data-code="${planted("protect_deposits_climbing")}"]`);
  await expect(other.getByTestId("status")).toHaveCount(0);
  await other.getByTestId("record-action").click();
  const second = page.getByRole("dialog");
  await second.getByTestId("action-select").click();
  await page.getByRole("option", { name: "Reviewed, no action needed" }).click();
  await second.getByRole("textbox", { name: /Note/ }).fill("Month-end bonus paid into the account. Deposits match it.");
  await second.getByRole("button", { name: "Save the action" }).click();
  await expect(second).toBeHidden();
  await expect(other.getByTestId("status")).toHaveText("Reviewed");
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);
  await page.screenshot({ path: `${SHOTS}/5-desk-after-actions.png`, fullPage: true });
});

test("the trace range moves between 30, 90 and 180 days, and a missed usual day is written into the trace", async ({ page }) => {
  const code = planted("keep_missed_usual");
  await page.goto(`/players/${code}`);
  const range = page.getByTestId("trace-range");
  await expect(range.getByRole("link", { name: "30 days" })).toHaveAttribute("aria-current", "true");
  // Missing the usual is about days nothing happened on. The trace writes them in, with the flag beside them.
  const missed = page.locator('[data-testid="trace-row"][data-kind="missed"]');
  await expect(missed).toHaveCount(2);
  await expect(missed.first()).toHaveAttribute("data-marks", "K6");
  await expect(missed.first()).toContainText("No bet");
  const short = await page.getByTestId("trace-row").count();

  await range.getByRole("link", { name: "90 days" }).click();
  await expect(page).toHaveURL(/range=90/);
  await expect(range.getByRole("link", { name: "90 days" })).toHaveAttribute("aria-current", "true");
  await expect.poll(() => page.getByTestId("trace-row").count()).toBeGreaterThan(short);
  await range.getByRole("link", { name: "180 days" }).click();
  await expect(page).toHaveURL(/range=180/);
  await page.screenshot({ path: `${SHOTS}/6-trace-missed-usual.png`, fullPage: true });

  // The balance column agrees with the model: the newest row's estimate is the player's latest.
  const [fact] = await sql`select balance_est_cents::int as cents from player_facts where player_code = ${code}`;
  const newest = await page.getByTestId("trace-row").first().innerText();
  const rands = (fact!.cents / 100).toFixed(2);
  expect(newest.replace(/[\s ]/g, "")).toContain(`R${rands}`);
});

test("a Keep player is marked contacted, and a player with no marketing consent cannot be", async ({ page }) => {
  const code = planted("keep_rhythm_break");
  await page.goto("/keep");
  const row = page.getByTestId("list-keep").locator(`[data-code="${code}"]`);
  await expect(row.getByTestId("reason-line")).toContainText("Has not bet for");
  await expect(row.getByTestId("level-word")).toHaveText("Likely");

  await row.getByTestId("mark-contacted").click();
  const dialog = page.getByRole("dialog", { name: `Mark ${code} contacted` });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.locator("p[role=alert]")).toHaveText("Choose how the player was contacted.");
  await dialog.getByTestId("channel-select").click();
  await page.getByRole("option", { name: "WhatsApp" }).click();
  await dialog.getByRole("textbox", { name: /Offer/ }).fill("R 20 free bet on the weekend round");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(row.getByTestId("contacted")).toHaveText("Contacted by WhatsApp");
  await expect(row.getByTestId("mark-contacted")).toHaveCount(0);
  expect(await audits("keep.contacted", code)).toBe(1);

  // No marketing opt-in: the player stays on the list, marked, with no contact action.
  const silent = page.getByTestId("list-keep").locator(`[data-code="${planted("keep_no_consent")}"]`);
  await expect(silent.getByTestId("no-consent")).toHaveText("No marketing consent");
  await expect(silent.getByTestId("mark-contacted")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/7-keep.png`, fullPage: true });

  // The filters: contacted, and by reason.
  await page.getByTestId("filter-contacted").click();
  await page.getByRole("option", { name: "Contacted", exact: true }).click();
  await expect(page).toHaveURL(/contacted=yes/);
  await expect(page.getByTestId("list-count")).toContainText("1 of");
  await expect(page.getByTestId("list-keep").getByTestId("player-row")).toHaveCount(1);

  // The Desk counts it, and the player page logs it with the offer.
  await page.goto("/desk");
  await expect(page.getByTestId("count-contacted")).toContainText(/^1 of \d+$/);
  await page.goto(`/players/${code}`);
  await expect(page.getByTestId("log-entry")).toContainText("Contacted by WhatsApp");
  await expect(page.getByTestId("log-entry")).toContainText("Offer: R 20 free bet on the weekend round");
  await expect(page.getByTestId("mark-contacted")).toHaveCount(0);
  await page.goto(`/players/${planted("keep_no_consent")}`);
  await expect(page.getByTestId("consent-state")).toHaveText("No marketing consent on record");
  await expect(page.getByTestId("mark-contacted")).toHaveCount(0);
});

test("a row is given an owner, by someone who works that list", async ({ page }) => {
  const code = planted("protect_night_play");
  await page.goto("/protect");
  const row = page.getByTestId("list-protect").locator(`[data-code="${code}"]`);
  await expect(row.getByTestId("level-word")).toHaveText("Watch");
  await expect(row.getByTestId("lock-tag")).toHaveCount(0);
  await row.getByTestId("owner").click();
  // Only people who work the Protect list can own a Protect row.
  await expect(page.getByRole("menuitemradio")).toHaveText(["Lerato P", "Pieter V", "Thandi M", "No owner"]);
  await page.getByRole("menuitemradio", { name: "Thandi M" }).click();
  await expect(row.getByTestId("owner")).toHaveText("TM");
  const [stored] = await sql`
    select m.display_name from assignments a join org_members m on m.id = a.owner_member_id
    where a.player_code = ${code} and a.list = 'protect' and a.week_id = '2026-W49'`;
  expect(stored!.display_name).toBe("Thandi M");
  expect(await audits("owner.assigned", code)).toBe(1);
  await page.screenshot({ path: `${SHOTS}/8-protect.png`, fullPage: true });

  // The owner filter finds the row, and the level filter narrows the list.
  await page.getByTestId("filter-owner").click();
  await page.getByRole("option", { name: "Thandi M" }).click();
  await expect(page.getByTestId("list-protect").getByTestId("player-row")).toHaveCount(1);
  await page.goto("/protect?level=concern");
  const levels = await page.getByTestId("list-protect").getByTestId("player-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-level")));
  expect(levels.length).toBeGreaterThan(0);
  expect(levels.every((l) => l === "concern")).toBe(true);
  // Protect has no offer field and no comparison group, anywhere on the screen.
  await expect(page.getByText(/offer|comparison/i)).toHaveCount(0);

  // Take the owner off again.
  await page.goto("/protect");
  await row.getByTestId("owner").click();
  await page.getByRole("menuitemradio", { name: "No owner" }).click();
  await expect(row.getByTestId("owner")).toHaveText("Assign");
});

test("locked players are not on the Keep list: they are on the Desk and on Players, with the lock tag", async ({ page }) => {
  const locked = (
    await sql`
      select rp.player_code as code from run_players rp join runs r on r.id = rp.run_id
      where r.week_id = '2026-W49' and rp.protect_level in ('concern', 'act_now')
      union
      select player_code from players where (self_excluded and (exclusion_ends_at is null or exclusion_ends_at > ${FIXED_NOW}::timestamptz)) or break_until > ${FIXED_NOW}::timestamptz`
  ).map((r) => r.code as string);
  expect(locked.length).toBeGreaterThan(3);

  await page.goto("/keep");
  const total = Number((await page.getByTestId("list-count").innerText()).match(/\d+/)![0]);
  expect(total).toBeLessThanOrEqual(50); // one page, so every row is on screen
  const onKeep = await page.getByTestId("list-keep").getByTestId("player-row").evaluateAll((rows) => rows.map((r) => r.getAttribute("data-code")));
  expect(onKeep.length).toBe(total);
  expect(onKeep.filter((code) => locked.includes(code!))).toEqual([]);
  await expect(page.getByTestId("list-keep").getByTestId("lock-tag")).toHaveCount(0);

  // The Desk shows who moved to locked this week, each with the tag and the kind of lock.
  await page.goto("/desk");
  const rows = page.getByTestId("tray-locked").getByTestId("locked-row");
  expect(await rows.count()).toBeGreaterThan(0);
  await expect(rows.first().getByTestId("lock-tag")).toBeVisible();

  // A self-excluded player: locked on Players and on their own page.
  const excluded = planted("locked_self_excluded");
  await page.goto(`/players?q=${excluded}`);
  await expect(page.locator(`tr[data-code="${excluded}"]`).getByTestId("lock-tag")).toBeVisible();
  await page.locator(`tr[data-code="${excluded}"]`).getByTestId("player-link").click();
  await expect(page.getByTestId("player-head").getByTestId("lock-tag")).toContainText("Self-excluded since");
  await expect(page.getByTestId("mark-contacted")).toHaveCount(0);
});

test("a retention lead sees no Protect reasons, and a locked player's page is the head and the kind of lock", async ({ page }) => {
  await signInAs(page, "Sipho D", "Retention lead");
  const reversed = planted("protect_withdrawal_reversed");

  // The Protect list: the code, the level and the lock tag. No reason, no action.
  await page.goto("/protect");
  const row = page.getByTestId("list-protect").locator(`[data-code="${reversed}"]`);
  await expect(row.getByTestId("level-word")).toHaveText("Concern");
  await expect(row.getByTestId("lock-tag")).toBeVisible();
  await expect(row.getByTestId("reason-line")).toHaveText("The reasons are for the protection officer.");
  await expect(page.getByTestId("record-action")).toHaveCount(0);
  await expect(page.getByTestId("filter-reason")).toHaveCount(0);
  expect(await page.content()).not.toContain("Cancelled 2 withdrawals");
  await page.screenshot({ path: `${SHOTS}/9-protect-retention-lead.png`, fullPage: true });

  // A locked player: the head and the lock category. The trace, the chart, the reasons and the log are not sent at all.
  await row.getByRole("link", { name: reversed }).click();
  await expect(page.getByTestId("player-code")).toHaveText(reversed);
  await expect(page.getByTestId("player-reduced")).toContainText("On Protect at Concern");
  await expect(page.getByTestId("player-reduced")).toContainText("The rest of this record is for the protection officer.");
  for (const id of ["trace", "trace-row", "reason", "rhythm-chart", "action-log", "record-action"]) await expect(page.getByTestId(id)).toHaveCount(0);
  const html = await page.content();
  expect(html).not.toContain("Withdrawal cancelled");
  expect(html).not.toContain("Said the cancellations were a mistake");
  // The reduced page is still an opened record: it is audited, and says so.
  await expect(page.getByTestId("audit-foot")).toContainText("Sipho D");
  const [row2] = await sql`select meta from audit_log where action = 'player.opened' and subject_id = ${reversed} and actor_label = 'Sipho D'`;
  expect(row2!.meta).toMatchObject({ reduced: true });
  await page.screenshot({ path: `${SHOTS}/10-locked-player-retention-lead.png`, fullPage: true });
  await page.goto(`/players/${planted("locked_self_excluded")}`);
  await expect(page.getByTestId("player-reduced")).toContainText("Self-excluded");

  // A player on both lists who is not locked: the trace shows, with the Keep flag and no Protect annotation.
  const both = planted("both_lists");
  await page.goto(`/players/${both}`);
  await expect(page.getByTestId("reason")).toHaveCount(1);
  await expect(page.getByTestId("reason")).toHaveAttribute("data-signal", "K1");
  await expect(page.getByTestId("player-reasons")).toContainText("Those reasons are for the protection officer.");
  expect(await page.getByTestId("trace-row").count()).toBeGreaterThan(3);
  await expect(page.locator('[data-testid="trace-row"][data-marks~="P8"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="trace-row"][data-marks~="K1"]')).toHaveCount(1);
  await expect(page.getByTestId("action-log")).toBeVisible();

  // The same page for the operator admin carries the Protect annotation.
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto(`/players/${both}`);
  await expect(page.getByTestId("reason")).toHaveCount(2);
  expect(await page.locator('[data-testid="trace-row"][data-marks~="P8"]').count()).toBeGreaterThan(0);
});

test("the server refuses work a role may not do, even from a page that still shows the button", async ({ page, context }) => {
  // A protection officer reads Keep and has no contact action.
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/keep");
  await expect(page.getByTestId("list-keep").getByTestId("player-row").first()).toBeVisible();
  await expect(page.getByTestId("mark-contacted")).toHaveCount(0);

  // She opens the dialog on Protect. Then, in another tab, the signed-in person becomes a retention lead.
  const code = planted("protect_night_play");
  await page.goto("/protect");
  await page.getByTestId("list-protect").locator(`[data-code="${code}"]`).getByTestId("record-action").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByTestId("action-select").click();
  await page.getByRole("option", { name: "Limit offered" }).click();
  await dialog.getByRole("textbox", { name: /Note/ }).fill("Should never be saved.");
  const other = await context.newPage();
  await signInAs(other, "Sipho D", "Retention lead");
  await other.close();

  // The old page still has its button. The server decides.
  await dialog.getByRole("button", { name: "Save the action" }).click();
  await expect(dialog.locator("p[role=alert]")).toHaveText("Your role does not record actions on the Protect list.");
  const [none] = await sql`select count(*)::int as n from actions where note = 'Should never be saved.'`;
  expect(none!.n).toBe(0);
  expect(await audits("protect.action_recorded", code)).toBe(0);
});

test("a viewer sees the Desk with codes and reasons, but no row opens and the player page is refused", async ({ page }) => {
  await signInAs(page, "Nomsa K", "Viewer");
  const code = planted("protect_withdrawal_reversed");
  await page.goto("/desk");
  const row = page.getByTestId("tray-protect").locator(`[data-code="${code}"]`);
  await expect(row.getByTestId("reason-line")).toContainText("Cancelled 2 withdrawals");
  await expect(page.locator('main a[href^="/players/"]')).toHaveCount(0);
  await expect(page.locator('main a[href^="/keep"], main a[href^="/protect"]')).toHaveCount(0);
  for (const id of ["record-action", "mark-contacted", "owner"]) await expect(page.getByTestId(id)).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/11-desk-viewer.png`, fullPage: true });

  await page.goto(`/players/${code}`);
  await expect(page.getByRole("heading", { name: "Player records are not part of your role" })).toBeVisible();
  await expect(page.getByTestId("player-head")).toHaveCount(0);
  expect(await audits("player.opened", code, "Nomsa K")).toBe(0);
  await page.goto("/protect");
  await expect(page.getByRole("heading", { name: "Protect is not part of your role" })).toBeVisible();
  await page.goto("/keep");
  await expect(page.getByRole("heading", { name: "Keep is not part of your role" })).toBeVisible();
});

test("the week picker moves the Desk, the lists and the player page to an earlier run", async ({ page }) => {
  const harmed = planted("quiet_after_harm");
  await page.goto("/desk");
  await page.getByRole("link", { name: "Previous week" }).click();
  await expect(page).toHaveURL(/week=2026-W48/);
  // While the page changes, the old Desk and the new one are briefly both in the document.
  const line = page.getByTestId("run-line").filter({ hasText: "Week 48" });
  await expect(line).toContainText("Lists for Week 48, built from the data up to Sun 22 Nov 2026");
  await expect(line).toContainText("This is an earlier week");
  await expect(page.getByTestId("run-line")).toHaveCount(1);
  // An earlier week can be read. Work is recorded on the newest week only.
  for (const id of ["record-action", "mark-contacted"]) await expect(page.getByTestId(id)).toHaveCount(0);
  // The week stays in the address as the user moves on.
  await page.getByTestId("tray-protect").getByRole("link", { name: /See all/ }).click();
  await expect(page).toHaveURL(/\/protect\?week=2026-W48/);
  await expect(page.getByTestId("week-label")).toContainText("Week 48");

  // The planted player was at Concern in Week 45 and is quiet on Keep ever since.
  await page.goto("/protect?week=2026-W45");
  const row = page.getByTestId("list-protect").locator(`[data-code="${harmed}"]`);
  await expect(row.getByTestId("level-word")).toHaveText("Concern");
  await row.getByRole("link", { name: harmed }).click();
  await expect(page).toHaveURL(new RegExp(`/players/${harmed}\\?week=2026-W45`));
  await expect(page.getByTestId("player-levels")).toHaveText("Protect: Concern");
  expect(await page.locator('[data-testid="trace-row"]:not([data-marks=""])').count()).toBeGreaterThan(0);
  await expect(page.getByTestId("record-action")).toHaveCount(0);

  // This week the same player is on neither list, and the page says a Keep rule was held back.
  await page.goto(`/players/${harmed}`);
  await expect(page.getByTestId("player-levels")).toHaveText("On neither list");
  await expect(page.getByTestId("silenced-note")).toContainText("held back");

  // A week with no run says so.
  await page.goto("/keep?week=2026-W20");
  await expect(page.getByTestId("list-no-run")).toContainText("There is no Keep list for Week 20");
});

test("a code nobody has is answered plainly, and is not audited", async ({ page }) => {
  await page.goto("/players/P-00000");
  await expect(page.getByRole("heading", { name: "No player has this code" })).toBeVisible();
  expect(await audits("player.opened", "P-00000")).toBe(0);
});

test("nothing scrolls sideways at 1280px, 820px and 360px, and on a phone Protect comes first", async ({ page }) => {
  const code = planted("protect_withdrawal_reversed");
  const routes = ["/desk", "/keep", "/protect", `/players/${code}`, `/players/${planted("keep_missed_usual")}?range=180`];
  for (const width of [1280, 820, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of routes) {
      await page.goto(route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `sideways scroll on ${route} at ${width}px`).toBe(0);
    }
  }
  // 360px: the Desk stacks with Protect above Keep, and the trace keeps its margin.
  await page.goto("/desk");
  await expect(page.getByTestId("tray-keep")).toBeVisible();
  const protect = await page.getByTestId("tray-protect").boundingBox();
  const keep = await page.getByTestId("tray-keep").boundingBox();
  expect(protect!.y).toBeLessThan(keep!.y);
  await page.screenshot({ path: `${SHOTS}/12-desk-phone.png`, fullPage: true });
  await page.goto("/protect");
  await page.screenshot({ path: `${SHOTS}/13-protect-phone.png`, fullPage: true });
  await page.goto(`/players/${code}`);
  await expect(page.locator('[data-testid="trace-row"][data-marks="P4"]').first()).toContainText("Flag: Withdrawal reversed");
  await page.screenshot({ path: `${SHOTS}/14-player-page-phone.png`, fullPage: true });
});

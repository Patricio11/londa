// Every action is recorded: who did what, including what the rules did on their own and what
// the server refused. On the 300 player set imported through the real pipeline.

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";
import { SAMPLE_FILES } from "@/lib/sample/csv";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/audit";
const sql = postgres(DB, { max: 1 });
let sample: Awaited<ReturnType<typeof importSmallSample>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  sample = await importSmallSample("test-results/audit-sample");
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

const count = async (action: string) => (await sql`select count(*)::int as n from audit_log where action = ${action}`)[0]!.n as number;

test("an import records the upload, the commit, the scoring, and every lock the rules placed", async ({ page }) => {
  expect(await count("import.uploaded")).toBe(SAMPLE_FILES.length);
  expect(await count("import.committed")).toBe(SAMPLE_FILES.length);
  const scored = await sql`select actor_label, subject_id, reason, meta from audit_log where action = 'weeks.scored'`;
  expect(scored.length).toBe(1);
  expect(scored[0]!.actor_label).toBe("Lerato P");
  expect(scored[0]!.subject_id).toMatch(/^2026-W\d\d to 2026-W49$/);
  const meta = scored[0]!.meta as { weeks: number; ruleSetVersion: number; newLocks: number };
  expect(meta.ruleSetVersion).toBe(1);

  // One entry for each Protect lock, by name, with the week and the level that caused it.
  const locks = await sql`select player_code from locks where kind = 'protect' order by player_code`;
  const placed = await sql`select actor_label, actor_member_id, subject_id, reason from audit_log where action = 'lock.placed' order by subject_id`;
  expect(locks.length).toBeGreaterThan(0);
  expect(placed.map((p) => p.subject_id)).toEqual(locks.map((l) => l.player_code));
  expect(meta.newLocks).toBe(locks.length);
  for (const p of placed) {
    expect(p.actor_label).toBe("Londa");
    expect(p.actor_member_id).toBeNull();
    expect(p.reason).toMatch(/^Locked by the rules: at (Concern|Act now) in the lists for Week \d+, rule set version 1\.$/);
  }

  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/audit?action=lock.placed");
  const rows = page.getByTestId("audit-table").locator("tbody tr");
  await expect(rows).toHaveCount(locks.length);
  await expect(rows.first()).toContainText("Londa");
  await expect(rows.first()).toContainText("Locked a player");
  await expect(rows.first()).toContainText("Locked by the rules");
  await page.screenshot({ path: `${SHOTS}/01-locks-by-the-rules.png`, fullPage: true });
  await page.goto("/audit?action=weeks.scored");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("Scored the weekly lists");
  await expect(rows).toContainText("Lerato P");
});

test("opening a player page is written once, and a page loaded ahead of a click is not written at all", async ({ page }) => {
  await signInAs(page, "Thandi M", "Protection officer");
  const before = await count("player.opened");
  // The lists hold links to many players, and the player page holds links to itself in other weeks.
  await page.goto("/protect", { waitUntil: "networkidle" });
  await page.locator("a[href^='/players/']").first().hover();
  await page.waitForTimeout(800);
  expect(await count("player.opened")).toBe(before);
  const code = sample.manifest.planted.find((p) => p.pattern === "protect_withdrawal_reversed")!.code;
  await page.goto(`/players/${code}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Previous week" })).toBeVisible();
  await page.getByRole("link", { name: "Previous week" }).hover();
  await page.waitForTimeout(1500);
  const opened = await sql`select subject_id, actor_label from audit_log where action = 'player.opened' and id > (select coalesce(max(id), 0) from audit_log where action = 'demo.member_switched')`;
  expect(opened.map((o) => [o.subject_id, o.actor_label])).toEqual([[code, "Thandi M"]]);
});

test("a refusal is a record too: the role, the lock, and the file routes", async ({ page, context }) => {
  // A file route asked for by a role that may not have it.
  await signInAs(page, "Sipho D", "Retention lead");
  expect((await page.request.get("/audit/export")).status()).toBe(403);
  expect((await page.request.get("/evidence/2026-11/document")).status()).toBe(403);
  let refused = await sql`select actor_label, reason from audit_log where action = 'access.refused' order by id`;
  expect(refused.map((r) => [r.actor_label, r.reason])).toEqual([
    ["Sipho D", "Your role does not read the audit log."],
    ["Sipho D", "Your role does not read evidence packs."],
  ]);

  // The lock: a contact dialog is opened for a player, the player is then placed under review
  // in another tab, and the contact is refused by the server and written down with the player's code.
  const open = await sql`
    select rp.player_code from run_players rp join runs r on r.id = rp.run_id join players p on p.player_code = rp.player_code
    where r.week_id = '2026-W49' and rp.keep_level <> 'none' and rp.protect_level in ('none', 'watch')
      and p.marketing_opt_in and not p.self_excluded and p.break_until is null
      and not exists (select 1 from locks l where l.player_code = rp.player_code and l.ended_at is null)
      and (('x' || substr(md5(rp.player_code || ':2026-W49'), 1, 8))::bit(32)::bigint % 100) >= 10
    order by rp.player_code limit 1`;
  const code = open[0]!.player_code as string;
  await page.goto(`/players/${code}`);
  await page.getByTestId("mark-contacted").click();
  const dialog = page.getByRole("dialog", { name: `Mark ${code} contacted` });
  await expect(dialog).toBeVisible();

  const other = await context.newPage();
  await signInAs(other, "Thandi M", "Protection officer");
  await other.goto(`/players/${code}`);
  await other.getByTestId("place-review").click();
  const review = other.getByRole("dialog", { name: `Place ${code} under review` });
  await review.getByRole("textbox", { name: /Note/ }).fill("Asked to be left alone on a call today.");
  await review.getByRole("button", { name: "Place under review" }).click();
  await expect(review).toBeHidden();
  await signInAs(other, "Sipho D", "Retention lead");
  await other.close();

  await dialog.getByTestId("channel-select").click();
  await page.getByRole("option").first().click();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("This player is locked, so a contact cannot be recorded.");
  expect((await sql`select count(*)::int as n from contacts where player_code = ${code}`)[0]!.n).toBe(0);
  refused = await sql`select actor_label, subject_id, reason from audit_log where action = 'access.refused' and subject_id = ${code}`;
  expect(refused.map((r) => [r.actor_label, r.subject_id, r.reason])).toEqual([["Sipho D", code, "This player is locked, so a contact cannot be recorded."]]);
  // And the review itself names who placed it.
  const placed = await sql`select actor_label, reason from audit_log where action = 'review.placed' and subject_id = ${code}`;
  expect(placed.map((r) => [r.actor_label, r.reason])).toEqual([["Thandi M", "Asked to be left alone on a call today."]]);

  // The Audit screen reads it back in words.
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/audit?action=access.refused");
  const rows = page.getByTestId("audit-table").locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("Was refused");
  await expect(rows.first()).toContainText(code);
  await expect(rows.first()).toContainText("This player is locked");
  await page.screenshot({ path: `${SHOTS}/02-refusals.png`, fullPage: true });
});

test("opening a pack to print and discarding an upload are both written down", async ({ page }) => {
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/evidence/2026-11");
  await page.getByTestId("generate-pack").click();
  await expect(page.getByTestId("pack-document")).toBeVisible();
  expect((await page.request.get("/evidence/2026-11/document?print=1")).status()).toBe(200);
  const opened = await sql`select actor_label, subject_id, reason from audit_log where action = 'pack.opened'`;
  expect(opened.map((r) => [r.actor_label, r.subject_id, r.reason])).toEqual([["Thandi M", "2026-11", "Draft"]]);

  // An upload that is walked away from, through the same code the screen calls.
  const { createReadStream } = await import("node:fs");
  const { Readable } = await import("node:stream");
  const { listMembers } = await import("@/db/queries/orgs");
  const flow = await import("@/lib/import/flow");
  const who = { orgId: sample.orgId, member: (await listMembers(sample.orgId)).find((m) => m.displayName === "Lerato P")! };
  const stream = Readable.toWeb(createReadStream(sample.limits.path)) as Parameters<typeof flow.receiveUpload>[3];
  const id = await flow.receiveUpload(who, "limits.csv", "limits", stream);
  await flow.abandonImport(who, id);
  expect(await count("import.uploaded")).toBe(SAMPLE_FILES.length + 1);
  const discarded = await sql`select actor_label, subject_id from audit_log where action = 'import.discarded'`;
  expect(discarded.map((r) => [r.actor_label, r.subject_id])).toEqual([["Lerato P", id]]);

  // Nothing in the log has a raw code where words should be.
  await page.goto("/audit");
  await expect(page.getByTestId("audit-table")).toBeVisible();
  // No raw action name reaches the screen: every one has words.
  await expect(page.getByTestId("audit-table")).not.toContainText(/(imports?|lock|pack|access|weeks|player|rules|settings|assistant|demo|lists?|keep|protect|consent|audit|evidence|review).[a-z_]+/);
  await page.screenshot({ path: `${SHOTS}/03-audit.png`, fullPage: true });
});

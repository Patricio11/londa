// Phase 13: the pilot's tools. An operator's admin says where its files come from and confirms
// they hold no personal contact detail. Its protection work is judged flag by flag: right, noise
// or not sure. The platform owner records the agreement and what "kept" means, reads the counts
// without reading a player, keeps a mapping as a template for the next operator, brings a
// language into use once it is reviewed, and takes the report. All with no change to the code.

import { execSync } from "node:child_process";
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { join, type Person, railLabels } from "./accounts";
import { DB, resetDb, writeSmallSample } from "./helpers";
import { SAMPLE_FILES } from "@/lib/sample/csv";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;
process.env.LONDA_SECRETS_KEY ??= "dGVzdHMtb25seS1rZXktMzItYnl0ZXMtbG9uZy0wMDE=";

const SHOTS = "screenshots/phase-13";
const BASE = "http://localhost:3210";
process.env.BETTER_AUTH_URL ??= BASE;
const OP = "Pilot Bookmaker";
const PLATFORM = "BetTech One";
const HELPLINE = "0800 006 008";
const sql = postgres(DB, { max: 1 });
const app = postgres(DB.replace("//londa:londa@", "//londa_app:londa_app@"), { max: 1 });
let owner: Person;
let admin: Person;
let lead: Person;
let opId: string;
let ownerMember = "";
let platformOrg = "";
let files: ReturnType<typeof writeSmallSample>;
let flags = 0;
let judgedCode = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(300_000);
  resetDb();
  execSync("npm run platform:owner", { stdio: "ignore" });
});

test.afterAll(async () => {
  for (const p of [owner, admin, lead]) await p?.context.close();
  await sql.end();
  await app.end();
});

const audits = (action: string, org = OP) =>
  sql<Array<{ actor: string; reason: string | null; subject: string | null }>>`
    select a.actor_label as actor, a.reason, a.subject_id as subject from audit_log a join orgs o on o.id = a.org_id where a.action = ${action} and o.name = ${org} order by a.id`;

async function dialog(page: Page, button: string, within?: Locator) {
  await (within ?? page).getByTestId(button).first().click();
  return page.getByRole("dialog");
}

/** One statement as the product's own database role, in the operator's scope or the platform owner's. Rolled back. */
async function asRole(scope: { org?: string; platform?: string }, statement: string): Promise<string> {
  let said = "";
  await app
    .begin(async (tx) => {
      await tx`select set_config('app.org_id', ${scope.org ?? ""}, true), set_config('app.platform', ${scope.platform ?? ""}, true), set_config('app.gate', '', true)`;
      try {
        said = `ok ${(await tx.unsafe(statement)).count}`;
      } catch (e) {
        said = (e as Error).message;
      }
      throw new Error("rollback");
    })
    .catch(() => {});
  return said;
}

async function shots(page: Page, name: string) {
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/${name}-dark.png`, fullPage: true });
  await page.evaluate(() => (document.documentElement.dataset.theme = "light"));
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} scrolls sideways at 360px`).toBe(true);
  await page.screenshot({ path: `${SHOTS}/${name}-360.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
}

const pilotPage = () => `/platform/operators/${opId}/pilot`;
const stepState = (page: Page, id: string) => page.locator(`[data-testid=pilot-steps] [data-step="${id}"]`);

test("an operator with its admin, a retention lead and its data", async ({ browser }) => {
  test.setTimeout(420_000);
  owner = await join(browser, sql, "info@londaza.com", "Pat Owner", { twoFactor: true });
  const page = owner.page;
  await page.goto("/platform/operators");
  const add = await dialog(page, "add-operator");
  await add.getByLabel("Name, as on the licence").fill(OP);
  await add.getByTestId("province-select").click();
  await page.getByRole("option", { name: "Gauteng" }).click();
  await add.getByLabel("Licensing board").fill("Gauteng Gambling Board");
  await add.getByLabel("Licence number").fill("SAMPLE-0000");
  await add.getByLabel("First operator admin · email").fill("admin@pilot.test");
  await add.getByRole("button", { name: "Add the operator" }).click();
  await expect(page.getByTestId("operator-name")).toHaveText(OP);
  opId = page.url().split("/").pop()!;
  admin = await join(browser, sql, "admin@pilot.test", "Thabo L", { twoFactor: true });

  const { inOrg } = await import("@/db/context");
  const { invite } = await import("@/lib/auth/invitations");
  const { listMembers } = await import("@/db/queries/orgs");
  const thabo = (await inOrg(opId, () => listMembers(opId))).find((m) => m.roles.includes("operator_admin"))!;
  const sent = await inOrg(opId, () => invite({ orgId: opId, email: "lead@pilot.test", roles: ["retention_lead"], by: { id: thabo.id, displayName: thabo.displayName, orgId: opId }, origin: BASE }));
  expect(sent.ok).toBe(true);
  lead = await join(browser, sql, "lead@pilot.test", "Lerato M", { twoFactor: false });

  const [me] = await sql<Array<{ id: string; org: string }>>`select m.id, m.org_id as org from org_members m join orgs o on o.id = m.org_id where o.kind = 'platform' and m.display_name = 'Pat Owner'`;
  ownerMember = me!.id;
  platformOrg = me!.org;

  // Before anything is on record: the console lists the pilot with no step done, and says what is next.
  expect(await railLabels(page)).toContain("Pilots");
  await page.goto("/platform/pilots");
  const row = page.locator(`[data-testid=pilots] tr[data-operator="${OP}"]`);
  await expect(row).toHaveAttribute("data-done", "0");
  await expect(row).toContainText("Onboard the operator: licence, agreement, pilot");
  await row.getByRole("link", { name: OP }).click();
  await expect(page.getByTestId("pilot-operator")).toHaveText(`The pilot at ${OP}`);
  for (const id of ["onboard", "mapping", "no_contact", "verdicts", "tuned", "kept", "packs", "languages", "report"]) await expect(stepState(page, id)).toHaveAttribute("data-state", "waiting");
  await expect(page.getByTestId("agreement")).toContainText("Not recorded as signed. No real file should come in before it is.");
  await expect(page.getByTestId("counted-at")).toHaveText("Not taken yet.");

  // The licence is checked, and its files arrive.
  await page.goto(`/platform/operators/${opId}`);
  const check = await dialog(page, "record-licence-check");
  await check.getByLabel(/How it was checked/).fill("A throwaway operator made by the tests. There is no licence to check.");
  await check.getByRole("button", { name: "Record it" }).click();
  await expect(page.getByTestId("operator-status")).toHaveText("Active");
  await page.getByTestId("open-pilot").click();
  await expect(stepState(page, "onboard")).toHaveAttribute("data-state", "under_way");

  files = writeSmallSample("test-results/pilot", 300);
  const flow = await import("@/lib/import/flow");
  const { getImport } = await import("@/db/queries/imports");
  const { isFileKind } = await import("@/lib/import/kinds");
  await inOrg(opId, async () => {
    const who = { orgId: opId, member: thabo };
    for (const kind of SAMPLE_FILES) {
      const stream = Readable.toWeb(createReadStream(files[kind].path)) as Parameters<typeof flow.receiveUpload>[3];
      const id = await flow.receiveUpload(who, `${kind}.csv`, kind, stream);
      const record = await getImport(opId, id);
      if (record?.status === "uploaded" && isFileKind(record.kind) && record.mapping) await flow.runCheck(who, id, record.kind, record.mapping);
      await flow.runCommit(who, id, { rebuild: kind === "limits" });
    }
  });
  const [n] = await sql<Array<{ n: number }>>`
    select count(*)::int as n from flags f join runs r on r.id = f.run_id where f.org_id = ${opId} and f.list = 'protect' and not f.silenced and r.week_id = (select max(week_id) from runs where org_id = ${opId})`;
  flags = n!.n;
  expect(flags, "the sample puts players on Protect").toBeGreaterThan(5);
});

test("the operator's admin says where its files come from and confirms they hold no personal contact detail", async () => {
  const page = admin.page;
  await page.goto("/imports");
  const panel = page.getByTestId("file-statements");
  await expect(panel.getByTestId("source-platform")).toContainText("Not named yet.");
  await expect(panel.getByTestId("no-contact")).toContainText("Not confirmed yet.");
  // The columns of its own files are there to look at: what is read, by the file's own names.
  await expect(panel.locator('[data-testid=file-columns] li[data-kind="bets"]')).toContainText("bet_id");
  await expect(panel.locator('[data-testid=file-columns] li[data-kind="players"]')).toContainText("player_code");

  const name = await dialog(page, "name-source");
  await name.getByLabel("Platform").fill("B");
  await name.getByRole("button", { name: "Save" }).click();
  await expect(name.getByRole("alert")).toHaveText("Write the name of the platform, as its maker calls it.");
  await name.getByLabel("Platform").fill(PLATFORM);
  await name.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByTestId("source-platform")).toContainText(`${PLATFORM}Named by Thabo L`);

  const confirm = await dialog(page, "confirm-no-contact");
  await confirm.getByLabel("Which files you looked at").fill("The nine exports of 30 November, the first 200 rows of each.");
  await confirm.getByRole("button", { name: "Confirm" }).click();
  await expect(confirm.getByRole("alert")).toHaveText("Tick the box to confirm it.");
  await confirm.getByLabel(/I have looked at a sample of our files/).check();
  await confirm.getByRole("button", { name: "Confirm" }).click();
  await expect(panel.getByTestId("no-contact")).toContainText("Confirmed by Thabo L");
  await expect(panel.getByTestId("no-contact")).toContainText("The nine exports of 30 November, the first 200 rows of each.");
  await shots(page, "01-about-your-files");

  expect((await audits("import.source_named")).map((a) => `${a.actor}: ${a.reason}`)).toEqual([`Thabo L: The files are exported from ${PLATFORM}.`]);
  const [said] = await audits("import.no_contact_confirmed");
  expect(said).toMatchObject({ actor: "Thabo L" });
  expect(said!.reason).toContain("hold no name, phone number, email address, street address or ID number");

  // The database holds the line: an operator says these two things about itself and nothing else, and cannot take a confirmation back.
  expect(await asRole({ org: opId }, `update orgs set source_platform = 'Other' where id = '${opId}'`)).toBe("ok 1");
  expect(await asRole({ org: opId }, `update orgs set kept_days = 30 where id = '${opId}'`)).toContain("Only the platform owner changes an operator's registration.");
  expect(await asRole({ org: opId }, `update orgs set licence_number = 'X' where id = '${opId}'`)).toContain("Only the platform owner changes an operator's registration.");
  expect(await asRole({ org: opId }, `update orgs set no_contact_confirmed_at = null where id = '${opId}'`)).toContain("A confirmation is not removed.");
  expect(await asRole({ platform: ownerMember, org: platformOrg }, `update orgs set kept_days = 61 where id = '${opId}'`)).toContain("orgs_kept_days_range");

  // A retention lead does not import, so says neither thing.
  await lead.page.goto("/imports");
  await expect(lead.page.getByText("Imports is not part of your role")).toBeVisible();
});

test("every flag on Protect is judged: right, noise or not sure, each on the record", async () => {
  const page = admin.page;
  await page.goto("/protect");
  await page.getByTestId("list-tabs").getByRole("link", { name: "Judge the flags" }).click();
  const tally = page.getByTestId("judge-tally");
  await expect(tally).toHaveAttribute("data-flags", String(flags));
  await expect(tally).toHaveAttribute("data-judged", "0");
  await expect(tally).toContainText(`0 of ${flags} flags judged. 0 right, 0 noise, 0 not sure.`);

  const first = page.getByTestId("judge-player").first();
  judgedCode = (await first.getAttribute("data-code"))!;
  const flag = first.getByTestId("judge-flag").first();
  const signal = (await flag.getAttribute("data-signal"))!;
  // One press saves it, and the button shows as pressed.
  await flag.getByTestId("verdict-right").click();
  await expect(flag.getByTestId("verdict")).toHaveAttribute("data-verdict", "right");
  await expect(flag.getByTestId("verdict-right")).toHaveAttribute("aria-pressed", "true");
  await expect(flag.getByTestId("verdict-held")).toContainText("Right, Thabo L");
  await expect(tally).toContainText(`1 of ${flags} flags judged. 1 right, 0 noise, 0 not sure.`);

  // A changed mind, with the reason: a new entry. The first stays on the record.
  await flag.getByTestId("verdict-note").click();
  const box = page.getByRole("dialog");
  await box.getByTestId("note-verdict-noise").click();
  await box.getByLabel(/Note/).fill("Paid weekly now, so the deposits moved to Fridays. Nothing is wrong.");
  await box.getByRole("button", { name: "Save the verdict" }).click();
  await expect(flag.getByTestId("verdict")).toHaveAttribute("data-verdict", "noise");
  await expect(flag.getByTestId("verdict-held")).toContainText("Paid weekly now, so the deposits moved to Fridays. Nothing is wrong.");
  await expect(tally).toContainText(`1 of ${flags} flags judged. 0 right, 1 noise, 0 not sure.`);
  const kept = await sql<Array<{ verdict: string; note: string | null; by_label: string }>>`select verdict, note, by_label from verdicts where org_id = ${opId} order by id`;
  expect(kept.map((v) => v.verdict)).toEqual(["right", "noise"]);
  expect(kept[1]).toMatchObject({ by_label: "Thabo L", note: "Paid weekly now, so the deposits moved to Fridays. Nothing is wrong." });

  // Two more players, so each kind of verdict is there.
  const second = page.getByTestId("judge-player").nth(1).getByTestId("judge-flag").first();
  await second.getByTestId("verdict-right").click();
  await expect(second.getByTestId("verdict")).toHaveAttribute("data-verdict", "right");
  const third = page.getByTestId("judge-player").nth(2).getByTestId("judge-flag").first();
  await third.getByTestId("verdict-unsure").click();
  await expect(third.getByTestId("verdict")).toHaveAttribute("data-verdict", "unsure");
  await expect(tally).toContainText(`3 of ${flags} flags judged. 1 right, 1 noise, 1 not sure.`);
  await shots(page, "02-judge-the-flags");

  // Still to judge leaves out a player whose every flag is judged.
  const before = await page.getByTestId("judge-filter").getByRole("link", { name: /Every player/ }).textContent();
  await page.getByTestId("judge-filter").getByRole("link", { name: /Still to judge/ }).click();
  await expect(page).toHaveURL(/only=open/);
  expect(before).toMatch(/Every player \(\d+\)/);

  // Every verdict is in the audit log, with who gave it. Nothing about the player changed.
  const log = await audits("flag.judged");
  expect(log).toHaveLength(4);
  expect(log[1]).toMatchObject({ actor: "Thabo L", subject: judgedCode });
  expect(log[1]!.reason).toContain("noise. Paid weekly now");
  expect((await sql`select 1 from actions where org_id = ${opId}`).length, "a verdict is not an action on the player").toBe(0);

  // Rules shows how each signal was judged.
  await page.goto("/rules?tab=judged");
  await expect(page.getByTestId("judged-total")).toHaveAttribute("data-judged", "3");
  const line = page.locator(`[data-testid=judged-signals] tr[data-signal="${signal}"]`);
  await expect(line.getByTestId("judged-noise")).not.toHaveText("0");
  await expect(line.getByTestId("judged-share")).toHaveText("too few to say");
  await shots(page, "03-how-the-flags-were-judged");

  // A retention lead reads no Protect reason, so has no such view, by the tab or by its address.
  await lead.page.goto("/protect");
  await expect(lead.page.getByTestId("list-tabs").getByRole("link", { name: "Judge the flags" })).toHaveCount(0);
  await lead.page.goto("/protect?tab=judge");
  await expect(lead.page.getByTestId("judge-tally")).toHaveCount(0);
  await expect(lead.page.getByTestId("verdict")).toHaveCount(0);

  // The database: a verdict is one of three, the operator's alone, and Londa's side reads none of them.
  const row = `'${opId}', '2026-W49', '${judgedCode}', '${signal}'`;
  const [member] = await sql<Array<{ id: string }>>`select id from org_members where org_id = ${opId} and display_name = 'Thabo L'`;
  expect(await asRole({ org: opId }, `insert into verdicts (org_id, week_id, player_code, signal_id, verdict, rule_set_version, by_member_id, by_label, at) values (${row}, 'maybe', 1, '${member!.id}', 'T', now())`)).toContain("verdicts_known");
  expect(await asRole({ org: opId }, "select 1 from verdicts")).toBe("ok 4");
  expect(await asRole({ platform: ownerMember, org: platformOrg }, "select 1 from verdicts")).toBe("ok 0");
  expect(await asRole({}, "select 1 from verdicts")).toBe("ok 0");
});

test("the platform owner records the agreement and what kept means, and reads counts, never a player", async () => {
  const page = owner.page;
  // The pilot is started from the operator's own page (Phase 15). Here it is put on record directly.
  await sql`insert into billing (org_id, stage, pilot_started_at, pilot_ends_at, changed_at, changed_by_label)
    values (${opId}, 'pilot', '2026-12-01T00:00:00+02:00', '2027-01-30T00:00:00+02:00', now(), 'Pat Owner')`;
  await page.goto(pilotPage());

  const agree = await dialog(page, "record-agreement");
  await agree.getByLabel("Signed on").fill("2026-12-25");
  await agree.getByLabel(`Signed for ${OP} by`).fill("T Mokoena, director");
  await agree.getByLabel("Signed for Londa by").fill("Pat Owner");
  await agree.getByLabel("Where the signed copy is kept").fill("Contracts folder, Pilot Bookmaker, DPA signed.pdf");
  await agree.getByRole("button", { name: "Record it" }).click();
  // A day in the future is stopped by the field itself, and the server refuses it too (the action checks the day again).
  expect(await agree.getByLabel("Signed on").evaluate((el) => (el as HTMLInputElement).validity.rangeOverflow)).toBe(true);
  await expect(agree).toBeVisible();
  await agree.getByLabel("Signed on").fill("2026-12-01");
  await agree.getByRole("button", { name: "Record it" }).click();
  await expect(page.getByTestId("agreement")).toContainText(`Signed on 2026-12-01, by T Mokoena, director for ${OP} and Pat Owner for Londa.`);
  await expect(stepState(page, "onboard")).toHaveAttribute("data-state", "done");
  await expect(stepState(page, "no_contact")).toHaveAttribute("data-state", "done");
  await expect(page.getByTestId("pilot-source")).toContainText(`${PLATFORM}, named by Thabo L.`);
  await expect(page.getByTestId("pilot-no-contact")).toContainText("Confirmed by Thabo L");

  // The counts: taken in the operator's own scope, and kept as numbers.
  await page.getByTestId("count-pilot").click();
  await expect(page.getByTestId("counted-at")).toContainText("Taken ");
  await expect(page.getByTestId("pilot-judged")).toHaveAttribute("data-judged", "3");
  await expect(page.getByTestId("pilot-judged")).toContainText("1 right, 1 noise, 1 not sure");
  await expect(page.getByTestId("pilot-figures")).toContainText("9 files imported");
  await expect(page.getByTestId("pilot-kept")).toContainText("Over ");
  await expect(stepState(page, "verdicts")).toHaveAttribute("data-state", "under_way");
  await expect(stepState(page, "verdicts")).toContainText("in 1 week of the 3 wanted");
  // Nothing on the page names a player.
  expect(await page.locator("main").innerText()).not.toContain(judgedCode);
  const [held] = await sql<Array<{ figures: string }>>`select figures::text as figures from pilot_figures where org_id = ${opId}`;
  expect(held!.figures).not.toContain(judgedCode);
  expect(held!.figures).not.toMatch(/"player_code"\s*:\s*"[A-Z]+-\d+"/);

  // What "kept" means: agreed, with who agreed it, and the operator's own results follow.
  await expect(page.getByTestId("kept-days")).toContainText("A bet within 14 days");
  await expect(page.getByTestId("kept-days")).toContainText("Londa's starting value: not agreed with them yet.");
  const before = await sql<Array<{ figures: { keep: { open: { betAgain: number } } } }>>`select figures from pilot_figures where org_id = ${opId}`;
  const kept = await dialog(page, "agree-kept");
  await kept.getByTestId("kept-days-choice").click();
  await page.getByRole("option", { name: "30 days" }).click();
  await kept.getByLabel("Who agreed it, and when").fill("Agreed.");
  await kept.getByRole("button", { name: "Record it" }).click();
  await expect(kept.getByRole("alert")).toContainText("Say who at Pilot Bookmaker agreed it, and when.");
  await kept.getByLabel("Who agreed it, and when").fill("Agreed with their retention lead on a call, 2 December.");
  await kept.getByRole("button", { name: "Record it" }).click();
  await expect(page.getByTestId("kept-days")).toContainText("A bet within 30 days");
  await expect(page.getByTestId("kept-days")).toContainText("by Pat Owner");
  await page.getByTestId("count-pilot").click();
  await expect(page.getByText("Kept, within 30 days").first()).toBeVisible();
  const after = await sql<Array<{ figures: { keep: { days: number; open: { betAgain: number } } } }>>`select figures from pilot_figures where org_id = ${opId}`;
  expect(after[0]!.figures.keep.days).toBe(30);
  expect(typeof before[0]!.figures.keep.open.betAgain).toBe("number");
  await admin.page.goto("/keep?tab=results");
  await expect(admin.page.getByText("files show a bet in the 30 days from that week's Monday")).toBeVisible();

  // Each of these is in Londa's log and in the operator's.
  for (const org of [OP, "Londa"]) {
    expect((await audits("pilot.agreement_recorded", org)).map((a) => a.actor), org).toEqual(["Pat Owner"]);
    expect((await audits("pilot.kept_agreed", org)).map((a) => a.actor), org).toEqual(["Pat Owner"]);
    expect((await audits("pilot.counted", org)).length, org).toBe(2);
  }
  expect((await audits("pilot.kept_agreed"))[0]!.reason).toContain("Kept means a bet within 30 days of the week's Monday, where it was 14.");

  // The clockwork takes the counts again by itself once they are a few hours old, and not before.
  const { inOrg } = await import("@/db/context");
  const { pilotFor } = await import("@/lib/pilot/figures");
  expect(await inOrg(opId, () => pilotFor(opId, new Date(FIXED_NOW)))).toBe(false);
  expect(await inOrg(opId, () => pilotFor(opId, new Date(new Date(FIXED_NOW).getTime() + 7 * 3600_000)))).toBe(true);

  // The database: Londa's side reads the counts and writes the record. The operator reads its own record and writes neither.
  const me = { platform: ownerMember, org: platformOrg };
  expect(await asRole(me, "select 1 from pilot_figures")).toBe("ok 1");
  expect(await asRole(me, "select 1 from pilot_records")).toBe("ok 1");
  expect(await asRole({ org: opId }, "select 1 from pilot_records")).toBe("ok 1");
  expect(await asRole({ org: opId }, `update pilot_records set would_pay = 'nothing' where org_id = '${opId}' returning 1`)).toBe("ok 0");
  expect(await asRole({ org: opId }, `insert into pilot_records (org_id, updated_at, updated_by_label) values ('${opId}', now(), 'x')`)).toContain("row-level security");
  expect(await asRole(me, "select 1 from flags")).toBe("ok 0");
  expect(await asRole(me, "select 1 from import_mappings")).toBe("ok 0");
});

test("a mapping is kept as a template, and the next operator on that platform starts from it", async () => {
  const page = owner.page;
  await page.goto("/platform/pilots/templates");
  await expect(page.getByTestId("templates-empty")).toBeVisible();
  await page.goto(pilotPage());
  const bets = page.locator('[data-testid=pilot-mappings] li[data-mapping="bets"]');
  await expect(bets).toHaveAttribute("data-kept", "false");
  await expect(bets).toContainText("bet_id is bet_id");
  const keep = await dialog(page, "keep-template-bets");
  await expect(keep).toContainText("It holds no row of any file.");
  await keep.getByLabel(/Note/).fill("The standard bets export.");
  await keep.getByRole("button", { name: "Keep it" }).click();
  await expect(bets).toHaveAttribute("data-kept", "true");
  await expect(stepState(page, "mapping")).toHaveAttribute("data-state", "done");
  await shots(page, "04-the-pilot");

  await page.goto("/platform/pilots/templates");
  const template = page.locator(`[data-testid=templates] li[data-template="${PLATFORM} bets"]`);
  await expect(template).toContainText("The standard bets export.");
  await expect(template).toContainText("by Pat Owner");
  await shots(page, "05-mapping-templates");
  for (const org of [OP, "Londa"]) expect((await audits("template.kept", org)).map((a) => a.actor), org).toEqual(["Pat Owner"]);
  expect((await audits("template.kept"))[0]!.reason).toContain("No row of any file.");

  // The next operator's bets file has a column Londa cannot place by its name. With no platform named, it is left for the admin.
  await sql`update mapping_templates set mapping = mapping || '{"market_group":"zz9"}'::jsonb where kind = 'bets'`;
  const [next] = await sql<Array<{ id: string }>>`
    insert into orgs (name, kind, licence_number, status, created_at) values ('Next Bookmaker', 'operator', 'SAMPLE-0000', 'active', now()) returning id`;
  const [member] = await sql<Array<{ id: string }>>`
    insert into org_members (org_id, display_name, initials, roles, created_at) values (${next!.id}, 'Nomsa K', 'NK', '{operator_admin}', now()) returning id`;
  const lines = readFileSync(files.bets.path, "utf8").split("\n");
  expect(lines[0]).toContain("market_group");
  writeFileSync("test-results/pilot/bets-next.csv", [lines[0]!.replace("market_group", "zz9"), ...lines.slice(1, 40)].join("\n"));
  const { inOrg } = await import("@/db/context");
  const flow = await import("@/lib/import/flow");
  const { getImport } = await import("@/db/queries/imports");
  const who = { orgId: next!.id, member: { id: member!.id, displayName: "Nomsa K" } };
  const upload = async (name: string) =>
    inOrg(next!.id, async () => {
      const stream = Readable.toWeb(createReadStream("test-results/pilot/bets-next.csv")) as Parameters<typeof flow.receiveUpload>[3];
      return (await getImport(next!.id, await flow.receiveUpload(who, name, "bets", stream)))!;
    });
  const cold = await upload("bets-cold.csv");
  expect(cold.mapping!.market_group, "nothing says what zz9 is").toBeNull();
  expect(cold.status).toBe("uploaded");

  // Its admin names the same platform, spelled its own way: the template's columns are there, and the admin still confirms them.
  await sql`update orgs set source_platform = 'bettech-one' where id = ${next!.id}`;
  writeFileSync("test-results/pilot/bets-next.csv", [lines[0]!.replace("market_group", "zz9"), ...lines.slice(40, 80)].join("\n"));
  const warm = await upload("bets-warm.csv");
  expect(warm.mapping!.market_group).toBe("zz9");
  expect(warm.mapping!.bet_id).toBe("bet_id");
  expect(warm.status, "a first file is never committed unseen").toBe("uploaded");

  // Only the platform owner writes a template.
  expect(await asRole({ org: opId }, "delete from mapping_templates")).toContain("Only the platform owner changes this.");
  expect(await asRole({ org: opId }, "select 1 from mapping_templates")).toBe("ok 1");
});

test("a language comes into use once its wording is whole and a first-language speaker is named", async () => {
  const page = owner.page;
  await page.goto("/platform/pilots/wording?language=zu");
  await expect(page.locator('[data-testid=wording-languages] li[data-language="zu"]')).toContainText("Awaiting review by a first-language speaker. 0 of 8 texts written.");
  const panel = page.getByTestId("wording-panel");
  await expect(panel).toHaveAttribute("data-language", "zu");

  // Not isiZulu: stand-in text, to prove what a wording is held to. The real wording comes from a translator and a named reviewer.
  const standIn = (extra: string) => `TEST STAND-IN zu. {operator}. ${extra} STOP. 18+. ${HELPLINE}.`;
  const texts: Record<string, string> = {
    K1: standIn("{days_since}"), K2: standIn(""), K3: standIn("{last_failed_day}"), K4: standIn(""), K5: standIn("{met_day}"), K6: standIn("{market} {weekday}"), K7: standIn("{days_since}"),
    safer: `TEST STAND-IN zu. {operator}. ${HELPLINE}.`,
  };
  const field = (key: string) => panel.locator(`[data-wording="${key}"] textarea`);

  // A part in braces that the records cannot fill is refused as it is typed, not at a player's page.
  await field("K1").fill(`TEST STAND-IN zu. {operator} {market} STOP. 18+. ${HELPLINE}.`);
  await page.getByTestId("save-wording-zu").click();
  await expect(panel.getByRole("alert")).toContainText("The draft for K1: {market} cannot be filled for this reason. It may carry: {operator}, {days_since}.");
  // A draft with no helpline is refused.
  await field("K1").fill("TEST STAND-IN zu. {operator} STOP. 18+.");
  await page.getByTestId("save-wording-zu").click();
  await expect(panel.getByRole("alert")).toContainText(`It must carry the helpline number, ${HELPLINE}.`);

  // Part of the wording can be saved, and is not in use.
  await field("K1").fill(texts.K1!);
  await page.getByTestId("save-wording-zu").click();
  await expect(page.getByTestId("action-done")).toHaveText("Saved. isiZulu is not in use.");
  await expect(page.locator('[data-testid=wording-languages] li[data-language="zu"]')).toContainText("1 of 8 texts written.");

  // In use needs all eight, and a reviewer.
  await panel.getByLabel("isiZulu is in use").check();
  await page.getByTestId("save-wording-zu").click();
  await expect(panel.getByRole("alert")).toContainText("isiZulu cannot be used yet. Still to write: K2, K3, K4, K5, K6, K7, the safer-gambling message.");
  for (const [key, text] of Object.entries(texts)) await field(key).fill(text);
  await page.getByTestId("save-wording-zu").click();
  await expect(panel.getByRole("alert")).toContainText("isiZulu cannot be used until a first-language speaker has reviewed the wording. Name them and give the day.");
  await panel.getByLabel("Reviewed by").fill("Test Reviewer");
  await panel.getByLabel("Reviewed on").fill("2026-12-02");
  await page.getByTestId("save-wording-zu").click();
  await expect(page.getByTestId("action-done")).toHaveText("isiZulu is in use.");
  await expect(page.locator('[data-testid=wording-languages] li[data-language="zu"]')).toHaveAttribute("data-usable", "true");
  await expect(page.locator('[data-testid=wording-languages] li[data-language="zu"]')).toContainText("In use. Reviewed by Test Reviewer on 2026-12-02.");
  await shots(page, "06-message-wording");
  await page.goto(pilotPage());
  await expect(stepState(page, "languages")).toHaveAttribute("data-state", "under_way");
  await expect(stepState(page, "languages")).toContainText("1 of 4 in use.");

  // At the operator: Rules names the reviewer, and a draft can be copied in the language.
  await admin.page.goto("/rules?tab=messages");
  await expect(admin.page.locator('[data-testid=languages] li[data-language="zu"]')).toContainText("In use. Reviewed by Test Reviewer on 2026-12-02.");
  await expect(admin.page.locator('[data-testid=languages] li[data-usable="true"]')).toHaveCount(2);
  await expect(admin.page.getByTestId("keep-templates-zu")).toContainText("TEST STAND-IN zu. {operator}. {days_since} STOP.");
  await expect(admin.page.getByTestId("safer-template-zu")).toContainText("TEST STAND-IN zu.");
  await admin.page.goto(`/players/${judgedCode}`);
  const draft = admin.page.getByTestId("safer-draft");
  await expect(draft.getByTestId("draft-text")).toContainText("A message from Pilot Bookmaker.");
  await draft.locator('button[data-language="zu"]').click();
  await expect(draft.getByTestId("draft-text")).toHaveText(`TEST STAND-IN zu. ${OP}. ${HELPLINE}.`);
  await expect(draft.locator('[data-language="xh"]')).toHaveAttribute("data-usable", "false");
  await expect(draft.locator('[data-language="xh"]')).toContainText("awaiting review by a first-language speaker");

  const log = async (action: string) => (await audits(action, "Londa")).map((a) => `${a.actor}: ${a.reason}`);
  expect(await log("wording.in_use")).toEqual(["Pat Owner: isiZulu is in use. Reviewed by Test Reviewer on 2026-12-02. Staff at every operator can now copy drafts in it."]);
  expect((await log("wording.saved")).length).toBe(2);

  // Taken out of use, it is offered nowhere.
  await page.goto("/platform/pilots/wording?language=zu");
  await panel.getByLabel("isiZulu is in use").uncheck();
  await page.getByTestId("save-wording-zu").click();
  await expect(page.getByTestId("action-done")).toHaveText("Saved. isiZulu is not in use.");
  expect(await log("wording.withdrawn")).toEqual(["Pat Owner: isiZulu is out of use. No draft is offered in it until it is brought back."]);
  await admin.page.reload();
  await expect(admin.page.getByTestId("safer-draft").locator('[data-language="zu"]')).toHaveAttribute("data-usable", "false");
  await expect(admin.page.getByTestId("safer-draft").locator("button[data-language]")).toHaveCount(0);

  // The database: in use without a reviewer is refused, and only the platform owner writes wording.
  expect(await asRole({ platform: ownerMember, org: platformOrg }, "update message_wordings set reviewer = null, in_use = true where language_id = 'zu'")).toContain("wording_in_use_is_reviewed");
  expect(await asRole({ org: opId }, "update message_wordings set in_use = true where language_id = 'zu'")).toContain("Only the platform owner changes this.");
});

test("their answers, their yes or no, and the report", async () => {
  const page = owner.page;
  await page.goto(pilotPage());
  await expect(page.getByTestId("decision-words")).toHaveText("They have not said yet.");
  const answers = page.getByTestId("pilot-answers");
  await answers.getByLabel(/What their board would want/).fill("A page on how many players were on Protect more than once in the quarter.");
  await answers.getByLabel("Hours it saved").fill("About six hours a week: the Monday export and the spreadsheet it fed.");
  await answers.getByLabel("What they would pay").fill("Up to R 15 000 a month, against a second compliance hire.");
  await page.getByTestId("save-answers").click();
  await expect(answers.getByTestId("action-done")).toHaveText("Saved.");
  await expect(stepState(page, "report")).toHaveAttribute("data-state", "under_way");

  const decide = await dialog(page, "record-decision");
  await decide.getByLabel("Who said it, and what they said with it").fill("Their director, on a call. They want the board page first.");
  await decide.getByRole("button", { name: "Record it" }).click();
  await expect(decide.getByRole("alert")).toHaveText("Choose yes or no.");
  await decide.getByTestId("decision").click();
  await page.getByRole("option", { name: "Yes, they will pay" }).click();
  await decide.getByRole("button", { name: "Record it" }).click();
  await expect(page.getByTestId("pilot-decision")).toHaveAttribute("data-decision", "yes");
  await expect(page.getByTestId("decision-words")).toHaveText("They said yes, on 2026-12-03.");
  await expect(stepState(page, "report")).toHaveAttribute("data-state", "done");
  await expect(page.getByTestId("pilot-steps")).toHaveAttribute("data-done", "4");

  // The answers are on the page in their words. The audit log says which were written, never the words.
  const saved = await audits("pilot.answers_saved");
  expect(saved[0]!.reason).toBe(`Written down for ${OP}: what their board would want, hours it saved, what they would pay.`);
  expect(saved[0]!.reason).not.toContain("15 000");
  for (const org of [OP, "Londa"]) expect((await audits("pilot.decision_recorded", org)).map((a) => a.actor), org).toEqual(["Pat Owner"]);

  // The report: one file, counts and their answers, and no player.
  await page.getByTestId("count-pilot").click();
  await expect(page.getByTestId("pilot-report").getByTestId("action-done").or(page.getByTestId("pilot-figures").getByTestId("action-done"))).toHaveText("Counted.");
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.getByTestId("download-report").click()]);
  expect(download.suggestedFilename()).toBe("PILOT_REPORT-pilot-bookmaker.md");
  const report = readFileSync(await download.path(), "utf8");
  expect(report).toContain(`# Pilot report: ${OP}`);
  expect(report).not.toContain("SAMPLE DATA");
  expect(report).toContain("Licence: SAMPLE-0000, Gauteng Gambling Board. Checked.");
  expect(report).toContain("signed on 2026-12-01 by T Mokoena, director for the operator and Pat Owner for Londa");
  expect(report).toContain(`Files: from ${PLATFORM}. 9 files imported`);
  expect(report).toContain("confirmed by Thabo L on");
  expect(report).toMatch(/3 of \d+ Protect flags were judged, across 1 week: 1 right, 1 noise, 1 not sure\./);
  expect(report).toContain("| Signal | Flagged | Judged | Right | Noise | Not sure | Right, of right and noise |");
  expect(report).toContain("Kept means: a player on the Keep list placed a bet within 30 days of that week's Monday. Agreed with the operator.");
  expect(report).toContain("About six hours a week: the Monday export and the spreadsheet it fed.");
  expect(report).toContain("Up to R 15 000 a month, against a second compliance hire.");
  expect(report).toContain("**Yes**, on 2026-12-03. Their director, on a call.");
  expect(report).toContain("Made on 2026-12-03 by Pat Owner");
  expect(report).not.toContain(judgedCode);
  for (const { c } of await sql<Array<{ c: string }>>`select player_code as c from players where org_id = ${opId} order by random() limit 60`) expect(report, c).not.toContain(c);
  expect(report).not.toContain(String.fromCharCode(0x2014));
  for (const org of [OP, "Londa"]) expect((await audits("pilot.report_downloaded", org)).map((a) => a.actor), org).toEqual(["Pat Owner"]);

  await page.goto("/platform/pilots");
  await expect(page.locator(`[data-testid=pilots] tr[data-operator="${OP}"]`)).toHaveAttribute("data-done", "4");
  await shots(page, "07-pilots");

  // Nobody but the platform owner takes the report or opens the page.
  const refused = await admin.page.request.get(`${BASE}${pilotPage()}/report`);
  expect(refused.status()).toBe(403);
  await admin.page.goto(pilotPage());
  await expect(admin.page.getByText("Pilots are for the platform owner")).toBeVisible();
  await admin.page.goto("/platform/pilots/wording");
  await expect(admin.page.getByText("Message wording are for the platform owner")).toBeVisible();
});

test("a read-only operator reads its verdicts and records none", async () => {
  await sql`update billing set stage = 'read_only', stage_before = 'pilot', read_only_at = now(), read_only_reason = 'The pilot has ended. To carry on, speak to Londa.' where org_id = ${opId}`;
  const page = admin.page;
  await page.goto("/protect?tab=judge");
  // What was judged is still read. There is nothing to press.
  await expect(page.getByTestId("judge-tally")).toContainText("3 of ");
  await expect(page.getByTestId("verdict-held").first()).toBeVisible();
  await expect(page.getByTestId("verdict")).toHaveCount(0);
  await page.goto("/imports");
  await expect(page.getByTestId("file-statements")).toContainText(PLATFORM);
  await expect(page.getByTestId("name-source")).toHaveCount(0);
  await expect(page.getByTestId("confirm-no-contact")).toHaveCount(0);

  // The database refuses for itself.
  const [member] = await sql<Array<{ id: string }>>`select id from org_members where org_id = ${opId} and display_name = 'Thabo L'`;
  const said = await asRole({ org: opId }, `insert into verdicts (org_id, week_id, player_code, signal_id, verdict, rule_set_version, by_member_id, by_label, at) values ('${opId}', '2026-W49', '${judgedCode}', 'P1', 'right', 1, '${member!.id}', 'T', now())`);
  expect(said).toContain("This operator is read-only.");
  expect(await asRole({ org: opId }, `update orgs set source_platform = 'Another' where id = '${opId}'`)).toContain("This operator is read-only.");
  // The platform owner still reads the pilot, counts it and takes the report.
  await owner.page.goto(pilotPage());
  await owner.page.getByTestId("count-pilot").click();
  await expect(owner.page.getByTestId("pilot-figures").getByTestId("action-done")).toHaveText("Counted.");
  await expect(owner.page.getByTestId("pilot-standing")).toContainText("Read-only");
});

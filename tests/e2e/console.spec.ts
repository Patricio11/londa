// Phase 12A: the platform owner's console. The overview's figures against the database's own
// counts, with no player on the page; looking at an operator written down once a day; a correction
// to an operator's details; support access (a reason, a banner, the operator's own audit log, what
// it refuses, how it ends and runs out); help with sign-ins across operators; Londa's own team.

import { execSync } from "node:child_process";
import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { expectSignedOut, join, PASSWORD, railLabels, signIn, type Person } from "./accounts";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-12a";
const SAMPLE = "Sample Bookmaker";
const sql = postgres(DB, { max: 1 });
const app = postgres(DB.replace("//londa:londa@", "//londa_app:londa_app@"), { max: 1 });
let sampleOrg: string;
let second: string;
let owner: Person;
let admin: Person;
let deputy: Person;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  resetDb();
  sampleOrg = (await importSmallSample("test-results/console-sample")).orgId;
  execSync("npm run platform:owner", { stdio: "ignore" });
});

test.afterAll(async () => {
  for (const p of [owner, admin, deputy]) await p?.context.close();
  await sql.end();
  await app.end();
});

const audits = (action: string, org: string) =>
  sql<Array<{ actor: string; reason: string | null }>>`
    select a.actor_label as actor, a.reason from audit_log a join orgs o on o.id = a.org_id where a.action = ${action} and o.name = ${org} order by a.id`;

/** Presses a button on the page, or inside one row of it, and gives back the dialog it opens. */
async function dialog(page: Page, button: string, within?: Locator) {
  await (within ?? page).getByTestId(button).first().click();
  return page.getByRole("dialog");
}

/** One statement as the product's own role with a context set, always rolled back. Gives back "ok <rows>", or the database's refusal. */
async function asRole(ctx: { org?: string; platform?: string }, statement: string): Promise<string> {
  let said = "";
  await app
    .begin(async (tx) => {
      await tx`select set_config('app.org_id', ${ctx.org ?? ""}, true), set_config('app.platform', ${ctx.platform ?? ""}, true), set_config('app.gate', '', true)`;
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

async function dark(page: Page, on: boolean) {
  await page.evaluate((d) => {
    document.documentElement.dataset.theme = d ? "dark" : "light";
  }, on);
}

async function shots(page: Page, name: string) {
  // What is on the page, not the outline shown while it loads.
  await expect(page.locator("main [aria-hidden=true].bg-sheet-2")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  await dark(page, true);
  // Colours cross-fade when the theme changes: wait for them to arrive.
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}-dark.png`, fullPage: true });
  await dark(page, false);
  await page.waitForTimeout(500);
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} scrolls sideways at 360px`).toBe(true);
  await page.screenshot({ path: `${SHOTS}/${name}-360.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("the platform owner lands on the overview: its figures are the database's own counts, and no player is on the page", async ({ browser }) => {
  owner = await join(browser, sql, "info@londaza.com", "Pat Owner", { twoFactor: true });
  const page = owner.page;
  await expect(page).toHaveURL(/\/platform\/overview$/);
  expect(await railLabels(page)).toEqual(["Audit", "Overview", "Requests to decide", "Operators", "Pilots", "People", "Background work", "Londa's team", "Plans and billing", "Integrations", "Breach register"]);

  const [counts] = await sql<Array<{ players: number; raw: number; keep: number; protect: number; locked: number }>>`
    select (select count(*)::int from players where org_id = ${sampleOrg}) as players,
      ((select count(*) from bets where org_id = ${sampleOrg}) + (select count(*) from deposits where org_id = ${sampleOrg}) + (select count(*) from withdrawals where org_id = ${sampleOrg})
        + (select count(*) from game_sessions where org_id = ${sampleOrg}) + (select count(*) from bonuses where org_id = ${sampleOrg}))::int as raw,
      (select count(*)::int from run_players rp where rp.run_id = (select id from runs where org_id = ${sampleOrg} order by as_of desc limit 1) and keep_level <> 'none') as keep,
      (select count(*)::int from run_players rp where rp.run_id = (select id from runs where org_id = ${sampleOrg} order by as_of desc limit 1) and protect_level <> 'none') as protect,
      (select count(*)::int from locks where org_id = ${sampleOrg} and ended_at is null) as locked`;
  expect(counts!.players).toBe(300);
  const digits = (s: string | null) => Number((s ?? "").replace(/\D/g, ""));
  const row = page.getByTestId("holds-table").locator(`tr[data-operator="${SAMPLE}"]`);
  expect((await row.locator("td").allTextContents()).slice(1, 3).map(digits)).toEqual([counts!.players, counts!.raw]);
  expect((await row.locator("td").allTextContents()).slice(5).map(digits)).toEqual([counts!.keep, counts!.protect, counts!.locked]);
  expect(digits(await page.getByTestId("fig-players").textContent())).toBe(counts!.players);
  expect(digits(await page.getByTestId("fig-operators").textContent())).toBe(1);
  // The invitation was kept, not sent: the overview says so.
  await expect(page.getByTestId("wait-email-kept")).toBeVisible();

  // Counts, never a player: no code of the sample is anywhere in what the server sent.
  const html = await page.content();
  const codes = (await sql<Array<{ code: string }>>`select player_code as code from players where org_id = ${sampleOrg} limit 300`).map((r) => r.code);
  expect(codes.filter((c) => html.includes(c))).toEqual([]);

  // The figures are answered only to a platform owner, by the database itself.
  const [me] = await sql<Array<{ id: string }>>`select m.id from org_members m join orgs o on o.id = m.org_id where o.kind = 'platform' and m.removed_at is null`;
  expect(await asRole({ platform: me!.id }, "select * from londa_platform_figures(now() - interval '30 days')")).toBe("ok 1");
  expect(await asRole({ org: sampleOrg }, "select * from londa_platform_figures(now())")).toMatch(/Only the platform owner reads the platform's figures/);
  expect(await asRole({}, "select * from londa_platform_figures(now())")).toMatch(/Only the platform owner/);
  expect(await asRole({ org: sampleOrg }, "select * from londa_platform_work(now())")).toMatch(/Only the platform owner/);
  // And asking leaves the caller where they were: still unable to read a player.
  expect(await asRole({ platform: me!.id }, "with f as materialized (select count(*) from londa_platform_figures(now())) select p.player_code from f, players p")).toBe("ok 0");
  await shots(page, "01-overview");
});

test("opening an operator's record is written to its audit log once a day; the list of operators is not", async () => {
  const page = owner.page;
  await page.goto("/platform/operators");
  await expect(page.getByTestId("operators-table")).toBeVisible();
  expect(await audits("operator.opened", SAMPLE)).toEqual([]);
  await page.getByTestId("operators-table").getByRole("link", { name: SAMPLE }).click();
  await expect(page.getByTestId("operator-name")).toHaveText(SAMPLE);
  await page.reload();
  await expect(page.getByTestId("operator-name")).toHaveText(SAMPLE);
  expect((await audits("operator.opened", SAMPLE)).map((a) => a.actor)).toEqual(["Pat Owner"]);
  expect((await audits("operator.opened", "Londa")).map((a) => a.actor)).toEqual(["Pat Owner"]);
});

test("a correction to an operator's details is recorded on both sides, and a changed licence asks for a new check", async ({ browser }) => {
  const page = owner.page;
  await page.goto("/platform/operators");
  const add = await dialog(page, "add-operator");
  await add.getByLabel("Name, as on the licence").fill("Secnd Bookmaker");
  await add.getByTestId("province-select").click();
  await page.getByRole("option", { name: "Gauteng" }).click();
  await add.getByLabel("Licensing board").fill("Gauteng Gambling Board");
  await add.getByLabel("Licence number").fill("SAMPLE-0000");
  await add.getByLabel("First operator admin · email").fill("admin@second.test");
  await add.getByRole("button", { name: "Add the operator" }).click();
  await expect(page.getByTestId("operator-name")).toHaveText("Secnd Bookmaker");
  second = page.url().split("/").pop()!;
  const check = await dialog(page, "record-licence-check");
  await check.getByLabel(/How it was checked/).fill("A throwaway operator made by the tests. There is no licence to check.");
  await check.getByRole("button", { name: "Record it" }).click();
  await expect(page.getByTestId("operator-status")).toHaveText("Active");

  const edit = await dialog(page, "edit-operator");
  await edit.getByRole("button", { name: "Save the correction" }).click();
  await expect(edit.locator("p[role=alert]")).toHaveText("Say what was wrong and how you know. The operator reads this.");
  await edit.getByLabel(/What was wrong/).fill("The name was typed with a letter missing.");
  await edit.getByRole("button", { name: "Save the correction" }).click();
  await expect(edit.locator("p[role=alert]")).toHaveText("Nothing was changed.");
  await edit.getByLabel("Name, as on the licence").fill("Second Bookmaker");
  await edit.getByRole("button", { name: "Save the correction" }).click();
  await expect(page.getByTestId("operator-name")).toHaveText("Second Bookmaker");
  for (const org of ["Londa", "Second Bookmaker"]) {
    expect((await audits("org.details_changed", org)).map((a) => a.reason), org).toEqual(['Changed the name from "Secnd Bookmaker" to "Second Bookmaker". The name was typed with a letter missing.']);
  }
  // The licence check stands for the licence it was made for.
  await expect(page.getByTestId("licence-checked")).toContainText("by Pat Owner");
  admin = await join(browser, sql, "admin@second.test", "Thabo L", { twoFactor: true });
});

test("support access: a reason, a banner on every screen, the operator's own audit log, and what stays the operator's", async () => {
  const page = owner.page;
  await page.goto(`/platform/operators/${sampleOrg}`);
  await expect(page.getByTestId("support-panel")).toContainText(`Nobody from Londa has worked inside ${SAMPLE}.`);
  const open = await dialog(page, "open-support");
  await open.getByLabel(/Why, and who asked/).fill("help");
  await open.getByRole("button", { name: "Go in" }).click();
  await expect(open.locator("p[role=alert]")).toHaveText("Say why you are going in and who asked. The operator reads this.");
  await open.getByLabel(/Why, and who asked/).fill("Lerato asked by phone: the bets file will not map.");
  await open.getByRole("button", { name: "Go in" }).click();
  await expect(page).toHaveURL(/\/desk/);

  const banner = page.getByTestId("support-banner");
  await expect(banner).toContainText(`Pat Owner, you are working inside ${SAMPLE} as its admin.`);
  await expect(banner).toContainText("Why: Lerato asked by phone: the bets file will not map.");
  // The operator's screens, as its admin sees them, and none of the platform's.
  expect(await railLabels(page)).toEqual(["Desk", "Keep", "Protect", "Promo lists", "Players", "Consent", "Exclusions", "Messages sent", "Evidence", "Audit", "Imports", "Connectors", "Rules", "Team", "Settings", "Requests", "Billing"]);
  await page.goto("/platform/overview");
  await expect(page.getByText("This is Londa's own console.")).toBeVisible();
  await expect(banner).toBeVisible();
  for (const org of ["Londa", SAMPLE]) {
    expect((await audits("support.started", org)).map((a) => [a.actor, a.reason]), org).toEqual([["Pat Owner", "Lerato asked by phone: the bets file will not map."]]);
  }

  // What they do is in the operator's log, under a name that says who it was.
  const code = (await sql<Array<{ code: string }>>`select player_code as code from players where org_id = ${sampleOrg} order by player_code limit 1`)[0]!.code;
  await page.goto(`/players/${code}`);
  await expect(page.getByRole("heading", { name: code }).first()).toBeVisible();
  const opened = await sql<Array<{ actor: string }>>`select actor_label as actor from audit_log where org_id = ${sampleOrg} and action = 'player.opened' and subject_id = ${code}`;
  expect(opened.map((o) => o.actor)).toEqual(["Londa support (Pat Owner)"]);

  // The support member is never listed as staff, and cannot change who is.
  await page.goto("/team");
  await expect(page.getByTestId("staff-table")).not.toContainText("Londa support");
  await expect(page.getByTestId("team-support-note")).toBeVisible();
  for (const control of ["invite-member", "change-roles", "remove-member"]) await expect(page.getByTestId(control), control).toHaveCount(0);
  // Nor take a promo list out of Londa.
  const exported = await page.request.get("/lists/00000000-0000-4000-8000-000000000000/export?format=csv");
  expect(exported.status()).toBe(403);
  expect(await exported.text()).toBe(`Londa support cannot take a promo list out of Londa. That is for ${SAMPLE}'s own staff.`);
  expect((await audits("access.refused", SAMPLE)).filter((a) => a.actor === "Londa support (Pat Owner)").map((a) => a.reason)).toEqual([
    `Londa support cannot take a promo list out of Londa. That is for ${SAMPLE}'s own staff.`,
  ]);

  // The operator's own Settings says who is in, and why.
  await page.goto("/settings");
  await expect(page.getByTestId("support-visit")).toContainText("Pat Owner");
  await expect(page.getByTestId("support-visit")).toContainText("and here now");
  await expect(page.getByTestId("support-visit")).toBeVisible();
  await shots(page, "02-support-inside");

  // At the database: an operator cannot open support access, nor rewrite why someone came in.
  const [s] = await sql<Array<{ id: string; member_id: string; platform_member_id: string; user_id: string }>>`select id, member_id, platform_member_id, user_id from support_sessions`;
  expect(await asRole({ org: sampleOrg }, `insert into support_sessions (org_id, user_id, platform_member_id, member_id, by_label, reason, started_at, expires_at) values ('${sampleOrg}', '${s!.user_id}', '${s!.platform_member_id}', '${s!.member_id}', 'x', 'made up', now(), now() + interval '1 hour')`)).toMatch(/Only a platform owner opens support access/);
  expect(await asRole({ org: sampleOrg }, `update support_sessions set reason = 'nothing to see' where id = '${s!.id}'`)).toMatch(/Support access can only be ended, once/);
  expect(await asRole({ org: sampleOrg }, `update support_sessions set expires_at = now() + interval '10 years' where id = '${s!.id}'`)).toMatch(/Support access can only be ended, once/);
  // Another operator sees nothing of it.
  expect(await asRole({ org: second }, "select * from support_sessions")).toBe("ok 0");

  // Ending it: back on Londa's side, no banner, written on both sides.
  await page.getByTestId("end-support").getByRole("button").click();
  await expect(page).toHaveURL(new RegExp(`/platform/operators/${sampleOrg}$`));
  await expect(page.getByTestId("support-banner")).toHaveCount(0);
  await expect(page.getByTestId("support-history")).toContainText("Lerato asked by phone");
  await expect(page.getByTestId("support-history")).not.toContainText("still open");
  for (const org of ["Londa", SAMPLE]) expect((await audits("support.ended", org)).length, org).toBe(1);
  expect((await audits("support.ended", SAMPLE))[0]!.actor).toBe("Pat Owner");
  await shots(page, "03-operator-with-support-history");
});

test("support access runs out by itself, and a platform owner works inside one operator at a time", async () => {
  const page = owner.page;
  await page.goto(`/platform/operators/${second}`);
  let open = await dialog(page, "open-support");
  await open.getByLabel(/Why, and who asked/).fill("Setting up the first import with Thabo.");
  await open.getByRole("button", { name: "Go in" }).click();
  await expect(page.getByTestId("support-banner")).toContainText("inside Second Bookmaker");
  // The overview on Londa's side would say it is open. Run it out: the next request is back on Londa's side.
  await sql`alter table support_sessions disable trigger londa_support_guard`;
  await sql`update support_sessions set expires_at = now() - interval '1 minute' where ended_at is null`;
  await sql`alter table support_sessions enable trigger londa_support_guard`;
  await page.goto("/desk");
  await expect(page.getByTestId("support-banner")).toHaveCount(0);
  await page.goto("/platform/overview");
  await expect(page.getByTestId("fig-operators")).toBeVisible();
  await expect(page.getByTestId("wait-support")).toHaveCount(0);

  // Going into one operator ends being in another.
  await page.goto(`/platform/operators/${second}`);
  open = await dialog(page, "open-support");
  await open.getByLabel(/Why, and who asked/).fill("Back in to finish the first import.");
  await open.getByRole("button", { name: "Go in" }).click();
  await expect(page.getByTestId("support-banner")).toContainText("inside Second Bookmaker");
  const other = await owner.context.newPage();
  await other.goto("/desk");
  await expect(other.getByTestId("support-banner")).toContainText("inside Second Bookmaker");
  await other.close();
  // The operator's own admin sees the visit on Settings and in the audit log.
  await admin.page.goto("/settings");
  await expect(admin.page.getByTestId("support-visit").first()).toContainText("Back in to finish the first import.");
  await expect(admin.page.getByTestId("support-visit").first()).toContainText("and here now");
  await page.getByTestId("end-support").getByRole("button").click();
  await expect(page.getByTestId("support-banner")).toHaveCount(0);
  const rows = await sql<Array<{ how: string | null }>>`select ended_how as how from support_sessions order by started_at`;
  // The one that ran out is closed off when the next is opened.
  expect(rows.map((r) => r.how)).toEqual(["ended", "replaced", "ended"]);
});

test("people: a held sign-in is lifted, and someone is signed out everywhere, each with a reason and on the record", async ({ browser }) => {
  const page = owner.page;
  await page.goto("/platform/people");
  await expect(page.getByTestId("people-count")).toContainText("2 people");
  const thabo = page.getByTestId("people-table").locator('tr[data-person="admin@second.test"]');
  await expect(thabo).toContainText("Second Bookmaker");
  await expect(thabo).toContainText("Operator admin");
  await expect(thabo).toContainText("1 session");
  await page.getByLabel("Search by name or email").fill("pat");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByTestId("people-count")).toContainText('1 person matching "pat"');

  // Someone else types five wrong passwords: Thabo is kept out, even with the right one.
  const stranger = await browser.newContext();
  const guess = await stranger.newPage();
  const tryPassword = async (password: string) => {
    await guess.goto("/sign-in");
    await guess.getByLabel("Email").fill("admin@second.test");
    await guess.getByLabel("Password").fill(password);
    await guess.getByTestId("sign-in").click();
    return guess.getByTestId("sign-in-form").locator("p[role=alert]");
  };
  for (let i = 0; i < 5; i++) await expect(await tryPassword(`wrong guess number ${i}`)).toHaveText("The email or the password is wrong.");
  await expect(await tryPassword(PASSWORD)).toHaveText("Too many wrong passwords. Signing in is held for 15 minutes.");

  await page.goto("/platform/people");
  await expect(thabo.getByTestId("held")).toHaveText("Held: 5 wrong passwords");
  await shots(page, "04-people");
  const lift = await dialog(page, "lift-hold", thabo);
  await lift.getByLabel(/How you know it is them asking/).fill("Thabo phoned from the number on the agreement.");
  await lift.getByRole("button", { name: "Lift it" }).click();
  await expect(thabo.getByTestId("held")).toHaveCount(0);
  // The wrong tries are still on record, and no longer count.
  const [tries] = await sql<Array<{ all: number; cleared: number }>>`select count(*)::int as all, count(cleared_at)::int as cleared from sign_in_attempts where email = 'admin@second.test' and not ok and kind = 'password'`;
  expect(tries).toEqual({ all: 5, cleared: 5 });
  await signIn(guess, "admin@second.test", admin.secret);
  for (const org of ["Londa", "Second Bookmaker"]) {
    expect((await audits("auth.hold_lifted", org)).map((a) => a.reason), org).toEqual(["Lifted the hold on Thabo L's sign-in: 5 wrong tries are no longer counted. Thabo phoned from the number on the agreement."]);
  }

  // Signed out everywhere: both of Thabo's browsers are at the door again.
  await page.reload();
  await expect(thabo).toContainText("2 sessions");
  const out = await dialog(page, "sign-out-everywhere", thabo);
  await out.getByLabel(/Why/).fill("Thabo left a shared computer signed in.");
  await out.getByRole("button", { name: "Sign them out" }).click();
  await expect(thabo).toContainText("Not now");
  for (const p of [admin.page, guess]) await expectSignedOut(p);
  expect((await audits("auth.signed_out_everywhere", "Second Bookmaker")).map((a) => a.reason)).toEqual(["Signed Thabo L out of 2 sessions. Thabo left a shared computer signed in."]);
  // The platform owner cannot do it to themself from here.
  await expect(page.getByTestId("people-table").locator('tr[data-person="info@londaza.com"]').getByTestId("sign-out-everywhere")).toHaveCount(0);
  await stranger.close();
});

test("Londa's own team: a second platform owner is invited, and removed by the first, never by themself", async ({ browser }) => {
  const page = owner.page;
  await page.goto("/platform/team");
  await expect(page.getByTestId("platform-team").locator('tr[data-member="Pat Owner"]')).toContainText("You");
  await expect(page.getByTestId("platform-team").locator('tr[data-member="Pat Owner"]').getByTestId("remove-platform-owner")).toHaveCount(0);
  const invite = await dialog(page, "invite-platform-owner");
  await invite.getByLabel("Email").fill("deputy@londaza.com");
  await invite.getByLabel(/Who this is/).fill("The second director, so that one lost phone cannot lock Londa out.");
  await invite.getByRole("button", { name: "Send the invitation" }).click();
  await expect(page.getByTestId("platform-team").locator('tr[data-invite="deputy@londaza.com"]')).toBeVisible();
  deputy = await join(browser, sql, "deputy@londaza.com", "Dee Deputy", { twoFactor: true });
  await expect(deputy.page).toHaveURL(/\/platform\/overview$/);

  // The deputy is a platform owner in full, and cannot remove themself.
  await deputy.page.goto("/platform/team");
  await expect(deputy.page.getByTestId("platform-team").locator('tr[data-member="Dee Deputy"]').getByTestId("remove-platform-owner")).toHaveCount(0);
  await shots(deputy.page, "05-londas-team");

  await page.reload();
  const row = page.getByTestId("platform-team").locator('tr[data-member="Dee Deputy"]');
  const remove = await dialog(page, "remove-platform-owner", row);
  await remove.getByLabel(/Why/).fill("The tests are over and the deputy goes home.");
  await remove.getByRole("button", { name: "Remove them" }).click();
  await expect(row).toHaveCount(0);
  await deputy.page.goto("/platform/overview");
  await expect(deputy.page.getByTestId("fig-operators")).toHaveCount(0);
  expect((await audits("member.removed", "Londa")).map((a) => [a.actor, a.reason])).toEqual([["Pat Owner", "No longer a platform owner, and signed out everywhere. The tests are over and the deputy goes home."]]);
});

test("background work across operators is listed for the platform owner, and the new screens hold in both themes and on a phone", async () => {
  const page = owner.page;
  await page.goto("/platform/work");
  await expect(page.getByTestId("work-count")).toBeVisible();
  await shots(page, "06-background-work");
  await page.goto("/platform/overview");
  await shots(page, "07-overview-after");
});

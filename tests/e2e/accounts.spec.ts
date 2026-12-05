// Phase 10: real accounts. The platform owner joins by invitation and adds an operator; the
// operator's staff join by invitation, each in their own browser, and each role lands on its own
// view. The server refuses what a role may not do, and one operator's staff see nothing of another's.
// On the 300 player sample, imported through the real pipeline into the sample operator.

import { execSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { expectSignedOut, freshCode, inviteToken, join, PASSWORD, railLabels, setUpApp, signIn, type Person } from "./accounts";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/accounts";
const sql = postgres(DB, { max: 1 });
let sample: Awaited<ReturnType<typeof importSmallSample>>;
const people: Record<string, Person> = {};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  sample = await importSmallSample("test-results/accounts-sample");
  execSync("npm run platform:owner", { stdio: "ignore" });
});

test.afterAll(async () => {
  for (const p of Object.values(people)) await p.context.close();
  await sql.end();
});

const audits = (action: string, org?: string) =>
  sql<Array<{ org: string; actor: string; reason: string | null; meta: unknown }>>`
    select o.name as org, a.actor_label as actor, a.reason, a.meta from audit_log a join orgs o on o.id = a.org_id
    where a.action = ${action} and (${org ?? null}::text is null or o.name = ${org ?? null}) order by a.id`;

async function dialog(page: Page, button: string) {
  await page.getByTestId(button).click();
  return page.getByRole("dialog");
}

test("the platform owner joins by invitation, must set up the authenticator app first, and lands on the overview", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/invite/${await inviteToken(sql, "info@londaza.com")}`);
  await expect(page.getByTestId("invite-summary")).toHaveText("Londa set-up has invited info@londaza.com to Londa's own side, as platform owner.");
  // The password is held to twelve characters, by the server: the browser's own hint is taken off first.
  await expect(page.getByLabel("New password")).toHaveAttribute("minlength", "12");
  await page.getByTestId("accept-form").locator("input").evaluateAll((inputs) => inputs.forEach((i) => i.removeAttribute("minlength")));
  await page.getByLabel("Your name").fill("Pat Owner");
  await page.getByLabel("New password").fill("too short");
  await page.getByLabel("The same password again").fill("too short");
  await page.getByTestId("accept-invite").click();
  await expect(page.getByTestId("accept-form").locator("p[role=alert]")).toHaveText("The password needs at least 12 characters.");
  await page.getByLabel("New password").fill(PASSWORD);
  await page.getByLabel("The same password again").fill(PASSWORD);
  await page.getByTestId("accept-invite").click();
  await expect(page).toHaveURL(/\/account\/security$/);
  await page.screenshot({ path: `${SHOTS}/01-set-up-the-app.png`, fullPage: true });

  // Nothing else opens until the app is set up.
  await page.goto("/requests");
  await expect(page).toHaveURL(/\/account\/security$/);
  const secret = await setUpApp(page);
  await expect(page).toHaveURL(/\/platform\/overview$/);
  await expect(page.getByTestId("current-role")).toHaveText("Platform owner");
  expect(await railLabels(page)).toEqual(["Audit", "Overview", "Requests to decide", "Operators", "Pilots", "People", "Background work", "Londa's team", "Plans and billing", "Integrations", "Breach register"]);
  people.owner = { page, context, email: "info@londaza.com", name: "Pat Owner", secret };

  // The link works once.
  const again = await context.newPage();
  await again.goto(`/invite/${await inviteToken(sql, "info@londaza.com")}`);
  await expect(again.getByText("This invitation has been used already.")).toBeVisible();
  await again.close();

  const londa = (await audits("invite.accepted", "Londa")).map((a) => a.actor);
  expect(londa).toEqual(["Pat Owner"]);
  expect((await audits("auth.two_factor_on", "Londa")).map((a) => a.actor)).toEqual(["Pat Owner"]);
});

test("a wrong password and a wrong code are refused and written down; the right code signs in", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("info@londaza.com");
  await page.getByLabel("Password").fill("not the password at all");
  await page.getByTestId("sign-in").click();
  await expect(page.getByTestId("sign-in-form").locator("p[role=alert]")).toHaveText("The email or the password is wrong.");
  // What they typed stays: only the password needs writing again.
  await expect(page.getByLabel("Email")).toHaveValue("info@londaza.com");
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByTestId("sign-in").click();
  await expect(page).toHaveURL(/\/sign-in\/code$/);
  // A password alone is not a sign-in: with sample data on, the page is the public demo, not their account.
  await expectSignedOut(page);
  expect(await railLabels(page)).not.toContain("Operators");
  await page.goto("/sign-in/code");
  await page.getByLabel("Code from your authenticator app").fill("000000");
  await page.getByTestId("verify-code").click();
  await expect(page.getByTestId("code-form").locator("p[role=alert]")).toContainText("That code is wrong");
  await page.getByLabel("Code from your authenticator app").fill(await freshCode(people.owner!.secret!));
  await page.getByTestId("verify-code").click();
  await expect(page).toHaveURL(/\/platform\/overview$/);
  await context.close();

  const refused = (await audits("auth.sign_in_refused", "Londa")).map((a) => a.reason);
  expect(refused).toEqual(["The password was wrong, or the account is not confirmed.", "The authenticator code was wrong."]);
  const how = (await audits("auth.signed_in", "Londa")).map((a) => a.reason);
  // Joining signs in with the password; the app is set up after. Each later sign-in needs the code.
  expect(how).toEqual(["Password", "Password and the authenticator app"]);
});

test("the platform owner adds an operator; its admin joins, waits for the licence check, then gets in", async ({ browser }) => {
  const owner = people.owner!.page;
  await owner.goto("/platform/operators");
  const add = await dialog(owner, "add-operator");
  await add.getByLabel("Name, as on the licence").fill("Second Bookmaker");
  await add.getByTestId("province-select").click();
  await owner.getByRole("option", { name: "Gauteng" }).click();
  await add.getByLabel("Licensing board").fill("Gauteng Gambling Board");
  // Rule 14: no licence, no account. Held by the server, so the browser's own hint is taken off.
  await expect(add.getByLabel("Licence number")).toHaveAttribute("required", "");
  await add.locator("input").evaluateAll((inputs) => inputs.forEach((i) => i.removeAttribute("required")));
  await add.getByRole("button", { name: "Add the operator" }).click();
  await expect(add.locator("p[role=alert]")).toHaveText("Write the licence number. No licence, no account.");
  await add.getByLabel("Licence number").fill("GGB-TEST-0042");
  await add.getByLabel("First operator admin · email").fill("admin@second.test");
  await add.getByRole("button", { name: "Add the operator" }).click();
  await expect(owner).toHaveURL(/\/platform\/operators\/[0-9a-f-]{36}$/);
  await expect(owner.getByTestId("operator-status")).toHaveText("Waiting for the licence check");

  const admin = await join(browser, sql, "admin@second.test", "Naledi K", { twoFactor: true });
  people.admin = admin;
  await expect(admin.page.getByTestId("gate")).toHaveAttribute("data-gate", "pending");
  await admin.page.screenshot({ path: `${SHOTS}/02-waiting-for-the-licence-check.png`, fullPage: true });

  const check = await dialog(owner, "record-licence-check");
  await check.getByLabel(/How it was checked/).fill("Found on the Gauteng Gambling Board's public register under GGB-TEST-0042.");
  await check.getByRole("button", { name: "Record it" }).click();
  await expect(owner.getByTestId("licence-checked")).toContainText("by Pat Owner");
  await expect(owner.getByTestId("operator-status")).toHaveText("Active");

  await admin.page.goto("/desk");
  await expect(admin.page.getByTestId("current-role")).toHaveText("Operator admin");
  await expect(admin.page.getByText("Second Bookmaker has no files imported yet.")).toBeVisible();

  // Written on Londa's side and on the operator's own (Rule 10).
  expect((await audits("org.licence_checked")).map((a) => [a.org, a.actor])).toEqual([["Londa", "Pat Owner"], ["Second Bookmaker", "Pat Owner"]]);
});

test("an operator admin invites staff; each role signs in to its own view, and the app is asked of those who need it", async ({ browser }) => {
  const admin = people.admin!.page;
  await admin.goto("/team");
  for (const [email, role] of [["lead@second.test", /Retention lead/], ["officer@second.test", /Protection officer/], ["viewer@second.test", /Viewer/]] as const) {
    const invite = await dialog(admin, "invite-member");
    await invite.getByLabel("Email").fill(email);
    await invite.getByRole("checkbox", { name: role }).check();
    await invite.getByRole("button", { name: "Send the invitation" }).click();
    await expect(admin.getByTestId("invites-table").locator(`tr[data-invite="${email}"]`)).toBeVisible();
  }
  // A role the operator does not hand out cannot be given.
  const invite = await dialog(admin, "invite-member");
  await invite.getByLabel("Email").fill("nobody@second.test");
  await invite.getByRole("button", { name: "Send the invitation" }).click();
  await expect(invite.locator("p[role=alert]")).toHaveText("Choose at least one role.");
  await invite.getByRole("button", { name: "Cancel" }).click();
  await admin.screenshot({ path: `${SHOTS}/03-team-invitations.png`, fullPage: true });

  const lead = await join(browser, sql, "lead@second.test", "Sizwe M", { twoFactor: false });
  await expect(lead.page).toHaveURL(/\/desk$/);
  expect(await railLabels(lead.page)).toEqual(["Desk", "Keep", "Protect", "Promo lists", "Players", "Consent"]);
  people.lead = lead;

  // The officer sets up the app in the dark theme.
  const officer = await join(browser, sql, "officer@second.test", "Lindiwe T", { twoFactor: true, dark: true, qrShot: `${SHOTS}/15-dark-set-up-the-app.png` });
  await expect(officer.page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(officer.page).toHaveURL(/\/desk$/);
  expect(await railLabels(officer.page)).toContain("Evidence");
  expect(await railLabels(officer.page)).not.toContain("Imports");
  people.officer = officer;

  const viewer = await join(browser, sql, "viewer@second.test", "Musa V", { twoFactor: false });
  expect(await railLabels(viewer.page)).toEqual(["Desk", "Messages sent", "Evidence", "Audit"]);
  people.viewer = viewer;

  await admin.reload();
  await expect(admin.getByTestId("no-invites")).toBeVisible();
  await expect(admin.getByTestId("staff-table").locator("tbody tr")).toHaveCount(4);
  await expect(admin.getByTestId("staff-table").locator('tr[data-member="Lindiwe T"]')).toContainText("On");
  await admin.screenshot({ path: `${SHOTS}/04-team.png`, fullPage: true });
});

test("a retention lead is refused a lock release by the server, from a page that still shows the button", async ({ browser }) => {
  // Real staff at the sample operator, whose data has locks: the owner invites its admin, the admin a protection officer.
  const owner = people.owner!.page;
  await owner.goto(`/platform/operators/${sample.orgId}`);
  const ask = await dialog(owner, "invite-admin");
  await ask.getByLabel("Email").fill("admin@sample.test");
  await ask.getByRole("button", { name: "Send the invitation" }).click();
  await expect(owner.getByTestId("operator-staff").locator('tr[data-invite="admin@sample.test"]')).toBeVisible();
  const sampleAdmin = await join(browser, sql, "admin@sample.test", "Grace A", { twoFactor: true });
  people.sampleAdmin = sampleAdmin;
  await sampleAdmin.page.goto("/team");
  const invite = await dialog(sampleAdmin.page, "invite-member");
  await invite.getByLabel("Email").fill("officer@sample.test");
  await invite.getByRole("checkbox", { name: /Protection officer/ }).check();
  await invite.getByRole("button", { name: "Send the invitation" }).click();
  await expect(sampleAdmin.page.getByTestId("invites-table").locator('tr[data-invite="officer@sample.test"]')).toBeVisible();
  const officer = await join(browser, sql, "officer@sample.test", "Ben O", { twoFactor: true });
  people.sampleOfficer = officer;

  // A lock old enough to release, as the lock tests set it.
  const code = sample.manifest.planted.find((p) => p.pattern === "quiet_after_harm")!.code;
  await sql`update locks set last_harm_as_of = '2026-10-25'::date where org_id = ${sample.orgId} and player_code = ${code} and kind = 'protect' and ended_at is null`;
  await officer.page.goto(`/players/${code}`);
  await officer.page.getByTestId("release-lock").click();
  const release = officer.page.getByRole("dialog");
  await release.getByLabel(/Note/).fill("Five weeks clear of Concern. Should never be saved.");

  // Meanwhile the admin makes them a retention lead.
  await sampleAdmin.page.goto("/team");
  const roles = sampleAdmin.page.getByTestId("staff-table").locator('tr[data-member="Ben O"]');
  await roles.getByTestId("change-roles").click();
  const change = sampleAdmin.page.getByRole("dialog");
  await change.getByRole("checkbox", { name: /Protection officer/ }).uncheck();
  await change.getByRole("checkbox", { name: /Retention lead/ }).check();
  await change.getByRole("button", { name: "Save the roles" }).click();
  await expect(roles.getByTestId("member-roles")).toHaveText("Retention lead");

  await release.getByRole("button", { name: "Release the lock" }).click();
  await expect(release.locator("p[role=alert]")).toHaveText("Only a protection officer releases a lock.");
  const [open] = await sql`select count(*)::int as n from locks where org_id = ${sample.orgId} and player_code = ${code} and kind = 'protect' and ended_at is null`;
  expect(open!.n).toBe(1);
  const refused = await audits("access.refused", "Sample Bookmaker");
  expect(refused.map((r) => [r.actor, r.reason])).toContainEqual(["Ben O", "Only a protection officer releases a lock."]);
  expect((await audits("member.roles_changed", "Sample Bookmaker")).map((r) => r.reason)).toEqual(["From protection officer to retention lead."]);
});

test("one operator's staff see nothing of another's: lists, players, packs, imports and the audit log", async () => {
  const admin = people.admin!.page;
  const lead = people.lead!.page;
  const [list] = await sql<Array<{ id: string }>>`select id from promo_lists where org_id = ${sample.orgId} limit 1`;
  const [imp] = await sql<Array<{ id: string }>>`select id from imports where org_id = ${sample.orgId} limit 1`;
  const code = sample.manifest.planted.find((p) => p.pattern === "protect_withdrawal_reversed")!.code;

  // The sample's code, opened by Second Bookmaker's admin: not here, and the page says so plainly.
  await admin.goto(`/players/${code}`);
  await expect(admin.getByRole("heading", { name: "No player has this code" })).toBeVisible();
  await admin.goto(`/imports/${imp!.id}`);
  await expect(admin.getByRole("heading", { name: "There is no page at this address" })).toBeVisible();
  await expect(admin.getByTestId("import-committed")).toHaveCount(0);
  await admin.goto("/players?q=P-1");
  await expect(admin.getByTestId("players-empty")).toBeVisible();
  await expect(admin.getByTestId("player-link")).toHaveCount(0);
  await admin.goto("/audit");
  for (const name of ["Lerato P", "Grace A", "Ben O", "Thandi M"]) await expect(admin.getByTestId("audit-table")).not.toContainText(name);
  await admin.goto("/exclusions");
  await expect(admin.locator("[data-code]")).toHaveCount(0);
  if (list) {
    await lead.goto(`/lists/${list.id}`);
    await expect(lead.getByRole("heading", { name: "There is no list at this address" })).toBeVisible();
    await expect(lead.getByTestId("list-name")).toHaveCount(0);
    expect((await lead.request.get(`/lists/${list.id}/export`)).status()).toBeGreaterThanOrEqual(400);
  }
  const doc = await people.officer!.page.request.get("/evidence/2026-11/document");
  expect(doc.status()).toBeGreaterThanOrEqual(400);
  expect(await doc.text()).not.toContain("Sample Bookmaker");

  // And the other way: the sample operator's admin has no way to Second Bookmaker.
  await people.sampleAdmin!.page.goto("/desk");
  await people.sampleAdmin!.page.getByTestId("account-menu").click();
  await expect(people.sampleAdmin!.page.getByRole("menuitemradio")).toHaveCount(0);
  await people.sampleAdmin!.page.keyboard.press("Escape");
});

test("a forgotten password is reset from the emailed link, and every other session is signed out", async ({ browser }) => {
  const elsewhere = people.lead!.page;
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill("lead@second.test");
  await page.getByTestId("send-reset").click();
  await expect(page.getByTestId("reset-sent")).toContainText("If lead@second.test has an account");
  // The same answer for an address with no account, and no email written.
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill("nobody@nowhere.test");
  await page.getByTestId("send-reset").click();
  await expect(page.getByTestId("reset-sent")).toContainText("If nobody@nowhere.test has an account");
  expect((await sql`select count(*)::int as n from email_log where "to" = 'nobody@nowhere.test'`)[0]!.n).toBe(0);

  const [mail] = await sql<Array<{ body: string }>>`select body from email_log where purpose = 'reset' and "to" = 'lead@second.test' order by id desc limit 1`;
  const link = mail!.body.match(/https?:\/\/\S+/)![0];
  await page.goto(link);
  await expect(page).toHaveURL(/\/reset-password\?token=/);
  await page.getByLabel("New password").fill("a different long sentence");
  await page.getByLabel("The same password again").fill("a different long sentence");
  await page.getByTestId("save-password").click();
  await expect(page.getByTestId("reset-done")).toBeVisible();
  await signIn(page, "lead@second.test", null, "a different long sentence");
  await expect(page).toHaveURL(/\/desk$/);
  // The link works once.
  await page.goto(link);
  await expect(page.getByText("This link cannot be used")).toBeVisible();

  await expectSignedOut(elsewhere);
  await signIn(elsewhere, "lead@second.test", null, "a different long sentence");
  await context.close();
  expect((await audits("auth.password_reset", "Second Bookmaker")).map((a) => a.actor)).toEqual(["Sizwe M"]);
});

test("suspending an operator stops its staff at once, and reinstating lets them back", async () => {
  const owner = people.owner!.page;
  const viewer = people.viewer!.page;
  const [second] = await sql<Array<{ id: string }>>`select id from orgs where name = 'Second Bookmaker'`;
  await owner.goto(`/platform/operators/${second!.id}`);
  const suspend = await dialog(owner, "suspend-operator");
  await suspend.getByLabel(/Why/).fill("Licence under review by the board.");
  await suspend.getByRole("button", { name: "Suspend" }).click();
  await expect(owner.getByTestId("operator-status")).toContainText("Suspended");
  await viewer.goto("/desk");
  await expect(viewer.getByTestId("gate")).toHaveAttribute("data-gate", "suspended");
  // Not only the screens: a file route refuses too.
  expect((await viewer.request.get("/audit/export")).status()).toBe(401);
  const back = await dialog(owner, "reinstate-operator");
  await back.getByLabel(/Why/).fill("The board confirmed the licence.");
  await back.getByRole("button", { name: "Reinstate" }).click();
  await expect(owner.getByTestId("operator-status")).toContainText("Active");
  await viewer.goto("/desk");
  await expect(viewer.getByTestId("current-role")).toHaveText("Viewer");
  expect((await audits("org.suspended", "Second Bookmaker")).map((a) => a.reason)).toEqual(["Licence under review by the board."]);
});

test("an integration's key is kept encrypted and never shown again; it is tested, and switched on only after a test works", async () => {
  const owner = people.owner!.page;
  const KEY = "sk-test-londa-not-a-real-key-7Q2x";
  await owner.goto("/platform/integrations");
  await owner.getByTestId("card-ai").getByLabel("Key").fill(KEY);
  await owner.getByTestId("save-ai").click();
  await expect(owner.getByTestId("card-ai")).toContainText(`key ending ${KEY.slice(-4)}`);
  await owner.reload();
  expect(await owner.content()).not.toContain(KEY);
  const [row] = await sql<Array<{ secret_cipher: string; on: boolean }>>`select secret_cipher, "on" from integrations where id = 'ai'`;
  expect(row!.secret_cipher).not.toContain(KEY);
  expect(row!.secret_cipher.startsWith("v1.")).toBe(true);
  expect(row!.on).toBe(false);

  // On only after a test has worked.
  await owner.getByTestId("switch-ai").click();
  await expect(owner.getByTestId("card-ai").locator("p[role=alert]")).toHaveText("Test it first. It switches on once a test has worked.");
  await owner.getByTestId("test-ai").click();
  await expect(owner.getByTestId("card-ai").getByTestId("action-done")).toContainText("stand-in answered");
  await owner.reload();
  await owner.getByTestId("switch-ai").click();
  await expect(owner.getByTestId("card-ai-state")).toHaveText("On. OpenAI answers, with gpt-4.1-mini.");
  await owner.screenshot({ path: `${SHOTS}/05-integrations.png`, fullPage: true });

  // Every step is on Londa's record, and the key is in none of it.
  const log = await sql<Array<{ action: string; reason: string | null; meta: unknown }>>`
    select action, reason, meta from audit_log a join orgs o on o.id = a.org_id where o.kind = 'platform' and action like 'integration.%' order by a.id`;
  expect(log.map((l) => l.action)).toEqual(["integration.saved", "integration.tested", "integration.switched"]);
  expect(JSON.stringify(log)).not.toContain(KEY);
});

test("the platform owner takes a promotion grant back on the operator's page, and it is switched off at once", async () => {
  const owner = people.owner!.page;
  await sql`update orgs set promo_products = '{"on":["sports","horse_racing","lucky_numbers","slots"],"granted":["slots"]}'::jsonb where id = ${sample.orgId}`;
  await owner.goto(`/platform/operators/${sample.orgId}`);
  const grant = owner.locator('[data-testid="promo-grant"][data-product="slots"]');
  await expect(grant).toContainText("Granted and switched on");
  await expect(owner.getByTestId("promo-grants")).toContainText("slots");
  await owner.getByTestId("promo-grants").screenshot({ path: "screenshots/phase-10a/19-owner-promo-grants.png" });
  await grant.getByTestId("revoke-promote").click();
  const sure = owner.getByRole("dialog");
  await sure.getByRole("textbox", { name: /Note/ }).fill("Taken back until the attorney answers.");
  await sure.getByRole("button", { name: "Take back the grant" }).click();
  await expect(sure).toBeHidden();
  await expect(owner.locator('[data-testid="promo-grant"]')).toHaveCount(0);
  const [org] = await sql`select promo_products from orgs where id = ${sample.orgId}`;
  expect(org!.promo_products).toEqual({ on: ["sports", "horse_racing", "lucky_numbers"], granted: [] });
  const [taken] = await sql`select subject_type, subject_id, reason from audit_log where org_id = ${sample.orgId} and action = 'settings.changed' order by id desc limit 1`;
  expect(taken).toMatchObject({ subject_type: "promotion", subject_id: "Slots", reason: "Taken back until the attorney answers." });
});

test("the demo still needs no sign-in, its switcher never reaches a real person, and its platform owner has no console", async ({ page }) => {
  await page.goto("/desk");
  await expect(page.getByTestId("current-role")).toHaveText("Operator admin");
  await page.getByTestId("account-menu").click();
  const names = await page.getByRole("menuitemradio").allTextContents();
  expect(names.join(" ")).toContain("Lerato P");
  for (const real of ["Grace A", "Ben O"]) expect(names.join(" ")).not.toContain(real);
  await page.getByRole("menuitemradio", { name: /Ayanda N/ }).click();
  await expect(page.getByTestId("current-role")).toHaveText("Platform owner");
  expect(await railLabels(page)).toEqual(["Requests to decide"]);
  await page.goto("/platform/integrations");
  await expect(page.getByText("Integrations are not in the demo")).toBeVisible();
  await page.goto("/audit");
  await expect(page.getByText("Audit is not part of your role")).toBeVisible();
});

test("the new screens hold at 1280px, 820px and 360px, and in the dark theme", async ({ browser }) => {
  const [second] = await sql<Array<{ id: string }>>`select id from orgs where name = 'Second Bookmaker'`;
  const screens: Array<{ page: Page; routes: string[] }> = [
    { page: people.owner!.page, routes: ["/platform/operators", `/platform/operators/${second!.id}`, "/platform/integrations", "/account/security"] },
    { page: people.admin!.page, routes: ["/team", "/settings"] },
  ];
  const out = await browser.newContext();
  const visitor = await out.newPage();
  screens.push({ page: visitor, routes: ["/sign-in", "/forgot-password", "/sign-in/code"] });

  for (const { page, routes } of screens) {
    for (const width of [1280, 820, 360]) {
      await page.setViewportSize({ width, height: 800 });
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator("main, [data-testid=auth-page]").first()).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `sideways scroll on ${route} at ${width}px`).toBe(0);
      }
    }
  }
  await people.admin!.page.goto("/team");
  await people.admin!.page.screenshot({ path: `${SHOTS}/06-team-360.png`, fullPage: true });
  await people.owner!.page.goto(`/platform/operators/${second!.id}`);
  await people.owner!.page.screenshot({ path: `${SHOTS}/07-operator-360.png`, fullPage: true });

  // The dark theme: the same screens, looked at in the screenshots.
  for (const { page } of screens) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.evaluate(() => localStorage.setItem("londa-theme", "dark"));
  }
  const shots: Array<[Page, string, string]> = [
    [people.owner!.page, "/platform/operators", "08-dark-operators"],
    [people.owner!.page, `/platform/operators/${second!.id}`, "09-dark-operator"],
    [people.owner!.page, "/platform/integrations", "10-dark-integrations"],
    [people.owner!.page, "/account/security", "11-dark-security"],
    [people.admin!.page, "/team", "12-dark-team"],
    [people.admin!.page, "/settings", "13-dark-settings"],
    [visitor, "/sign-in", "14-dark-sign-in"],
  ];
  for (const [page, route, name] of shots) {
    await page.goto(route);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }
  for (const { page } of screens) await page.evaluate(() => localStorage.removeItem("londa-theme"));
  await out.close();
});

test("sign-in limits: guessing is held, by address, by network address and at the code, and each hold is written down", async ({ browser }) => {
  // The lead chose a new password in the reset test.
  const LEAD_PASSWORD = "a different long sentence";
  const context = await browser.newContext();
  const page = await context.newPage();
  const tryPassword = async (email: string, password: string) => {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByTestId("sign-in").click();
    return page.getByTestId("sign-in-form").locator("p[role=alert]");
  };

  // Five wrong passwords for one address hold it, even from the right password.
  for (let i = 0; i < 5; i++) await expect(await tryPassword("viewer@second.test", `wrong guess number ${i}`)).toHaveText("The email or the password is wrong.");
  await expect(await tryPassword("viewer@second.test", PASSWORD)).toHaveText("Too many wrong passwords. Signing in is held for 15 minutes.");
  expect((await audits("auth.sign_in_refused", "Second Bookmaker")).filter((a) => a.actor === "Musa V").map((a) => a.reason)).toEqual([
    ...Array(5).fill("The password was wrong, or the account is not confirmed."),
    "Held: too many wrong passwords for this address in 15 minutes.",
  ]);
  // Another address is not held.
  await signIn(page, "lead@second.test", null, LEAD_PASSWORD);
  await page.context().clearCookies();

  // Twenty wrong passwords from one network address hold it for everyone there, and only there.
  const crowd = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "203.0.113.9" } });
  const there = await crowd.newPage();
  for (let i = 0; i < 20; i++) {
    await there.goto("/sign-in");
    await there.getByLabel("Email").fill(`guess${i}@nowhere.test`);
    await there.getByLabel("Password").fill("not a password anyone has");
    await there.getByTestId("sign-in").click();
    await expect(there.getByTestId("sign-in-form").locator("p[role=alert]")).toHaveText("The email or the password is wrong.");
  }
  await there.goto("/sign-in");
  await there.getByLabel("Email").fill("lead@second.test");
  await there.getByLabel("Password").fill(LEAD_PASSWORD);
  await there.getByTestId("sign-in").click();
  await expect(there.getByTestId("sign-in-form").locator("p[role=alert]")).toHaveText("Too many wrong passwords. Signing in is held for 15 minutes.");
  expect((await audits("auth.sign_in_refused", "Second Bookmaker")).map((a) => a.reason)).toContain("Held: too many wrong passwords from the same network address in 15 minutes.");
  await crowd.close();
  await signIn(page, "lead@second.test", null, LEAD_PASSWORD);
  await page.context().clearCookies();

  // Three links an hour for one address; the fourth is held, and written down.
  for (let i = 0; i < 3; i++) {
    await page.goto("/forgot-password");
    await page.getByLabel("Email").fill("admin@second.test");
    await page.getByTestId("send-reset").click();
    await expect(page.getByTestId("reset-sent")).toBeVisible();
  }
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill("admin@second.test");
  await page.getByTestId("send-reset").click();
  await expect(page.locator("p[role=alert]").filter({ hasText: "Too many links" })).toHaveText("Too many links asked for. Ask again in 60 minutes.");
  expect((await audits("auth.reset_refused", "Second Bookmaker")).map((a) => a.reason)).toEqual(["Held: three links asked for this address within the hour."]);

  // Five wrong codes hold the code, even the right one, for fifteen minutes.
  const officer = people.officer!;
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(officer.email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByTestId("sign-in").click();
  await expect(page).toHaveURL(/\/sign-in\/code$/);
  for (let i = 0; i < 5; i++) {
    await page.getByLabel("Code from your authenticator app").fill(String(100000 + i));
    await page.getByTestId("verify-code").click();
    await expect(page.getByTestId("code-form").locator("p[role=alert]")).toContainText(/wrong|Too many/);
  }
  await page.getByLabel("Code from your authenticator app").fill(await freshCode(officer.secret!));
  await page.getByTestId("verify-code").click();
  await expect(page.getByTestId("code-form").locator("p[role=alert]")).toHaveText("Too many wrong codes. The code is held for 15 minutes.");
  await expect(page).toHaveURL(/\/sign-in\/code$/);
  expect((await audits("auth.sign_in_refused", "Second Bookmaker")).filter((r) => r.actor === "Lindiwe T").map((r) => r.reason)).toContain("Held: five wrong codes in a row. The code is held for 15 minutes.");

  // And the side door is shut: Better Auth's own sign-in, past these limits, does not answer.
  expect((await page.request.post("/api/auth/sign-in/email", { data: { email: "lead@second.test", password: LEAD_PASSWORD } })).status()).toBe(404);
  expect((await page.request.get("/api/auth/get-session")).status()).toBe(404);
  await context.close();
});

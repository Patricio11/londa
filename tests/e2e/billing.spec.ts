// Phase 15: plans and billing. The platform owner fills in Londa's own details and keeps the
// plans, hidden from operators. An operator is given a 60-day pilot, is reminded before it ends,
// and becomes read-only when it does: everything can be read, nothing new comes in or goes out,
// and the database itself refuses. It is given more time, then terms, and is invoiced by EFT and
// paid, all from the console and with no change to the code.

import { execSync } from "node:child_process";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { join, type Person } from "./accounts";
import { DB, downloadAs, resetDb, writeSmallSample } from "./helpers";
import { THIN } from "@/lib/format";
import { SAMPLE_FILES } from "@/lib/sample/csv";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;
process.env.LONDA_SECRETS_KEY ??= "dGVzdHMtb25seS1rZXktMzItYnl0ZXMtbG9uZy0wMDE=";

const SHOTS = "screenshots/phase-15";
const BASE = "http://localhost:3210";
process.env.BETTER_AUTH_URL ??= BASE;
const OP = "Second Bookmaker";
const sql = postgres(DB, { max: 1 });
const app = postgres(DB.replace("//londa:londa@", "//londa_app:londa_app@"), { max: 1 });
let owner: Person;
let admin: Person;
let lead: Person;
let opId: string;
let ownerMember = "";
let platformOrg = "";
let crmKey = "";
let aPlayer = "";
let decemberId = "";

const R = (rands: string) => `R${THIN}${rands.replace(/ /g, THIN)}`;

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
const mail = () => sql<Array<{ to: string; subject: string; body: string }>>`select "to", subject, body from email_log where purpose = 'billing' order by id`;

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

/** The clockwork for this operator, as if it were `now`. The server's own clock stands at Thursday 3 December 2026. */
async function beat(now: string) {
  const { inOrg } = await import("@/db/context");
  const { rhythmFor } = await import("@/lib/rhythm/tick");
  return inOrg(opId, () => rhythmFor(opId, new Date(now)));
}

/** Billing's own part of the clockwork, with each thing it did counted apart. */
async function bill(now: string) {
  const { inOrg } = await import("@/db/context");
  const { billingFor } = await import("@/lib/billing/tick");
  return inOrg(opId, () => billingFor(opId, new Date(now)));
}

const operatorPage = () => `/platform/operators/${opId}`;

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
  await add.getByLabel("First operator admin · email").fill("admin@second.test");
  await add.getByRole("button", { name: "Add the operator" }).click();
  await expect(page.getByTestId("operator-name")).toHaveText(OP);
  opId = page.url().split("/").pop()!;
  const check = await dialog(page, "record-licence-check");
  await check.getByLabel(/How it was checked/).fill("A throwaway operator made by the tests. There is no licence to check.");
  await check.getByRole("button", { name: "Record it" }).click();
  await expect(page.getByTestId("operator-status")).toHaveText("Active");
  admin = await join(browser, sql, "admin@second.test", "Thabo L", { twoFactor: true });

  const { inOrg } = await import("@/db/context");
  const { invite } = await import("@/lib/auth/invitations");
  const { listMembers } = await import("@/db/queries/orgs");
  const thabo = (await inOrg(opId, () => listMembers(opId))).find((m) => m.roles.includes("operator_admin"))!;
  const sent = await inOrg(opId, () => invite({ orgId: opId, email: "lead@second.test", roles: ["retention_lead"], by: { id: thabo.id, displayName: thabo.displayName, orgId: opId }, origin: BASE }));
  expect(sent.ok).toBe(true);
  lead = await join(browser, sql, "lead@second.test", "Lerato M", { twoFactor: false });

  const files = writeSmallSample("test-results/billing", 300);
  const flow = await import("@/lib/import/flow");
  const { getImport } = await import("@/db/queries/imports");
  const { isFileKind } = await import("@/lib/import/kinds");
  const { makeKey } = await import("@/lib/api/keys");
  await inOrg(opId, async () => {
    const who = { orgId: opId, member: thabo };
    for (const kind of SAMPLE_FILES) {
      const stream = Readable.toWeb(createReadStream(files[kind].path)) as Parameters<typeof flow.receiveUpload>[3];
      const id = await flow.receiveUpload(who, `${kind}.csv`, kind, stream);
      const record = await getImport(opId, id);
      if (record?.status === "uploaded" && isFileKind(record.kind) && record.mapping) await flow.runCheck(who, id, record.kind, record.mapping);
      await flow.runCommit(who, id, { rebuild: kind === "limits" });
    }
    // The operator's CRM has a key from before any of this.
    crmKey = (await makeKey(opId, "CRM", thabo.displayName, new Date(FIXED_NOW))).key;
  });
  aPlayer = (await sql<Array<{ c: string }>>`select player_code as c from players where org_id = ${opId} order by 1 limit 1`)[0]!.c;
  const [me] = await sql<Array<{ id: string; org: string }>>`select m.id, m.org_id as org from org_members m join orgs o on o.id = m.org_id where o.kind = 'platform' and m.display_name = 'Pat Owner'`;
  ownerMember = me!.id;
  platformOrg = me!.org;
});

test("Londa's own details and the plans live in the console, and no operator sees a plan or a price", async () => {
  const page = owner.page;
  await page.goto("/platform/billing");
  await expect(page.getByTestId("billing-needs")).toContainText("Londa's own details are not complete, so no invoice can be issued. Still needed: Company name, Company registration number, Address, Email for accounts, Bank, Account holder, Account number, Branch code, Days to pay.");
  await expect(page.locator(`[data-testid=billing-operators] tr[data-operator="${OP}"]`)).toHaveAttribute("data-stage", "none");

  // Londa's details: nothing is written into the product. As typed, with no VAT number yet.
  await page.getByTestId("billing-tabs").getByRole("link", { name: "Londa's details" }).click();
  await expect(page.getByTestId("londa-state")).toContainText("Not complete. Before an invoice can be issued: Company name");
  await expect(page.getByLabel("Days a pilot runs")).toHaveValue("60");
  await page.getByLabel("Company name").fill("Londa Sample (Pty) Ltd");
  await page.getByLabel("Company registration number").fill("2026/000000/07");
  await page.getByLabel("Address").fill("1 Sample Street, Sampletown, 0000");
  await page.getByLabel("Email for accounts").fill("accounts@londa.test");
  await page.getByLabel("Bank", { exact: true }).fill("Sample Bank");
  await page.getByLabel("Account holder").fill("Londa Sample (Pty) Ltd");
  await page.getByLabel("Account number").fill("0000000001");
  await page.getByTestId("save-londa").click();
  await expect(page.getByTestId("action-done")).toHaveText("Saved. Still needed before an invoice can be issued: Branch code, Days to pay.");
  await page.getByLabel("Branch code").fill("000000");
  await page.getByLabel("Days to pay").fill("14");
  await page.getByTestId("save-londa").click();
  await expect(page.getByTestId("action-done")).toHaveText("Saved. Londa can issue invoices.");
  await expect(page.getByTestId("londa-state")).toContainText("Complete. Londa can issue invoices, with no VAT while no VAT number is filled in.");
  await shots(page, "01-londa-details");
  const saved = await audits("billing.config_saved", "Londa");
  expect(saved).toHaveLength(2);
  expect(saved[0]!.actor).toBe("Pat Owner");
  expect(saved[0]!.reason).toContain("Changed: Company name, Company registration number, Address, Email for accounts, Bank, Account holder, Account number.");
  // The account number is in the config and on invoices, never in the audit log.
  expect(JSON.stringify(await sql`select reason, meta from audit_log where action = 'billing.config_saved'`)).not.toContain("0000000001");

  // The plans: the roadmap's starting figures, as drafts, hidden.
  await page.getByTestId("billing-tabs").getByRole("link", { name: "Plans" }).click();
  const plans = page.getByTestId("plans-table");
  await expect(plans.locator("tbody tr")).toHaveCount(3);
  for (const name of ["Starter", "Standard", "Large"]) await expect(plans.locator(`tr[data-plan="${name}"]`)).toHaveAttribute("data-status", "draft");
  await expect(page.getByTestId("plans-shown")).toHaveAttribute("data-shown", "no");
  const show = await dialog(page, "show-plans");
  await show.getByRole("button", { name: "Show them" }).click();
  await expect(show.locator("p[role=alert]")).toHaveText("No plan is live. Make the plans live first: a draft is never shown.");
  await show.getByRole("button", { name: "Cancel" }).click();

  // A live plan that leaves a gap is refused. Then all three go live.
  const live = async (name: string, change?: (d: Locator) => Promise<void>) => {
    const d = await dialog(page, `change-plan-${name.toLowerCase()}`);
    if (change) await change(d);
    await d.getByTestId("plan-status").click();
    await page.getByRole("option", { name: /^Live/ }).click();
    await d.getByRole("button", { name: "Save the plan" }).click();
    return d;
  };
  await expect(await live("Starter")).toHaveCount(0);
  const gap = await live("Large", async (d) => d.getByLabel("Active players, from").fill("90000"));
  await expect(gap.locator("p[role=alert]")).toContainText("It cannot go live like this.");
  await gap.getByRole("button", { name: "Cancel" }).click();
  await expect(await live("Standard")).toHaveCount(0);
  await expect(await live("Large")).toHaveCount(0);
  await expect(plans.locator('tr[data-plan="Starter"]')).toContainText(`Up to 20${THIN}000`);
  await expect(plans.locator('tr[data-plan="Starter"]')).toContainText(R("15 000.00"));
  await shots(page, "02-plans-hidden");
  expect((await audits("plan.saved", "Londa")).map((a) => a.subject)).toEqual(["Starter", "Standard", "Large"]);

  // The operator's admin: a Billing screen that names no plan and no price. The retention lead has none.
  await admin.page.goto("/billing");
  await expect(admin.page.getByTestId("billing-standing")).toContainText("No terms have been set yet.");
  await expect(admin.page.getByTestId("no-invoices")).toHaveText(`No invoice has been issued to ${OP}.`);
  await expect(admin.page.getByTestId("my-plans")).toHaveCount(0);
  const text = (await admin.page.locator("main").innerText()).replace(/\s/g, " ");
  for (const word of ["Starter", "Standard", "15 000", "28 000", "45 000"]) expect(text, word).not.toContain(word);
  await lead.page.goto("/billing");
  await expect(lead.page.getByText("Billing is for the operator's admins")).toBeVisible();
  await expect(lead.page.getByRole("navigation").getByRole("link", { name: "Billing" })).toHaveCount(0);

  // The database: from an operator's scope Londa's details and the plans can be read and not written.
  expect(await asRole({ org: opId }, "update plans set monthly_cents = 1")).toContain("Only the platform owner changes this.");
  expect(await asRole({ org: opId }, "update platform_config set plans_shown = true")).toContain("Only the platform owner changes this.");
  expect(await asRole({ org: opId }, "delete from plans")).toContain("Only the platform owner changes this.");
  expect(await asRole({ platform: ownerMember, org: platformOrg }, "update plans set monthly_cents = monthly_cents")).toBe("ok 3");
});

test("a pilot of 60 days is started from the operator's page, and its end is never a surprise", async () => {
  const page = owner.page;
  await page.goto(operatorPage());
  const panel = page.getByTestId("operator-billing");
  await expect(panel).toHaveAttribute("data-stage", "none");
  await expect(panel.getByTestId("billing-standing")).toHaveText("No terms have been set yet.");
  const start = await dialog(page, "start-pilot");
  await expect(start.getByLabel("First day")).toHaveValue("2026-12-03");
  await expect(start.getByLabel("Days")).toHaveValue("60");
  await page.screenshot({ path: `${SHOTS}/03-start-pilot.png` });
  await start.getByRole("button", { name: "Start the pilot" }).click();
  await expect(panel).toHaveAttribute("data-stage", "pilot");
  await expect(panel.getByTestId("billing-standing")).toHaveText("On the pilot, free of charge, until the end of Sun 31 Jan 2027: 60 days to go.");
  await expect(panel.getByTestId("pilot-dates")).toContainText("Thu 3 Dec 2026 to the end of Sun 31 Jan 2027.");
  for (const org of [OP, "Londa"]) {
    const started = await audits("pilot.started", org);
    expect(started.map((a) => a.actor), org).toEqual(["Pat Owner"]);
    expect(started[0]!.reason).toContain("A pilot of 60 days, free of charge, from Thu 3 Dec 2026 to the end of Sun 31 Jan 2027.");
  }

  // The admin reads where they stand. No price anywhere, and with 60 days to go no banner.
  await admin.page.goto("/billing");
  await expect(admin.page.getByTestId("billing-standing")).toContainText("On the pilot, free of charge, until the end of Sun 31 Jan 2027: 60 days to go.");
  await expect(admin.page.getByTestId("billing-standing")).toContainText("Nothing is deleted.");
  await expect(admin.page.getByTestId("pilot-banner")).toHaveCount(0);

  // The clockwork counts the active players of the months that have ended: a number, from the operator's own bets.
  const first = await beat("2026-12-03T08:00:00+02:00");
  expect(first.billing).toBe(3);
  expect(await bill("2026-12-03T08:00:30+02:00")).toEqual({ counted: 0, reminded: 0, ended: 0 });
  const usage = await sql<Array<{ month: string; n: number }>>`select month, active_players as n from usage_months where org_id = ${opId} order by month`;
  expect(usage.map((u) => u.month)).toEqual(["2026-09", "2026-10", "2026-11"]);
  const [november] = await sql<Array<{ n: number }>>`
    select count(distinct player_code)::int as n from bets where org_id = ${opId} and placed_at >= '2026-11-01T00:00:00+02:00' and placed_at < '2026-12-01T00:00:00+02:00'`;
  expect(usage[2]!.n).toBe(november!.n);
  expect(november!.n).toBeGreaterThan(50);
  expect((await beat("2026-12-03T08:01:00+02:00")).billing).toBe(0);
  await page.reload();
  const average = Math.round(usage.reduce((sum, u) => sum + u.n, 0) / 3);
  await expect(panel.getByTestId("billing-usage")).toContainText(`${average}, the average of the 3 months counted. That is the Starter plan.`);
  // The platform owner is given the count and has no way to the players behind it.
  expect(await asRole({ platform: ownerMember, org: platformOrg }, `select * from usage_months where org_id = '${opId}'`)).toBe("ok 3");
  expect(await asRole({ platform: ownerMember, org: platformOrg }, `select * from bets where org_id = '${opId}'`)).toBe("ok 0");

  // Reminders at 14, 7 and 1 days, each once, to the operator's admin and to the platform owner.
  expect((await bill("2027-01-17T09:00:00+02:00")).reminded).toBe(0);
  expect((await bill("2027-01-18T09:00:00+02:00")).reminded).toBe(1);
  expect(await bill("2027-01-18T09:01:00+02:00")).toEqual({ counted: 0, reminded: 0, ended: 0 });
  let sent = await mail();
  expect(sent.map((m) => m.to).sort()).toEqual(["admin@second.test", "info@londaza.com"]);
  const toAdmin = sent.find((m) => m.to === "admin@second.test")!;
  expect(toAdmin.subject).toBe(`${OP}: the Londa pilot ends in 14 days`);
  expect(toAdmin.body).toContain("runs until the end of Sun 31 Jan 2027");
  expect(toAdmin.body).toContain("Nothing is deleted.");
  expect(toAdmin.body).toContain(`${BASE}/billing`);
  // The retention lead is not written to about money.
  expect(sent.some((m) => m.to === "lead@second.test")).toBe(false);
  expect((await bill("2027-01-25T09:00:00+02:00")).reminded).toBe(1);
  expect((await bill("2027-01-31T09:00:00+02:00")).reminded).toBe(1);
  // (Looking from January, the clockwork also counted December. The test's clock goes back now, so that count is set aside.)
  await sql`delete from usage_months where org_id = ${opId} and month > '2026-11'`;
  sent = await mail();
  expect(sent.filter((m) => m.to === "admin@second.test").map((m) => m.subject)).toEqual([`${OP}: the Londa pilot ends in 14 days`, `${OP}: the Londa pilot ends in 7 days`, `${OP}: the Londa pilot ends in 1 day`]);
  for (const org of [OP, "Londa"]) expect((await audits("pilot.reminded", org)).map((a) => a.actor), org).toEqual(["Londa", "Londa", "Londa"]);

  // The owner moves the last day nearer. In its last two weeks the admin sees the end on every screen. The lead does not.
  const sooner = await dialog(page, "extend-pilot");
  await sooner.getByLabel("New last day").fill("2026-12-10");
  await sooner.getByRole("button", { name: "Save the new last day" }).click();
  await expect(sooner.locator("p[role=alert]")).toHaveText("Say why. The operator reads this.");
  await sooner.getByLabel(/Why/).fill("Agreed with Thabo on the phone: a one-week trial first.");
  await sooner.getByRole("button", { name: "Save the new last day" }).click();
  await expect(panel.getByTestId("billing-standing")).toHaveText("On the pilot, free of charge, until the end of Thu 10 Dec 2026: 8 days to go.");
  expect((await audits("pilot.extended"))[0]!.reason).toBe("The pilot now runs to the end of Thu 10 Dec 2026 (it was Sun 31 Jan 2027). Agreed with Thabo on the phone: a one-week trial first.");
  await admin.page.goto("/desk");
  await expect(admin.page.getByTestId("pilot-banner")).toContainText("The pilot ends on Thu 10 Dec 2026, in 8 days. After that Londa is read-only until terms are agreed.");
  await admin.page.screenshot({ path: `${SHOTS}/04-pilot-banner.png` });
  await lead.page.goto("/desk");
  await expect(lead.page.getByTestId("pilot-banner")).toHaveCount(0);
  await page.goto("/platform/billing");
  await expect(page.getByTestId("billing-needs")).toContainText(`${OP}: the pilot ends on Thu 10 Dec 2026, in 8 days.`);
  await shots(page, "05-billing-overview-pilot");
});

test("when the pilot ends the operator is read-only: everything is read, nothing is changed, and the database holds the line", async () => {
  test.setTimeout(240_000);
  // Before: the admin works in full, and the outside system is answered.
  expect((await fetch(`${BASE}/api/v1/promotable?player=${aPlayer}`, { headers: { authorization: `Bearer ${crmKey}` } })).status).toBe(200);
  const before: Record<string, number> = {};
  const counted = ["players", "bets", "imports", "runs", "locks", "flags", "packs", "promo_lists", "audit_log"];
  for (const t of counted) before[t] = (await sql.unsafe(`select count(*)::int as n from ${t} where org_id = '${opId}'`))[0]!.n as number;

  // Time passes: the pilot's last day is behind us. (The server's clock is pinned, so the end is moved to before it.)
  await sql`update billing set pilot_ends_at = '2026-12-03T00:00:00+02:00', pilot_started_at = '2026-10-04T00:00:00+02:00' where org_id = ${opId}`;
  // From that moment, before the clockwork has even written it down, the operator is read-only.
  const page = admin.page;
  await page.goto("/desk");
  await expect(page.getByTestId("read-only-banner")).toContainText("Londa is read-only. The pilot has ended. To carry on, speak to Londa.");

  // The clockwork writes it down once, tells the admin and the owner, and says so in both audit logs.
  expect(await bill("2026-12-03T08:00:00+02:00")).toEqual({ counted: 0, reminded: 0, ended: 1 });
  expect(await bill("2026-12-03T08:01:00+02:00")).toEqual({ counted: 0, reminded: 0, ended: 0 });
  const [row] = await sql`select stage, stage_before, read_only_reason, changed_by_label from billing where org_id = ${opId}`;
  expect({ ...row }).toEqual({ stage: "read_only", stage_before: "pilot", read_only_reason: "The pilot has ended. To carry on, speak to Londa.", changed_by_label: "Londa" });
  for (const org of [OP, "Londa"]) {
    const log = await audits("pilot.ended", org);
    expect(log.map((a) => a.actor), org).toEqual(["Londa"]);
    expect(log[0]!.reason).toBe("The pilot ended on Wed 2 Dec 2026. Londa is read-only from here. Nothing is deleted.");
  }
  const told = (await mail()).slice(-2);
  expect(told.map((m) => m.to).sort()).toEqual(["admin@second.test", "info@londaza.com"]);
  expect(told.find((m) => m.to === "admin@second.test")!.subject).toBe(`${OP}: the Londa pilot has ended. Londa is read-only`);
  expect(told.find((m) => m.to === "info@londaza.com")!.body).toContain("Nothing was deleted. Give it more time, or agree terms, on the operator's page.");

  // Everything is still read: every screen the admin had opens, with the banner, and none fails.
  for (const path of ["/desk", "/keep", "/protect", "/lists", "/players", `/players/${aPlayer}`, "/consent", "/exclusions", "/sent", "/evidence", "/audit", "/imports", "/connectors", "/rules", "/team", "/settings", "/requests", "/billing"]) {
    const response = await page.goto(path);
    expect(response!.status(), path).toBe(200);
    await expect(page.getByTestId("read-only-banner"), path).toBeVisible();
    await expect(page.getByText("is not part of your role"), path).toHaveCount(0);
    await expect(page.getByText("are not part of your role"), path).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Something went wrong" }), path).toHaveCount(0);
  }
  await expect(page.getByTestId("billing-standing")).toContainText("Read-only since Thu 3 Dec 2026. The pilot has ended. To carry on, speak to Londa.");
  await shots(page, "06-read-only-billing");
  // The rail is as it was: nothing has been taken out of sight.
  for (const name of ["Promo lists", "Imports", "Connectors", "Rules", "Team", "Settings", "Billing"]) await expect(page.getByRole("navigation").first().getByRole("link", { name, exact: true })).toBeVisible();

  // And downloaded: the audit log leaves as a file.
  await page.goto("/audit");
  const file = await downloadAs(page, "audit-export", "csv");
  expect(file.suggestedFilename()).toMatch(/\.csv$/);

  // Nothing is changed. Settings, Team, Rules and Connectors are shown with every control switched off.
  await page.goto("/settings");
  await expect(page.getByTestId("held")).toBeVisible();
  await expect(page.getByTestId("make-key")).toBeDisabled();
  for (const button of await page.getByTestId("held").getByRole("button").all()) await expect(button).toBeDisabled();
  await shots(page, "07-read-only-settings");
  await page.goto("/team");
  for (const button of await page.getByTestId("held").getByRole("button").all()) await expect(button).toBeDisabled();
  await page.goto("/rules");
  for (const button of await page.getByTestId("held").getByRole("button").all()) await expect(button).toBeDisabled();
  // Nothing new is started: no import, no list, and the Desk does not offer one.
  await page.goto("/imports");
  await expect(page.getByRole("link", { name: "Import files" })).toHaveCount(0);
  await page.goto("/lists");
  await expect(page.getByRole("link", { name: "Build a list" })).toHaveCount(0);
  await page.goto("/imports/new");
  await expect(page.getByText("Imports is not part of your role")).toBeVisible();
  await page.goto("/lists/new");
  await expect(page.getByText("Promo lists is not part of your role")).toBeVisible();
  const upload = await page.request.post("/api/imports/upload", { multipart: { kind: "players", file: { name: "players.csv", mimeType: "text/csv", buffer: Buffer.from("player_code\nX1\n") } } });
  expect(upload.status()).toBe(403);
  // A player's page is read, and offers no work to record.
  await page.goto(`/players/${aPlayer}`);
  await expect(page.getByRole("button", { name: /Record|Log a contact|Release|Place/ })).toHaveCount(0);
  await shots(page, "08-read-only-player");
  // The retention lead reads Keep, and is told who knows more.
  await lead.page.goto("/keep");
  await expect(lead.page.getByTestId("read-only-banner")).toContainText("Your operator admin knows more.");

  // The outside system is still answered, as before.
  const asked = await fetch(`${BASE}/api/v1/promotable?player=${aPlayer}`, { headers: { authorization: `Bearer ${crmKey}` } });
  expect(asked.status).toBe(200);
  expect(typeof (await asked.json()).promotable).toBe("boolean");

  // The database holds the line by itself, whatever a screen does: nothing comes in, goes out, is recorded or changed.
  const REFUSED = "This operator is read-only. Nothing new is taken in, recorded or sent out.";
  // The rule speaks before anything else about the row is looked at, so a row with nothing but its operator is enough to ask.
  for (const t of ["imports", "runs", "connector_files", "api_keys", "promo_lists", "sends", "actions", "contacts", "assignments", "locks", "rule_sets"]) {
    expect(await asRole({ org: opId }, `insert into ${t} (org_id) values ('${opId}')`), `a new row in ${t}`).toContain(REFUSED);
  }
  for (const t of ["promo_lists", "locks", "rule_sets"]) {
    const n = (await sql.unsafe(`select count(*)::int as n from ${t} where org_id = '${opId}'`))[0]!.n as number;
    if (n > 0) expect(await asRole({ org: opId }, `update ${t} set org_id = org_id where org_id = '${opId}'`), `a change in ${t}`).toContain(REFUSED);
  }
  // Its own standing is not the operator's to change: the database gives it nothing to update.
  expect(await asRole({ org: opId }, `update billing set stage = 'paying', monthly_cents = 1 where org_id = '${opId}'`)).toBe("ok 0");
  expect(await asRole({ org: opId }, `delete from billing where org_id = '${opId}'`)).toBe("ok 0");
  // Reading is untouched, and the audit log is still written.
  expect(await asRole({ org: opId }, `select * from players where org_id = '${opId}'`)).toBe("ok 300");

  // Nothing was deleted, and nothing was added but audit entries.
  for (const t of counted.filter((x) => x !== "audit_log")) expect((await sql.unsafe(`select count(*)::int as n from ${t} where org_id = '${opId}'`))[0]!.n, t).toBe(before[t]);
  expect((await sql.unsafe(`select count(*)::int as n from audit_log where org_id = '${opId}'`))[0]!.n).toBeGreaterThan(before.audit_log!);

  // The owner sees it waiting, and gives the pilot more time. The operator works in full again at once.
  await owner.page.goto("/platform/billing");
  await expect(owner.page.getByTestId("billing-needs")).toContainText(`${OP} is read-only. The pilot has ended. To carry on, speak to Londa.`);
  await owner.page.goto(operatorPage());
  const panel = owner.page.getByTestId("operator-billing");
  await expect(panel).toHaveAttribute("data-stage", "read_only");
  await expect(panel.getByTestId("billing-standing")).toContainText("Read-only since");
  await owner.page.waitForLoadState("networkidle");
  await shots(owner.page, "09-operator-read-only");
  const more = await dialog(owner.page, "extend-pilot");
  await expect(more.getByRole("heading", { name: "Give the pilot more time" })).toBeVisible();
  await more.getByLabel("New last day").fill("2026-12-31");
  await more.getByLabel(/Why/).fill("Thabo asked for the rest of December to finish the trial with his team.");
  await more.getByRole("button", { name: "Save the new last day" }).click();
  await expect(panel).toHaveAttribute("data-stage", "pilot");
  expect((await audits("pilot.extended")).at(-1)!.reason).toContain("It was read-only and works in full again.");
  await page.goto("/settings");
  await expect(page.getByTestId("read-only-banner")).toHaveCount(0);
  await expect(page.getByTestId("held")).toHaveCount(0);
  await expect(page.getByTestId("make-key")).toBeEnabled();
  await page.goto("/imports");
  await expect(page.getByRole("link", { name: "Import files" })).toBeVisible();
  expect(await asRole({ org: opId }, `insert into rule_sets (org_id) values ('${opId}')`)).not.toContain("read-only");
  expect(await asRole({ org: opId }, `update locks set org_id = org_id where org_id = '${opId}'`)).toMatch(/^ok \d+$/);
});

test("terms are agreed, and the operator is invoiced by EFT and paid, with no change to the code", async () => {
  test.setTimeout(240_000);
  const page = owner.page;
  await page.goto(operatorPage());
  const panel = page.getByTestId("operator-billing");

  // Terms: the Starter plan at its own price, 40% off to November 2027, and a setup fee once.
  const terms = await dialog(page, "set-paying");
  await terms.getByRole("button", { name: "Save the terms" }).click();
  await expect(terms.locator("p[role=alert]")).toHaveText("Say what was agreed, and with whom. The operator reads this.");
  await terms.getByLabel(/Discount, percent/).fill("40");
  await terms.getByLabel(/Its last month/).fill("2027-11");
  await terms.getByLabel(/Setup fee/).fill("10000");
  await terms.getByLabel(/What was agreed/).fill("Founding price, agreed with the director by email on 3 December 2026.");
  await page.screenshot({ path: `${SHOTS}/10-agree-terms.png` });
  await terms.getByRole("button", { name: "Save the terms" }).click();
  await expect(panel).toHaveAttribute("data-stage", "paying");
  await expect(panel.getByTestId("billing-terms")).toContainText(`${R("15 000.00")} a month before VAT, on the Starter plan, less 40% to November 2027, and a setup fee of ${R("10 000.00")} once.`);
  for (const org of [OP, "Londa"]) expect((await audits("billing.terms_set", org))[0]!.reason, org).toContain("The pilot is over. Founding price, agreed with the director by email on 3 December 2026.");
  await page.goto("/platform/billing");
  await expect(page.getByTestId("billing-needs")).toContainText(`${OP}: no invoice has been drawn up for December 2026.`);

  // A draft for December, drawn from the terms. The operator sees nothing of it.
  await page.goto(operatorPage());
  const draw = await dialog(page, "draft-invoice");
  await draw.getByRole("button", { name: "Draw it up" }).click();
  await expect(page).toHaveURL(/\/platform\/billing\/invoices\/[0-9a-f-]{36}$/);
  decemberId = page.url().split("/").pop()!;
  const sheet = page.getByTestId("invoice-sheet");
  await expect(sheet).toHaveAttribute("data-status", "draft");
  const lines = sheet.getByTestId("invoice-lines").locator("tbody tr");
  await expect(lines).toHaveCount(3);
  await expect(lines.nth(0)).toContainText("Setup, once");
  await expect(lines.nth(1)).toContainText("Londa, Starter plan, December 2026");
  await expect(lines.nth(2)).toContainText("Less 40%, as agreed, to November 2027");
  await expect(lines.nth(2)).toContainText(`-${R("6 000.00")}`);
  await expect(sheet.getByTestId("invoice-total")).toHaveText(R("19 000.00"));
  await expect(sheet).toContainText("No VAT is charged.");
  await expect(page.getByTestId("issue-blockers")).toContainText("Who is invoiced: Company name");
  await expect(page.getByTestId("issue-invoice")).toHaveCount(0);
  await admin.page.goto("/billing");
  await expect(admin.page.getByTestId("no-invoices")).toBeVisible();
  await admin.page.goto(`/billing/invoices/${decemberId}`);
  await expect(admin.page.getByText("No such invoice")).toBeVisible();
  expect(await asRole({ org: opId }, `select * from invoices where org_id = '${opId}'`)).toBe("ok 0");

  // Who is invoiced, on the operator's page. And Londa registers for VAT: the draft follows.
  await page.goto(operatorPage());
  const buyer = await dialog(page, "save-buyer");
  await buyer.getByLabel("Company name").fill("Second Bookmaker (Pty) Ltd");
  await buyer.getByLabel("Address").fill("2 Sample Road, Sampletown, 0000");
  await buyer.getByLabel(/Email for invoices/).fill("accounts@second.test");
  await buyer.getByRole("button", { name: "Save", exact: true }).click();
  await expect(panel.getByTestId("billing-buyer")).toContainText("Second Bookmaker (Pty) Ltd");
  await page.goto("/platform/billing/londa");
  await page.getByLabel(/VAT number/).fill("4000000000");
  await page.getByTestId("save-londa").click();
  await expect(page.getByTestId("londa-state")).toContainText("Complete. Londa can issue invoices, with VAT.");
  await page.goto(`/platform/billing/invoices/${decemberId}`);
  await expect(sheet.getByRole("heading", { name: "Tax invoice" })).toBeVisible();
  await expect(sheet.getByTestId("invoice-vat")).toHaveText(R("2 850.00"));
  await expect(sheet.getByTestId("invoice-total")).toHaveText(R("21 850.00"));

  // A line is changed by hand before it goes out.
  await page.getByLabel("Line 1").fill("Setup and first import, once");
  await page.getByTestId("save-lines").click();
  await expect(page.getByTestId("action-done")).toHaveText("Saved.");
  await expect(lines.nth(0)).toContainText("Setup and first import, once");
  await shots(page, "11-invoice-draft");

  // Issued: it takes the first number, the last day to pay follows Londa's terms, and both sides are told.
  const issue = await dialog(page, "issue-invoice");
  await expect(issue.getByLabel("Last day to pay")).toHaveValue("2026-12-17");
  await issue.getByRole("button", { name: "Issue it" }).click();
  await expect(sheet).toHaveAttribute("data-status", "issued");
  await expect(sheet.getByTestId("invoice-number")).toHaveText("INV-000001");
  await expect(sheet.getByTestId("invoice-reference")).toHaveText("INV-000001");
  await expect(sheet).toContainText("To be paid by Thu 17 Dec 2026");
  await shots(page, "12-invoice-issued");
  for (const org of [OP, "Londa"]) {
    const issued = await audits("invoice.issued", org);
    expect(issued.map((a) => [a.actor, a.subject]), org).toEqual([["Pat Owner", "INV-000001"]]);
    expect(issued[0]!.reason).toBe(`Invoice INV-000001 was issued to ${OP}: ${R("21 850.00")}, of which VAT ${R("2 850.00")}, to be paid by EFT by Thu 17 Dec 2026. 2 people were told.`);
  }
  const letters = (await mail()).filter((m) => m.subject === `${OP}: invoice INV-000001 from Londa`);
  expect(letters.map((m) => m.to).sort()).toEqual(["accounts@second.test", "admin@second.test"]);
  expect(letters[0]!.body).toContain(`${BASE}/billing/invoices/${decemberId}`);

  // An issued invoice says what it said. The database refuses a change even from the platform owner's own scope.
  const mine = { platform: ownerMember, org: platformOrg };
  expect(await asRole(mine, `update invoices set total_cents = 1, subtotal_cents = 1, vat_cents = 0 where id = '${decemberId}'`)).toContain("An issued invoice is not changed. Make it void and draw up another.");
  expect(await asRole(mine, `update invoices set number = 'INV-000009' where id = '${decemberId}'`)).toContain("An issued invoice is not changed.");
  expect(await asRole(mine, `update invoices set status = 'draft' where id = '${decemberId}'`)).toContain("An issued invoice does not become a draft again.");
  expect(await asRole(mine, `delete from invoices where id = '${decemberId}'`)).toContain("An issued invoice is never removed.");
  expect(await asRole({ org: opId }, `update invoices set status = 'paid' where id = '${decemberId}'`)).toBe("ok 0");

  // The operator's admin reads it, with where to pay and the reference to use. The lead cannot.
  await admin.page.goto("/billing");
  const row = admin.page.getByTestId("my-invoices").locator("tbody tr");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("INV-000001");
  await expect(row).toContainText(R("21 850.00"));
  await expect(row).toContainText("To be paid by Thu 17 Dec 2026");
  await expect(admin.page.getByTestId("billing-owed")).toHaveText(`${R("21 850.00")} is owed on 1 invoice.`);
  await shots(admin.page, "13-operator-billing");
  await row.getByRole("link", { name: "INV-000001" }).click();
  const theirs = admin.page.getByTestId("invoice-sheet");
  await expect(theirs.getByTestId("invoice-pay")).toContainText("Sample Bank");
  await expect(theirs.getByTestId("invoice-pay")).toContainText("0000000001");
  await expect(theirs.getByTestId("invoice-reference")).toHaveText("INV-000001");
  await expect(theirs).toContainText("Second Bookmaker (Pty) Ltd");
  await expect(theirs).toContainText("VAT number: 4000000000");
  await shots(admin.page, "14-operator-invoice");
  expect((await audits("invoice.opened")).map((a) => [a.actor, a.subject])).toEqual([["Thabo L", "INV-000001"]]);
  await lead.page.goto(`/billing/invoices/${decemberId}`);
  await expect(lead.page.getByText("Invoices are for the operator's admins")).toBeVisible();

  // Londa changes its bank. The invoice already out still shows where it said to pay.
  await page.goto("/platform/billing/londa");
  await page.getByLabel("Account number").fill("0000000002");
  await page.getByTestId("save-londa").click();
  await expect(page.getByTestId("action-done")).toContainText("Saved.");
  await admin.page.reload();
  await expect(theirs.getByTestId("invoice-pay")).toContainText("0000000001");

  // A second invoice for the same month is refused. January's carries no setup fee: it is charged once.
  await page.goto(operatorPage());
  const again = await dialog(page, "draft-invoice");
  await again.getByRole("button", { name: "Draw it up" }).click();
  await expect(again.locator("p[role=alert]")).toHaveText("There is an invoice for December 2026 already.");
  await again.getByTestId("invoice-period").click();
  await page.getByRole("option", { name: "January 2027" }).click();
  await again.getByRole("button", { name: "Draw it up" }).click();
  await expect(page).toHaveURL(/\/platform\/billing\/invoices\/[0-9a-f-]{36}$/);
  const januaryId = page.url().split("/").pop()!;
  expect(januaryId).not.toBe(decemberId);
  await expect(lines).toHaveCount(2);
  await expect(sheet.getByTestId("invoice-total")).toHaveText(R("10 350.00"));
  const issue2 = await dialog(page, "issue-invoice");
  await issue2.getByRole("button", { name: "Issue it" }).click();
  await expect(sheet.getByTestId("invoice-number")).toHaveText("INV-000002");

  // January's was a mistake: void, with its reason, and its number is never used again.
  const kill = await dialog(page, "void-invoice");
  await kill.getByLabel(/Why/).fill("Issued a month early by mistake. January will be invoiced in January.");
  await kill.getByRole("button", { name: "Make it void" }).click();
  await expect(sheet).toHaveAttribute("data-status", "void");
  await expect(sheet.getByTestId("invoice-void")).toContainText("This invoice is void and is not to be paid. Issued a month early by mistake.");
  await expect(page.getByTestId("mark-paid")).toHaveCount(0);
  expect(await asRole(mine, `update invoices set status = 'issued' where id = '${januaryId}'`)).toContain("A void invoice stays void.");
  await admin.page.goto("/billing");
  await expect(admin.page.getByTestId("my-invoices").locator('tr[data-status="void"]')).toContainText("Void");
  await expect(admin.page.getByTestId("billing-owed")).toHaveText(`${R("21 850.00")} is owed on 1 invoice.`);

  // The money arrives. The owner records what the statement showed, and the operator sees it paid.
  await page.goto(`/platform/billing/invoices/${decemberId}`);
  const paid = await dialog(page, "mark-paid");
  await expect(paid.getByLabel("The day the money arrived")).toHaveValue("2026-12-03");
  await paid.getByRole("button", { name: "Record it" }).click();
  await expect(paid.locator("p[role=alert]")).toHaveText("Say what the bank statement showed: the reference and the amount.");
  await paid.getByLabel(/What the statement showed/).fill("INV-000001, R21 850.00, from Second Bookmaker.");
  await paid.getByRole("button", { name: "Record it" }).click();
  await expect(sheet).toHaveAttribute("data-status", "paid");
  await expect(sheet.getByTestId("invoice-status")).toHaveText("Paid on Thu 3 Dec 2026");
  for (const org of [OP, "Londa"]) expect((await audits("invoice.paid", org))[0]!.reason, org).toBe(`Invoice INV-000001 (${R("21 850.00")}) was paid on Thu 3 Dec 2026. On the statement: INV-000001, R21 850.00, from Second Bookmaker.`);
  await admin.page.reload();
  await expect(admin.page.getByTestId("billing-owed")).toHaveText("Nothing is owed.");
  await expect(admin.page.getByTestId("my-invoices").locator('tr[data-status="paid"]')).toContainText("Paid Thu 3 Dec 2026");

  // Recorded against the wrong invoice? It is taken back, on the record, and recorded again.
  const back = await dialog(page, "mark-unpaid");
  await back.getByLabel(/Why/).fill("Checking that a payment can be taken back when it was recorded by mistake.");
  await back.getByRole("button", { name: "Take it back" }).click();
  await expect(sheet).toHaveAttribute("data-status", "issued");
  expect(await audits("invoice.unpaid")).toHaveLength(1);

  // Its last day to pay goes by with nothing recorded: late, for the owner and for the operator.
  await sql`update invoices set due_day = '2026-12-01' where id = ${decemberId}`;
  await page.goto("/platform/billing");
  await expect(page.getByTestId("billing-needs")).toContainText(`${OP}: invoice INV-000001 for ${R("21 850.00")} was to be paid by Tue 1 Dec 2026 and is not marked paid.`);
  await expect(page.locator(`[data-testid=billing-operators] tr[data-operator="${OP}"]`)).toContainText("1 invoice is late");
  await shots(page, "15-billing-overview-late");
  await admin.page.reload();
  await expect(admin.page.getByTestId("my-invoices").locator('tr[data-status="issued"]')).toContainText("Late: was to be paid by Tue 1 Dec 2026");
  await page.goto(`/platform/billing/invoices/${decemberId}`);
  const paid2 = await dialog(page, "mark-paid");
  await paid2.getByLabel(/What the statement showed/).fill("INV-000001, R21 850.00, from Second Bookmaker.");
  await paid2.getByRole("button", { name: "Record it" }).click();
  await expect(sheet).toHaveAttribute("data-status", "paid");
  await page.goto("/platform/billing");
  await expect(page.locator('[data-testid=billing-invoices] tbody tr')).toHaveCount(2);
  await expect(page.locator(`[data-testid=billing-operators] tr[data-operator="${OP}"]`)).toContainText("Nothing");
});

test("the plans are shown to operators only when the owner says so, and an operator is made read-only and restored by hand", async () => {
  const page = owner.page;
  // Hidden until now: the admin's Billing names no plan.
  await admin.page.goto("/billing");
  await expect(admin.page.getByTestId("my-plans")).toHaveCount(0);

  await page.goto("/platform/billing/plans");
  await expect(page.getByTestId("plans-table").locator('tr[data-plan="Starter"]')).toContainText("1");
  const show = await dialog(page, "show-plans");
  await show.getByRole("button", { name: "Show them" }).click();
  await expect(page.getByTestId("plans-shown")).toHaveAttribute("data-shown", "yes");
  await shots(page, "16-plans-shown");
  await admin.page.reload();
  const theirs = admin.page.getByTestId("my-plans");
  await expect(theirs.locator("tbody tr")).toHaveCount(3);
  await expect(theirs.locator('tr[data-plan="Starter"]')).toContainText("Yours");
  await expect(theirs.locator('tr[data-plan="Large"]')).toContainText(R("45 000.00"));
  await admin.page.screenshot({ path: `${SHOTS}/17-operator-plans-shown.png`, fullPage: true });
  // Shown, the last live plan cannot be taken away from under the operators.
  await page.getByTestId("hide-plans").click();
  await expect(page.getByTestId("plans-shown")).toHaveAttribute("data-shown", "no");
  await admin.page.reload();
  await expect(admin.page.getByTestId("my-plans")).toHaveCount(0);
  expect((await audits("plans.shown", "Londa")).length).toBe(1);
  expect((await audits("plans.hidden", "Londa")).length).toBe(1);

  // Read-only by the owner's hand, with the reason on every screen. Then restored to the terms agreed.
  await page.goto(operatorPage());
  const panel = page.getByTestId("operator-billing");
  const hold = await dialog(page, "make-read-only");
  await hold.getByLabel(/Why/).fill("The December invoice is 30 days late. Agreed with the director to pause until it is settled.");
  await hold.getByRole("button", { name: "Make read-only" }).click();
  await expect(panel).toHaveAttribute("data-stage", "read_only");
  await admin.page.goto("/desk");
  await expect(admin.page.getByTestId("read-only-banner")).toContainText("The December invoice is 30 days late. Agreed with the director to pause until it is settled.");
  await shots(admin.page, "18-read-only-desk");
  expect((await fetch(`${BASE}/api/v1/promotable?player=${aPlayer}`, { headers: { authorization: `Bearer ${crmKey}` } })).status).toBe(200);
  // A Monday goes by: the email is passed over, and the log says why.
  await beat("2026-12-07T07:00:00+02:00");
  expect((await audits("weekly.sent")).at(-1)!.reason).toContain("was not written: the operator is read-only");
  const restore = await dialog(page, "restore-operator");
  await expect(restore).toContainText("It goes back to paying, on the terms agreed.");
  await restore.getByLabel(/Why/).fill("The December invoice was paid in full this morning.");
  await restore.getByRole("button", { name: "Restore" }).click();
  await expect(panel).toHaveAttribute("data-stage", "paying");
  await admin.page.reload();
  await expect(admin.page.getByTestId("read-only-banner")).toHaveCount(0);
  for (const org of [OP, "Londa"]) {
    expect((await audits("billing.read_only", org)).map((a) => a.actor), org).toEqual(["Pat Owner"]);
    expect((await audits("billing.restored", org))[0]!.reason, org).toBe("Works in full again, on the terms agreed. The December invoice was paid in full this morning.");
  }

  // Someone who is not the platform owner reaches none of it.
  await admin.page.goto("/platform/billing");
  await expect(admin.page.getByText("Plans and billing are for the platform owner")).toBeVisible();
  await admin.page.goto(`/platform/billing/invoices/${decemberId}`);
  await expect(admin.page.getByText("Plans and billing are for the platform owner")).toBeVisible();
});

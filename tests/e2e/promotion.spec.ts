// The operator chooses what it promotes (ROADMAP.md Phase 10A.6). Sport, horse racing and lucky
// numbers are the operator admin's own switches. A casino product or virtual sports is asked for,
// granted by the platform owner, and only then switched on. Every step is in the audit log with
// who did it, and a list for a product that is not promoted is refused and recorded.

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-10a";
const sql = postgres(DB, { max: 1 });
let orgId: string;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  orgId = (await importSmallSample("test-results/promotion-sample")).orgId;
});

test.afterAll(async () => {
  await sql.end();
});

async function signInAs(page: Page, name: string, role: string) {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: new RegExp(name) }).click();
  await expect(page.getByTestId("current-role")).toHaveText(role);
}

const row = (page: Page, product: string) => page.locator(`[data-testid="promo-product"][data-product="${product}"]`);

async function flip(page: Page, product: string, on: boolean) {
  await row(page, product).getByTestId("promo-switch").click();
  await expect(row(page, product)).toHaveAttribute("data-on", String(on));
}

async function note(page: Page, button: ReturnType<Page["getByTestId"]>, text: string, save: string) {
  await button.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: /Note/ }).fill(text);
  await dialog.getByRole("button", { name: save }).click();
  await expect(dialog).toBeHidden();
}

const audit = (action: string) => sql`select actor_label, subject_type, subject_id, reason, meta from audit_log where action = ${action} order by id`;

test("the operator admin switches its own products, and a list for one switched off is refused", async ({ page }) => {
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/settings");
  const panel = page.getByTestId("promo-settings");
  await expect(panel).toBeVisible();
  for (const p of ["sports", "horse_racing", "lucky_numbers"]) await expect(row(page, p)).toHaveAttribute("data-on", "true");
  for (const p of ["virtual_sports", "slots", "live_casino", "table_games", "crash_instant"]) {
    await expect(row(page, p)).toHaveAttribute("data-on", "false");
    await expect(row(page, p).getByTestId("ask-promote")).toBeVisible();
    await expect(row(page, p).getByTestId("promo-switch")).toHaveCount(0);
  }
  await panel.screenshot({ path: `${SHOTS}/16-promo-settings.png` });

  await flip(page, "horse_racing", false);
  await expect(row(page, "horse_racing").getByTestId("promo-state")).toHaveText("Not promoted");
  const [changed] = await audit("settings.changed");
  expect(changed).toMatchObject({ actor_label: "Lerato P" });

  await signInAs(page, "Sipho D", "Retention lead");
  await page.goto("/lists/new?source=all&product=horse_racing");
  await expect(page.getByTestId("product-refused")).toContainText("does not promote horse racing. An operator admin can switch it on in Settings.");
  const refused = (await audit("access.refused")).filter((r) => (r.meta as { refused?: string }).refused === "promo_product");
  expect(refused.at(-1)).toMatchObject({ actor_label: "Sipho D", meta: { product: "horse_racing" } });

  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/settings");
  await flip(page, "horse_racing", true);
});

test("a casino product cannot be switched on by anyone without the platform owner's grant", async () => {
  const { switchPromo } = await import("@/lib/guard/promo-store");
  const tried = await switchPromo(orgId, "slots", true);
  expect(tried).toMatchObject({ ok: false });
  const [org] = await sql`select promo_products from orgs where id = ${orgId}`;
  expect((org!.promo_products as { on: string[] }).on).not.toContain("slots");
});

test("asked, granted, switched on, and used", async ({ page }) => {
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/settings");
  await note(page, row(page, "slots").getByTestId("ask-promote"), "A slots tournament for players who already play slots.", "Send to the platform owner");
  await expect(row(page, "slots").getByTestId("promo-state")).toContainText("Waiting for the platform owner");
  const [made] = await audit("request.made");
  expect(made).toMatchObject({ actor_label: "Lerato P", subject_type: "promotion", subject_id: "Slots" });

  // Granted is not switched on: a slots list is still refused. (The operator's page in the platform
  // console needs a signed-in platform owner; accounts.spec.ts takes a grant back there.)
  await signInAs(page, "Ayanda N", "Platform owner");
  await page.goto("/requests");
  const card = page.locator('[data-testid="request"][data-status="pending"][data-kind="promote_product"]');
  await expect(card).toContainText("Promotion of Slots");
  await expect(card.getByTestId("legal-open")).toContainText("Legal question 5, on promoting casino games, is still with the attorney.");
  await note(page, card.getByTestId("grant-request"), "Granted for the sample operator while the attorney's answer is awaited.", "Grant the request");
  const [granted] = await sql`select promo_products from orgs where id = ${orgId}`;
  expect(granted!.promo_products).toEqual({ on: ["sports", "horse_racing", "lucky_numbers"], granted: ["slots"] });

  await signInAs(page, "Sipho D", "Retention lead");
  await page.goto("/lists/new?source=all&product=slots");
  await expect(page.getByTestId("product-refused")).toContainText("An operator admin can switch it on in Settings.");

  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/settings");
  await expect(row(page, "slots").getByTestId("promo-state")).toHaveText("Granted by the platform owner. Not switched on");
  await flip(page, "slots", true);
  await expect(row(page, "slots").getByTestId("promo-state")).toHaveText("Promoted. Granted by the platform owner");

  // Now the list is built, and those who play nothing promoted are still held back.
  await signInAs(page, "Sipho D", "Retention lead");
  await page.goto("/lists/new?source=all&product=slots");
  await expect(page.getByTestId("product-refused")).toHaveCount(0);
  await expect(page.getByTestId("list-sentence")).toContainText("slots");
  await expect(page.getByTestId("list-preview")).toBeVisible();
  const [slots] = await sql`select count(*)::int as n from player_facts where org_id = ${orgId} and products && array['slots']`;
  expect(slots!.n).toBeGreaterThan(0);

  const actions = (await sql`select action, actor_label from audit_log where action in ('request.made', 'request.granted', 'settings.changed') order by id`).map((r) => `${r.action} ${r.actor_label}`);
  // Switched off, on, asked, granted, switched on: each with who did it.
  expect(actions).toEqual(["settings.changed Lerato P", "settings.changed Lerato P", "request.made Lerato P", "request.granted Ayanda N", "settings.changed Lerato P"]);
});

test("the promotion panel holds at 360px and in the dark theme", async ({ page }) => {
  await signInAs(page, "Lerato P", "Operator admin");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/settings");
  await expect(page.getByTestId("promo-settings")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.getByTestId("promo-settings").screenshot({ path: `${SHOTS}/17-promo-settings-360.png` });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => localStorage.setItem("londa-theme", "dark"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByTestId("promo-settings").screenshot({ path: `${SHOTS}/18-dark-promo-settings.png` });
});

// States every screen has (DESIGN.md 9, ROADMAP.md Phase 9): empty, stale and read-only, on
// every route. Loading is a skeleton shaped like the screen (components/ui/Skeletons.tsx). Blocked and error are covered where
// the rule lives (lock.spec, trust.spec, platform.spec) and by the walk.

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-9";
const sql = postgres(DB, { max: 1 });

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  resetDb();
});

test.afterAll(async () => {
  await sql.end();
});

async function signInAs(page: Page, name: string) {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: new RegExp(name) }).click();
  await page.waitForLoadState("networkidle");
}

const BUG_WORDS = /\b(undefined|NaN|null)\b|\[object Object\]|Invalid Date|Something went wrong|Application error/;

const ROUTES = [
  "/desk", "/keep", "/keep?tab=results", "/protect", "/protect?tab=results", "/lists", "/lists/new", "/players",
  "/consent", "/exclusions", "/sent", "/evidence", "/evidence/2026-11", "/audit", "/imports", "/imports/new",
  "/rules", "/rules?tab=messages", "/rules?tab=assistant", "/team", "/settings", "/requests",
];

test("before any import, every screen says what will appear and how, and nothing breaks", async ({ page }) => {
  await signInAs(page, "Lerato P");
  const problems: string[] = [];
  for (const route of ROUTES) {
    const response = await page.goto(route, { waitUntil: "networkidle" });
    if ((response?.status() ?? 0) >= 400) problems.push(`${route}: status ${response?.status()}`);
    const main = page.locator("main").first();
    const text = (await main.innerText()).trim();
    const bug = BUG_WORDS.exec(text);
    if (bug) problems.push(`${route}: says "${bug[0]}"`);
    if (text.length < 30) problems.push(`${route}: says almost nothing: "${text}"`);
  }
  expect(problems, problems.join("\n")).toEqual([]);

  // The Desk says there is nothing yet and offers the one action that changes it.
  await page.goto("/desk");
  await expect(page.getByTestId("freshness")).toHaveAttribute("data-state", "none");
  await expect(page.locator("main").getByRole("link", { name: /Import/ }).first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/empty-desk.png`, fullPage: true });
  await page.goto("/sent");
  await expect(page.getByText("No file of messages sent has been imported.")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/empty-sent.png`, fullPage: true });
});

test("data more than 15 days old: every screen's freshness line says the lists are out of date, and the Desk says so", async ({ page }) => {
  test.setTimeout(180_000);
  await importSmallSample("test-results/states-sample");
  await sql`update imports set data_to = data_to - interval '20 days' where data_to is not null`;
  try {
    await signInAs(page, "Lerato P");
    for (const route of ["/desk", "/keep", "/protect", "/lists", "/players"]) {
      await page.goto(route);
      await expect(page.getByTestId("freshness"), route).toHaveAttribute("data-state", "stale");
      await expect(page.getByTestId("freshness"), route).toContainText("Lists are out of date");
    }
    await page.goto("/desk");
    await expect(page.locator("main")).toContainText(/out of date/);
    await page.screenshot({ path: `${SHOTS}/stale-desk.png`, fullPage: true });
  } finally {
    await sql`update imports set data_to = data_to + interval '20 days' where data_to is not null`;
  }
});

test("a viewer reads, and the actions are absent, not disabled", async ({ page }) => {
  await signInAs(page, "Nomsa K");
  const problems: string[] = [];
  const [protect] = await sql`
    select rp.player_code from run_players rp join runs r on r.id = rp.run_id
    where r.week_id = '2026-W49' and rp.protect_level <> 'none' order by rp.player_code limit 1`;
  for (const route of ["/desk", "/sent", "/evidence", "/evidence/2026-11", "/audit", `/players/${protect!.player_code}`]) {
    await page.goto(route, { waitUntil: "networkidle" });
    // Paging arrows at either end are navigation, not actions, so they are left out.
    const disabled = await page.locator('main button:disabled, main [aria-disabled="true"]:not(nav *)').count();
    if (disabled > 0) problems.push(`${route}: ${disabled} disabled controls`);
    for (const name of [/Record action/, /Mark contacted/, /Generate/, /Sign/, /Place under review/, /Release/]) {
      if ((await page.locator("main").getByRole("button", { name }).count()) > 0) problems.push(`${route}: a viewer is offered "${name.source}"`);
    }
  }
  expect(problems, problems.join("\n")).toEqual([]);
});

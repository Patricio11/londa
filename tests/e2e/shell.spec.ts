import { expect, test } from "@playwright/test";
import postgres from "postgres";

import { DB, resetDb } from "./helpers";

const SHOTS = "screenshots/phase-0";

test.beforeAll(resetDb);

test("the app boots in both themes with the ribbon showing", async ({ page }) => {
  // The landing page, with the ribbon, opens the demo on the Desk.
  await page.goto("/");
  await expect(page.getByTestId("landing")).toBeVisible();
  await expect(page.getByTestId("contact").getByRole("link", { name: "info@londaza.com" })).toHaveAttribute("href", "mailto:info@londaza.com");
  await expect(page.getByTestId("sample-ribbon")).toHaveText("Sample dataThese players are not real.");
  await page.getByTestId("open-demo").click();
  await expect(page).toHaveURL(/\/desk$/);
  await expect(page.getByTestId("sample-ribbon")).toHaveText("Sample dataThese players are not real.");
  await expect(page.getByRole("heading", { level: 1, name: "Desk" })).toBeVisible();

  // Light is the default.
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", "dark");
  const lightPaper = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  expect(lightPaper).toBe("rgb(244, 241, 234)");
  await page.screenshot({ path: `${SHOTS}/desk-light.png`, fullPage: true });

  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const darkPaper = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  expect(darkPaper).toBe("rgb(19, 18, 16)");
  await expect(page.getByTestId("sample-ribbon")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/desk-dark.png`, fullPage: true });

  // The choice survives a reload, and is applied before first paint.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("the week picker moves", async ({ page }) => {
  await page.goto("/desk");
  const label = page.getByTestId("week-label");
  await expect(label).toHaveText("Week 49 · 30 Nov to 6 Dec");
  await expect(page.getByTestId("desk-empty")).toContainText("lists for Week 49 appear here");

  await page.getByRole("link", { name: "Previous week" }).click();
  await expect(page).toHaveURL(/week=2026-W48/);
  await expect(label).toHaveText("Week 48 · 23 Nov to 29 Nov");
  await expect(page.getByTestId("desk-empty")).toContainText("lists for Week 48 appear here");
  await page.screenshot({ path: `${SHOTS}/desk-week-48.png`, fullPage: true });

  await page.getByRole("link", { name: "Next week", exact: true }).click();
  await expect(label).toHaveText("Week 49 · 30 Nov to 6 Dec");
  // There is no way forward from the current week.
  await expect(page.getByRole("link", { name: "Next week", exact: true })).toHaveCount(0);

  // A week in the future, or nonsense, shows the current week.
  await page.goto("/desk?week=2027-W10");
  await expect(label).toHaveText("Week 49 · 30 Nov to 6 Dec");
});

test("an empty Desk renders from the database", async ({ page }) => {
  await page.goto("/desk");
  // The operator's name is read from the orgs table.
  await expect(page.getByTestId("org-name")).toHaveText("Sample Bookmaker");
  await expect(page.getByTestId("desk-empty")).toContainText("Sample Bookmaker has no files imported yet");
  await expect(page.getByTestId("freshness")).toHaveText("No data imported yet");
});

test("the freshness line reads the newest committed import", async ({ page }) => {
  const sql = postgres(DB, { max: 1 });
  try {
    const [org] = await sql`select id from orgs limit 1`;
    await sql`
      insert into imports (org_id, kind, file_name, file_hash, status, rows_read, data_from, data_to, created_at, committed_at)
      values (${org!.id}, 'deposits', 'deposits.csv', 'e2e-freshness', 'committed', 10,
              '2026-11-23T00:00:00+02:00', '2026-11-29T23:59:00+02:00', '2026-12-01T09:00:00+02:00', '2026-12-01T09:00:00+02:00')`;
    await page.goto("/desk");
    await expect(page.getByTestId("freshness")).toHaveText("Data to Sun 29 Nov · imported 2 days ago");
    await expect(page.getByTestId("desk-empty")).toHaveCount(0);
  } finally {
    await sql`delete from imports where file_hash = 'e2e-freshness'`;
    await sql.end();
  }
});

test("the demo role switcher changes the rail, is refused by the server, and is audited", async ({ page }) => {
  await page.goto("/desk");
  await expect(page.getByTestId("current-role")).toHaveText("Operator admin");
  await expect(page.getByRole("link", { name: "Imports", exact: true })).toBeVisible();

  await page.getByTestId("account-menu").click();
  await expect(page.getByText("Demo role switcher")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/demo-role-switcher.png` });
  await page.getByRole("menuitemradio", { name: /Nomsa K/ }).click();
  await expect(page.getByTestId("current-role")).toHaveText("Viewer");

  // A viewer sees Desk, Messages sent, Evidence and Audit only. The ribbon is still there.
  const rail = page.getByTestId("rail");
  await expect(rail.getByRole("link")).toHaveText(["Desk", "Messages sent", "Evidence", "Audit"]);
  await expect(page.getByTestId("sample-ribbon")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/desk-viewer.png`, fullPage: true });

  // Typing the address does not get round the rail: the server refuses.
  await page.goto("/imports");
  await expect(page.getByRole("heading", { name: "Imports is not part of your role" })).toBeVisible();

  const sql = postgres(DB, { max: 1 });
  try {
    const rows = await sql`select actor_label, action, reason from audit_log order by id desc limit 1`;
    expect(rows[0]).toMatchObject({ actor_label: "Nomsa K", action: "demo.member_switched", reason: "Demo role switcher" });
  } finally {
    await sql.end();
  }
});

test("every screen in the menu is built, and an address that is not a screen says so", async ({ page }) => {
  // Since Phase 10 every screen in the menu has its own page: none says "Not built yet".
  for (const route of ["/team", "/settings", "/requests"]) {
    await page.goto(route);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Not built yet" })).toHaveCount(0);
  }
  // The platform console lives under /platform, which opens on its overview (Phase 12A).
  await page.goto("/platform");
  await expect(page).toHaveURL(/\/platform\/overview$/);
  // A menu item's name is not an address.
  for (const route of ["/operators", "/integrations"]) {
    await page.goto(route);
    await expect(page.getByRole("heading", { name: "There is no page at this address" })).toBeVisible();
  }
  await page.goto("/no-such-screen");
  await expect(page.getByRole("heading", { name: "There is no page at this address" })).toBeVisible();
});

test("the rail collapses, and nothing scrolls sideways at 820px or 360px", async ({ page }) => {
  await page.goto("/desk");
  const rail = page.getByTestId("rail");
  expect((await rail.boundingBox())?.width).toBe(216);
  await page.getByRole("button", { name: "Collapse the rail" }).click();
  await expect.poll(async () => (await rail.boundingBox())?.width).toBe(60);
  await page.reload();
  expect((await rail.boundingBox())?.width).toBe(60); // remembered
  await page.getByRole("button", { name: "Open the rail" }).click();
  await expect.poll(async () => (await rail.boundingBox())?.width).toBe(216);

  for (const width of [820, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/desk");
    if (width === 820) {
      expect((await rail.boundingBox())?.width).toBe(60);
      await expect(page.getByTestId("tab-bar")).toBeHidden();
    } else {
      // On a phone the rail is gone and the tab bar takes over.
      await expect(page.getByTestId("rail")).toBeHidden();
      await expect(page.getByTestId("tab-bar")).toBeVisible();
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `sideways scroll at ${width}px`).toBe(0);
    await page.screenshot({ path: `${SHOTS}/desk-${width}.png`, fullPage: true });
  }
});

test("on a phone the menu is a bottom tab bar with More, not a hamburger", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/desk");
  const bar = page.getByTestId("tab-bar");
  await expect(bar.getByRole("link")).toHaveText(["Desk", "Keep", "Protect", "Promo lists"]);
  await expect(bar.getByRole("link", { name: "Desk" })).toHaveAttribute("aria-current", "page");

  // The bar sits on the bottom edge and every tab is a full-size target.
  const box = await bar.boundingBox();
  expect(box && Math.round(box.y + box.height)).toBe(760);
  for (const tab of await bar.getByRole("link").all()) {
    const b = await tab.boundingBox();
    expect(b?.height).toBeGreaterThanOrEqual(44);
    expect(b?.width).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: `${SHOTS}/phone-tab-bar.png` });

  // More holds the rest of the menu and the theme switch.
  await bar.getByRole("button", { name: "More" }).click();
  const sheet = page.getByRole("dialog", { name: "More" });
  await expect(sheet.getByRole("link")).toHaveText([
    "Players", "Consent", "Exclusions", "Messages sent", "Evidence", "Audit", "Imports", "Connectors", "Rules", "Team", "Settings", "Requests", "Billing",
  ]);
  await page.screenshot({ path: `${SHOTS}/phone-more-sheet.png` });
  await sheet.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await sheet.getByRole("button", { name: "Switch to light theme" }).click();

  await sheet.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(sheet).toBeHidden();
  await expect(bar.getByRole("button", { name: "More" })).toHaveClass(/text-blue/);

  // Nothing on the page hides behind the bar.
  const last = page.locator("main > *").last();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const lastBox = await last.boundingBox();
  const barBox = await bar.boundingBox();
  expect(lastBox && barBox && lastBox.y + lastBox.height <= barBox.y).toBe(true);
});

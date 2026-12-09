// The landing page's pictures are real screens (DESIGN.md, Landing page), taken from the sample
// bookmaker with the ribbon showing, in both themes. Run against a production server holding the
// full sample, with the clock pinned:
//   npm run db:reset && LONDA_FIXED_NOW=2026-12-03T08:00:00+02:00 npm run sample:import
//   LONDA_FIXED_NOW=2026-12-03T08:00:00+02:00 SAMPLE_DATA=1 npx next start -p 3211
//   node scripts/landing-shots.mjs http://localhost:3211
// It saves one promo list and generates the November draft pack on the way, as Lerato P would.

import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:3211";
const OUT = "public/landing";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();

async function open(theme) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(`${BASE}/desk`);
  await page.evaluate((t) => localStorage.setItem("londa-theme", t), theme);
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: /Lerato P/ }).click();
  await page.waitForLoadState("networkidle");
  return page;
}

// Something to show: a saved list and a draft pack.
const setup = await open("light");
await setup.goto(`${BASE}/lists`);
let listHref = await setup.locator('a[href^="/lists/"]:not([href="/lists/new"])').first().getAttribute("href").catch(() => null);
if (!listHref) {
  await setup.goto(`${BASE}/lists/new?source=all`);
  await setup.getByLabel("Name of the list").fill("Weekend win-back");
  await setup.getByTestId("save-list").getByRole("button").click();
  await setup.waitForURL(/\/lists\/[0-9a-f-]{36}$/);
  listHref = new URL(setup.url()).pathname;
}
await setup.goto(`${BASE}/evidence/2026-11`);
if ((await setup.getByTestId("generate-pack").count()) > 0) {
  await setup.getByTestId("generate-pack").click();
  await setup.getByTestId("pack-document").waitFor();
}
await setup.context().close();

for (const theme of ["light", "dark"]) {
  const page = await open(theme);

  // A real Desk, the ribbon showing.
  await page.goto(`${BASE}/desk`, { waitUntil: "networkidle" });
  await page.screenshot({ path: `${OUT}/desk-${theme}.png` });

  // The reason line: the first rows on Protect, each saying what the player did.
  await page.goto(`${BASE}/protect`, { waitUntil: "networkidle" });
  const rows = page.getByTestId("player-row");
  const first = await rows.nth(0).boundingBox();
  const last = await rows.nth(3).boundingBox();
  await page.screenshot({ path: `${OUT}/reasons-${theme}.png`, clip: { x: first.x, y: first.y, width: first.width, height: last.y + last.height - first.y }, fullPage: true });

  // Keep: its first rows, each saying what changed in the player's own pattern.
  await page.goto(`${BASE}/keep`, { waitUntil: "networkidle" });
  const keepRows = page.getByTestId("player-row");
  const k0 = await keepRows.nth(0).boundingBox();
  const k3 = await keepRows.nth(3).boundingBox();
  await page.screenshot({ path: `${OUT}/keep-${theme}.png`, clip: { x: k0.x, y: k0.y, width: k0.width, height: k3.y + k3.height - k0.y }, fullPage: true });

  // The lock: a saved list and who it held back.
  await page.goto(`${BASE}${listHref}`, { waitUntil: "networkidle" });
  const main = await page.locator("main").boundingBox();
  const top = await page.getByTestId("list-name").boundingBox();
  const held = await page.getByTestId("held-back").boundingBox();
  const x = main.x + 16;
  await page.screenshot({ path: `${OUT}/lock-${theme}.png`, clip: { x, y: top.y - 8, width: main.x + main.width - 16 - x, height: held.y + held.height - top.y + 16 }, fullPage: true });

  // The evidence pack: its first page.
  await page.goto(`${BASE}/evidence/2026-11`, { waitUntil: "networkidle" });
  // The top bar sticks to the top as the page scrolls to the sheet: here it stays put.
  await page.addStyleTag({ content: "header.sticky, [data-testid=\"sample-ribbon\"] { position: static !important; }" });
  await page.locator('[data-page="1"]').screenshot({ path: `${OUT}/pack-${theme}.png` });

  await page.context().close();
}

await browser.close();
console.log(`Saved to ${OUT}.`);

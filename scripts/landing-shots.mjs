// The landing page's pictures are real screens (DESIGN.md, Landing page), taken from the sample
// bookmaker with the ribbon showing, in both themes. Run against a production server holding the
// full sample, with the clock pinned:
//   npm run db:reset && LONDA_FIXED_NOW=2026-12-03T08:00:00+02:00 npm run sample:import
//   LONDA_FIXED_NOW=2026-12-03T08:00:00+02:00 SAMPLE_DATA=1 npx next start -p 3211
//   node scripts/landing-shots.mjs http://localhost:3211
// It saves one promo list and generates the November draft pack on the way, as Lerato P would.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:3211";
const OUT = "public/landing";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();

async function open(theme, width = 1280) {
  const context = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 2 });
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

  // The rest are taken with the bars that stick to the top held still, so none lies over a picture.
  const still = () => page.addStyleTag({ content: "header.sticky, [data-testid=\"sample-ribbon\"] { position: static !important; }" });
  const frame = async (path, height) => {
    const box = await page.locator("#main").boundingBox();
    await page.screenshot({ path, clip: { x: box.x + 16, y: box.y + 16, width: box.width - 32, height }, fullPage: true });
  };

  // One player: the reasons, the lock and the trace of what they did.
  await page.goto(`${BASE}/players/P-90011`, { waitUntil: "networkidle" });
  await still();
  await frame(`${OUT}/player-${theme}.png`, 700);

  // Messages sent: what the operator's own tool sent, read against the lock.
  await page.goto(`${BASE}/sent`, { waitUntil: "networkidle" });
  await still();
  await frame(`${OUT}/sent-${theme}.png`, 640);

  // The rules: every Keep signal, its threshold and its switch.
  await page.goto(`${BASE}/rules`, { waitUntil: "networkidle" });
  await still();
  await page.locator("section", { has: page.getByRole("heading", { name: "Keep signals" }) }).first().screenshot({ path: `${OUT}/rules-${theme}.png` });

  // Message drafts, one for each Keep reason.
  await page.goto(`${BASE}/rules?tab=messages`, { waitUntil: "networkidle" });
  await still();
  await page.locator('section[aria-labelledby^="keep-drafts-"]').first().screenshot({ path: `${OUT}/drafts-${theme}.png` });

  // Imports: every file, the dates it covers and what was set aside.
  await page.goto(`${BASE}/imports`, { waitUntil: "networkidle" });
  await still();
  await frame(`${OUT}/imports-${theme}.png`, 720);

  await page.context().close();
}

// The same screens as a phone shows them. A wide picture shrunk to a phone's width cannot be read,
// so a small screen is given these instead. The pack is a printed page and has no phone picture.
for (const theme of ["light", "dark"]) {
  const page = await open(theme, 390);
  const quiet = () =>
    page.addStyleTag({ content: "header.sticky, [data-testid=\"sample-ribbon\"] { position: static !important; } [data-testid=\"tab-bar\"] { display: none !important; }" });
  const part = async (name, box, most) =>
    page.screenshot({ path: `${OUT}/${name}-phone-${theme}.png`, clip: { x: box.x, y: box.y, width: box.width, height: Math.min(box.height, most) }, fullPage: true });
  const inner = async () => {
    const box = await page.locator("#main").boundingBox();
    return { x: box.x + 12, y: box.y + 16, width: box.width - 24, height: 10000 };
  };
  const rowsBox = async (count) => {
    const rows = page.getByTestId("player-row");
    const a = await rows.nth(0).boundingBox();
    const z = await rows.nth(count - 1).boundingBox();
    return { x: a.x, y: a.y, width: a.width, height: z.y + z.height - a.y };
  };

  await page.goto(`${BASE}/desk`, { waitUntil: "networkidle" });
  await page.screenshot({ path: `${OUT}/desk-phone-${theme}.png` });

  await page.goto(`${BASE}/protect`, { waitUntil: "networkidle" });
  await quiet();
  await part("reasons", await rowsBox(3), 900);

  await page.goto(`${BASE}/keep`, { waitUntil: "networkidle" });
  await quiet();
  await part("keep", await rowsBox(3), 900);

  await page.goto(`${BASE}${listHref}`, { waitUntil: "networkidle" });
  await quiet();
  await part("lock", await inner(), 700);

  await page.goto(`${BASE}/players/P-90011`, { waitUntil: "networkidle" });
  await quiet();
  await part("player", await inner(), 760);

  await page.goto(`${BASE}/sent`, { waitUntil: "networkidle" });
  await quiet();
  await part("sent", await inner(), 700);

  await page.goto(`${BASE}/rules`, { waitUntil: "networkidle" });
  await quiet();
  await part("rules", await page.locator("section", { has: page.getByRole("heading", { name: "Keep signals" }) }).first().boundingBox(), 720);

  await page.goto(`${BASE}/rules?tab=messages`, { waitUntil: "networkidle" });
  await quiet();
  await part("drafts", await page.locator('section[aria-labelledby^="keep-drafts-"]').first().boundingBox(), 640);

  await page.goto(`${BASE}/imports`, { waitUntil: "networkidle" });
  await quiet();
  await part("imports", await inner(), 700);

  await page.context().close();
}

// The page reads each picture's size from here, so a retaken picture is never stretched.
const sizes = {};
for (const file of readdirSync(OUT).filter((f) => f.endsWith("-light.png")).sort()) {
  const png = readFileSync(`${OUT}/${file}`);
  sizes[file.replace("-light.png", "")] = [Math.round(png.readUInt32BE(16) / 2), Math.round(png.readUInt32BE(20) / 2)];
}
writeFileSync(`${OUT}/shots.json`, JSON.stringify(sizes, null, 2) + "\n");

await browser.close();
console.log(`Saved to ${OUT}.`);

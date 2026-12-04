import { expect, test } from "@playwright/test";
import { createReadStream, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as WebStream } from "node:stream/web";
import { SAMPLE_FILES } from "@/lib/sample/csv";
import type { Who } from "@/lib/import/flow";
import { FIXED_NOW } from "../../playwright.config";
import { DB, resetDb, sampleOperator, writeSmallSample } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-2";
const DIR = "test-results/players";
let files: ReturnType<typeof writeSmallSample>;
let who: Who;

test.describe.configure({ mode: "serial" });

/** Puts a file through the real import pipeline without a browser. */
async function importFile(path: string, name: string, kind: string, rebuild: boolean) {
  const flow = await import("@/lib/import/flow");
  const { getImport } = await import("@/db/queries/imports");
  const { isFileKind } = await import("@/lib/import/kinds");
  const id = await flow.receiveUpload(who, name, kind, Readable.toWeb(createReadStream(path)) as WebStream<Uint8Array>);
  const record = await getImport(who.orgId, id);
  if (record?.status === "uploaded" && isFileKind(record.kind) && record.mapping) await flow.runCheck(who, id, record.kind, record.mapping);
  await flow.runCommit(who, id, { rebuild });
}

const planted = (pattern: string) => files.manifest.planted.find((p) => p.pattern === pattern)!.code;

test.beforeAll(async () => {
  resetDb();
  mkdirSync(SHOTS, { recursive: true });
  files = writeSmallSample(DIR);
  const { listMembers } = await import("@/db/queries/orgs");
  const org = await sampleOperator();
  who = { orgId: org.id, member: (await listMembers(org.id)).find((m) => m.roles.includes("operator_admin"))! };
});

test("before any import the screen says what will appear", async ({ page }) => {
  await page.goto("/players");
  await expect(page.getByTestId("players-empty")).toContainText("No players file has been imported yet.");
});

test("every player is listed with registered, last active, products and lock state", async ({ page }) => {
  test.setTimeout(120_000);
  for (const kind of SAMPLE_FILES) await importFile(files[kind].path, `${kind}.csv`, kind, kind === "limits");

  await page.goto("/players");
  // 300 players, the 21 planted ones among them.
  await expect(page.getByTestId("count-players")).toHaveText("300");
  await expect(page.getByTestId("pager-range")).toHaveText("1 to 50 of 300 players");
  const table = page.getByTestId("players-table");
  await expect(table.locator("tbody tr")).toHaveCount(50);
  // Sorted by last active, newest first: the data runs to Sun 29 Nov, four days before the fixed clock.
  await expect(table.locator("tbody tr").first()).toContainText("Sun 29 Nov");
  await expect(table.locator("tbody tr").first()).toContainText("4 days ago");
  await expect(page.getByRole("columnheader", { name: "Last active" })).toHaveAttribute("aria-sort", "descending");
  await page.screenshot({ path: `${SHOTS}/1-players.png`, fullPage: true });
});

test("search is by player code, from the top bar, and / moves focus to it", async ({ page }) => {
  await page.goto("/desk");
  const box = page.getByRole("searchbox", { name: "Search by player code" });
  // The key is listened for once the page is live, so the press is retried until it lands.
  await expect(async () => {
    await page.keyboard.press("/");
    await expect(box).toBeFocused({ timeout: 500 });
  }).toPass();
  await expect(box).toHaveValue("");
  const steady = planted("steady_regular");
  await box.fill(steady.toLowerCase());
  await box.press("Enter");
  await expect(page).toHaveURL(/\/players\?q=p-900\d\d$/);
  await expect(page.getByTestId("search-summary")).toContainText("1 player code contains");
  const row = page.getByTestId("players-table").locator("tbody tr");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(steady);
  await expect(row).toContainText("Lucky numbers");
  await expect(row).toContainText("Not locked");
  // The steady regular last played the day before the end of data.
  await expect(row).toContainText("Sat 28 Nov");

  await page.goto("/players?q=nobody");
  await expect(page.getByTestId("search-summary")).toContainText("No player code contains nobody");
  await expect(page.getByText("Search looks at player codes only")).toBeVisible();
  await page.getByRole("link", { name: "Show every player" }).click();
  await expect(page.getByTestId("pager-range")).toHaveText("1 to 50 of 300 players");
});

test("a locked player carries the lock tag with its reason", async ({ page }) => {
  await page.goto(`/players?q=${planted("locked_self_excluded")}`);
  const excluded = page.getByTestId("players-table").locator("tbody tr");
  await expect(excluded).toHaveAttribute("data-locked", "true");
  const tag = excluded.getByTestId("lock-tag");
  await expect(tag).toContainText("Locked");
  await expect(tag).toContainText("Self-excluded since");
  await tag.hover();
  await expect(page.getByRole("tooltip")).toContainText("Self-excluded since");
  await page.screenshot({ path: `${SHOTS}/2-lock-tag.png` });

  await page.goto(`/players?q=${planted("locked_on_break")}`);
  await expect(page.getByTestId("lock-tag")).toContainText("On a cooling-off break until");
  const locked = Number(await page.getByTestId("count-locked").textContent());
  expect(locked).toBeGreaterThanOrEqual(3);
});

test("the table sorts on click and pages without dead buttons", async ({ page }) => {
  await page.goto("/players");
  const first = page.getByTestId("players-table").locator("tbody tr").first();
  await page.getByRole("link", { name: "Player", exact: true }).click();
  await expect(page).toHaveURL(/sort=code&dir=asc/);
  await expect(first).toHaveAttribute("data-code", "P-10000");
  await page.getByRole("link", { name: "Player", exact: true }).click();
  await expect(page).toHaveURL(/sort=code&dir=desc/);
  await expect(first).toHaveAttribute("data-code", "P-90030");
  await expect(page.getByRole("columnheader", { name: "Player" })).toHaveAttribute("aria-sort", "descending");

  await page.getByRole("navigation", { name: "Pages of players" }).getByRole("link", { name: "Next" }).click();
  await expect(page.getByTestId("pager-range")).toHaveText("51 to 100 of 300 players");
  await expect(page).toHaveURL(/sort=code&dir=desc&page=2/);
  await page.goto("/players?page=6");
  await expect(page.getByTestId("pager-range")).toHaveText("251 to 300 of 300 players");
  // On the last page there is no Next to press.
  await expect(page.getByRole("navigation", { name: "Pages of players" }).getByRole("link", { name: "Next" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Pages of players" }).getByRole("link", { name: "Previous" })).toBeVisible();
});

test("an import the figures have not caught up with is said in words, and an admin can fix it", async ({ page }) => {
  const header = "deposit_id,player_code,at,amount_cents,method,status";
  const path = join(DIR, "late_deposit.csv");
  const quiet = planted("keep_rhythm_break");
  writeFileSync(path, `${header}\nLATE-1,${quiet},2026-11-29T10:00:00+02:00,5000,voucher,success\n`);
  await importFile(path, "late_deposit.csv", "deposits", false);

  await page.goto(`/players?q=${quiet}`);
  await expect(page.getByTestId("model-behind")).toContainText("An import has landed that these figures do not include yet.");
  await expect(page.getByTestId("players-table").locator("tbody tr")).toContainText("Fri 13 Nov");
  await page.getByRole("button", { name: "Bring the figures up to date" }).click();
  // Bringing the figures up to date rebuilds the model and scores the open weeks again, which takes a few seconds.
  await expect(page.getByTestId("model-behind")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId("players-table").locator("tbody tr")).toContainText("Sun 29 Nov");
});

test("a viewer cannot open Players, and has no search box", async ({ page }) => {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: /Nomsa K/ }).click();
  await expect(page.getByTestId("current-role")).toHaveText("Viewer");
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await page.goto("/players");
  await expect(page.getByRole("heading", { name: "Players is not part of your role" })).toBeVisible();
  await expect(page.getByTestId("players-table")).toHaveCount(0);
});

test("the screen holds at 1280px, 820px and 360px, with its own search box on a phone", async ({ page }) => {
  for (const width of [1280, 820, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of ["/players", "/players?q=P-900", "/players?q=nobody", "/players?page=6"]) {
      await page.goto(route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `sideways scroll on ${route} at ${width}px`).toBe(0);
    }
  }
  await page.goto("/players");
  // One search box on screen: the one in the page. The bar's own is for wide screens.
  const box = page.getByRole("searchbox", { name: "Search by player code" }).filter({ visible: true });
  await expect(box).toHaveCount(1);
  await box.fill("P-9000");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByTestId("search-summary")).toContainText("9 player codes contain");
  await page.screenshot({ path: `${SHOTS}/3-players-phone.png`, fullPage: true });
});

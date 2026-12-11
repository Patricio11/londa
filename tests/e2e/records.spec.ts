// Rows that open (DESIGN.md 6, Record card and Table). A row of a table answers a click
// anywhere on it: it opens a record card that says everything the row knows, or it goes to the
// page the row is about. Shown on the 300 player set, imported through the real pipeline.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/records";
const sql = postgres(DB, { max: 1 });

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  await importSmallSample("test-results/records-sample");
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

/** Click the row away from its links and buttons, in the middle of a plain cell. */
async function clickRow(page: Page, row: ReturnType<Page["locator"]>, cell = 1) {
  await row.locator("td").nth(cell).click();
}

const SCREENS: Array<{ path: string; kind: string; cell?: number; table?: string; shot?: string }> = [
  { path: "/audit", kind: "Audit entry" },
  { path: "/sent", kind: "Message sent" },
  { path: "/exclusions", kind: "Self-exclusion" },
  { path: "/consent", kind: "Marketing consent" },
  { path: "/team", kind: "Team member" },
  { path: "/rules", kind: "Version of the rules", table: "rule-versions", shot: "rules" },
  { path: "/rules?tab=judged", kind: "Signal, as judged", table: "judged-signals", shot: "judged" },
];

for (const theme of ["light", "dark"] as const) {
  test(`a row opens its record card, in the ${theme} theme`, async ({ page }) => {
    test.setTimeout(120_000);
    await signInAs(page, "Lerato P");
    await page.evaluate((t) => localStorage.setItem("londa-theme", t), theme);
    for (const s of SCREENS) {
      await page.goto(s.path);
      const row = page.locator(s.table ? `[data-testid="${s.table}"] tbody tr` : "tbody tr").first();
      await expect(row).toBeVisible();

      // Anywhere on the row opens it.
      await clickRow(page, row, s.cell);
      const card = page.getByTestId("record");
      await expect(card).toBeVisible();
      await expect(card).toContainText(s.kind);
      await expect(card.getByTestId("facts")).toBeVisible();

      // The card is Londa's own: the ledger's margin, the sheet's colour, the one shadow.
      const look = await card.evaluate((el) => {
        const margin = el.firstElementChild as HTMLElement;
        const root = getComputedStyle(document.documentElement);
        const same = (value: string, token: string) => {
          const probe = document.createElement("i");
          probe.style.color = root.getPropertyValue(token);
          document.body.append(probe);
          const colour = getComputedStyle(probe).color;
          probe.remove();
          return value === colour;
        };
        return {
          sheet: same(getComputedStyle(el).backgroundColor, "--sheet"),
          margin: same(getComputedStyle(margin).backgroundColor, "--sheet-2"),
          marginWidth: margin.getBoundingClientRect().width,
          shadow: getComputedStyle(el).boxShadow !== "none",
        };
      });
      expect(look, `${s.path} in ${theme}`).toEqual({ sheet: true, margin: true, marginWidth: 28, shadow: true });

      const axe = await new AxeBuilder({ page }).include('[data-testid="record"]').withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
      expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`), `axe on ${s.path}`).toEqual([]);
      await page.screenshot({ path: `${SHOTS}/${s.shot ?? s.path.slice(1)}-${theme}.png` });

      // Escape closes it and focus goes back to the row's own button.
      await page.keyboard.press("Escape");
      await expect(card).toBeHidden();
      await expect(row.getByTestId("row-details")).toBeFocused();

      // The keyboard opens the same card from that button.
      await page.keyboard.press("Enter");
      await expect(card).toBeVisible();
      await card.getByRole("button", { name: "Close" }).click();
      await expect(card).toBeHidden();
    }
  });
}

test("a record card says what the row knows, and leads on", async ({ page }) => {
  await signInAs(page, "Lerato P");

  // An audit entry: who, what, the note and its seal.
  await page.goto("/audit?action=lock.auto");
  const locked = page.locator('tbody tr[data-action^="lock."]').first();
  await expect(locked).toBeVisible();
  const code = ((await locked.locator("td").nth(3).textContent()) ?? "").replace("Player", "").trim();
  await clickRow(page, locked, 2);
  const card = page.getByTestId("record");
  await expect(card.getByTestId("stamp")).toHaveText("Sealed");
  await expect(card.getByTestId("entry-seal")).toHaveText(/^[0-9a-f]{64}$/);
  await expect(card).toContainText(code);
  const sealed = await sql<Array<{ hash: string }>>`select hash from audit_log where subject_id = ${code} and action like 'lock.%' order by id desc limit 1`;
  await expect(card.getByTestId("entry-seal")).toHaveText(sealed[0]!.hash);

  // Its foot leads to the player.
  await card.getByTestId("record-foot").getByRole("link", { name: /Open the player/ }).click();
  await expect(page).toHaveURL(new RegExp(`/players/${code}$`));

  // A link inside a row keeps its own job: the player code goes to the player, no card opens.
  await page.goto("/exclusions");
  const first = page.locator("tbody tr").first();
  const player = (await first.getAttribute("data-code"))!;
  await first.getByRole("link", { name: player }).click();
  await expect(page).toHaveURL(new RegExp(`/players/${player}$`));
});

test("a row that leads to a page goes there from anywhere on it", async ({ page }) => {
  await signInAs(page, "Lerato P");

  await page.goto("/imports");
  await clickRow(page, page.locator("tbody tr").first(), 3);
  await expect(page).toHaveURL(/\/imports\/[0-9a-f-]{36}$/);

  await page.goto("/players");
  const row = page.locator("tbody tr").first();
  const code = (await row.getAttribute("data-code"))!;
  await clickRow(page, row, 1);
  await expect(page).toHaveURL(new RegExp(`/players/${code}$`));

  await page.goto("/evidence");
  await clickRow(page, page.locator("tbody tr").first(), 1);
  await expect(page).toHaveURL(/\/evidence\/\d{4}-\d{2}$/);
});

test("on a phone the record card rises from the bottom edge", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await signInAs(page, "Lerato P");
  await page.goto("/exclusions");
  await page.locator("tbody tr").first().getByTestId("row-details").click();
  const card = page.getByTestId("record");
  await expect(card).toBeVisible();
  // It rises 6px as it opens: measured once it has settled.
  await expect.poll(async () => Math.round(((await card.boundingBox())!.y + (await card.boundingBox())!.height))).toBe(844);
  const box = (await card.boundingBox())!;
  expect(Math.round(box.x)).toBe(0);
  expect(Math.round(box.width)).toBe(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  await page.screenshot({ path: `${SHOTS}/exclusions-phone.png` });
  await context.close();
});

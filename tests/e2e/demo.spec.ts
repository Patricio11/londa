// The Part A gate (ROADMAP.md Phase 9): docs/DEMO.md followed by a machine, on a laptop and on a
// phone, in the light and the dark theme, from the landing page to a signed evidence pack. Every
// step goes through what a person would press: the rail, the tab bar and its More sheet, the
// account menu. Nothing is reached by typing an address. A dead end fails the run.
// On the 300 player set, imported fresh for each run so each run signs its own pack.

import { expect, test } from "@playwright/test";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-9/demo";

test.describe.configure({ mode: "serial" });

const RUNS = [
  { device: "laptop", width: 1280, height: 800, theme: "light" },
  { device: "laptop", width: 1280, height: 800, theme: "dark" },
  { device: "phone", width: 390, height: 844, theme: "light" },
  { device: "phone", width: 390, height: 844, theme: "dark" },
] as const;


for (const run of RUNS) {
  test(`the demo on a ${run.device} in the ${run.theme} theme, from the landing page to a signed pack`, async ({ browser }) => {
    test.setTimeout(240_000);
    resetDb();
    await importSmallSample(`test-results/demo-${run.device}-${run.theme}`);

    const context = await browser.newContext({ viewport: { width: run.width, height: run.height }, baseURL: "http://localhost:3210", hasTouch: run.device === "phone" });
    const page = await context.newPage();
    const phone = run.device === "phone";
    const shot = (name: string) => page.screenshot({ path: `${SHOTS}/${run.device}-${run.theme}-${name}.png`, fullPage: true });

    /** Goes to a screen the way a person would: the rail on a laptop, the tab bar or More on a phone. */
    async function go(label: string) {
      if (!phone) {
        await page.getByTestId("rail").getByRole("link", { name: label, exact: true }).click();
      } else if ((await page.getByTestId("tab-bar").getByRole("link", { name: label, exact: true }).count()) > 0) {
        // The tab bar holds the first four places this role can go.
        await page.getByTestId("tab-bar").getByRole("link", { name: label, exact: true }).click();
      } else {
        await page.getByTestId("tab-bar").getByRole("button", { name: "More" }).click();
        await page.getByRole("dialog", { name: "More" }).getByRole("link", { name: label, exact: true }).click();
      }
      await page.waitForLoadState("networkidle");
      await expect(page.getByRole("heading", { level: 1 }).first()).toContainText(label);
    }

    async function becomeOf(name: string) {
      await page.getByTestId("account-menu").click();
      await page.getByRole("menuitemradio", { name: new RegExp(name) }).click();
      await page.waitForLoadState("networkidle");
      await expect(page.getByTestId("account-menu")).toContainText(name.split(" ")[0]!);
    }

    // 1. The landing page, then the demo.
    await page.goto("/");
    await page.evaluate((t) => localStorage.setItem("londa-theme", t), run.theme);
    await page.reload();
    if (run.theme === "dark") await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByTestId("sample-ribbon")).toBeVisible();
    await page.getByTestId("open-demo").click();
    await expect(page.getByRole("heading", { level: 1, name: "Desk" })).toBeVisible();
    await becomeOf("Lerato P");
    await expect(page.getByTestId("count-protect")).not.toHaveText("0");
    await shot("1-desk");

    // 2. A protection officer takes the first player on Protect and records what was done.
    await becomeOf("Thandi M");
    await go("Protect");
    const first = page.getByTestId("player-row").first();
    const code = (await first.getAttribute("data-code"))!;
    await first.getByRole("link", { name: code }).click();
    await expect(page.getByTestId("player-code")).toHaveText(code);
    await page.getByTestId("record-action").click();
    const dialog = page.getByRole("dialog", { name: `Record action for ${code}` });
    await dialog.getByTestId("action-select").click();
    await page.getByRole("option", { name: "Checked in by phone" }).click();
    await dialog.getByRole("textbox", { name: /Note/ }).fill("Called. The player agreed to a deposit limit.");
    await dialog.getByRole("button", { name: "Save the action" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId("action-log")).toContainText("Called. The player agreed to a deposit limit.");
    await shot("2-player");

    // 3. A retention lead works Keep: one contact recorded, then a promo list with who it held back.
    await becomeOf("Sipho D");
    await go("Keep");
    const open = page.getByTestId("player-row").filter({ has: page.getByTestId("mark-contacted") }).first();
    const keepCode = (await open.getAttribute("data-code"))!;
    await open.getByTestId("mark-contacted").click();
    const contact = page.getByRole("dialog", { name: `Mark ${keepCode} contacted` });
    await contact.getByTestId("channel-select").click();
    await page.getByRole("option", { name: "WhatsApp" }).click();
    await contact.getByRole("textbox", { name: /Offer/ }).fill("R 20 free bet on the weekend round");
    await contact.getByRole("button", { name: "Save", exact: true }).click();
    await expect(contact).toBeHidden();
    await expect(page.locator(`[data-code="${keepCode}"]`).getByTestId("contacted")).toHaveText("Contacted by WhatsApp");

    await go("Promo lists");
    await page.getByRole("link", { name: "Build a list" }).click();
    await expect(page.getByTestId("held-back")).toBeVisible();
    await page.getByLabel("Name of the list").fill("Weekend win-back");
    await page.getByTestId("save-list").getByRole("button").click();
    await expect(page.getByTestId("list-name")).toHaveText("Weekend win-back");
    await expect(page.getByTestId("held-back")).toBeVisible();
    await shot("3-list");

    // 4. The protection officer checks what the sending tool sent.
    await becomeOf("Thandi M");
    await go("Messages sent");
    await expect(page.getByTestId("breaches-table")).toBeVisible();
    await shot("4-sent");

    // 5. The month's evidence pack: made, read and signed.
    await go("Evidence");
    await page.getByRole("link", { name: "November 2026" }).click();
    await page.getByTestId("generate-pack").click();
    await expect(page.getByTestId("pack-document")).toBeVisible();
    await page.getByTestId("sign-pack").click();
    await page.getByTestId("confirm-sign").click();
    await expect(page.getByTestId("pack-document")).toHaveAttribute("data-signed", "true");
    await expect(page.getByTestId("pack-state")).toContainText("Signed by Thandi M");
    await shot("5-signed");

    // 6. And every step is in the audit log, with who did it.
    await go("Audit");
    for (const words of [/signed/i, /contacted/i]) await expect(page.locator("main")).toContainText(words);

    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await context.close();
  });
}

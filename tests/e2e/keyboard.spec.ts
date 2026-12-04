// The keyboard pass (DESIGN.md 10, ROADMAP.md Phase 9): the work of a week done with the keyboard
// alone. Every stop shows the focus ring, the skip link goes past the rail, a dialog keeps focus
// inside it and hands it back when it closes, and so does the account menu. On the 300 player set.

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-9";
const sql = postgres(DB, { max: 1 });

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  await importSmallSample("test-results/keyboard-sample");
});

test.afterAll(async () => {
  await sql.end();
});

/** What has focus now: its name, whether it is inside an open dialog, and whether a ring shows. */
async function focused(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { name: "", tag: "body", inDialog: false, ring: false, id: "" };
    const style = getComputedStyle(el);
    // The ring is ink blue the moment it shows, never a colour on its way there.
    const probe = document.createElement("span");
    probe.style.color = "var(--blue)";
    document.body.append(probe);
    const blue = getComputedStyle(probe).color;
    probe.remove();
    // A ring, or for a menu item the highlight it moves with (DESIGN.md 10: focus is always visible).
    const ring =
      (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0 && style.outlineColor === blue) ||
      style.boxShadow !== "none" ||
      (el.hasAttribute("data-highlighted") && style.backgroundColor !== "rgba(0, 0, 0, 0)");
    return {
      name: (el.getAttribute("aria-label") ?? el.innerText ?? "").trim().slice(0, 60),
      tag: el.tagName.toLowerCase(),
      inDialog: !!el.closest('[role="dialog"], [role="alertdialog"]'),
      ring,
      id: el.id,
    };
  });
}

async function signInAs(page: Page, name: string) {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: new RegExp(name) }).click();
  await page.waitForLoadState("networkidle");
}

test("a protection officer records an action with the keyboard alone, and focus is never lost or hidden", async ({ page }) => {
  await signInAs(page, "Thandi M");
  await page.goto("/protect", { waitUntil: "networkidle" });

  // The first stop is the skip link, and it takes focus to the screen.
  await page.keyboard.press("Tab");
  const skip = await focused(page);
  expect(skip.name).toBe("Skip to the screen");
  expect(skip.ring).toBe(true);
  await expect(page.getByRole("link", { name: "Skip to the screen" })).toBeInViewport();
  await page.screenshot({ path: `${SHOTS}/keyboard-skip-link.png` });
  await page.keyboard.press("Enter");
  expect((await focused(page)).id).toBe("main");

  // Tab through the screen to the first row's Record action. Every stop shows its ring.
  const hidden: string[] = [];
  let stop = await focused(page);
  for (let i = 0; i < 60 && !/^Record action/.test(stop.name); i++) {
    await page.keyboard.press("Tab");
    stop = await focused(page);
    if (!stop.ring) hidden.push(`${stop.tag} "${stop.name}"`);
  }
  expect(stop.name).toMatch(/^Record action/);
  expect(hidden, `stops with no visible focus: ${hidden.join(", ")}`).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/keyboard-record-action.png` });

  // The dialog opens on Enter, holds focus however far Tab goes, and gives it back on Escape.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  for (let i = 0; i < 20; i++) {
    const inside = await focused(page);
    expect(inside.inDialog, `Tab ${i}: focus left the dialog for ${inside.tag} "${inside.name}"`).toBe(true);
    expect(inside.ring, `Tab ${i}: ${inside.tag} "${inside.name}" shows no focus`).toBe(true);
    await page.keyboard.press("Tab");
  }
  await page.keyboard.press("Shift+Tab");
  expect((await focused(page)).inDialog).toBe(true);
  await page.screenshot({ path: `${SHOTS}/keyboard-dialog.png` });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await focused(page)).name).toMatch(/^Record action/);
});

test("the account menu opens, moves and closes with the keyboard, and gives focus back", async ({ page }) => {
  await signInAs(page, "Lerato P");
  await page.goto("/desk", { waitUntil: "networkidle" });
  await page.getByTestId("account-menu").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  expect((await focused(page)).ring).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page.getByTestId("account-menu")).toBeFocused();
});

test("in the dark theme the focus ring still shows against the page", async ({ page }) => {
  await signInAs(page, "Thandi M");
  await page.evaluate(() => localStorage.setItem("londa-theme", "dark"));
  await page.goto("/protect", { waitUntil: "networkidle" });
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  const stop = await focused(page);
  expect(stop.ring).toBe(true);
  await page.screenshot({ path: `${SHOTS}/keyboard-dark.png` });
  await page.evaluate(() => localStorage.setItem("londa-theme", "light"));
});

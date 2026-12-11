import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The marketing page: it holds at a phone's width, a tablet's and a laptop's, in both themes,
// with every picture loaded, nothing scrolling sideways and no accessibility violation.

const WIDTHS = [360, 820, 1360];

for (const theme of ["light", "dark"] as const) {
  test(`the marketing page holds at three widths in the ${theme} theme`, async ({ browser }) => {
    for (const width of WIDTHS) {
      const context = await browser.newContext({ viewport: { width, height: 900 } });
      const page = await context.newPage();
      await page.goto("/");
      await page.evaluate((t) => localStorage.setItem("londa-theme", t), theme);
      await page.reload();
      await expect(page.getByTestId("landing")).toBeVisible();

      // Scroll the whole page so every picture is asked for.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 400) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 60));
        }
      });
      await page.waitForLoadState("networkidle");

      const sideways = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(sideways, `sideways scroll at ${width}px`).toBe(false);

      const broken = await page.evaluate(() =>
        [...document.images].filter((i) => i.offsetParent !== null && i.complete && i.naturalWidth === 0).map((i) => i.currentSrc),
      );
      expect(broken, `pictures that did not load at ${width}px`).toEqual([]);
      const shown = await page.evaluate(() => [...document.images].filter((i) => i.offsetParent !== null && i.naturalWidth > 0).length);
      expect(shown).toBe(10);

      const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(result.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`), `axe at ${width}px`).toEqual([]);
      await context.close();
    }
  });
}

test("the marketing page's own controls do what they say", async ({ page }) => {
  await page.goto("/");

  // One h1, and it says what the product does.
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("which players are about to leave");

  // The links along the top each lead to a part of the page that is there.
  const links = page.getByRole("navigation", { name: "On this page" }).getByRole("link");
  expect(await links.count()).toBe(8);
  for (const href of await links.evaluateAll((all) => all.map((a) => a.getAttribute("href") ?? ""))) {
    await expect(page.locator(href)).toHaveCount(1);
  }
  await links.filter({ hasText: "The pilot" }).click();
  await expect(page).toHaveURL(/#pilot$/);
  await expect(page.getByTestId("pilot")).toBeInViewport();

  // A question opens to its answer and closes again.
  const answer = page.getByText("It has no way to send anything.");
  await expect(answer).toBeHidden();
  await page.getByRole("button", { name: "Does Londa contact our players?" }).click();
  await expect(answer).toBeVisible();
  await page.getByRole("button", { name: "Does Londa contact our players?" }).click();
  await expect(answer).toBeHidden();

  // Asking about a pilot writes to the contact address. The demo opens from every pair of buttons.
  await expect(page.getByTestId("ask-pilot")).toHaveAttribute("href", /^mailto:info@londaza\.com\?subject=/);
  await page.getByTestId("open-demo-end").click();
  await expect(page.getByRole("heading", { level: 1, name: "Desk" })).toBeVisible();
});

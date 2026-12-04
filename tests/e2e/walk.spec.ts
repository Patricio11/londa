// The walk (ROADMAP.md Phase 9): every screen, for every role, at 1280px, 820px and 360px, in
// the light and the dark theme. It fails on sideways scroll, a server error, a console error,
// words that only a bug writes ("undefined", "NaN"), and, for the two roles that see the most,
// on any WCAG 2.2 AA violation an automated sweep can find. On the 300 player set.

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const sql = postgres(DB, { max: 1 });
const WIDTHS = [1280, 820, 360] as const;
const THEMES = ["light", "dark"] as const;
let routes: string[] = [];

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  resetDb();
  await importSmallSample("test-results/walk-sample");
  // Something on every screen: a promo list, a generated pack, a request waiting.
  const page = await browser.newPage({ baseURL: "http://localhost:3210" });
  await signInAs(page, "Lerato P");
  await page.goto("/lists/new?source=all");
  await page.getByLabel("Name of the list").fill("Week 49 win-back");
  await page.getByTestId("save-list").getByRole("button").click();
  await page.waitForURL(/\/lists\/[0-9a-f-]{36}$/);
  const listId = page.url().split("/").pop()!;
  await page.goto("/evidence/2026-11");
  await page.getByTestId("generate-pack").click();
  await page.getByTestId("pack-document").waitFor();
  await page.close();

  const [org] = await sql`select id from orgs limit 1`;
  const [lerato] = await sql`select id from org_members where display_name = 'Lerato P'`;
  await sql`update runs set first_scored_at = '2026-11-26T09:00:00+02:00' where week_id = '2026-W46'`;
  await sql`
    insert into platform_requests (org_id, kind, subject, note, asked_by_member_id, asked_by_label, asked_at, status)
    values (${org!.id}, 'reopen_week', '2026-W46', 'A corrected deposits file arrived after the week froze.', ${lerato!.id}, 'Lerato P', ${FIXED_NOW}::timestamptz, 'pending')`;

  const [keep] = await sql`
    select rp.player_code from run_players rp join runs r on r.id = rp.run_id
    where r.week_id = '2026-W49' and rp.keep_level <> 'none' order by rp.player_code limit 1`;
  const [locked] = await sql`select subject_id from audit_log where action = 'lock.placed' order by subject_id limit 1`;
  const [imported] = await sql`select id from imports order by created_at limit 1`;

  routes = [
    "/", "/desk", "/desk?week=2026-W46", "/keep", "/keep?tab=results", "/protect", "/protect?tab=results",
    "/lists", "/lists/new", "/lists/new?source=all", `/lists/${listId}`,
    "/players", "/players?q=P-1", `/players/${keep!.player_code}`, `/players/${locked!.subject_id}`,
    "/consent", "/exclusions", "/sent", "/evidence", "/evidence/2026-11", "/audit",
    "/imports", "/imports/new", `/imports/${imported!.id}`,
    "/rules", "/rules?tab=messages", "/rules?tab=assistant", "/team", "/settings", "/requests", "/no-such-page",
  ];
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

async function walk(page: Page, who: string, axe: boolean): Promise<string[]> {
  const problems: string[] = [];
  let where = "";
  page.on("console", (m) => {
    if (m.type() === "error" && !/the server responded with a status of 404/.test(m.text())) problems.push(`${where}: console error: ${m.text().slice(0, 160)}`);
  });
  page.on("pageerror", (e) => problems.push(`${where}: page error: ${e.message.slice(0, 160)}`));

  for (const theme of THEMES) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate((t) => localStorage.setItem("londa-theme", t), theme);
    for (const route of routes) {
      where = `${who} ${theme} ${route}`;
      await page.setViewportSize({ width: 1280, height: 800 });
      const response = await page.goto(route, { waitUntil: "networkidle" });
      const status = response?.status() ?? 0;
      if (status >= 500 || (status === 404 && route !== "/no-such-page")) problems.push(`${where}: status ${status}`);
      expect(await page.evaluate(() => document.documentElement.dataset.theme ?? "light"), where).toBe(theme);
      const text = await page.locator("main").first().innerText().catch(() => "");
      const bug = BUG_WORDS.exec(text);
      if (bug) problems.push(`${where}: the screen says "${bug[0]}"`);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(60);
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (sideways > 0) problems.push(`${where} at ${width}px: scrolls sideways by ${sideways}px`);
      }
      if (axe) {
        await page.setViewportSize({ width: 1280, height: 800 });
        const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        for (const v of result.violations) {
          problems.push(`${where}: axe ${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
        }
      }
    }
  }
  return problems;
}

const ROLES: Array<{ name: string; axe: boolean }> = [
  { name: "Lerato P", axe: true },
  { name: "Thandi M", axe: true },
  { name: "Sipho D", axe: false },
  { name: "Pieter V", axe: false },
  { name: "Nomsa K", axe: false },
  { name: "Ayanda N", axe: false },
];

for (const role of ROLES) {
  test(`every screen holds for ${role.name}: three widths, two themes, no error${role.axe ? ", no accessibility violation" : ""}`, async ({ page }) => {
    test.setTimeout(600_000);
    await signInAs(page, role.name);
    const problems = await walk(page, role.name, role.axe);
    expect([...new Set(problems)], [...new Set(problems)].join("\n")).toEqual([]);
  });
}

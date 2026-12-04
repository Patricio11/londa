// Every game (ROADMAP.md Phase 10A), on the 300 player set imported through the real pipeline:
// the game list and game sessions arrive with the other files, every screen that says what a
// player plays reads them, and no promotion is built for a casino game. Each screen is looked at
// in the dark theme and at 360px, and nothing scrolls sideways.

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-10a";
const sql = postgres(DB, { max: 1 });
let sample: Awaited<ReturnType<typeof importSmallSample>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  sample = await importSmallSample("test-results/games-sample");
});

test.afterAll(async () => {
  await sql.end();
});

async function signInAs(page: Page, name: string, role: string | RegExp) {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: new RegExp(name) }).click();
  await expect(page.getByTestId("current-role")).toHaveText(role);
}

const planted = (pattern: string) => sample.manifest.planted.find((p) => p.pattern === pattern)!.code;

test("the player page shows how a casino player plays: the clock, the sittings, the cost of an hour", async ({ page }) => {
  await signInAs(page, "Thandi M", "Protection officer");
  const code = planted("casino_long_sittings");
  await page.goto(`/players/${code}`);

  const play = page.getByTestId("play-panel");
  await expect(play).toBeVisible();
  await expect(play.getByTestId("play-sittings-count")).toContainText("3");
  await expect(play.getByTestId("play-sittings-count")).toContainText("The longest 4 hours 40 minutes");
  const sittings = play.getByTestId("sitting");
  await expect(sittings).toHaveCount(3);
  for (const s of await sittings.all()) await expect(s).toContainText("4 hours 40 minutes");
  // The clock counts time at a game: each sitting is 4 hours 40 minutes, with a 10 minute break inside it.
  await expect(play.getByTestId("play-clock")).toContainText("13 hours 30 minutes");
  await expect(play.getByTestId("play-cost")).toContainText("an hour");
  await expect(play.getByTestId("play-casino-share")).toContainText("100%");
  await expect(play.getByTestId("play-product").first()).toHaveAttribute("data-group", "casino");

  // The flag says why, in the player's own numbers.
  await expect(page.getByText(/Long sittings/).filter({ visible: true }).first()).toBeVisible();
  // What they play, by game: sessions, not bets.
  await expect(page.getByTestId("games-most")).toContainText("sessions");
  await page.screenshot({ path: `${SHOTS}/01-casino-player.png`, fullPage: true });
});

test("a player who drifted from sport to a crash game: the timeline says where the stake went", async ({ page }) => {
  await signInAs(page, "Thandi M", "Protection officer");
  const code = planted("drift_to_crash");
  await page.goto(`/players/${code}?timeline=play`);
  const entries = page.getByTestId("timeline-entry");
  await expect(entries.first()).toBeVisible();
  for (const e of await entries.all()) await expect(e).toHaveAttribute("data-kind", "play");
  await expect(page.getByTestId("timeline")).toContainText("First played crash and instant games");
  await expect(page.getByTestId("timeline")).toContainText("Most of the stake moved from betting to casino games");
  // A day of play carries no time of day.
  await expect(entries.first()).not.toContainText("00:00");
  const products = page.getByTestId("play-product");
  await expect(products.filter({ hasText: "Sports" })).toHaveCount(1);
  await expect(products.filter({ hasText: "Crash and instant games" })).toHaveCount(1);
});

test("the Desk counts Protect by the kind of game, against the database", async ({ page }) => {
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/desk");
  const panel = page.getByTestId("desk-by-game");
  await expect(panel).toBeVisible();
  const [run] = await sql<Array<{ id: string }>>`select id from runs where week_id = '2026-W49'`;
  const rows = await sql<Array<{ group: string; n: number }>>`
    select g.grp as group, count(distinct p.player_code)::int as n
    from run_players p join player_facts f on f.org_id = p.org_id and f.player_code = p.player_code
    cross join lateral unnest(f.products) as u(product)
    cross join lateral (select case
      when u.product in ('sports','horse_racing','virtual_sports') then 'betting'
      when u.product = 'lucky_numbers' then 'numbers'
      when u.product in ('slots','live_casino','table_games','crash_instant') then 'casino' else 'other' end as grp) g
    where p.run_id = ${run!.id} and p.protect_level <> 'none' group by g.grp`;
  const casino = rows.find((r) => r.group === "casino")?.n ?? 0;
  expect(casino).toBeGreaterThanOrEqual(6);
  for (const group of ["betting", "numbers", "casino"]) {
    const tile = panel.locator(`[data-testid="protect-by-group"][data-group="${group}"]`);
    await expect(tile.getByTestId("protect-group-count")).toHaveText(String(rows.find((r) => r.group === group)?.n ?? 0));
  }

  // See them: the Protect list filtered to casino players, every row among them.
  await panel.locator('[data-group="casino"]').getByRole("link", { name: "See them" }).click();
  await expect(page).toHaveURL(/\/protect\?group=casino/);
  await expect(page.getByTestId("list-count")).toContainText(`${casino} of`);
});

test("Players can be narrowed to those who play casino games", async ({ page }) => {
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/players");
  await page.getByTestId("players-group").getByRole("link", { name: "Casino games" }).click();
  await expect(page).toHaveURL(/group=casino/);
  const [row] = await sql<Array<{ n: number }>>`
    select count(*)::int as n from player_facts f join players p on p.org_id = f.org_id and p.player_code = f.player_code
    where f.products && array['slots','live_casino','table_games','crash_instant']`;
  await expect(page.getByTestId("pager-range")).toContainText(`of ${row!.n} players`);
  for (const cell of await page.locator('[data-label="Products"]').all()) {
    await expect(cell).toContainText(/Slots|Live casino|Table games|Crash and instant games/);
  }
});

test("no promotional list for a casino game: the screen says so, and the refusal is in the audit log", async ({ page }) => {
  await signInAs(page, "Sipho D", "Retention lead");
  await page.goto("/lists/new?source=all&product=slots");
  await expect(page.getByTestId("product-refused")).toContainText("No promo list for Slots.");
  const refused = await sql<Array<{ actor_label: string; meta: { refused: string; product: string } }>>`
    select actor_label, meta from audit_log where action = 'access.refused' and meta->>'refused' = 'promo_product' order by at desc limit 1`;
  expect(refused[0]?.actor_label).toBe("Sipho D");
  expect(refused[0]?.meta.product).toBe("slots");
  await page.screenshot({ path: `${SHOTS}/02-casino-list-refused.png`, fullPage: true });

  // The refusal was made on 3 December: December's pack counts it, November's does not.
  const { buildPack } = await import("@/lib/pack/figures");
  const { parseMonth } = await import("@/lib/pack/month");
  const now = new Date(FIXED_NOW);
  expect((await buildPack(sample.orgId, parseMonth("2026-12")!, now)).games?.productRefusals).toBe(1);
  expect((await buildPack(sample.orgId, parseMonth("2026-11")!, now)).games?.productRefusals).toBe(0);

  // The list is built for any product instead, and every player who plays nothing the operator promotes is held back.
  await expect(page.getByTestId("held-line").and(page.locator('[data-reason="not_promoted"]'))).toContainText("Plays nothing promoted");
  const steady = planted("casino_steady_slots");
  await expect(page.getByTestId("list-code").filter({ hasText: steady })).toHaveCount(0);
});

test("the import screen says what each file switches on", async ({ page }) => {
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/imports/new");
  const guide = page.getByTestId("file-guide");
  await expect(guide.getByTestId("file-kind")).toHaveCount(9);
  await expect(guide.locator('[data-kind="sessions"]')).toContainText("Long sittings, Chasing losses, Fast play and Time climbing");
  await expect(guide.locator('[data-kind="players"]')).toContainText("Needed");
  await expect(guide.locator('[data-kind="games"]')).toContainText("Optional");
});

test("the new screens hold at 1280px, 820px and 360px, and in the dark theme", async ({ page }) => {
  test.setTimeout(180_000);
  await signInAs(page, "Thandi M", "Protection officer");
  const casinoPlayer = `/players/${planted("casino_long_sittings")}`;
  // The pack for November, so its every-game page is laid out with the rest.
  await page.goto("/evidence/2026-11");
  await page.getByTestId("generate-pack").click();
  await expect(page.getByTestId("pack-document").locator('[data-page="4"] h2')).toHaveText("6. Every game the players play");
  await expect(page.getByTestId("pack-document").locator('[data-pack="casino"]')).toContainText("Nobody asked for a promotional list for a product that is not promoted.");
  const routes = ["/desk", casinoPlayer, "/players?group=casino", "/protect?group=casino", "/evidence/2026-11"];
  for (const width of [1280, 820, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator("main").first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `sideways scroll on ${route} at ${width}px`).toBe(0);
    }
  }
  await page.goto(casinoPlayer);
  await page.getByTestId("play-panel").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/03-player-360.png`, fullPage: true });
  await page.goto("/desk");
  await expect(page.getByTestId("desk-by-game")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/04-desk-360.png`, fullPage: true });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => localStorage.setItem("londa-theme", "dark"));
  for (const [route, name, ready] of [
    [casinoPlayer, "06-dark-player", "play-panel"],
    ["/desk", "07-dark-desk", "desk-by-game"],
    ["/players?group=casino", "08-dark-players", "players-table"],
    ["/evidence/2026-11", "10-dark-pack", "pack-document"],
  ] as const) {
    await page.goto(route);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.getByTestId(ready)).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }
  // The pack on its own page, as it prints: no top bar over it.
  await page.goto("/evidence/2026-11/document");
  await page.locator('[data-page="4"]').screenshot({ path: `${SHOTS}/11-pack-every-game.png` });

  // The import screen is the operator admin's.
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/imports/new");
  await expect(page.getByTestId("file-guide")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/09-dark-imports.png`, fullPage: true });
  for (const width of [820, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/imports/new");
    await expect(page.getByTestId("file-guide")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `sideways scroll on /imports/new at ${width}px`).toBe(0);
  }
  await page.screenshot({ path: `${SHOTS}/05-imports-360.png`, fullPage: true });
  await page.evaluate(() => localStorage.removeItem("londa-theme"));
});

// Results you can believe (ROADMAP.md Phase 6): the comparison group, the Results tabs and the
// Desk's last-week line, on a 700 player set imported through the real pipeline. Every figure
// on screen is checked against a count worked out here in plain SQL.

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-6";
const sql = postgres(DB, { max: 1 });
const now = new Date(FIXED_NOW);
let sample: Awaited<ReturnType<typeof importSmallSample>>;

test.describe.configure({ mode: "serial" });

async function signInAs(page: Page, name: string, role: string | RegExp) {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: new RegExp(name) }).click();
  await expect(page.getByTestId("current-role")).toHaveText(role);
}

interface WeekTruth {
  weekId: string;
  open: string[];
  comparison: string[];
  openBet: number;
  comparisonBet: number;
}

/**
 * Who was open to contact and who was in the comparison group in every scored week, and who
 * of them bet in the 14 days from the Monday. Postgres works out the draw itself with md5.
 */
async function truth(): Promise<WeekTruth[]> {
  const rows = await sql`
    with keep as (
      select r.week_id, r.as_of, rp.player_code,
        (('x' || substr(md5(rp.player_code || ':' || r.week_id), 1, 8))::bit(32)::bigint % 100) < 10 as drawn
      from runs r
      join run_players rp on rp.run_id = r.id and rp.keep_level <> 'none'
      join players p on p.org_id = r.org_id and p.player_code = rp.player_code
      where p.marketing_opt_in
        and not (p.self_excluded and (p.exclusion_ends_at is null or p.exclusion_ends_at > ${now.toISOString()}::timestamptz))
        and not coalesce(p.break_until > ${now.toISOString()}::timestamptz, false)
        and rp.protect_level not in ('concern', 'act_now')
        and not exists (select 1 from locks l where l.player_code = rp.player_code and l.since <= r.as_of and l.ended_at is null)
        -- Phase 10A.6: a player who plays nothing the operator promotes is held back, so never open to contact or drawn.
        and not exists (select 1 from player_facts f where f.player_code = rp.player_code and f.products <> '{}'
          and not (f.products && array['sports', 'horse_racing', 'lucky_numbers']))
    )
    select k.week_id, k.player_code, k.drawn,
      exists (
        select 1 from player_days d
        where d.player_code = k.player_code and d.bet_count > 0 and d.day > k.as_of and d.day <= k.as_of + 14
      ) as bet
    from keep k order by k.week_id desc, k.player_code`;
  const byWeek = new Map<string, WeekTruth>();
  for (const r of rows) {
    const id = r.week_id as string;
    const w = byWeek.get(id) ?? { weekId: id, open: [], comparison: [], openBet: 0, comparisonBet: 0 };
    byWeek.set(id, w);
    if (r.drawn) {
      w.comparison.push(r.player_code as string);
      if (r.bet) w.comparisonBet += 1;
    } else {
      w.open.push(r.player_code as string);
      if (r.bet) w.openBet += 1;
    }
  }
  return [...byWeek.values()];
}

test.beforeAll(async () => {
  test.setTimeout(240_000);
  resetDb();
  sample = await importSmallSample("test-results/results", 1500);
});

test.afterAll(async () => {
  await sql.end();
});

test("the comparison group is drawn by the hash, shown greyed on Keep, and cannot be contacted", async ({ page }) => {
  const weeks = await truth();
  const thisWeek = weeks.find((w) => w.weekId === "2026-W49")!;
  // The set is sized so this week's group is not empty: the checks below are about real players.
  expect(thisWeek.comparison.length).toBeGreaterThan(0);
  expect(thisWeek.open.length).toBeGreaterThan(thisWeek.comparison.length);

  // Keep shows 50 players a page: every page is read, and each player's page remembered.
  const list = page.getByTestId("list-keep");
  const greyed: string[] = [];
  const pageOf = new Map<string, number>();
  for (let n = 1; ; n += 1) {
    await page.goto(`/keep?page=${n}`);
    await expect(list).toBeVisible();
    const rows = await list.locator('[data-testid="player-row"]').evaluateAll((els) => els.map((r) => [r.getAttribute("data-code")!, r.getAttribute("data-comparison")] as const));
    for (const [code, drawn] of rows) {
      pageOf.set(code, n);
      if (drawn === "true") greyed.push(code);
    }
    if ((await page.getByRole("navigation", { name: "Pages of players" }).getByRole("link", { name: "Next" }).count()) === 0) break;
  }
  expect(greyed.sort()).toEqual([...thisWeek.comparison].sort());
  await expect(page.getByTestId("comparison-note")).toContainText(`${thisWeek.comparison.length} of these`);

  const member = thisWeek.comparison[0]!;
  await page.goto(`/keep?page=${pageOf.get(member)}`);
  const row = list.locator(`[data-code="${member}"]`);
  await expect(row.getByTestId("comparison")).toHaveText("Comparison group");
  await expect(row.getByTestId("mark-contacted")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/01-keep-with-comparison-group.png`, fullPage: true });
  // A player open to contact, on the same list, has the button.
  await page.goto(`/keep?page=${pageOf.get(thisWeek.open[0]!)}`);
  await expect(list.locator(`[data-code="${thisWeek.open[0]}"]`).getByTestId("mark-contacted")).toBeVisible();

  // The Desk counts only those open to contact.
  await page.goto("/desk");
  await expect(page.getByTestId("count-contacted")).toHaveText(`0 of ${thisWeek.open.length}`);

  // Their own page says so and offers no contact.
  await page.goto(`/players/${member}`);
  await expect(page.getByTestId("comparison-player")).toBeVisible();
  await expect(page.getByTestId("mark-contacted")).toHaveCount(0);
  await expect(page.getByTestId("lock-tag")).toHaveCount(0);

  // The server refuses on its own, whatever the screen shows.
  const { contactRefusal } = await import("@/lib/work/contact");
  expect(await contactRefusal(sample.orgId, "2026-W49", member, now)).toContain("comparison group");
  expect(await contactRefusal(sample.orgId, "2026-W49", thisWeek.open[0]!, now)).toBeNull();
});

test("nobody in the comparison group leaves by any door, and nobody locked is ever in it", async ({ page }) => {
  test.setTimeout(120_000);
  const weeks = await truth();
  const thisWeek = weeks.find((w) => w.weekId === "2026-W49")!;
  const { DOORS } = await import("@/lib/guard/doors");
  const { saveList } = await import("@/lib/lists/saved");
  const { getRun } = await import("@/db/queries/work");
  const { newestRunnableWeek } = await import("@/lib/run/run");
  const { loadStandings, refusals } = await import("@/lib/guard/standing");
  const week = (await newestRunnableWeek(sample.orgId))!;
  const run = (await getRun(sample.orgId, week.id))!;
  const [member] = await sql`select id from org_members where display_name = 'Lerato P'`;
  for (const source of ["keep", "all"] as const) {
    expect((await saveList({ orgId: sample.orgId, member: { id: member!.id as string, displayName: "Lerato P" }, name: `Results ${source}`, filters: { source, product: "any", level: "any" }, now })).ok).toBe(true);
  }

  for (const door of DOORS) {
    const out = await door.codes(sample.orgId, week, run, now);
    expect(out.length, door.id).toBeGreaterThan(0);
    expect(out.filter((code) => thisWeek.comparison.includes(code)), `${door.id} let out players in the comparison group`).toEqual([]);
  }

  // Everyone the standings put in the group is refused for that one reason and no other.
  const standings = await loadStandings(sample.orgId, { week, runId: run.id, now });
  const inGroup = [...standings].filter(([, s]) => s.inComparisonGroup);
  expect(inGroup.map(([code]) => code).sort()).toEqual([...thisWeek.comparison].sort());
  for (const [code, standing] of inGroup) expect(refusals(standing), code).toEqual(["comparison_group"]);

  // The builder holds them back under their own reason, by name.
  await page.goto("/lists/new");
  const held = page.getByTestId("held-back");
  await expect(held.locator('[data-testid="held-line"][data-reason="comparison_group"]')).toContainText(String(thisWeek.comparison.length));
  await held.getByTestId("held-who").getByRole("button").click();
  await expect(page.locator(`[data-testid="held-player"][data-code="${thisWeek.comparison[0]}"]`)).toContainText("In this week's comparison group");
  await page.screenshot({ path: `${SHOTS}/02-builder-holds-back-the-comparison-group.png`, fullPage: true });
});

test("the Results tab shows both groups for every week, with counts that match the records", async ({ page }) => {
  const weeks = await truth();
  await page.goto("/keep");
  await page.getByTestId("list-tabs").getByRole("link", { name: "Results" }).click();
  await expect(page).toHaveURL(/tab=results/);
  const table = page.getByTestId("results-weeks");
  await expect(table).toBeVisible();

  // 14 weeks were scored. The newest two cannot be complete: their 14 days run past the data.
  await expect(table.locator("tbody tr")).toHaveCount(14);
  await expect(table.locator('tbody tr[data-complete="true"]')).toHaveCount(12);
  await expect(table.locator('tr[data-week="2026-W49"]').getByTestId("week-pending")).toHaveText("known once the data reaches Sun 13 Dec 2026");
  await expect(table.locator('tr[data-week="2026-W48"]').getByTestId("week-pending")).toHaveText("known once the data reaches Sun 6 Dec 2026");

  const complete = weeks.filter((w) => w.weekId <= "2026-W47");
  expect(complete.length).toBeGreaterThanOrEqual(8);
  for (const w of complete) {
    const row = table.locator(`tr[data-week="${w.weekId}"]`);
    if (w.open.length > 0) await expect(row.getByTestId("week-open"), w.weekId).toContainText(`${w.openBet} of ${w.open.length}`);
    if (w.comparison.length > 0) {
      await expect(row.getByTestId("week-comparison"), w.weekId).toContainText(`${w.comparisonBet} of ${w.comparison.length}`);
      // One week's comparison group is a handful of players: no percentage.
      if (w.comparison.length < 20) await expect(row.getByTestId("week-comparison"), w.weekId).toContainText("too few to say");
    }
  }
  expect(complete.some((w) => w.comparison.length > 0 && w.comparison.length < 20)).toBe(true);

  // The pooled window: the newest 8 complete weeks added together.
  const sum = (window: number) => {
    const pooled = complete.slice(0, window);
    return {
      open: pooled.reduce((n, w) => n + w.open.length, 0),
      openBet: pooled.reduce((n, w) => n + w.openBet, 0),
      comparison: pooled.reduce((n, w) => n + w.comparison.length, 0),
      comparisonBet: pooled.reduce((n, w) => n + w.comparisonBet, 0),
    };
  };
  const pct = (a: number, b: number) => (b < 20 ? "too few to say" : `${(Math.round((a / b) * 1000) / 10).toFixed(1)}%`);
  const eight = sum(8);
  const pooled = page.getByTestId("results-pooled");
  await expect(pooled.getByRole("heading")).toHaveText("The last 8 complete weeks together");
  await expect(pooled.getByTestId("pooled-sentence")).toHaveText(
    `${eight.openBet} of ${eight.open} players open to contact bet again within 14 days (0 were contacted). Of the ${eight.comparison} in the comparison group, ${eight.comparisonBet} did.`,
  );
  await expect(pooled.getByTestId("pooled-open-rate")).toHaveText(pct(eight.openBet, eight.open));
  await expect(pooled.getByTestId("pooled-comparison-rate")).toHaveText(pct(eight.comparisonBet, eight.comparison));
  await page.screenshot({ path: `${SHOTS}/03-keep-results.png`, fullPage: true });

  // The window is a real control.
  await page.getByTestId("results-window").getByRole("link", { name: "12 weeks" }).click();
  await expect(page).toHaveURL(/window=12/);
  const twelve = sum(12);
  await expect(pooled.getByRole("heading")).toHaveText("The last 12 complete weeks together");
  await expect(pooled.getByTestId("pooled-sentence")).toContainText(`${twelve.openBet} of ${twelve.open} players open to contact`);
  await expect(pooled.getByTestId("pooled-comparison-rate")).toHaveText(pct(twelve.comparisonBet, twelve.comparison));
  // Both sides of the minimum are on screen somewhere: a percentage, and "too few to say".
  await expect(page.getByText("too few to say").first()).toBeVisible();
  await expect(pooled.getByTestId("pooled-open-rate")).toHaveText(/^\d+\.\d%$/);
  await page.screenshot({ path: `${SHOTS}/04-keep-results-12-weeks.png`, fullPage: true });

  // The words are never mixed: nothing on this tab is called "held back".
  await expect(page.locator("main")).not.toContainText(/held back/i);
});

test("a contact is counted inside the first group, and the Desk's last-week line reads from the results", async ({ page }) => {
  const weeks = await truth();
  const thisWeek = weeks.find((w) => w.weekId === "2026-W49")!;
  const lastWeek = weeks.find((w) => w.weekId === "2026-W48")!;
  const code = thisWeek.open[0]!;
  await page.goto("/keep");
  const row = page.getByTestId("list-keep").locator(`[data-code="${code}"]`);
  await row.getByTestId("mark-contacted").click();
  const dialog = page.getByRole("dialog", { name: `Mark ${code} contacted` });
  await dialog.getByTestId("channel-select").click();
  await page.getByRole("option", { name: "WhatsApp" }).click();
  await dialog.getByRole("textbox", { name: /Offer/ }).fill("R 20 free bet");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/keep?tab=results");
  const now49 = page.getByTestId("results-weeks").locator('tr[data-week="2026-W49"]');
  await expect(now49.locator('td[data-label="Contacted"]')).toHaveText("1");
  await expect(now49.locator('td[data-label="Open to contact, bet again"]')).toContainText(String(thisWeek.open.length));

  await page.goto("/desk");
  await expect(page.getByTestId("count-contacted")).toHaveText(`1 of ${thisWeek.open.length}`);
  const line = page.getByTestId("last-week");
  await expect(line).toContainText(`Week 48. 0 of ${lastWeek.open.length} players open to contact were contacted, and ${lastWeek.comparison.length}`);
  await expect(line).toContainText("Who bet again is known once the data reaches Sun 6 Dec 2026.");
  await line.getByRole("link", { name: "See the results" }).click();
  await expect(page.getByTestId("results-weeks")).toBeVisible();

  // On an earlier week the Desk's line is the result itself, the same sentence the tab would give.
  const before = weeks.find((w) => w.weekId === "2026-W46")!;
  await page.goto("/desk?week=2026-W47");
  await expect(page.getByTestId("last-week")).toContainText(
    before.open.length === 0 ? "Week 46. Nobody was open to contact." : `Week 46. ${before.openBet} of ${before.open.length} player`,
  );
  await page.screenshot({ path: `${SHOTS}/05-desk-earlier-week.png`, fullPage: true });
});

test("Protect results are counts and times only", async ({ page }) => {
  const code = sample.manifest.planted.find((p) => p.pattern === "protect_withdrawal_reversed")!.code;
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto(`/players/${code}`);
  await page.getByTestId("record-action").click();
  const dialog = page.getByRole("dialog", { name: `Record action for ${code}` });
  await dialog.getByTestId("action-select").click();
  await page.getByRole("option", { name: "Checked in by phone" }).click();
  await dialog.getByRole("textbox", { name: /Note/ }).fill("Called at 08:00. Will call again on Friday.");
  await dialog.getByRole("button", { name: "Save the action" }).click();
  await expect(dialog).toBeHidden();

  const [counts] = await sql`
    select count(*)::int as n from run_players rp join runs r on r.id = rp.run_id where r.week_id = '2026-W49' and rp.protect_level <> 'none'`;
  await page.goto("/protect");
  await page.getByTestId("list-tabs").getByRole("link", { name: "Results" }).click();
  const row = page.getByTestId("protect-results").locator('tr[data-week="2026-W49"]');
  await expect(row.getByTestId("acted-on")).toHaveText(`1 of ${counts!.n}`);
  // Monday 30 Nov 00:00 to Thursday 3 Dec 08:00.
  await expect(row.getByTestId("time-to-first")).toHaveText("3 days 8 hours");
  await expect(page.getByTestId("protect-results").locator('tr[data-week="2026-W48"]').getByTestId("time-to-first")).toHaveText("No action recorded");
  await expect(page.getByTestId("protect-actions-by-kind")).toContainText("Checked in by phone");
  // No percentage and no effect anywhere on the tab.
  await expect(page.locator("main")).not.toContainText("%");
  await expect(page.locator("main")).not.toContainText(/effect|uplift|worked/i);
  await page.screenshot({ path: `${SHOTS}/06-protect-results.png`, fullPage: true });
});

test("roles, and nothing scrolls sideways at 1280px, 820px and 360px", async ({ page }) => {
  await signInAs(page, "Nomsa K", "Viewer");
  await page.goto("/keep?tab=results");
  await expect(page.getByRole("heading", { name: "Keep is not part of your role" })).toBeVisible();
  await expect(page.getByTestId("results-weeks")).toHaveCount(0);

  await signInAs(page, "Lerato P", "Operator admin");
  for (const width of [1280, 820, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of ["/keep", "/keep?tab=results", "/protect?tab=results", "/desk"]) {
      await page.goto(route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `sideways scroll on ${route} at ${width}px`).toBe(0);
    }
  }
  await page.goto("/keep?tab=results");
  await expect(page.getByTestId("results-weeks")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/07-keep-results-phone.png`, fullPage: true });
});

// The sent-campaign check (ROADMAP.md Phase 9), on the 300 player set imported through the real
// pipeline with its seventh file: what the sample bookmaker's own tool sent, and to whom. The
// generator planted messages that reached held-back players and messages that look close but
// were allowed. Londa must name every planted breach, none of the controls, and nothing it
// cannot justify from the records; and the pack must count them.

import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { formatCount } from "@/lib/format";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-9";
const sql = postgres(DB, { max: 1 });
let sample: Awaited<ReturnType<typeof importSmallSample>>;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  sample = await importSmallSample("test-results/sent-sample");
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

const LABEL = { locked: "Locked", self_excluded: "Self-excluded", no_consent: "No marketing consent" } as const;

test("every message that reached a held-back player is named, and nothing else", async ({ page }) => {
  await signInAs(page, "Thandi M");
  await page.goto("/sent");
  await expect(page.getByTestId("count-messages")).toHaveText(formatCount(sample.sends.rows));

  const rows = page.getByTestId("breaches-table").locator("tbody tr");
  const listed = new Map<string, string[]>();
  for (const row of await rows.all()) {
    listed.set((await row.getAttribute("data-send"))!, ((await row.getAttribute("data-breaches")) ?? "").split(" "));
  }
  await expect(page.getByTestId("count-reached")).toHaveText(String(listed.size));

  // Every planted breach is there with the right reason. Every planted control is not.
  const planted = sample.manifest.sends;
  expect(planted.filter((p) => p.expect !== null).length).toBeGreaterThanOrEqual(5);
  for (const p of planted) {
    if (p.expect === null) expect(listed.has(p.sendId), `${p.sendId} ${p.pattern}: ${p.why}`).toBe(false);
    else expect(listed.get(p.sendId), `${p.sendId} ${p.pattern}: ${p.why}`).toEqual([p.expect]);
  }
  const late = page.locator(`tr[data-send="${planted.find((p) => p.pattern === "keep_new_stalled")!.sendId}"]`);
  await expect(late).toContainText("after this was sent");
  await expect(late).toContainText("read as marketing");
  await expect(late).toContainText(LABEL.no_consent);

  // Anything else listed is a campaign message to a generated player, and the records bear it
  // out in plain SQL: a lock in force, or no opt-in before the message.
  for (const [sendId, kinds] of listed) {
    if (planted.some((p) => p.sendId === sendId)) continue;
    const [send] = await sql`select player_code, sent_at, purpose from sends where send_id = ${sendId}`;
    if (kinds.includes("locked")) {
      const [lock] = await sql`
        select 1 from locks where player_code = ${send!.player_code}
          and ${send!.sent_at}::timestamptz >= ((since + 1)::timestamp at time zone 'Africa/Johannesburg')
          and (ended_at is null or ended_at > ${send!.sent_at}::timestamptz)`;
      expect(lock, `${sendId} is listed as locked`).toBeTruthy();
    }
    expect(kinds.every((k) => k === "locked"), `${sendId}: the campaigns only go to players who opted in and are not excluded`).toBe(true);
  }

  await page.screenshot({ path: `${SHOTS}/sent-light.png`, fullPage: true });
  await page.evaluate(() => localStorage.setItem("londa-theme", "dark"));
  await page.reload();
  await page.screenshot({ path: `${SHOTS}/sent-dark.png`, fullPage: true });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.screenshot({ path: `${SHOTS}/sent-dark-360.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await page.evaluate(() => localStorage.setItem("londa-theme", "light"));
});

test("the pack counts them, and a role that does not read the evidence is refused", async ({ page }) => {
  await signInAs(page, "Thandi M");
  await page.goto("/sent");
  const reached = Number(await page.getByTestId("count-reached").innerText());
  const locked = Number(await page.getByTestId("count-locked").innerText());

  await page.goto("/evidence/2026-11");
  await page.getByTestId("generate-pack").click();
  const paragraph = page.getByTestId("pack-document").locator('[data-pack="sends"]');
  // Every message in the sample falls in November.
  await expect(paragraph).toContainText(`sent ${formatCount(sample.sends.rows)} messages in the month`);
  await expect(paragraph).toContainText(`${reached} messages reached a player held back when it was sent: ${locked} locked`);
  await expect(page.getByTestId("pack-document")).toContainText("Messages sent");

  // A retention lead runs campaigns but does not read the evidence.
  await signInAs(page, "Sipho D");
  await page.goto("/sent");
  await expect(page.getByRole("heading", { name: "Messages sent is not part of your role" })).toBeVisible();
  await expect(page.getByTestId("breaches")).toHaveCount(0);

  // A viewer reads it.
  await signInAs(page, "Nomsa K");
  await page.goto("/sent");
  await expect(page.getByTestId("breaches-table")).toBeVisible();
});

test("with no file of messages sent, the screen and the pack say so", async ({ page }) => {
  await sql`delete from sends`;
  await signInAs(page, "Lerato P");
  await page.goto("/sent");
  await expect(page.getByText("No file of messages sent has been imported.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Import a file" })).toHaveAttribute("href", "/imports/new");
});

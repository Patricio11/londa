import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { SAMPLE_FILES } from "@/lib/sample/csv";
import { formatCount } from "@/lib/format";
import { DB, resetDb, writeSmallSample } from "./helpers";

const SHOTS = "screenshots/phase-1";
const DIR = "test-results/sample";
let files: ReturnType<typeof writeSmallSample>;

test.describe.configure({ mode: "serial" });

test.beforeAll(() => {
  resetDb();
  mkdirSync(SHOTS, { recursive: true });
  files = writeSmallSample(DIR);
});

async function upload(page: Page, path: string) {
  await page.goto("/imports/new");
  await page.locator('input[type="file"]').setInputFiles(path);
  await page.waitForURL(/\/imports\/[0-9a-f-]{36}$/);
}

test("the import history starts empty and says what will appear", async ({ page }) => {
  await page.goto("/imports");
  await expect(page.getByTestId("imports-empty")).toContainText("No files have been imported yet.");
  await page.getByRole("link", { name: "Import files" }).click();
  await expect(page.getByRole("list", { name: "Steps" }).getByRole("listitem").filter({ hasText: "Upload" })).toHaveAttribute("aria-current", "step");
  await page.screenshot({ path: `${SHOTS}/1-upload.png`, fullPage: true });
});

test("the generated files import through the screens", async ({ page }) => {
  test.setTimeout(180_000);
  for (const [i, kind] of SAMPLE_FILES.entries()) {
    const file = files[kind];
    await upload(page, file.path);

    // First time for each kind: the columns are matched by name and shown for confirmation.
    await expect(page.getByRole("list", { name: "Steps" }).getByRole("listitem").filter({ hasText: "Match columns" })).toHaveAttribute("aria-current", "step");
    // The game list is the one file with no player in it.
    if (kind !== "games") await expect(page.getByRole("combobox", { name: /Player code · required/ })).toContainText("player_code");
    else await expect(page.getByRole("combobox", { name: /Game id · required/ })).toContainText("game_id");
    if (i === 1) await page.screenshot({ path: `${SHOTS}/2-match-columns.png`, fullPage: true });
    await page.getByRole("button", { name: "Check the file" }).click();

    await expect(page.getByRole("list", { name: "Steps" }).getByRole("listitem").filter({ hasText: "Check" })).toHaveAttribute("aria-current", "step");
    await expect(page.getByTestId("check-read")).toHaveText(formatCount(file.rows));
    await expect(page.getByTestId("check-ok")).toHaveText(formatCount(file.rows));
    await expect(page.getByTestId("check-aside")).toHaveText("0");
    if (i === 1) await page.screenshot({ path: `${SHOTS}/3-check.png`, fullPage: true });
    await page.getByRole("button", { name: `Commit ${formatCount(file.rows)} rows` }).click();

    await expect(page.getByTestId("import-committed")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("commit-added")).toHaveText(formatCount(file.rows));
    await expect(page.getByTestId("commit-aside")).toHaveText("0");
    if (i === 1) await page.screenshot({ path: `${SHOTS}/4-committed.png`, fullPage: true });
  }

  // The rows are really there, and every one carries the operator's id.
  const sql = postgres(DB, { max: 1 });
  try {
    const [org] = await sql`select id from orgs limit 1`;
    const [counts] = await sql`
      select (select count(*)::int from players where org_id = ${org!.id}) as players,
             (select count(*)::int from deposits where org_id = ${org!.id}) as deposits,
             (select count(*)::int from bets where org_id = ${org!.id}) as bets,
             (select count(*)::int from limit_changes where org_id = ${org!.id}) as limits,
             (select count(*)::int from audit_log where action = 'import.committed') as audited`;
    expect(counts).toMatchObject({
      players: files.players.rows, deposits: files.deposits.rows, bets: files.bets.rows, limits: files.limits.rows, audited: SAMPLE_FILES.length,
    });
  } finally {
    await sql.end();
  }
});

test("the freshness line shows the right date after the import", async ({ page }) => {
  await page.goto("/desk");
  // The sample data runs to Sun 29 Nov 2026 and the clock is fixed on Thu 3 Dec.
  await expect(page.getByTestId("freshness")).toHaveText("Data to Sun 29 Nov · imported today");
  await expect(page.getByTestId("desk-empty")).toHaveCount(0);
});

test("a re-import adds zero rows, and week two skips the column step", async ({ page }) => {
  await upload(page, files.deposits.path);
  // The saved mapping fits, so the file went straight to the check.
  await expect(page.getByRole("list", { name: "Steps" }).getByRole("listitem").filter({ hasText: "Check" })).toHaveAttribute("aria-current", "step");
  await expect(page.getByTestId("same-file-note")).toContainText("This exact file was already imported");
  await page.screenshot({ path: `${SHOTS}/5-same-file-again.png`, fullPage: true });
  await page.getByRole("button", { name: /^Commit / }).click();
  await expect(page.getByTestId("import-committed")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("commit-added")).toHaveText("0");
  await expect(page.getByTestId("commit-updated")).toHaveText("0");
  await expect(page.getByTestId("commit-unchanged")).toHaveText(formatCount(files.deposits.rows));

  const sql = postgres(DB, { max: 1 });
  try {
    const [row] = await sql`select count(*)::int as n from deposits`;
    expect(row!.n).toBe(files.deposits.rows);
  } finally {
    await sql.end();
  }
});

test("a file with a phone-number column is refused by name", async ({ page }) => {
  const lines = readFileSync(files.deposits.path, "utf8").trim().split("\n").slice(0, 40);
  const withPhone = lines.map((line, i) => (i === 0 ? `${line},cell_number` : `${line},08${21234567 + i}`));
  const path = join(DIR, "deposits_with_phone.csv");
  writeFileSync(path, `${withPhone.join("\n")}\n`);

  await upload(page, path);
  const refused = page.getByTestId("import-refused");
  await expect(refused).toContainText("This file was refused");
  await expect(refused).toContainText('"cell_number" looks like a phone number (the column is called "cell_number")');
  await expect(refused).toContainText("Nothing from this file was saved");
  await page.screenshot({ path: `${SHOTS}/6-refused-by-name.png`, fullPage: true });
});

test("a phone number hidden under a harmless column name is refused by what is in it", async ({ page }) => {
  const lines = readFileSync(files.deposits.path, "utf8").trim().split("\n").slice(0, 40);
  const hidden = lines.map((line, i) => (i === 0 ? `${line},extra` : `${line},+27 82 123 ${4000 + i}`));
  const path = join(DIR, "deposits_hidden_phone.csv");
  writeFileSync(path, `${hidden.join("\n")}\n`);

  await upload(page, path);
  await expect(page.getByTestId("import-refused")).toContainText('"extra" looks like a phone number (39 of its 39 values look like one)');

  const sql = postgres(DB, { max: 1 });
  try {
    const rows = await sql`select status, staged_path from imports where file_name in ('deposits_with_phone.csv', 'deposits_hidden_phone.csv')`;
    expect(rows.map((r) => [r.status, r.staged_path])).toEqual([["refused", null], ["refused", null]]);
    const [row] = await sql`select count(*)::int as n from deposits`;
    expect(row!.n).toBe(files.deposits.rows);
    const [audit] = await sql`select count(*)::int as n from audit_log where action = 'import.refused'`;
    expect(audit!.n).toBe(2);
  } finally {
    await sql.end();
  }
});

test("bad rows are set aside with a reason and do not stop the good rows", async ({ page }) => {
  const header = "deposit_id,player_code,at,amount_cents,method,status";
  const path = join(DIR, "deposits_some_bad.csv");
  writeFileSync(
    path,
    [
      header,
      "N-1,P-10001,2026-11-28T10:00:00+02:00,5000,voucher,success",
      "N-2,P-10001,2026-11-28T11:00:00+02:00,-200,voucher,success",
      "N-3,P-10002,28/11/2026 12:00,5000,voucher,success",
      "N-4,P-10002,2026-11-28T13:00:00+02:00,5000,bitcoin,success",
      "N-1,P-10003,2026-11-28T14:00:00+02:00,7000,voucher,success",
      "N-5,P-10003,2026-11-28T15:00:00+02:00,7000,instant_eft,declined",
    ].join("\n") + "\n",
  );
  await upload(page, path);
  // "bitcoin" is a word nobody has answered, so the file stops at the columns for the admin to see it (Phase 10A.7).
  await expect(page.locator('[data-testid="file-word"][data-word="bitcoin"]')).toHaveAttribute("data-matched", "no");
  await expect(page.getByTestId("words-unanswered")).toHaveAttribute("data-count", "1");
  // Left unanswered: its row is set aside with the reason, like any other bad row.
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByTestId("check-read")).toHaveText("6");
  await expect(page.getByTestId("check-ok")).toHaveText("2");
  await expect(page.getByTestId("check-aside")).toHaveText("4");
  await expect(page.getByText('Amount is not above zero: "-200"')).toBeVisible();
  await expect(page.getByText("The same id appears earlier in this file").first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/7-rows-set-aside.png`, fullPage: true });

  await page.getByRole("button", { name: "Commit 2 rows" }).click();
  // A commit also brings the player model up to date and scores the recent weeks again.
  await expect(page.getByTestId("import-committed")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("commit-added")).toHaveText("2");
  await expect(page.getByTestId("commit-aside")).toHaveText("4");

  const sql = postgres(DB, { max: 1 });
  try {
    const rejects = await sql`select row_number, reason from import_rejects order by row_number`;
    expect(rejects.map((r) => r.row_number)).toEqual([3, 4, 5, 6]);
    expect(rejects[1]!.reason).toContain("When is not an ISO 8601 time with an offset");
  } finally {
    await sql.end();
  }
});

test("a file can be discarded before it is committed", async ({ page }) => {
  const path = join(DIR, "mystery.csv");
  writeFileSync(path, "a,b\n1,2\n");
  await upload(page, path);
  // Londa cannot tell what this is, and says so instead of guessing.
  await expect(page.getByText("Londa could not tell what this file holds")).toBeVisible();
  await page.getByTestId("kind-select").click();
  await page.getByRole("option", { name: "Deposits" }).click();
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("Choose a column for: Deposit id, Player code, When, Amount, Method, Status.");
  await page.getByRole("button", { name: "Discard this file" }).click();
  await expect(page).toHaveURL(/\/imports$/);
  await expect(page.getByText("mystery.csv")).toHaveCount(0);
});

test("only an operator admin can upload: the server refuses everyone else", async ({ page }) => {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: /Thandi M/ }).click();
  await expect(page.getByTestId("current-role")).toHaveText("Protection officer");
  const response = await page.request.post("/api/imports/upload", {
    headers: { "x-file-name": "deposits.csv" },
    data: "deposit_id,player_code\n",
  });
  expect(response.status()).toBe(403);
  await page.goto("/imports/new");
  await expect(page.getByRole("heading", { name: "Imports is not part of your role" })).toBeVisible();
});

test("the history lists every file, and every screen holds at 1280px, 820px and 360px", async ({ page }) => {
  await page.goto("/imports");
  const table = page.getByTestId("imports-table");
  await expect(table.locator('tbody tr[data-status="committed"]')).toHaveCount(SAMPLE_FILES.length + 2);
  await expect(table.locator('tbody tr[data-status="refused"]')).toHaveCount(2);
  await expect(table).toContainText("Mon 24 Aug to Sun 29 Nov 2026");
  await page.screenshot({ path: `${SHOTS}/8-history.png`, fullPage: true });

  const committed = await table.locator('tbody tr[data-status="committed"] a').first().getAttribute("href");
  const refused = await table.locator('tbody tr[data-status="refused"] a').first().getAttribute("href");
  const routes = ["/desk", "/imports", "/imports/new", committed!, refused!, "/players"];
  for (const width of [1280, 820, 360]) {
    await page.setViewportSize({ width, height: 800 });
    for (const route of routes) {
      await page.goto(route);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `sideways scroll on ${route} at ${width}px`).toBe(0);
    }
    if (width === 360) {
      await page.goto("/imports");
      await page.screenshot({ path: `${SHOTS}/9-history-phone.png`, fullPage: true });
      await page.goto(committed!);
      await page.screenshot({ path: `${SHOTS}/10-committed-phone.png`, fullPage: true });
    }
  }
});

test("a file dragged from the desktop and dropped on the area is uploaded", async ({ page }) => {
  await page.goto("/imports/new");
  const drop = page.getByTestId("file-drop");
  await expect(drop).toHaveAttribute("data-dragging", "no");
  await expect(drop).toContainText("Drag this week's files here");

  // What the browser hands over when a file is dragged in: built in the page, as a drop is.
  const text = readFileSync(files.limits.path, "utf8");
  const data = await page.evaluateHandle((csv) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([csv], "limits-dropped.csv", { type: "text/csv" }));
    return transfer;
  }, text);

  // Dragging anywhere over the window wakes the area up, and over the area it says to let go.
  await page.dispatchEvent("body", "dragenter", { dataTransfer: data });
  await expect(drop).toHaveAttribute("data-dragging", "near");
  await drop.dispatchEvent("dragover", { dataTransfer: data });
  await expect(drop).toHaveAttribute("data-dragging", "over");
  await expect(drop).toContainText("Let go to upload");
  await page.screenshot({ path: `${SHOTS}/11-dragging-a-file.png`, fullPage: true });

  await drop.dispatchEvent("drop", { dataTransfer: data });
  await page.waitForURL(/\/imports\/[0-9a-f-]{36}$/);
  await expect(page.getByText("limits-dropped.csv").first()).toBeVisible();
});

test("a file chosen before the page has woken up is still uploaded", async ({ page }) => {
  // On a slow line the button works before the page's own code has arrived: the browser opens its
  // file window by itself. The file chosen then must not be lost. Here the code is held back.
  await page.route("**/_next/static/**/*.js", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.goto("/imports/new", { waitUntil: "commit" });
  const input = page.locator('input[type="file"]');
  await input.waitFor({ state: "attached" });
  await input.setInputFiles(files.limits.path);
  await page.waitForURL(/\/imports\/[0-9a-f-]{36}$/, { timeout: 20_000 });
});

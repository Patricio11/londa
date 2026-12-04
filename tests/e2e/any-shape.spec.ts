// Files in any shape (ROADMAP.md Phase 10A.7). The 300 player sample is imported twice: once as
// Londa writes it, and once the way another platform might export it, with its own column names,
// semicolons, day-first local times, rand with a decimal comma, Y and N, and its own words. The
// second import goes through the Match step like an operator's first week, and must end in exactly
// the same figures: every row of every table, the player model, the weeks scored, the flags and
// the locks.

import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { formatCount } from "@/lib/format";
import { SAMPLE_FILES, type SampleFile } from "@/lib/sample/csv";
import { reshape } from "@/lib/sample/reshape";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-10a";
const STANDARD = "test-results/shape-standard";
const SHAPED = "test-results/shape-operator";
const sql = postgres(DB, { max: 1 });

test.describe.configure({ mode: "serial" });

test.afterAll(async () => {
  await sql.end();
});

type Prints = Record<string, { rows: number; md5: string }>;

/** Every row of every table the figures come from, less the ids of the operator and of the import. */
async function fingerprint(): Promise<Prints> {
  const [org] = await sql`select id from orgs where kind = 'operator' order by created_at limit 1`;
  const orgId = org!.id as string;
  const strip = "'{org_id,import_id,first_import_id,last_import_id,id}'::text[]";
  const queries: Record<string, string> = Object.fromEntries(
    ["players", "deposits", "withdrawals", "bets", "games", "game_sessions", "bonuses", "limit_changes", "sends", "player_days", "player_facts", "player_baselines", "standing_events"].map(
      (t) => [t, `select (to_jsonb(t) - ${strip})::text j from ${t} t where org_id = $1`],
    ),
  );
  queries.runs = "select (to_jsonb(r) - '{id,org_id,rule_set_id,ran_at,first_scored_at,reopened_until}'::text[])::text j from runs r where org_id = $1";
  queries.run_players = "select (r.week_id || ' ' || (to_jsonb(p) - '{org_id,run_id}'::text[])::text) j from run_players p join runs r on r.id = p.run_id where p.org_id = $1";
  queries.flags = "select (r.week_id || ' ' || (to_jsonb(f) - '{id,org_id,run_id}'::text[])::text) j from flags f join runs r on r.id = f.run_id where f.org_id = $1";
  queries.locks = "select (to_jsonb(l) - '{id,org_id,created_at,placed_by_member_id,ended_by_member_id}'::text[])::text j from locks l where org_id = $1";
  const out: Prints = {};
  for (const [name, q] of Object.entries(queries)) {
    const [r] = await sql.unsafe(`select count(*)::int as rows, coalesce(md5(string_agg(j, '|' order by j)), '') as md5 from (${q}) x`, [orgId]);
    out[name] = { rows: r!.rows as number, md5: r!.md5 as string };
  }
  return out;
}

/** Files through the real pipeline with what Londa proposes, the way week two runs: no screen, no answers. */
async function importShaped(kinds: readonly SampleFile[]): Promise<void> {
  const { createReadStream } = await import("node:fs");
  const { Readable } = await import("node:stream");
  const { getDemoOrg, listMembers } = await import("@/db/queries/orgs");
  const flow = await import("@/lib/import/flow");
  const { getImport } = await import("@/db/queries/imports");
  const { isFileKind } = await import("@/lib/import/kinds");
  const org = (await getDemoOrg())!;
  const who = { orgId: org.id, member: (await listMembers(org.id)).find((m) => m.roles.includes("operator_admin"))! };
  for (const kind of kinds) {
    const stream = Readable.toWeb(createReadStream(join(SHAPED, `${kind}.csv`))) as Parameters<typeof flow.receiveUpload>[3];
    const id = await flow.receiveUpload(who, `${kind}.csv`, kind, stream);
    const record = await getImport(org.id, id);
    if (record?.status === "uploaded" && isFileKind(record.kind) && record.mapping) await flow.runCheck(who, id, record.kind, record.mapping);
    const result = await flow.runCommit(who, id, { rebuild: false });
    expect(result?.rowsSetAside, `${kind} rows set aside`).toBe(0);
  }
}

async function signInAs(page: Page, name: string, role: string) {
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.getByRole("menuitemradio", { name: new RegExp(name) }).click();
  await expect(page.getByTestId("current-role")).toHaveText(role);
}

async function upload(page: Page, path: string) {
  await page.goto("/imports/new");
  await page.locator('input[type="file"]').setInputFiles(path);
  await page.waitForURL(/\/imports\/[0-9a-f-]{36}$/);
}

async function chooseOption(page: Page, combobox: RegExp, option: string) {
  await page.getByRole("combobox", { name: combobox }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

let standard: Prints;
let depositRows = 0;

test("the standard sample, for the figures to match", async () => {
  test.setTimeout(240_000);
  resetDb();
  mkdirSync(SHOTS, { recursive: true });
  mkdirSync(SHAPED, { recursive: true });
  const files = await importSmallSample(STANDARD);
  standard = await fingerprint();
  expect(standard.players!.rows).toBe(files.players.rows);
  expect(standard.flags!.rows).toBeGreaterThan(0);
  expect(standard.locks!.rows).toBeGreaterThan(0);
  for (const f of SAMPLE_FILES) writeFileSync(join(SHAPED, `${f}.csv`), reshape(f, readFileSync(join(STANDARD, `${f}.csv`), "utf8")));
  depositRows = files.deposits.rows;
});

test("another platform's export is read in its own shape and ends in the same figures", async ({ page }) => {
  test.setTimeout(300_000);
  resetDb();
  // Everything but the deposits as week two would run it: Londa's proposal, nobody asked.
  await importShaped(SAMPLE_FILES.filter((f) => f !== "deposits"));

  // The deposits through the screens, the first time this operator sends them.
  await signInAs(page, "Lerato P", "Operator admin");
  await upload(page, join(SHAPED, "deposits.csv"));
  await expect(page.getByRole("list", { name: "Steps" }).getByRole("listitem").filter({ hasText: "Match columns" })).toHaveAttribute("aria-current", "step");
  await expect(page.getByTestId("file-shape")).toHaveAttribute("data-delimiter", ";");
  await expect(page.getByTestId("file-shape")).toContainText("separated by semicolons");
  // Columns by meaning: none of these names is Londa's own.
  await expect(page.getByRole("combobox", { name: /^Deposit id · required/ })).toContainText("Transaction Ref");
  await expect(page.getByRole("combobox", { name: /^Player code · required/ })).toContainText("Customer No");
  await expect(page.getByRole("combobox", { name: /^When · required/ })).toContainText("Transaction Date");
  await expect(page.getByRole("combobox", { name: /^Amount · required/ })).toContainText("Amount (ZAR)");
  await expect(page.getByRole("combobox", { name: /^Method · required/ })).toContainText("Payment Method");
  await expect(page.getByRole("combobox", { name: /^Status · required/ })).toContainText("Result");
  // Values in their own layout, with examples read the way they will be.
  await expect(page.getByTestId("fmt-at")).toContainText("day first");
  await expect(page.getByTestId("fmt-amount_cents")).toContainText("Rand");
  const when = page.locator('[data-testid="read-field"][data-field="at"] [data-testid="read-example"]');
  await expect(when).toContainText("reads as");
  await expect(when).not.toContainText("does not read this way");
  await expect(page.locator('[data-testid="read-field"][data-field="amount_cents"] [data-testid="read-example"]')).toContainText(/reads as R\s?\d/); // Londa writes R and a thin space
  // The file's words: every one matched but PayShap, which Londa does not know.
  await expect(page.getByTestId("words-unanswered")).toHaveAttribute("data-count", "1");
  await expect(page.locator('[data-testid="file-word"][data-word="PayShap"]')).toHaveAttribute("data-matched", "no");
  await expect(page.locator('[data-testid="file-word"][data-word="Ozow"], [data-testid="file-word"][data-word="1Voucher"]').first()).toHaveAttribute("data-matched", "yes");
  await expect(page.locator('[data-testid="file-word"][data-word="Approved"]')).toHaveAttribute("data-matched", "yes");
  await page.screenshot({ path: `${SHOTS}/12-match-any-shape.png`, fullPage: true });

  // Switching the layout shows at once that the times no longer read.
  await chooseOption(page, /^When · column Transaction Date/, "2026-11-28T22:47:00+02:00 (ISO)");
  await expect(when).toContainText("does not read this way");
  await chooseOption(page, /^When · column Transaction Date/, "28/11/2026 22:47 (day first)");
  await expect(when).not.toContainText("does not read this way");

  await chooseOption(page, /PayShap/, "Instant EFT");
  await expect(page.getByTestId("words-unanswered")).toHaveAttribute("data-count", "0");
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByTestId("check-ok")).toHaveText(formatCount(depositRows));
  await expect(page.getByTestId("check-aside")).toHaveText("0");
  await expect(page.getByTestId("unknown-words")).toHaveCount(0);
  await page.getByRole("button", { name: `Commit ${formatCount(depositRows)} rows` }).click();
  await expect(page.getByTestId("import-committed")).toBeVisible({ timeout: 180_000 });
  await expect(page.getByTestId("commit-added")).toHaveText(formatCount(depositRows));

  // Every row of every table, the model, the weeks, the flags and the locks: the same.
  expect(await fingerprint()).toEqual(standard);
});

test("next week's file in the same shape goes straight to the check", async ({ page }) => {
  await signInAs(page, "Lerato P", "Operator admin");
  await upload(page, join(SHAPED, "deposits.csv"));
  await expect(page.getByRole("list", { name: "Steps" }).getByRole("listitem").filter({ hasText: "Check" })).toHaveAttribute("aria-current", "step");
  await expect(page.getByTestId("check-aside")).toHaveText("0");
  await expect(page.getByTestId("same-file-note")).toBeVisible();
  await page.getByRole("button", { name: "Discard this file" }).click();
  await page.waitForURL(/\/imports$/);
});

test("a word nobody has answered sets its rows aside, and comes back to be answered", async ({ page }) => {
  const lines = readFileSync(join(SHAPED, "deposits.csv"), "utf8").trim().split("\n");
  const pick = (method: string) => lines.find((l) => l.split(";")[4] === method)!;
  const crypto = pick("Skrill").split(";");
  crypto[4] = "Crypto Pay";
  const path = join(SHAPED, "deposits-new-word.csv");
  writeFileSync(path, `${[lines[0], pick("PayShap"), pick("Visa/Mastercard"), crypto.join(";")].join("\n")}\n`);

  await signInAs(page, "Lerato P", "Operator admin");
  await upload(page, path);
  // Too few rows to tell its words from the first rows, so the check finds the new one.
  await expect(page.getByTestId("check-aside")).toHaveText("1");
  await expect(page.getByTestId("unknown-words")).toContainText('"Crypto Pay"');
  await page.screenshot({ path: `${SHOTS}/13-check-unknown-word.png`, fullPage: true });

  await page.getByRole("button", { name: "Change the columns" }).click();
  await expect(page.locator('[data-testid="file-word"][data-word="Crypto Pay"]')).toHaveAttribute("data-matched", "no");
  await chooseOption(page, /Crypto Pay/, "Set the row aside");
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByTestId("check-aside")).toHaveText("1");
  await expect(page.getByRole("region", { name: "Why rows were set aside" })).toContainText('Method "Crypto Pay" was chosen to be set aside');

  await page.getByRole("button", { name: "Change the columns" }).click();
  await chooseOption(page, /Crypto Pay/, "Wallet");
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByTestId("check-aside")).toHaveText("0");
  await page.getByRole("button", { name: "Discard this file" }).click();
  await page.waitForURL(/\/imports$/);

  // Every step is in the audit log with who did it.
  const [n] = await sql`select count(*)::int as n from audit_log where action = 'import.reopened'`;
  expect(n!.n).toBe(2);
});

test("the Match step holds at 360px and in the dark theme", async ({ page }) => {
  await signInAs(page, "Lerato P", "Operator admin");
  await upload(page, join(SHAPED, "deposits-new-word.csv"));
  await page.getByRole("button", { name: "Change the columns" }).click();
  await expect(page.getByTestId("file-words")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.reload();
  await expect(page.getByTestId("read-as")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
  await page.screenshot({ path: `${SHOTS}/14-match-360.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => localStorage.setItem("londa-theme", "dark"));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByTestId("file-words")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/15-dark-match.png`, fullPage: true });
  await page.getByRole("button", { name: "Discard this file" }).click();
});

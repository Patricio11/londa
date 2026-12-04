// What an operator cannot do alone, the platform owner can grant: a frozen week reopened, a
// signed pack re-issued. Each step carries a note and is written to the audit log. And every
// download, in PDF, Excel or CSV, goes through the same checks and is audited with its format.
// On the 300 player set imported through the real pipeline.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, downloadAs, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/platform";
const sql = postgres(DB, { max: 1 });

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(180_000);
  resetDb();
  await importSmallSample("test-results/platform-sample");
  // Every week but this one was first built last week: they are frozen.
  await sql`update runs set first_scored_at = '2026-11-26T09:00:00+02:00', ran_at = '2026-11-26T09:00:00+02:00' where week_id <> '2026-W49'`;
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

const entries = (action: string) => sql`select actor_label, subject_type, subject_id, reason, meta from audit_log where action = ${action} order by id`;

async function ask(page: Page, button: string, note: string) {
  await page.getByTestId(button).click();
  const dialog = page.getByRole("dialog");
  const send = dialog.getByRole("button", { name: "Send to the platform owner" });
  // A note is required: too short, and the request cannot be sent.
  await dialog.getByRole("textbox", { name: /Note/ }).fill("late");
  await expect(send).toBeDisabled();
  await dialog.getByRole("textbox", { name: /Note/ }).fill(note);
  await expect(send).toBeEnabled();
  await send.click();
  await expect(dialog).toBeHidden();
}

async function decide(page: Page, kind: string, decision: "grant" | "decline", note: string) {
  await page.goto("/requests");
  const card = page.locator(`[data-testid="request"][data-status="pending"][data-kind="${kind}"]`);
  await card.getByTestId(`${decision}-request`).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: /Note/ }).fill(note);
  await dialog.getByRole("button", { name: decision === "grant" ? "Grant the request" : "Decline the request" }).click();
  await expect(dialog).toBeHidden();
}

test("a frozen week is reopened only at the platform owner's grant, each step with a note and in the audit log", async ({ page }) => {
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/desk?week=2026-W48");
  await expect(page.getByTestId("run-line")).toContainText("Frozen:");
  // There is no way to score it again here: only a way to ask.
  await expect(page.getByTestId("score-again")).toHaveCount(0);
  await ask(page, "ask-reopen", "The deposits file for 29 November was corrected after the week froze.");
  await expect(page.getByTestId("reopen-pending")).toContainText("Lerato P asked the platform owner to reopen this week");
  await expect(page.getByTestId("ask-reopen")).toHaveCount(0);
  const [made] = await entries("request.made");
  expect(made).toMatchObject({ actor_label: "Lerato P", subject_type: "week", subject_id: "2026-W48", reason: "The deposits file for 29 November was corrected after the week froze." });

  // A protection officer sees the operator's requests and cannot withdraw another's.
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/requests");
  await expect(page.getByTestId("request")).toHaveCount(1);
  await expect(page.getByTestId("request")).toContainText("Only Lerato P, who asked, can withdraw it.");
  await expect(page.getByTestId("withdraw-request")).toHaveCount(0);
  // A retention lead does not see them at all.
  await signInAs(page, "Sipho D", "Retention lead");
  await page.goto("/requests");
  await expect(page.getByRole("main")).toContainText("Requests are not part of your role");

  // The platform owner: no Desk, no week and no import line; requests to decide.
  await signInAs(page, "Ayanda N", "Platform owner");
  await page.goto("/");
  await page.getByTestId("open-demo").click();
  await expect(page).toHaveURL(/\/requests$/);
  await expect(page.getByTestId("requests-count")).toContainText("1 waiting");
  await page.screenshot({ path: `${SHOTS}/01-owner-requests.png` });
  await page.goto("/desk");
  await expect(page.getByRole("main")).toContainText("The Desk is for the operator's staff");

  // Declined first: nothing changes, and the operator reads why.
  await decide(page, "reopen_week", "decline", "Send the corrected file through Imports first, then ask again.");
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/desk?week=2026-W48");
  await expect(page.getByTestId("reopen-declined")).toContainText("Send the corrected file through Imports first");
  await expect(page.getByTestId("run-line")).toContainText("Frozen:");

  // Asked again, and granted: the week can be scored again until the end of this week.
  await ask(page, "ask-reopen", "The corrected deposits file is imported now. Please reopen Week 48.");
  await signInAs(page, "Ayanda N", "Platform owner");
  await decide(page, "reopen_week", "grant", "Granted: the corrected file is in the import log.");
  await expect(page.locator('[data-testid="request"][data-status="granted"]')).toContainText("Granted: the corrected file is in the import log.");

  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/desk?week=2026-W48");
  await expect(page.getByTestId("run-line")).toContainText("Reopened at the platform owner's grant: it can be scored again until Sun 6 Dec 2026, then it freezes again.");
  await expect(page.getByTestId("score-again")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/02-reopened-week.png` });
  await page.getByTestId("score-again").click();
  await expect.poll(async () => (await entries("weeks.scored")).filter((e) => String(e.reason).includes("Week 48 scored again")).length).toBe(1);
  const [run] = await sql`select ran_at, reopened_until from runs where week_id = '2026-W48'`;
  expect(new Date(run!.ran_at).toISOString()).toBe(new Date(FIXED_NOW).toISOString());
  // Other weeks stay frozen.
  await page.goto("/desk?week=2026-W47");
  await expect(page.getByTestId("run-line")).toContainText("Frozen:");

  // Asked, then withdrawn by the one who asked.
  await ask(page, "ask-reopen", "Week 47 may need the same correction as Week 48.");
  await page.goto("/requests");
  await page.locator('[data-testid="request"][data-status="pending"]').getByTestId("withdraw-request").click();
  await expect(page.locator('[data-testid="request"][data-status="withdrawn"]')).toHaveCount(1);

  const actions = (await sql`select action, actor_label from audit_log where action like 'request.%' order by id`).map((r) => `${r.action} ${r.actor_label}`);
  expect(actions).toEqual([
    "request.made Lerato P",
    "request.declined Ayanda N",
    "request.made Lerato P",
    "request.granted Ayanda N",
    "request.made Lerato P",
    "request.withdrawn Lerato P",
  ]);
  const [granted] = await entries("request.granted");
  expect(granted).toMatchObject({ subject_id: "2026-W48", reason: "Granted: the corrected file is in the import log." });
});

test("a signed pack is re-issued only at the grant, and the signed document is kept exactly as it was", async ({ page }) => {
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/evidence/2026-11");
  await page.getByTestId("generate-pack").click();
  await page.getByTestId("sign-pack").click();
  await page.getByRole("dialog").getByTestId("confirm-sign").click();
  await expect(page.getByTestId("pack-state")).toContainText("Signed by Thandi M");
  const [signed] = await sql`select html, hash from packs where month = '2026-11'`;

  await ask(page, "ask-reissue", "The exclusions count left out two players whose file arrived late.");
  await expect(page.getByTestId("reissue-pending")).toBeVisible();
  await expect(page.getByTestId("ask-reissue")).toHaveCount(0);

  await signInAs(page, "Ayanda N", "Platform owner");
  await decide(page, "reissue_pack", "grant", "Granted: re-check the exclusions table before signing again.");

  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/evidence/2026-11");
  await expect(page.getByTestId("pack-state")).toContainText("Draft");
  await expect(page.getByTestId("reissue-granted")).toContainText("Granted: re-check the exclusions table");
  const issue = page.getByTestId("pack-issue");
  await expect(issue).toHaveCount(1);
  await expect(issue).toContainText(signed!.hash as string);
  await page.screenshot({ path: `${SHOTS}/03-reissued-pack.png`, fullPage: true });

  // The kept document is the signed one, to the byte: its hash still matches.
  const [kept] = await sql`select id, html, hash from pack_issues where month = '2026-11'`;
  expect(kept!.html).toBe(signed!.html);
  expect(createHash("sha256").update(kept!.html as string).digest("hex")).toBe(signed!.hash);
  const opened = await page.request.get(`/evidence/2026-11/issue/${kept!.id}`);
  expect(opened.status()).toBe(200);
  expect(await opened.text()).toContain("Signed by Thandi M");

  // The seal check reads the kept issue too, and holds.
  await page.goto("/audit");
  await page.getByTestId("check-seal").click();
  await expect(page.getByTestId("seal-result")).toHaveAttribute("data-intact", "true");
});

test("downloads: PDF, Excel and CSV, through the same checks, each audited with its format", async ({ page }) => {
  await signInAs(page, "Thandi M", "Protection officer");
  await page.goto("/audit");
  await page.getByTestId("audit-export").click();
  await expect(page.getByRole("menu")).toContainText("A4 across, to print or hand over");
  await page.screenshot({ path: `${SHOTS}/04-download-menu.png` });
  await page.keyboard.press("Escape");

  const pdf = await downloadAs(page, "audit-export", "pdf");
  expect(pdf.suggestedFilename()).toBe("londa-audit-log-2026-12-03.pdf");
  expect(readFileSync(await pdf.path()).subarray(0, 5).toString()).toBe("%PDF-");
  const xlsx = await downloadAs(page, "audit-export", "xlsx");
  expect(xlsx.suggestedFilename()).toBe("londa-audit-log-2026-12-03.xlsx");
  const book = readFileSync(await xlsx.path());
  expect(book.subarray(0, 2).toString()).toBe("PK");
  expect(book.toString("latin1")).toContain("Sample data. These players are not real.");
  const csv = await downloadAs(page, "audit-export", "csv");
  expect(readFileSync(await csv.path(), "utf8").split("\n")[0]).toBe("when,who,action,what_was_done,about,note,seal");
  expect((await entries("audit.exported")).map((e) => (e.meta as { format: string }).format)).toEqual(["pdf", "xlsx", "csv"]);

  // The pack: the PDF is its five A4 pages; the workbook has a sheet per table.
  await page.goto("/evidence/2026-11");
  const packPdf = readFileSync(await (await downloadAs(page, "pack-download", "pdf")).path()).toString("latin1");
  expect(packPdf.startsWith("%PDF-")).toBe(true);
  expect(packPdf.match(/\/Type\s*\/Page[^s]/g)?.length).toBe(5);
  const packBook = readFileSync(await (await downloadAs(page, "pack-download", "xlsx")).path()).toString("latin1");
  expect(packBook).toContain('name="Summary"');
  expect(packBook).toContain('name="1. Players flagged, by level"');
  const packCsv = readFileSync(await (await downloadAs(page, "pack-download", "csv")).path(), "utf8");
  expect(packCsv).toContain("week,built_from_the_data_to,act_now,concern,watch,all");
  expect((await entries("pack.downloaded")).map((e) => (e.meta as { format: string }).format)).toEqual(["pdf", "xlsx", "csv"]);

  // A promo list: CSV for the CRM is codes only; Excel and PDF carry the same codes for people.
  await signInAs(page, "Lerato P", "Operator admin");
  await page.goto("/lists/new?source=all");
  await page.getByLabel("Name of the list").fill("Week 49 win-back");
  await page.getByTestId("save-list").getByRole("button").click();
  await expect(page).toHaveURL(/\/lists\/[0-9a-f-]{36}$/);
  const listCsv = readFileSync(await (await downloadAs(page, "export-link", "csv")).path(), "utf8").trim().split("\n");
  expect(listCsv[0]).toBe("player_code");
  const listBook = await downloadAs(page, "export-link", "xlsx");
  expect(listBook.suggestedFilename()).toBe("londa-week-49-win-back-data-to-2026-11-29.xlsx");
  const listText = readFileSync(await listBook.path()).toString("utf8");
  for (const code of listCsv.slice(1, 6)) expect(listText).toContain(code);
  const listPdf = await downloadAs(page, "export-link", "pdf");
  expect(readFileSync(await listPdf.path()).subarray(0, 5).toString()).toBe("%PDF-");
  const exported = await entries("list.exported");
  expect(exported.map((e) => (e.meta as { format: string }).format)).toEqual(["csv", "xlsx", "pdf"]);
  for (const e of exported) expect((e.meta as { players: number }).players).toBe(listCsv.length - 1);
  const [list] = await sql`select export_count from promo_lists`;
  expect(list!.export_count).toBe(3);
  await expect(page.getByTestId("export-panel")).toContainText("Last exported");

  // A phone: the menu fits.
  await page.setViewportSize({ width: 360, height: 760 });
  await page.getByTestId("export-link").click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/05-download-menu-phone.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

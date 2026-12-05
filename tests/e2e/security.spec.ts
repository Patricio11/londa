// Phase 12: security and data handling. The headers every answer carries, the limits on what can
// be uploaded and how fast, the registry row an operator may no longer change, retention (a report
// first, then deletion on a named person's word), the breach register, and an operator's exit:
// exported, deleted, certified, with the audit log and every other operator left exactly as they were.

import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { unzipSync } from "fflate";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { join, PASSWORD, type Person } from "./accounts";
import { DB, fingerprintOf, importSmallSample, resetDb, writeSmallSample, type Prints } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const SHOTS = "screenshots/phase-12";
const NAME = "Leaving Bookmaker";
const sql = postgres(DB, { max: 1 });
const app = postgres(DB.replace("//londa:londa@", "//londa_app:londa_app@"), { max: 1 });
let sampleOrg: string;
let leaving: string;
let owner: Person;
let admin: Person;
let sampleBefore: Prints;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  resetDb();
  sampleOrg = (await importSmallSample("test-results/security-sample")).orgId;
  execSync("npm run platform:owner", { stdio: "ignore" });
});

test.afterAll(async () => {
  for (const p of [owner, admin]) await p?.context.close();
  await sql.end();
  await app.end();
});

const audits = (action: string, org: string) =>
  sql<Array<{ actor: string; reason: string | null; meta: Record<string, unknown> | null }>>`
    select a.actor_label as actor, a.reason, a.meta from audit_log a join orgs o on o.id = a.org_id where a.action = ${action} and o.name = ${org} order by a.id`;

async function dialog(page: Page, button: string) {
  await page.getByTestId(button).click();
  return page.getByRole("dialog");
}

/** One statement as the product's own role with a context set, always rolled back. Gives back "ok <rows>", or the database's refusal. */
async function asRole(ctx: { org?: string; platform?: string }, statement: string): Promise<string> {
  let said = "";
  await app
    .begin(async (tx) => {
      await tx`select set_config('app.org_id', ${ctx.org ?? ""}, true), set_config('app.platform', ${ctx.platform ?? ""}, true), set_config('app.gate', '', true)`;
      try {
        said = `ok ${(await tx.unsafe(statement)).count}`;
      } catch (e) {
        said = (e as Error).message;
      }
      throw new Error("rollback");
    })
    .catch(() => {});
  return said;
}
const asOperator = (org: string, statement: string) => asRole({ org }, statement);

async function dark(page: Page, on: boolean) {
  await page.evaluate((d) => {
    document.documentElement.dataset.theme = d ? "dark" : "light";
  }, on);
  await page.waitForTimeout(500);
}

const meta = (v: unknown): Record<string, unknown> => (typeof v === "string" ? JSON.parse(v) : v) as Record<string, unknown>;

test("every page says what it may load, and nothing a page does is refused by it", async ({ page }) => {
  const refused: string[] = [];
  page.on("console", (m) => {
    if (/content security policy/i.test(m.text())) refused.push(m.text());
  });
  page.on("pageerror", (e) => refused.push(e.message));

  const response = (await page.goto("/desk"))!;
  const h = response.headers();
  const policy = h["content-security-policy"]!;
  const nonce = policy.match(/'nonce-([^']+)'/)?.[1];
  expect(nonce, "a number for this request alone").toBeTruthy();
  expect(policy).toContain(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`);
  expect(policy).not.toContain("unsafe-eval");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("form-action 'self'");
  expect(policy).toContain("object-src 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("same-origin");
  expect(h["strict-transport-security"]).toContain("max-age=63072000");
  expect(h["permissions-policy"]).toContain("camera=()");
  expect(h["cross-origin-opener-policy"]).toBe("same-origin");
  expect(h["x-powered-by"]).toBeUndefined();
  // The number is new for every request, and every script the page carries has it.
  const second = await page.request.get("/desk");
  expect(second.headers()["content-security-policy"]!.match(/'nonce-([^']+)'/)?.[1]).not.toBe(nonce);
  // As the server sent the page: every script in it carries this request's number.
  const tags = (await response.text()).match(/<script[^>]*>/g) ?? [];
  expect(tags.length, (await response.text()).slice(0, 300)).toBeGreaterThan(3);
  for (const tag of tags) expect(tag, tag).toContain(`nonce="${nonce}"`);

  // Markup slipped into the page, as a stored value shown unescaped would be: the script in it does not run.
  await page.evaluate(() => {
    document.body.insertAdjacentHTML("beforeend", `<img src="data:image/gif;base64,AAAA" onerror="window.__slipped = true"><a id="slip" href="javascript:window.__slipped = true">x</a>`);
    (document.getElementById("slip") as HTMLAnchorElement).click();
  });
  await expect.poll(() => refused.length, { message: "the slipped script was refused, and said so" }).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { __slipped?: boolean }).__slipped)).toBeUndefined();
  refused.length = 0;

  // The screens themselves work under the policy: the theme script, charts, dialogs, the signed pack.
  for (const path of ["/desk", "/keep", "/protect", "/lists/new", "/players", "/evidence", "/audit", "/settings", "/imports/new", "/sign-in", "/"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  await page.goto("/desk");
  await page.getByTestId("account-menu").click();
  await page.keyboard.press("Escape");
  expect(refused, "nothing a screen does is refused").toEqual([]);

  // An answer from the API is data: opened on its own it may load nothing, and it is never kept.
  const api = await page.request.get("/api/jobs/00000000-0000-0000-0000-000000000000");
  expect(api.headers()["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'none'");
  expect(api.headers()["cache-control"]).toContain("no-store");
  expect(api.headers()["x-content-type-options"]).toBe("nosniff");
});

test("a file is a CSV by what is in it, and too many too fast are turned away once on the record", async ({ page }) => {
  await page.goto("/desk");
  const send = (name: string, data: Buffer | string) => page.request.post("/api/imports/upload", { headers: { "x-file-name": name }, data });

  // A workbook renamed to .csv.
  const workbook = await send("bets.csv", Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(200, 7)]));
  expect(workbook.status()).toBe(400);
  expect((await workbook.json()).error).toBe("This file is an Excel workbook or a zip file named as a CSV. Open it and save it as CSV, then upload that.");
  const binary = await send("deposits.csv", Buffer.from([0x61, 0x2c, 0x62, 0x0a, 0x00, 0x01, 0x02]));
  expect((await binary.json()).error).toMatch(/not text/);
  const named = await send("bets.xlsx", "a,b\n1,2\n");
  expect((await named.json()).error).toBe("Only .csv files can be imported.");
  // Nothing of a refused file stays in the imports.
  expect((await sql`select count(*)::int as n from imports where org_id = ${sampleOrg} and status = 'uploaded'`)[0]!.n).toBe(0);
  const refusals = (await audits("import.refused", "Sample Bookmaker")).map((r) => r.reason);
  expect(refusals).toEqual(
    expect.arrayContaining(["This file is an Excel workbook or a zip file named as a CSV. Open it and save it as CSV, then upload that.", "Only .csv files can be imported."]),
  );

  // Sixty files in ten minutes is the limit. The sixty-first is turned away, and so is the next.
  const before = refusals.length;
  await sql`delete from upload_attempts`;
  await sql`insert into upload_attempts (org_id, ok, at) select ${sampleOrg}, true, now() - interval '1 minute' from generate_series(1, 60)`;
  const first = await send("players.csv", "player_code\nP-1\n");
  expect(first.status()).toBe(429);
  expect(Number(first.headers()["retry-after"])).toBeGreaterThan(400);
  expect((await first.json()).error).toMatch(/^More than 60 files were sent in 10 minutes, so no more are taken for now\. Try again in (9|10) minutes\.$/);
  expect((await send("players.csv", "player_code\nP-1\n")).status()).toBe(429);
  const after = await audits("import.refused", "Sample Bookmaker");
  expect(after.length - before, "one entry for the hold, not one for every file").toBe(1);
  expect(after.at(-1)!.reason).toContain("More than 60 files");
  // Once the window has passed, files are taken again.
  await sql`update upload_attempts set at = at - interval '11 minutes'`;
  expect((await send("players.csv", "player_code,registered_at\n")).status()).toBe(200);
  await sql`delete from upload_attempts`;
});

test("the platform owner adds an operator, its admin joins, and its files are imported", async ({ browser }) => {
  test.setTimeout(240_000);
  owner = await join(browser, sql, "info@londaza.com", "Pat Owner", { twoFactor: true });
  const page = owner.page;
  await page.goto("/platform/operators");
  const add = await dialog(page, "add-operator");
  await add.getByLabel("Name, as on the licence").fill(NAME);
  await add.getByTestId("province-select").click();
  await page.getByRole("option", { name: "Gauteng" }).click();
  await add.getByLabel("Licensing board").fill("Gauteng Gambling Board");
  await add.getByLabel("Licence number").fill("SAMPLE-0000");
  await add.getByLabel("First operator admin · email").fill("admin@leaving.test");
  await add.getByRole("button", { name: "Add the operator" }).click();
  await expect(page).toHaveURL(/\/platform\/operators\/[0-9a-f-]{36}$/);
  leaving = page.url().split("/").at(-1)!;
  const check = await dialog(page, "record-licence-check");
  await check.getByLabel(/How it was checked/).fill("A throwaway operator made by the tests. There is no licence to check.");
  await check.getByRole("button", { name: "Record it" }).click();
  await expect(page.getByTestId("operator-status")).toHaveText("Active");
  admin = await join(browser, sql, "admin@leaving.test", "Thabo L", { twoFactor: true });

  // Its own files, through the real pipeline, as its own admin.
  const files = writeSmallSample("test-results/security-leaving", 120);
  const { createReadStream } = await import("node:fs");
  const { Readable } = await import("node:stream");
  const { inOrg } = await import("@/db/context");
  const flow = await import("@/lib/import/flow");
  const { getImport } = await import("@/db/queries/imports");
  const { isFileKind } = await import("@/lib/import/kinds");
  const { SAMPLE_FILES } = await import("@/lib/sample/csv");
  const [member] = await sql<Array<{ id: string; display_name: string }>>`select id, display_name from org_members where org_id = ${leaving}`;
  const who = { orgId: leaving, member: { id: member!.id, displayName: member!.display_name } };
  await inOrg(leaving, async () => {
    for (const kind of SAMPLE_FILES) {
      const stream = Readable.toWeb(createReadStream(files[kind].path)) as Parameters<typeof flow.receiveUpload>[3];
      const id = await flow.receiveUpload(who, `${kind}.csv`, kind, stream);
      const record = await getImport(leaving, id);
      if (record?.status === "uploaded" && isFileKind(record.kind) && record.mapping) await flow.runCheck(who, id, record.kind, record.mapping);
      await flow.runCommit(who, id, { rebuild: kind === "limits" });
    }
  });
  expect((await sql`select count(*)::int as n from players where org_id = ${leaving}`)[0]!.n).toBe(120);
  expect((await sql`select count(*)::int as n from runs where org_id = ${leaving}`)[0]!.n).toBeGreaterThan(0);
  sampleBefore = await fingerprintOf(sql);
});

test("an operator cannot change its own registration at the database, nor read Londa's own records", async () => {
  // What the platform owner checked and decided is the platform owner's.
  for (const change of [
    "status = 'pending'",
    "name = 'Renamed'",
    "licence_number = 'OTHER-1'",
    "licence_checked_at = now()",
    "retention_months = 1",
    "closed_at = now()",
    "is_sample = true",
    "kind = 'platform'",
    "suspended_reason = 'x'",
  ]) {
    expect(await asOperator(leaving, `update orgs set ${change} where id = '${leaving}'`), change).toContain("Only the platform owner changes an operator's registration.");
  }
  expect(await asOperator(leaving, `update orgs set promo_products = '{"on":["slots"],"granted":["slots"]}'::jsonb where id = '${leaving}'`)).toContain(
    "Only the platform owner grants a product.",
  );
  expect(await asOperator(leaving, `delete from orgs where id = '${leaving}'`)).toContain("Only the platform owner adds or removes an operator.");
  // What it may still change: its assistant switch, which granted products it promotes, and the pruned day, forwards only.
  expect(await asOperator(leaving, `update orgs set ai_filters_on = not ai_filters_on where id = '${leaving}'`)).toBe("ok 1");
  expect(await asOperator(leaving, `update orgs set promo_products = '{"on":["sports"],"granted":[]}'::jsonb where id = '${leaving}'`)).toBe("ok 1");
  expect(await asOperator(leaving, `update orgs set pruned_before = '2026-01-01' where id = '${leaving}'`)).toBe("ok 1");
  await sql`update orgs set pruned_before = '2026-02-01' where id = ${leaving}`;
  expect(await asOperator(leaving, `update orgs set pruned_before = '2026-01-01' where id = '${leaving}'`)).toContain("only moves forward");
  await sql`update orgs set pruned_before = null where id = ${leaving}`;

  // The email log holds invitation links. Any part of the product may add to it. Only the platform owner reads it.
  expect((await sql`select count(*)::int as n from email_log`)[0]!.n).toBeGreaterThan(1);
  expect(await asOperator(leaving, "select * from email_log")).toBe("ok 0");
  expect(await asOperator(leaving, "delete from email_log")).toBe("ok 0");
  expect(await asRole({}, "select * from email_log")).toBe("ok 0");
  expect(await asOperator(leaving, `insert into email_log ("to", subject, body, purpose, status, created_at) values ('a@b.test', 's', 'b', 'test', 'kept', now())`)).toBe("ok 1");
  // The breach register, and another operator's retention report, are not an operator's to see.
  await sql`insert into breaches (ref, title, what, data_kinds, found_at, found_how, operators, people, status, recorded_by_member_id, recorded_by_label, recorded_at)
    select 'B-2000-001', 'A test entry', 'Nothing happened', 'None', now(), 'By the test', '[]'::jsonb, 'None', 'closed', id, 'Test', now() from org_members where org_id = ${leaving} limit 1`;
  expect(await asOperator(leaving, "select * from breaches")).toBe("ok 0");
  expect(await asOperator(leaving, "select * from breach_steps")).toBe("ok 0");
  expect(
    await asOperator(
      leaving,
      `insert into breaches (ref, title, what, data_kinds, found_at, found_how, operators, people, status, recorded_by_member_id, recorded_by_label, recorded_at)
       select 'B-2000-002', 't', 'w', 'd', now(), 'h', '[]'::jsonb, 'p', 'open', id, 'x', now() from org_members limit 1`,
    ),
  ).toContain("row-level security");
  await sql`delete from breaches where ref = 'B-2000-001'`;
});

test("retention: the platform owner records the period, a report comes first, and an admin's word deletes", async () => {
  test.setTimeout(180_000);
  const page = owner.page;
  await page.goto(`/platform/operators/${leaving}`);
  await expect(page.getByTestId("retention-period")).toHaveText("Not recorded. Nothing is pruned until it is.");
  // With no period, nothing is looked for and nothing can be deleted.
  const a = admin.page;
  await a.goto("/settings");
  await expect(a.getByTestId("retention-period")).toContainText("Not recorded yet");
  await expect(a.getByTestId("check-retention")).toHaveCount(0);

  const set = await dialog(page, "set-retention");
  await set.locator("input").evaluateAll((inputs) =>
    inputs.forEach((i) => {
      i.removeAttribute("min");
      i.removeAttribute("required");
    }),
  );
  await set.getByLabel("Months").fill("2");
  await set.getByLabel(/Where it was agreed/).fill("Data processing agreement of 1 December 2026, clause 9.2.");
  await set.getByRole("button", { name: "Record it" }).click();
  await expect(set.locator("p[role=alert]")).toContainText("from 3 to 120");
  await set.getByLabel("Months").fill("3");
  await set.getByRole("button", { name: "Record it" }).click();
  await expect(page.getByTestId("retention-period")).toContainText("3 months. Recorded");
  await expect(page.getByTestId("retention-period")).toContainText("clause 9.2");
  expect((await audits("retention.set", NAME)).map((x) => x.actor)).toEqual(["Pat Owner"]);
  expect((await audits("retention.set", "Londa")).length).toBe(1);

  // What is past three months on 3 December 2026: everything finished before 3 September.
  const CUT = "2026-09-03";
  const edge = `('${CUT}'::date::timestamp at time zone 'Africa/Johannesburg')`;
  const n = async (q: string) => (await sql.unsafe(q))[0]!.n as number;
  const past = async () => ({
    bets: await n(`select count(*)::int as n from bets where org_id = '${leaving}' and coalesce(settled_at, placed_at) < ${edge}`),
    deposits: await n(`select count(*)::int as n from deposits where org_id = '${leaving}' and at < ${edge}`),
    withdrawals: await n(`select count(*)::int as n from withdrawals where org_id = '${leaving}' and coalesce(completed_at, requested_at) < ${edge}`),
    game_sessions: await n(`select count(*)::int as n from game_sessions where org_id = '${leaving}' and ended_at < ${edge}`),
    bonuses: await n(`select count(*)::int as n from bonuses where org_id = '${leaving}' and greatest(granted_at, coalesce(wagering_met_at, granted_at)) < ${edge}`),
  });
  type Raw = keyof Awaited<ReturnType<typeof past>>;
  const want = await past();
  expect(want.bets).toBeGreaterThan(20);
  expect(want.deposits).toBeGreaterThan(5);
  const rows = (t: string) => n(`select count(*)::int as n from ${t} where org_id = '${leaving}'`);
  const kept: Record<string, number> = {};
  for (const t of Object.keys(want) as Raw[]) kept[t] = (await rows(t)) - want[t];
  const print = async (t: string) =>
    ({ ...(await sql.unsafe(`select md5(coalesce(string_agg(md5((to_jsonb(x))::text), '' order by md5((to_jsonb(x))::text)), '')) as m, count(*)::int as n from ${t} x where org_id = '${leaving}'`))[0]! });
  const stays = ["player_days", "player_baselines", "run_players", "flags", "limit_changes", "players"];
  const before: Record<string, unknown> = {};
  for (const t of stays) before[t] = await print(t);

  // The admin counts. The report says how many of each, and deletes nothing.
  await a.reload();
  await expect(a.getByTestId("retention-period")).toContainText("3 months. Recorded by Pat Owner");
  await a.getByTestId("check-retention").click();
  await expect(a.getByTestId("retention-report")).toContainText(`from before ${CUT}`);
  const cells = await a
    .getByTestId("retention-counts")
    .locator("tbody tr")
    .evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent!.replace(/\s/g, ""))));
  expect(Object.fromEntries(cells)).toEqual({
    Bets: String(want.bets),
    Deposits: String(want.deposits),
    Withdrawals: String(want.withdrawals),
    Gamesessions: String(want.game_sessions),
    Bonuses: String(want.bonuses),
  });
  expect(await past()).toEqual(want);
  const reported = await audits("retention.reported", NAME);
  expect(reported).toHaveLength(1);
  expect(reported[0]!.actor).toBe("Thabo L");
  expect(reported[0]!.reason).toContain("Nothing is deleted until an operator admin says so.");
  // Counting again changes nothing and writes nothing new.
  await a.getByTestId("check-retention").click();
  await expect(a.getByTestId("check-retention")).toHaveText("Count again now");
  expect(await audits("retention.reported", NAME)).toHaveLength(1);
  // The platform owner sees that it is waiting, and how many rows, and no more.
  await page.reload();
  await expect(page.getByTestId("retention-waiting")).toContainText("Waiting for an operator admin to delete them.");
  await page.screenshot({ path: `${SHOTS}/00-operator-retention.png`, fullPage: true });
  await a.screenshot({ path: `${SHOTS}/01-retention-report.png`, fullPage: true });
  await dark(a, true);
  await a.screenshot({ path: `${SHOTS}/02-retention-report-dark.png`, fullPage: true });
  await dark(a, false);
  await a.setViewportSize({ width: 360, height: 760 });
  await a.screenshot({ path: `${SHOTS}/03-retention-report-360.png`, fullPage: true });
  await a.setViewportSize({ width: 1280, height: 800 });

  // Deleting needs a reason, and a name goes on it.
  const prune = await dialog(a, "prune");
  await expect(prune).toContainText(`rows from before ${CUT}`);
  await a.screenshot({ path: `${SHOTS}/04-retention-confirm.png` });
  await prune.getByRole("button", { name: "Delete them" }).click();
  await expect(prune.locator("p[role=alert]")).toContainText("at least 10 characters");
  expect(await past()).toEqual(want);
  await prune.getByLabel(/Who agreed/).fill("Agreed with the compliance officer on 3 December 2026.");
  await prune.getByRole("button", { name: "Delete them" }).click();
  await expect(a.getByTestId("retention-last")).toContainText(`from before ${CUT}`, { timeout: 60_000 });
  await expect(a.getByTestId("retention-last")).toContainText("decided by Thabo L");
  await expect(a.getByTestId("retention-report")).toContainText("Nothing is past the period.");

  expect(await past()).toEqual({ bets: 0, deposits: 0, withdrawals: 0, game_sessions: 0, bonuses: 0 });
  for (const t of Object.keys(kept)) expect(await rows(t), `${t} inside the period are untouched`).toBe(kept[t]);
  for (const t of stays) expect(await print(t), `${t} is not pruned`).toEqual(before[t]);
  const pruned = await audits("retention.pruned", NAME);
  expect(pruned).toHaveLength(1);
  expect(pruned[0]!.actor).toBe("Thabo L");
  expect(meta(pruned[0]!.meta).removed).toEqual(want);
  expect(pruned[0]!.reason).toContain("Agreed with the compliance officer");
  expect((await sql`select pruned_before::text as d from orgs where id = ${leaving}`)[0]!.d).toBe(CUT);

  // The player model rebuilt in full afterwards leaves the days before the pruned day as they stood.
  const { inOrg } = await import("@/db/context");
  const { rebuildModel } = await import("@/lib/model/rebuild");
  await sql`insert into rollup_dirty (org_id, player_code, day) select org_id, player_code, null from players where org_id = ${leaving} on conflict do nothing`;
  await inOrg(leaving, () => rebuildModel(leaving));
  expect(await n(`select count(*)::int as n from player_days where org_id = '${leaving}' and day < '${CUT}'`)).toBeGreaterThan(20);
  expect(await print("player_days"), "days before the pruned day survive a full rebuild").toEqual(before.player_days);
  // The sample operator lost nothing.
  expect(await fingerprintOf(sql)).toEqual(sampleBefore);
  await a.screenshot({ path: `${SHOTS}/05-retention-deleted.png`, fullPage: true });
});

test("the breach register: recorded, added to, never changed, with the notices drafted", async () => {
  const page = owner.page;
  await page.goto("/platform/breaches");
  await expect(page.getByTestId("breaches-count")).toContainText("0 entries");
  const add = await dialog(page, "record-breach");
  await add.locator("input, textarea").evaluateAll((inputs) =>
    inputs.forEach((i) => {
      i.removeAttribute("required");
      i.removeAttribute("max");
    }),
  );
  await add.getByLabel("A short name").fill("Export left on a shared drive");
  await add.getByLabel(/What happened/).fill("A promo list export was saved to a shared drive that a contractor could read.");
  await add.getByLabel(/What information was reached/).fill("Player codes of one promo list. No names, no amounts.");
  await add.getByLabel(/Found on/).fill("2026-12-04T09:00");
  await add.getByLabel("How it was found").fill("The contractor reported it.");
  await add.getByLabel("How many people").fill("About 40");
  await add.getByRole("checkbox", { name: NAME }).check();
  await add.getByRole("button", { name: "Record it" }).click();
  await expect(add.locator("p[role=alert]")).toHaveText("The time it was found is in the future.");
  await add.getByLabel(/Found on/).fill("2026-12-02T16:30");
  await page.screenshot({ path: `${SHOTS}/06-breach-record.png` });
  await add.getByRole("button", { name: "Record it" }).click();
  await expect(page).toHaveURL(/\/platform\/breaches\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("breach-title")).toHaveText("B-2026-001 Export left on a shared drive");
  await expect(page.getByTestId("breach-status")).toContainText("Open. The operators have not been told yet: they must be, at once.");
  await expect(page.getByTestId("notice-operator")).toContainText(`To: the information officer of ${NAME}`);
  await expect(page.getByTestId("notice-operator")).toContainText("The way in is not yet confirmed shut.");
  await expect(page.getByTestId("notice-regulator")).toContainText(`DRAFT for ${NAME} to send. Not sent by Londa.`);

  const step = await dialog(page, "add-step");
  await step.getByTestId("step-kind").click();
  await page.getByRole("option", { name: /Contained/ }).click();
  await step.getByLabel(/Done on/).fill("2026-12-02T17:00");
  await step.getByLabel(/By whom/).fill("The file was removed from the drive by Pat Owner and the contractor confirmed no copy was kept.");
  await step.getByRole("button", { name: "Record it" }).click();
  await expect(page.getByTestId("breach-status")).toContainText("Contained");
  await expect(page.getByTestId("breach-steps").locator("li")).toHaveCount(1);
  await expect(page.getByTestId("notice-operator")).toContainText("The file was removed from the drive");
  await page.screenshot({ path: `${SHOTS}/07-breach.png`, fullPage: true });
  await dark(page, true);
  await page.screenshot({ path: `${SHOTS}/08-breach-dark.png`, fullPage: true });
  await dark(page, false);
  await page.setViewportSize({ width: 360, height: 760 });
  await page.screenshot({ path: `${SHOTS}/09-breach-360.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });

  expect((await audits("breach.recorded", "Londa")).map((x) => x.actor)).toEqual(["Pat Owner"]);
  expect((await audits("breach.step", "Londa"))[0]!.reason).toContain("Contained");
  // What was done is only ever added to, and an entry is never removed: the product's role has no right to.
  const [me] = await sql<Array<{ id: string }>>`select m.id from org_members m join orgs o on o.id = m.org_id where o.kind = 'platform'`;
  const asOwner = (statement: string) => asRole({ platform: me!.id }, statement);
  expect(await asOwner("select * from breaches")).toBe("ok 1");
  expect(await asOwner("update breach_steps set note = 'changed'")).toContain("permission denied");
  expect(await asOwner("delete from breach_steps")).toContain("permission denied");
  expect(await asOwner("delete from breaches")).toContain("permission denied");
  // An operator's admin, even naming their own membership as the platform owner's, sees none of it.
  const [theirs] = await sql<Array<{ id: string }>>`select id from org_members where org_id = ${leaving}`;
  expect(await asRole({ org: leaving, platform: theirs!.id }, "select * from breaches")).toBe("ok 0");

  // An operator's admin is not shown the register.
  await admin.page.goto("/platform/breaches");
  await expect(admin.page.getByTestId("breaches-table")).toHaveCount(0);
  await expect(admin.page.getByText("It is not part of any operator's roles.")).toBeVisible();
  await page.goto("/platform/breaches");
  await expect(page.getByTestId("breaches-table").locator("tbody tr")).toHaveCount(1);
});

test("an operator leaves: exported, deleted, certified, and nothing else is touched", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = owner.page;
  const count = async (t: string) => (await sql.unsafe(`select count(*)::int as n from ${t} where org_id = '${leaving}'`))[0]!.n as number;
  const tables = (
    await sql<Array<{ t: string }>>`
    select c.table_name as t from information_schema.columns c join information_schema.tables i on i.table_name = c.table_name and i.table_schema = c.table_schema and i.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'org_id' order by 1`
  ).map((r) => r.t);
  const before: Record<string, number> = {};
  for (const t of tables) before[t] = await count(t);
  expect(before.players).toBe(120);
  expect(before.bets).toBeGreaterThan(100);

  // While it is working, it cannot be made to leave. Suspended first.
  await page.goto(`/platform/operators/${leaving}`);
  await expect(page.getByTestId("exit-panel")).toContainText("Suspend the operator first");
  await expect(page.getByTestId("exit-operator")).toHaveCount(0);
  const suspend = await dialog(page, "suspend-operator");
  await suspend.getByLabel(/Why/).fill("Its contract ended on 30 November 2026 and it asked to leave.");
  await suspend.getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByTestId("operator-status")).toContainText("Suspended");
  await page.screenshot({ path: `${SHOTS}/10-operator-before-exit.png`, fullPage: true });

  // The name must be typed, and typed right.
  const exit = await dialog(page, "exit-operator");
  await exit.getByLabel(/Why it is leaving/).fill("Its contract ended on 30 November 2026. Asked for by its director in writing.");
  await exit.getByLabel(/Type the operator's name/).fill("leaving bookmaker");
  await page.screenshot({ path: `${SHOTS}/11-exit-confirm.png` });
  await exit.getByRole("button", { name: "Export, then delete" }).click();
  await expect(exit.locator("p[role=alert]")).toHaveText(`Type the operator's name exactly as it is written: ${NAME}`);
  expect(await count("players")).toBe(120);
  await exit.getByLabel(/Type the operator's name/).fill(NAME);
  await exit.getByRole("button", { name: "Export, then delete" }).click();
  await expect(page).toHaveURL(new RegExp(`/platform/operators/${leaving}/exit$`));
  await expect(page.getByTestId("exit-certificate")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("exit-status")).toHaveAttribute("data-status", "done");

  // Deleted: every table of the operator's, but for those that are kept and say so. The daily seals stay with the audit log they vouch for.
  const KEPT = ["audit_log", "audit_anchors", "org_members", "exits", "invoices", "pilot_records"];
  for (const t of tables.filter((x) => !KEPT.includes(x))) expect(await count(t), `${t} is emptied`).toBe(0);
  const [org] = await sql`select status, closed_by, name from orgs where id = ${leaving}`;
  expect({ ...org }).toMatchObject({ status: "closed", closed_by: "Pat Owner", name: NAME });
  // The audit log is whole, longer than before, and every seal in it still follows from the one before.
  expect(await count("audit_log")).toBeGreaterThan(before.audit_log!);
  const [broken] = await sql`
    with chain as (select hash, prev_hash, lag(hash) over (order by id) as b,
      audit_seal(prev_hash, org_id, actor_member_id, actor_label, action, subject_type, subject_id, reason, meta, at) as want from audit_log where org_id = ${leaving})
    select count(*)::int as n from chain where hash is distinct from want or prev_hash is distinct from b`;
  expect(broken!.n).toBe(0);
  expect((await audits("org.exit_started", NAME)).length).toBe(1);
  expect((await audits("org.exported", NAME)).length).toBe(1);
  const deleted = await audits("org.deleted", NAME);
  expect(deleted).toHaveLength(1);
  expect(deleted[0]!.actor).toBe("Pat Owner");
  expect((await audits("org.deleted", "Londa")).length).toBe(1);

  // Its staff keep their names in the log and lose their sign-in. The admin worked nowhere else, so the account is gone.
  const staff = await sql`select display_name, user_id, removed_at from org_members where org_id = ${leaving}`;
  expect(staff.map((s) => s.display_name)).toEqual(["Thabo L"]);
  expect(staff[0]!.user_id).toBeNull();
  expect(staff[0]!.removed_at).not.toBeNull();
  expect((await sql`select count(*)::int as n from users where email = 'admin@leaving.test'`)[0]!.n).toBe(0);
  expect((await sql`select count(*)::int as n from email_log where "to" = 'admin@leaving.test'`)[0]!.n).toBe(0);
  expect((await sql`select count(*)::int as n from users where email = 'info@londaza.com'`)[0]!.n, "the platform owner's own account stays").toBe(1);
  const gone = await browser.newContext();
  const tryIn = await gone.newPage();
  await tryIn.goto("/sign-in");
  await tryIn.getByLabel("Email").fill("admin@leaving.test");
  await tryIn.getByLabel("Password").fill(PASSWORD);
  await tryIn.getByTestId("sign-in").click();
  await expect(tryIn.getByTestId("sign-in-form").locator("p[role=alert]")).toHaveText("The email or the password is wrong.");
  await gone.close();
  // The browser the admin had open is signed out of it: what it shows now is the public demo.
  await admin.page.goto("/settings");
  await expect(admin.page.getByTestId("setting-name")).not.toHaveText(NAME);

  // Every other operator is exactly as it was.
  expect(await fingerprintOf(sql)).toEqual(sampleBefore);

  // The certificate: what was removed, table by table, what was kept, and the export's own hash.
  const [record] = await sql`select * from exits where org_id = ${leaving}`;
  const cert = page.getByTestId("exit-certificate");
  await expect(cert).toContainText("Certificate of deletion");
  await expect(cert).toContainText(`${NAME}, licence SAMPLE-0000`);
  await expect(cert).toContainText("Its contract ended on 30 November 2026.");
  await expect(cert).toContainText("Kept, and why");
  await expect(cert).toContainText("Nobody can change or remove it, Londa's platform owner included.");
  await expect(cert).toContainText(record!.export_hash);
  const removed = meta(record!.removed) as Record<string, number>;
  for (const t of tables.filter((x) => !KEPT.includes(x))) expect(removed[t], `${t} is counted on the certificate`).toBe(before[t]);
  const certText = (await cert.textContent())!.replace(/\s/g, "");
  expect(certText).toContain(`Bets${before.bets}`);
  expect(certText).toContain(`Players${before.players}`);
  expect(createHash("sha256").update(record!.certificate_html, "utf8").digest("hex")).toBe(record!.certificate_hash);
  await expect(page.getByTestId("certificate-hash")).toHaveText(record!.certificate_hash);
  await page.screenshot({ path: `${SHOTS}/12-certificate.png`, fullPage: true });
  await dark(page, true);
  await page.screenshot({ path: `${SHOTS}/13-certificate-dark.png`, fullPage: true });
  await dark(page, false);
  await page.setViewportSize({ width: 360, height: 760 });
  await page.screenshot({ path: `${SHOTS}/14-certificate-360.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });

  // The export: one file whose hash is the one on the certificate, and whose own list matches what is inside.
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-export").click()]);
  expect(download.suggestedFilename()).toBe("leaving-bookmaker-londa-export.zip");
  const zip = await readFile((await download.path())!);
  expect(zip.length).toBe(Number(record!.export_bytes));
  expect(createHash("sha256").update(zip).digest("hex")).toBe(record!.export_hash);
  const inside = unzipSync(new Uint8Array(zip));
  const manifest = JSON.parse(Buffer.from(inside["manifest.json"]!).toString("utf8")) as { operator: string; files: Array<{ name: string; rows: number | null; sha256: string }> };
  expect(manifest.operator).toBe(NAME);
  const fullCert = (await cert.textContent())!;
  for (const f of manifest.files) {
    expect(inside[f.name], `${f.name} is in the zip`).toBeTruthy();
    expect(createHash("sha256").update(inside[f.name]!).digest("hex"), f.name).toBe(f.sha256);
    expect(fullCert, `${f.name} is on the certificate`).toContain(f.sha256);
  }
  const lines = (name: string) => Buffer.from(inside[name]!).toString("utf8").trimEnd().split("\n");
  expect(lines("bets.csv").length - 1).toBe(before.bets);
  expect(lines("players.csv").length - 1).toBe(120);
  expect(lines("audit_log.csv")[0]).toContain("prev_hash");
  expect(lines("operator.csv")[1]).toContain(NAME);
  expect(Object.keys(inside)).toEqual(expect.arrayContaining(["README.txt", "player_days.csv", "runs.csv", "flags.csv", "imports.csv"]));
  // No way in is exported, and nothing of Londa's own bookkeeping.
  expect(lines("invitations.csv")[0]).not.toContain("token");
  expect(Object.keys(inside)).not.toContain("jobs.csv");
  expect((await audits("org.exported", NAME)).map((x) => x.reason)).toContain("Downloaded the export file.");

  // Nobody else can fetch it.
  const other = await browser.newContext();
  const stranger = await other.newPage();
  expect((await stranger.request.get(`/platform/operators/${leaving}/exit/export`)).status()).toBe(403);
  await other.close();

  // Handed over, then removed from Londa's disk.
  const file = `.londa/exports/${record!.id}.zip`;
  expect(existsSync(file)).toBe(true);
  const remove = await dialog(page, "remove-export");
  await remove.getByLabel(/Who it was handed to/).fill("Handed to its director on an encrypted drive, in person.");
  await remove.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByTestId("export-removed")).toContainText("Removed from Londa");
  expect(existsSync(file)).toBe(false);
  expect((await page.request.get(`/platform/operators/${leaving}/exit/export`)).status()).toBe(404);
  expect((await audits("org.export_removed", NAME)).length).toBe(1);

  // A closed operator stays closed: nothing on its page can bring it back.
  await page.goto(`/platform/operators/${leaving}`);
  await expect(page.getByTestId("operator-status")).toHaveText("Left. Its data is deleted");
  for (const control of ["exit-operator", "reinstate-operator", "suspend-operator", "set-retention", "invite-admin", "record-licence-check"]) {
    await expect(page.getByTestId(control), control).toHaveCount(0);
  }
  await page.screenshot({ path: `${SHOTS}/15-operator-left.png`, fullPage: true });
});

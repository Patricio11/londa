// Phase 14A: connectors. A real files box (infra/files, in Docker) and a stock SFTP server
// standing in for an operator's own. The platform owner sets the files box up and gives an
// operator a drop folder; the operator's system sends files to it; Londa collects them, takes
// each through the same check as an upload, writes the ones about which nothing is new, holds the
// rest for a person, scores the weeks, and says when files that were due have not come. Then the
// same from the operator's own server.

import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import postgres from "postgres";
import ssh2, { Client } from "ssh2";
import { FIXED_NOW } from "../../playwright.config";
import { join, railLabels, type Person } from "./accounts";
import { DB, resetDb, writeSmallSample } from "./helpers";
import { SAMPLE_FILES } from "@/lib/sample/csv";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;
// The same as the server's (playwright.config.ts), so a look run from this process opens the same sealed keys.
process.env.LONDA_SECRETS_KEY ??= "dGVzdHMtb25seS1rZXktMzItYnl0ZXMtbG9uZy0wMDE=";
process.env.LONDA_CONNECTOR_PRIVATE ??= "allow";
process.env.LONDA_CONNECTOR_SETTLE_MS ??= "300";

const SHOTS = "screenshots/phase-14a";
const BOX = "londafilestest";
const BOX_PORT = 2240;
const PULL = "londa-pull-test";
const PULL_PORT = 2241;
const PULL_PASSWORD = "pull-pass-1";
const OP = "Second Bookmaker";
const sql = postgres(DB, { max: 1 });
const app = postgres(DB.replace("//londa:londa@", "//londa_app:londa_app@"), { max: 1 });
let owner: Person;
let admin: Person;
let opId: string;
let dropKey = "";
let account = "";
let boxPrint = "";
let a: ReturnType<typeof writeSmallSample>;
let b: ReturnType<typeof writeSmallSample>;
let c: ReturnType<typeof writeSmallSample>;

test.describe.configure({ mode: "serial" });

const sh = (command: string, env: Record<string, string> = {}): string => execSync(command, { encoding: "utf8", env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] }).trim();
const boxDown = () => {
  try {
    sh(`docker compose -p ${BOX} -f infra/files/compose.yml down -v`, { LONDA_PUBLIC_KEY: "ssh-ed25519 unused" });
  } catch {
    // Nothing was up.
  }
};
const pullDown = () => {
  try {
    sh(`docker rm -f ${PULL}`);
  } catch {
    // Nothing was up.
  }
};
const pullUp = () => sh(`docker run -d --name ${PULL} -p ${PULL_PORT}:22 atmoz/sftp opuser:${PULL_PASSWORD}:1001::exports`);

test.beforeAll(async () => {
  test.setTimeout(300_000);
  resetDb();
  execSync("npm run platform:owner", { stdio: "ignore" });
  boxDown();
  pullDown();
  a = writeSmallSample("test-results/connectors-a", 120);
  b = writeSmallSample("test-results/connectors-b", 130);
  c = writeSmallSample("test-results/connectors-c", 140);
});

test.afterAll(async () => {
  for (const p of [owner, admin]) await p?.context.close();
  boxDown();
  pullDown();
  await sql.end();
  await app.end();
});

const audits = (action: string, org: string) =>
  sql<Array<{ actor: string; reason: string | null }>>`
    select a.actor_label as actor, a.reason from audit_log a join orgs o on o.id = a.org_id where a.action = ${action} and o.name = ${org} order by a.id`;

async function dialog(page: Page, button: string, within?: Locator) {
  await (within ?? page).getByTestId(button).first().click();
  return page.getByRole("dialog");
}

/** One statement as the product's own role with a context set, always rolled back. */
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

async function shots(page: Page, name: string) {
  await expect(page.locator("main [aria-hidden=true].bg-sheet-2")).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}-dark.png`, fullPage: true });
  await page.evaluate(() => (document.documentElement.dataset.theme = "light"));
  await page.waitForTimeout(500);
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} scrolls sideways at 360px`).toBe(true);
  await page.screenshot({ path: `${SHOTS}/${name}-360.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
}

/** The operator's own system: signs in to the files box with its key and sends files to its folder. */
function send(files: Array<{ name: string; body: Buffer | string }>, key = dropKey, user = account): Promise<void> {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    conn
      .on("ready", () =>
        conn.sftp((error, sftp) => {
          if (error) return reject(error);
          let left = files.length;
          for (const f of files) {
            sftp.writeFile(`/incoming/${f.name}`, f.body, (failed) => {
              if (failed) return reject(failed);
              if (--left === 0) {
                conn.end();
                resolve();
              }
            });
          }
        }),
      )
      .on("error", reject)
      .connect({ host: "localhost", port: BOX_PORT, username: user, privateKey: key });
  });
}

const sample = (set: ReturnType<typeof writeSmallSample>, kinds: readonly string[] = SAMPLE_FILES) => kinds.map((k) => ({ name: `${k}.csv`, body: readFileSync(set[k as (typeof SAMPLE_FILES)[number]].path) }));
const waitingOnBox = () => sh(`docker exec ${BOX}-files-1 sh -c "ls /data/drop/${account}/incoming"`).split(/\s+/).filter(Boolean).sort();
const connectorRow = async (name: string) => (await sql`select * from connectors where org_id = ${opId} and name = ${name} and removed_at is null`)[0]!;
const fileLog = (connector: string) =>
  sql<Array<{ name: string; status: string; note: string | null; import_status: string | null }>>`
    select f.name, f.status, f.note, i.status as import_status from connector_files f join connectors c on c.id = f.connector_id left join imports i on i.id = f.import_id
    where c.org_id = ${opId} and c.name = ${connector} order by f.at, f.name`;

// The words that open a private key file, kept apart: no file of this project holds the shape of a key (tests/unit/security.test.ts).
const PRIVATE = ["PRIVATE", "KEY"].join(" ");

/** Presses Look now on the operator's page and waits for the look to end. */
async function lookNow(page: Page, name: string): Promise<Locator> {
  await page.goto("/connectors");
  const panel = page.locator(`[data-testid=connector][data-connector="${name}"]`);
  // The look this press starts, not the one before it.
  const last = ((await sql`select max(seq)::int as n from jobs where org_id = ${opId} and kind = 'connector.look'`)[0]!.n as number | null) ?? 0;
  await panel.getByTestId("look-now").click();
  await expect
    .poll(async () => (await sql`select status from jobs where org_id = ${opId} and kind = 'connector.look' and seq > ${last} order by seq desc limit 1`)[0]?.status ?? "none", { timeout: 120_000 })
    .toMatch(/done|failed/);
  await page.reload();
  await expect(panel.getByTestId("last-look")).toBeVisible();
  return panel;
}

test("the platform owner sets the files box up: Londa's key, the box's fingerprint, a test that works, then on", async ({ browser }) => {
  test.setTimeout(300_000);
  owner = await join(browser, sql, "info@londaza.com", "Pat Owner", { twoFactor: true });
  const page = owner.page;
  await page.goto("/platform/integrations");
  const card = page.getByTestId("card-files");
  await expect(page.getByTestId("card-files-state")).toHaveText("Not set up. No operator can be given a drop folder.");
  await card.getByTestId("make-box-key").click();
  const publicKey = (await card.getByTestId("box-public-key").textContent())!.trim();
  expect(publicKey).toMatch(/^ssh-ed25519 [A-Za-z0-9+/]{60,}$/);
  // The private half is in the database only sealed, and nowhere on the page.
  const [row] = await sql`select secret_cipher, settings from integrations where id = 'files'`;
  expect(row!.secret_cipher).toMatch(/^v1\./);
  expect(JSON.stringify(row)).not.toContain("PRIVATE KEY");
  expect(await page.content()).not.toContain("PRIVATE KEY");

  // The box is started with Londa's public key, as the README says, and prints its own fingerprint.
  sh(`docker compose -p ${BOX} -f infra/files/compose.yml up -d --build`, { LONDA_PUBLIC_KEY: publicKey, FILES_PORT: String(BOX_PORT) });
  await expect.poll(() => sh(`docker logs ${BOX}-files-1 2>&1`), { timeout: 60_000 }).toContain("Server listening");
  boxPrint = /SHA256:[A-Za-z0-9+/]{43}/.exec(sh(`docker logs ${BOX}-files-1 2>&1`))![0];

  // A fingerprint that is not the box's: Londa refuses the box and sends it nothing.
  await card.getByLabel("Address").fill("localhost");
  await card.getByLabel("Port").fill(String(BOX_PORT));
  await card.getByLabel("The box's fingerprint").fill(`SHA256:${"A".repeat(43)}`);
  await card.getByTestId("save-box").click();
  await expect(card.getByTestId("action-done").first()).toHaveText("Saved. Test it, then switch it on.");
  await card.getByTestId("test-box").click();
  await expect(card.locator("p[role=alert]")).toContainText("showed a key that is not the one recorded");
  await card.getByTestId("switch-box").click();
  await expect(card.locator("p[role=alert]").last()).toHaveText("Test it first. It switches on once a test has worked.");

  await card.getByLabel("The box's fingerprint").fill(boxPrint);
  await card.getByTestId("save-box").click();
  await card.getByTestId("test-box").click();
  await expect(card.getByTestId("box-last-test")).toContainText("worked. The files box answered, showed the right key and took Londa's. It holds 0 drop folders.");
  await card.getByTestId("switch-box").click();
  await expect(page.getByTestId("card-files-state")).toHaveText(`On. Londa collects from localhost, port ${BOX_PORT}.`);
  expect((await audits("integration.tested", "Londa")).map((x) => x.reason?.slice(0, 39))).toEqual(["The server at localhost, port 2240 show", "The files box answered, showed the righ"]);
  await shots(page, "01-files-box");

  // The box itself: a password is refused outright, and Londa's key as root runs the one command and no other.
  expect(sh(`docker exec ${BOX}-files-1 sh -c "sshd -T 2>/dev/null | grep -E '^(passwordauthentication|permitrootlogin|allowtcpforwarding) '"`).split("\n").sort()).toEqual(["allowtcpforwarding no", "passwordauthentication no", "permitrootlogin forced-commands-only"]);
});

test("a drop folder for an operator: made on the files box, with a key Londa makes and shows once", async ({ browser }) => {
  test.setTimeout(180_000);
  const page = owner.page;
  await page.goto("/platform/operators");
  const add = await dialog(page, "add-operator");
  await add.getByLabel("Name, as on the licence").fill(OP);
  await add.getByTestId("province-select").click();
  await page.getByRole("option", { name: "Gauteng" }).click();
  await add.getByLabel("Licensing board").fill("Gauteng Gambling Board");
  await add.getByLabel("Licence number").fill("SAMPLE-0000");
  await add.getByLabel("First operator admin · email").fill("admin@second.test");
  await add.getByRole("button", { name: "Add the operator" }).click();
  await expect(page.getByTestId("operator-name")).toHaveText(OP);
  opId = page.url().split("/").pop()!;
  const check = await dialog(page, "record-licence-check");
  await check.getByLabel(/How it was checked/).fill("A throwaway operator made by the tests. There is no licence to check.");
  await check.getByRole("button", { name: "Record it" }).click();
  await expect(page.getByTestId("operator-status")).toHaveText("Active");

  const panel = page.getByTestId("connectors-panel");
  await expect(panel).toContainText("None.");
  const make = await dialog(page, "create-connector", panel);
  await make.getByRole("button", { name: "Set it up" }).click();
  await expect(make.locator("p[role=alert]")).toHaveText("Say who asked for it and which system it is for. The operator reads this.");
  await make.getByLabel(/Who asked/).fill("Thabo asked: their platform exports every night.");
  // A private key pasted where the public one goes is turned away.
  await make.getByLabel("Public key").fill(`-----BEGIN OPENSSH ${PRIVATE}-----\nabc\n-----END OPENSSH ${PRIVATE}-----`);
  await make.getByRole("button", { name: "Set it up" }).click();
  await expect(make.locator("p[role=alert]")).toContainText("That is a private key.");
  // The connector was made without a key. Londa makes the pair instead.
  await page.reload();
  await expect(panel.getByTestId("connector-state")).toHaveText("Needs a key before the operator can use it");
  const key = await dialog(page, "set-drop-key", panel);
  await key.getByTestId("make-key").check();
  await key.getByRole("button", { name: "Set the key" }).click();
  await expect(key.getByRole("heading", { name: "The private key, this once" })).toBeVisible();
  dropKey = await key.getByTestId("private-key").inputValue();
  expect(dropKey).toContain(`BEGIN OPENSSH ${PRIVATE}`);
  await key.getByTestId("private-key-kept").click();
  await expect(panel.getByTestId("connector-state")).toHaveText("Ready. Switched off");

  const row = await connectorRow("Drop folder");
  account = row.drop_account as string;
  expect(account).toMatch(/^d-[a-z0-9]{12}$/);
  // Londa kept the public half and nothing else. The account's name says nothing of whose it is.
  expect(JSON.stringify(row)).not.toContain("PRIVATE KEY");
  expect(row.public_key).toMatch(/^ssh-ed25519 /);
  expect(sh(`docker exec ${BOX}-files-1 londa-dropbox list`)).toBe(account);
  for (const org of ["Londa", OP]) {
    expect((await audits("connector.created", org)).map((x) => x.reason), org).toEqual(["A drop folder on Londa's files box, named Drop folder. Thabo asked: their platform exports every night."]);
    expect((await audits("connector.key_changed", org)).map((x) => x.actor), org).toEqual(["Pat Owner"]);
  }
  await shots(page, "02-operator-connectors");

  // The sample operator is given none, and the database itself keeps an operator from making or changing what one is.
  const [sampleOp] = await sql`select id from orgs where is_sample`;
  await page.goto(`/platform/operators/${sampleOp!.id}`);
  await expect(page.getByTestId("connectors-panel")).toContainText("The sample operator has no connectors");
  await expect(page.getByTestId("connectors-panel").getByTestId("create-connector")).toHaveCount(0);
  expect(await asRole({ org: opId }, `insert into connectors (org_id, kind, name, created_at, created_by_label) values ('${opId}', 'pull', 'x', now(), 'x')`)).toMatch(/Only the platform owner sets up or removes a connector/);
  expect(await asRole({ org: opId }, `update connectors set kind = 'pull' where id = '${row.id}'`)).toMatch(/the platform owner's to change/);
  expect(await asRole({ org: opId }, `delete from connectors where id = '${row.id}'`)).toMatch(/Only the platform owner/);
  expect(await asRole({ org: opId }, `update connectors set "on" = true where id = '${row.id}'`)).toBe("ok 1");
  expect(await asRole({ org: sampleOp!.id as string }, "select * from connectors")).toBe("ok 0");
  expect(await asRole({}, "select * from connectors")).toBe("ok 0");

  admin = await join(browser, sql, "admin@second.test", "Thabo L", { twoFactor: true });
});

test("the operator's system sees its own folder and nothing else; another key, and a password, are refused", async () => {
  await send([{ name: "hello.txt.part", body: "x" }]);
  expect(waitingOnBox()).toEqual(["hello.txt.part"]);
  const tryAs = (config: Record<string, unknown>) =>
    new Promise<string>((resolve) => {
      const conn = new Client();
      conn.on("ready", () => (conn.end(), resolve("in"))).on("error", (e: Error & { level?: string }) => resolve(e.level ?? e.message)).connect({ host: "localhost", port: BOX_PORT, readyTimeout: 10_000, ...config });
    });
  expect(await tryAs({ username: account, privateKey: ssh2.utils.generateKeyPairSync("ed25519").private })).toBe("client-authentication");
  expect(await tryAs({ username: account, password: "anything" })).toBe("client-authentication");
  expect(await tryAs({ username: "root", privateKey: dropKey })).toBe("client-authentication");
  expect(await tryAs({ username: "londa", privateKey: dropKey })).toBe("client-authentication");
  // Inside: its own folder is the whole world.
  const seen = await new Promise<string[]>((resolve, reject) => {
    const conn = new Client();
    conn.on("ready", () => conn.sftp((e, s) => (e ? reject(e) : s.readdir("/..", (e2, list) => (conn.end(), e2 ? reject(e2) : resolve(list.map((x) => x.filename))))))).on("error", reject).connect({ host: "localhost", port: BOX_PORT, username: account, privateKey: dropKey });
  });
  expect(seen).toEqual(["incoming"]);
});

test("the operator's admin switches it on; the first files are held for a person, because nobody has matched their columns yet", async () => {
  test.setTimeout(240_000);
  const page = admin.page;
  await page.goto("/desk");
  expect(await railLabels(page)).toContain("Connectors");
  await page.goto("/connectors");
  const panel = page.locator('[data-testid=connector][data-connector="Drop folder"]');
  await expect(panel.getByTestId("connector-state")).toHaveText("Ready. Switched off");
  await expect(panel.getByTestId("drop-host")).toHaveText("localhost");
  await expect(panel.getByTestId("drop-account")).toHaveText(account);
  await expect(panel.getByTestId("look-now")).toHaveCount(0);
  await panel.getByTestId("connector-switch").click();
  await expect(panel.getByTestId("connector-state")).toHaveText("On");
  expect((await audits("connector.switched", OP)).map((x) => [x.actor, x.reason])).toEqual([["Thabo L", "Switched on"]]);

  await send(sample(a));
  let p = await lookNow(page, "Drop folder");
  await expect(p.getByTestId("last-look")).toContainText("9 files found: 9 held for a person.");
  // Read, so removed from the box. The unfinished name is left alone.
  expect(waitingOnBox()).toEqual(["hello.txt.part"]);
  expect((await fileLog("Drop folder")).map((f) => [f.status, f.import_status])).toEqual(Array(9).fill(["held", "uploaded"]));
  expect((await audits("connector.file_fetched", OP)).map((x) => x.actor)).toEqual(Array(9).fill("Connector: Drop folder"));
  expect((await audits("connector.file_held", OP)).length).toBe(9);
  // Its admin is told, once for the look, with no player in the email.
  const mail = await sql`select subject, body from email_log where purpose = 'connector' and "to" = 'admin@second.test' order by id`;
  expect(mail.map((m) => m.subject)).toEqual(["9 files need you: connector Drop folder"]);
  expect(mail[0]!.body).not.toMatch(/P-\d|SB-\d/);
  await shots(page, "03-held");

  // A person finishes the first one on the Imports screen, like any upload.
  await p.locator('tr[data-file="players.csv"]').getByRole("link", { name: "Finish it on the Imports screen" }).click();
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByTestId("check-read")).toHaveText("120", { timeout: 60_000 });
  await page.getByRole("button", { name: "Commit 120 rows" }).click();
  await expect(page.getByTestId("import-committed")).toBeVisible({ timeout: 60_000 });
  // The rest the same way, by the product's own code as that admin.
  const { inOrg } = await import("@/db/context");
  const flow = await import("@/lib/import/flow");
  const { getImport } = await import("@/db/queries/imports");
  const { isFileKind } = await import("@/lib/import/kinds");
  const [member] = await sql`select id, display_name from org_members where org_id = ${opId} and display_name = 'Thabo L'`;
  const who = { orgId: opId, member: { id: member!.id as string, displayName: "Thabo L" } };
  await inOrg(opId, async () => {
    for (const kind of SAMPLE_FILES.filter((k) => k !== "players")) {
      const [f] = await sql`select import_id from connector_files where org_id = ${opId} and name = ${`${kind}.csv`}`;
      const record = (await getImport(opId, f!.import_id as string))!;
      if (isFileKind(record.kind) && record.mapping) await flow.runCheck(who, record.id, record.kind, record.mapping);
      await flow.runCommit(who, record.id, { rebuild: kind === "limits" });
    }
  });
  await page.goto("/connectors");
  p = page.locator('[data-testid=connector][data-connector="Drop folder"]');
  await expect(p.locator('tr[data-file="players.csv"]')).toContainText("Imported, finished by a person: 120 added");
});

test("the next files go in by themselves, on the schedule: checked, written in order, the weeks scored, every step under the connector's name", async () => {
  test.setTimeout(300_000);
  const before = (await sql`select count(*)::int as n from players where org_id = ${opId}`)[0]!.n as number;
  expect(before).toBe(120);
  await send([...sample(b), { name: "bets.csv.part", body: "still being written" }]);
  // As if the five minutes had passed. Then the clockwork, which the worker runs every minute, is run by hand.
  await sql`update connectors set next_look_at = null where org_id = ${opId}`;
  const page = owner.page;
  await page.goto("/platform/work");
  await page.getByTestId("check-connectors").click();
  await expect(page.getByTestId("action-done")).toContainText("1 connector was due a look.");
  await expect
    .poll(async () => (await sql`select status from jobs where org_id = ${opId} and kind = 'connector.look' order by seq desc limit 1`)[0]?.status, { timeout: 240_000 })
    .toBe("done");

  // Some of the sample's files are the same bytes whatever its size (the game list, for one). Those are not imported twice.
  const same = SAMPLE_FILES.filter((k) => readFileSync(a[k].path).equals(readFileSync(b[k].path)));
  const fresh = SAMPLE_FILES.filter((k) => !same.includes(k));
  expect(fresh.length).toBeGreaterThanOrEqual(5);
  const row = await connectorRow("Drop folder");
  expect(row.last_look_message).toBe(`9 files found: ${fresh.length} imported${same.length ? `, ${same.length} already imported before` : ""}.`);
  expect(waitingOnBox()).toEqual(["bets.csv.part", "hello.txt.part"]);
  // The clock stands still in these tests, so the log's lines are told apart by what became of them: the first nine were held, then finished by a person.
  const log = (await fileLog("Drop folder")).filter((f) => f.status !== "held");
  expect(log.length).toBe(9);
  expect(Object.fromEntries(log.map((f) => [f.name, `${f.status} ${f.import_status}`]))).toEqual(
    Object.fromEntries(SAMPLE_FILES.map((k) => [`${k}.csv`, same.includes(k) ? "duplicate abandoned" : "imported committed"])),
  );
  expect((await sql`select count(*)::int as n from players where org_id = ${opId}`)[0]!.n).toBe(130);
  // Committed in the order the kinds depend on each other, each by the connector, and scored once for all nine.
  const committed = await sql`select i.kind, i.imported_by from imports i where i.org_id = ${opId} and i.status = 'committed' order by i.committed_at, i.created_at`;
  expect(committed.slice(9).length).toBe(fresh.length);
  expect(committed.slice(9).every((i) => i.imported_by === null)).toBe(true);
  const order = (await sql<Array<{ reason: string }>>`select reason from audit_log where org_id = ${opId} and action = 'import.committed' and actor_label = 'Connector: Drop folder' order by id`).map((x) => x.reason.split(" ")[0]);
  expect(order).toEqual(["players", "deposits", "withdrawals", "games", "bets", "sessions", "bonuses", "limits", "sends"].filter((k) => fresh.includes(k as (typeof SAMPLE_FILES)[number])));
  const scored = await sql`select actor_label, reason from audit_log where org_id = ${opId} and action = 'weeks.scored' and actor_label like 'Connector:%'`;
  expect(scored.map((x) => x.reason)).toEqual([`After the connector Drop folder brought in ${fresh.filter((k) => k !== "sends").length} files`]);
  expect((await sql`select count(*)::int as n from runs where org_id = ${opId}`)[0]!.n).toBeGreaterThan(0);
  // The platform owner sees the work, and who asked for it: Londa itself.
  await page.reload();
  await expect(page.getByTestId("work-table").locator("tr", { hasText: "A connector's look" }).first()).toContainText("Londa");

  // The operator sees what came in, and the Imports screen names the connector.
  await admin.page.goto("/connectors");
  const panel = admin.page.locator('[data-testid=connector][data-connector="Drop folder"]');
  await expect(panel.locator('tr[data-file="bets.csv"][data-status=imported]')).toContainText("Imported:");
  await admin.page.goto("/imports");
  await expect(admin.page.getByTestId("imports-table").locator("tr", { hasText: "Connector: Drop folder" })).toHaveCount(9 + fresh.length);

  // A look that finds nothing leaves no piece of work behind, only its line on the connector.
  const jobs = (await sql`select count(*)::int as n from jobs where org_id = ${opId} and kind = 'connector.look'`)[0]!.n;
  await sql`update connectors set next_look_at = null where org_id = ${opId}`;
  await page.getByTestId("check-connectors").click();
  await expect.poll(async () => (await connectorRow("Drop folder")).last_look_message).toBe("Nothing new.");
  expect((await sql`select count(*)::int as n from jobs where org_id = ${opId} and kind = 'connector.look'`)[0]!.n).toBe(jobs);
});

test("the same safeguards as an upload: a file sent twice, a workbook, a personal column, new columns, rows that cannot be read", async () => {
  test.setTimeout(300_000);
  const page = admin.page;
  const bets = readFileSync(b.bets.path, "utf8");
  const deposits = readFileSync(c.deposits.path, "utf8").split("\n");
  await send([
    { name: "bets.csv", body: bets },
    { name: "deposits-workbook.csv", body: Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]) },
    { name: "players-with-phones.csv", body: `player_code,cellphone\nP-1,0821234567\n` },
    { name: "withdrawals-new-shape.csv", body: readFileSync(c.withdrawals.path, "utf8").replace(/^[^\n]+/, (h) => h.split(",").map((x) => `col_${x}`).join(",")) },
    { name: "deposits-one-bad-row.csv", body: [deposits[0], ...deposits.slice(1, 40), deposits[40]!.replace(/^[^,]*/, ""), ""].join("\n") },
    { name: "notes.txt", body: "not a csv" },
  ]);
  let panel = await lookNow(page, "Drop folder");
  await expect(panel.getByTestId("last-look")).toContainText("6 files found: 2 held for a person, 3 refused, 1 already imported before.");
  const all = await fileLog("Drop folder");
  const by = Object.fromEntries(all.filter((f) => f.name !== "bets.csv").map((f) => [f.name, f]));
  expect(all.filter((f) => f.name === "bets.csv").map((f) => `${f.status} ${f.import_status}`).sort()).toEqual(["duplicate abandoned", "held committed", "imported committed"]);
  expect(by["deposits-workbook.csv"]).toMatchObject({ status: "refused", note: "This file is an Excel workbook or a zip file named as a CSV. Open it and save it as CSV, then upload that." });
  expect(by["players-with-phones.csv"]!.status).toBe("refused");
  expect(by["players-with-phones.csv"]!.note).toMatch(/cellphone/);
  expect(by["notes.txt"]).toMatchObject({ status: "refused", note: "Only .csv files can be imported." });
  expect(by["withdrawals-new-shape.csv"]!.status).toBe("held");
  expect(by["deposits-one-bad-row.csv"]).toMatchObject({ status: "held", note: "1 of its 40 rows could not be read. Look at them on the Imports screen, then write the rest or discard the file." });
  // Everything was cleared from the box, refused or not: nothing of a player is left lying there.
  expect(waitingOnBox()).toEqual(["bets.csv.part", "hello.txt.part"]);
  await shots(page, "04-safeguards");

  // The operator chooses instead to have the readable rows written. The next such file goes in.
  await panel.getByRole("button", { name: "Change the schedule" }).click();
  await panel.getByTestId("schedule-unreadable").click();
  await page.getByRole("option", { name: "Write the rest, set those rows aside and tell me" }).click();
  await panel.getByTestId("save-schedule").click();
  await expect(panel.getByTestId("action-done")).toHaveText("Saved.");
  await send([{ name: "deposits-one-bad-row-2.csv", body: [deposits[0], ...deposits.slice(41, 80), deposits[80]!.replace(/^[^,]*/, ""), ""].join("\n") }]);
  panel = await lookNow(page, "Drop folder");
  await expect(panel.getByTestId("last-look")).toContainText("1 file found: 1 imported.");
  await expect(panel.locator('tr[data-file="deposits-one-bad-row-2.csv"]')).toContainText("1 set aside");
});

test("files that were due and did not come: said once, to the operator's admins and to the platform owner, and unsaid when they arrive", async () => {
  test.setTimeout(240_000);
  const page = admin.page;
  await page.goto("/connectors");
  const panel = page.locator('[data-testid=connector][data-connector="Drop folder"]');
  await panel.getByRole("button", { name: "Change the schedule" }).click();
  await panel.getByTestId("schedule-expect").check();
  await panel.getByTestId("save-schedule").click();
  await expect(panel.locator("p[role=alert]").last()).toHaveText("Choose at least one kind of file that is due.");
  await panel.getByTestId("schedule-by").fill("07:00");
  await panel.getByLabel("Players", { exact: true }).check();
  await panel.getByLabel("Bets", { exact: true }).check();
  await panel.getByTestId("save-schedule").click();
  await expect(panel.getByTestId("schedule-words")).toContainText("Files are due every day by 07:00: players and bets.");

  const { inOrg } = await import("@/db/context");
  const { judgeDue } = await import("@/lib/connectors/tick");
  const { getConnector } = await import("@/lib/connectors/store");
  const { look } = await import("@/lib/connectors/look");
  const id = (await connectorRow("Drop folder")).id as string;
  const judge = (now: string) => inOrg(opId, async () => judgeDue((await getConnector(opId, id))!, new Date(now)));
  // The clock is pinned at Thursday 08:00. Friday 07:00 comes: the files came on Thursday after Thursday's 07:00, so nothing is missing.
  expect(await judge("2026-12-04T07:30:00+02:00")).toEqual([]);
  // Saturday 07:00 comes and nothing has come since Friday's.
  expect(await judge("2026-12-05T07:30:00+02:00")).toEqual(["players", "bets"]);
  // Asked again, and again an hour later: it has been said.
  expect(await judge("2026-12-05T07:31:00+02:00")).toBeNull();
  expect(await judge("2026-12-05T08:30:00+02:00")).toBeNull();
  expect((await audits("connector.files_missing", OP)).map((x) => [x.actor, x.reason])).toEqual([["Connector: Drop folder", "Due by Sat 5 Dec 2026, 07:00 and not arrived: players and bets."]]);
  const mail = await sql`select subject, body from email_log where purpose = 'connector' and subject like 'Files that were due%'`;
  expect(mail.length).toBe(1);
  expect(mail[0]!.body).toContain("These were due by Sat 5 Dec 2026, 07:00 and have not been imported: players and bets.");

  await page.reload();
  await expect(panel.getByTestId("connector-state")).toHaveText("On. Files that were due have not come");
  await expect(panel.getByTestId("connector-missing")).toContainText("Due by Sat 5 Dec 2026, 07:00 and not arrived: players and bets.");
  await shots(page, "05-missing");
  await owner.page.goto("/platform/overview");
  await expect(owner.page.getByTestId("wait-connectors")).toContainText(`connector of ${OP} cannot be read, or has files missing that were due.`);
  await owner.page.screenshot({ path: `${SHOTS}/06-overview-waiting.png`, fullPage: true });

  // The players file arrives on Saturday morning (this process's clock is moved there for the look). One is still missing.
  const was = process.env.LONDA_FIXED_NOW;
  process.env.LONDA_FIXED_NOW = "2026-12-05T08:45:00+02:00";
  try {
    await send(sample(c, ["players"]));
    await inOrg(opId, () => look(opId, id, () => {}, false));
    expect(await judge("2026-12-05T09:00:00+02:00")).toBeNull();
    expect((await connectorRow("Drop folder")).missing).toEqual(["bets"]);
    await send(sample(c, ["bets"]));
    await inOrg(opId, () => look(opId, id, () => {}, false));
    expect(await judge("2026-12-05T09:05:00+02:00")).toBeNull();
    expect((await connectorRow("Drop folder")).missing).toEqual([]);
  } finally {
    process.env.LONDA_FIXED_NOW = was;
  }
  await page.reload();
  await expect(panel.getByTestId("connector-state")).toHaveText("On");
  await expect(panel.getByTestId("connector-missing")).toHaveCount(0);
  await owner.page.reload();
  await expect(owner.page.getByTestId("wait-connectors")).toHaveCount(0);
  // Still said only the once.
  expect((await audits("connector.files_missing", OP)).length).toBe(1);
});

test("the operator asks for a fetch from its own server, the platform owner grants it, and Londa collects from there", async () => {
  test.setTimeout(300_000);
  pullUp();
  const page = admin.page;
  await page.goto("/connectors");
  const ask = await dialog(page, "ask-connector");
  await ask.getByTestId("ask-kind").click();
  await page.getByRole("option", { name: "Londa fetches them from our own server (SFTP)" }).click();
  await ask.getByLabel(/Which system sends the files/).fill("Our reporting server writes the exports at night. Sipho looks after it.");
  await ask.getByRole("button", { name: "Send to the platform owner" }).click();
  await expect(page.getByTestId("connector-asked")).toContainText("A fetch from your server was asked for by Thabo L");
  await expect(page.getByTestId("ask-connector")).toHaveCount(0);

  await owner.page.goto("/requests");
  const request = owner.page.locator('[data-testid=request][data-kind=connector][data-status=pending]');
  await expect(request).toContainText("Londa fetching from the operator's own server");
  await request.getByTestId("grant-request").click();
  const grant = owner.page.getByRole("dialog");
  await grant.getByLabel(/Note/).fill("Granted: a fetch from their reporting server.");
  await grant.getByRole("button", { name: "Grant the request" }).click();
  await expect.poll(async () => (await sql`select count(*)::int as n from connectors where org_id = ${opId} and kind = 'pull'`)[0]!.n).toBe(1);

  await page.reload();
  const panel = page.locator('[data-testid=connector][data-connector="Our server"]');
  await expect(panel.getByTestId("connector-state")).toHaveText("Waiting for your server's details");
  // It cannot be switched on before its details are saved and tested.
  await expect(panel.getByTestId("connector-switch")).toBeDisabled();

  // Saving needs the server's key read and confirmed.
  const form = panel.getByTestId("pull-form");
  await form.getByLabel("Server", { exact: true }).fill("localhost");
  await form.getByLabel("Port", { exact: true }).fill(String(PULL_PORT));
  await form.getByLabel("User name", { exact: true }).fill("opuser");
  await form.getByLabel("Folder", { exact: true }).fill("/exports");
  await panel.getByTestId("pull-auth").click();
  await page.getByRole("option", { name: "A password" }).click();
  await form.getByLabel("Password", { exact: true }).fill("not-the-password");
  await panel.getByTestId("save-pull").click();
  await expect(panel.locator("p[role=alert]").last()).toHaveText("Read the server's key and confirm it is your server's before saving.");
  await panel.getByTestId("read-host-key").click();
  const print = sh(`docker exec ${PULL} sh -c "ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub"`).split(" ")[1]!;
  await expect(panel.getByTestId("host-key")).toHaveText(print);
  await panel.getByTestId("save-pull").click();
  await expect(panel.locator("p[role=alert]").last()).toContainText("Tick the box to say the key shown is your server's.");
  await panel.getByTestId("confirm-host-key").check();
  await panel.getByTestId("save-pull").click();
  await expect(panel.getByTestId("pull-tested")).toContainText("Not yet.");
  // The password is kept only sealed.
  const saved = await connectorRow("Our server");
  expect(saved.secret_cipher).toMatch(/^v1\./);
  expect(JSON.stringify(saved)).not.toContain("not-the-password");
  expect(await page.content()).not.toContain("not-the-password");

  // A wrong password: the test says so, and the switch stays shut.
  await panel.getByTestId("test-pull").click();
  await expect(panel.locator("p[role=alert]").last()).toContainText("refused the sign-in");
  await expect(panel.getByTestId("connector-switch")).toBeDisabled();
  await panel.getByRole("button", { name: "Change the server's details" }).click();
  await panel.getByLabel("New password · optional").fill(PULL_PASSWORD);
  await panel.getByTestId("save-pull").click();
  await expect(panel.getByTestId("pull-tested")).toContainText("Not yet.");
  await panel.getByTestId("test-pull").click();
  await expect(panel.getByTestId("pull-tested")).toContainText("Worked on");
  expect((await audits("connector.tested", OP)).map((x) => x.reason?.replace(/localhost.*$/, ""))).toEqual(["The server at ", "Londa signed in to "]);

  // Files on the operator's server. Londa reads them, imports them, and leaves them where they are.
  const d = writeSmallSample("test-results/connectors-d", 150);
  for (const kind of ["players", "deposits"] as const) {
    sh(`docker cp ${d[kind].path} ${PULL}:/home/opuser/exports/${kind}-2026-12-02.csv`);
  }
  await panel.getByTestId("connector-switch").click();
  await expect(panel.getByTestId("connector-state")).toHaveText("On");
  let p = await lookNow(page, "Our server");
  await expect(p.getByTestId("last-look")).toContainText("2 files found: 2 imported.");
  expect(sh(`docker exec ${PULL} ls /home/opuser/exports`).split(/\s+/).sort()).toEqual(["deposits-2026-12-02.csv", "players-2026-12-02.csv"]);
  expect((await sql`select count(*)::int as n from players where org_id = ${opId}`)[0]!.n).toBe(150);
  // Looked at again, the same files are not read a second time.
  p = await lookNow(page, "Our server");
  await expect(p.getByTestId("last-look")).toContainText("Nothing new.");
  expect((await fileLog("Our server")).map((f) => f.status)).toEqual(["imported", "imported"]);
  await shots(page, "07-pull");

  // The server goes away. On the schedule that is said once, however many looks fail, and unsaid when it is back.
  pullDown();
  const tick = async () => {
    await sql`update connectors set next_look_at = null where org_id = ${opId}`;
    await owner.page.goto("/platform/work");
    await owner.page.getByTestId("check-connectors").click();
    await expect(owner.page.getByTestId("action-done")).toContainText("due a look");
  };
  await tick();
  await tick();
  expect((await audits("connector.look_failed", OP)).map((x) => x.reason)).toEqual([`The server at localhost, port ${PULL_PORT} did not answer.`]);
  expect((await sql`select count(*)::int as n from email_log where subject = 'Londa cannot read the connector Our server'`)[0]!.n).toBe(1);
  await page.reload();
  await expect(panel.getByTestId("connector-state")).toHaveText("On. Londa cannot read it");
  await expect(panel.getByTestId("connector-failing")).toContainText("did not answer");
  // A server that comes back with another key is refused: it may not be the same server.
  pullUp();
  await expect.poll(() => sh(`docker logs ${PULL} 2>&1`), { timeout: 30_000 }).toContain("Server listening");
  await tick();
  expect((await connectorRow("Our server")).last_look_message).toContain("showed a key that is not the one recorded");
  expect((await audits("connector.recovered", OP)).length).toBe(0);
});

test("support access may run a connector but not ask for one; removal takes the folder off the files box and leaves what was imported", async () => {
  test.setTimeout(180_000);
  const page = owner.page;
  await page.goto(`/platform/operators/${opId}`);
  const open = await dialog(page, "open-support");
  await open.getByLabel(/Why, and who asked/).fill("Thabo asked for help with the schedule of the drop folder.");
  await open.getByRole("button", { name: "Go in" }).click();
  await expect(page).toHaveURL(/\/desk/);
  await page.goto("/connectors");
  await expect(page.getByTestId("ask-connector")).toHaveCount(0);
  const panel = page.locator('[data-testid=connector][data-connector="Drop folder"]');
  await panel.getByTestId("connector-switch").click();
  await expect(panel.getByTestId("connector-state")).toHaveText("Ready. Switched off");
  expect((await audits("connector.switched", OP)).at(-1)).toMatchObject({ actor: "Londa support (Pat Owner)", reason: "Switched off" });
  await page.getByTestId("end-support").getByRole("button").click();
  await expect(page).toHaveURL(new RegExp(`/platform/operators/${opId}$`));

  const imported = (await sql`select count(*)::int as n from imports where org_id = ${opId} and status = 'committed'`)[0]!.n;
  await send([{ name: "left-behind.csv", body: "a,b\n1,2\n" }]);
  const row = page.getByTestId("operator-connectors").locator('li[data-connector="Drop folder"]');
  const remove = await dialog(page, "remove-connector", row);
  await remove.getByLabel(/Why/).fill("The operator moved to fetching from its own server.");
  await remove.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByTestId("operator-connectors").locator('li[data-connector="Drop folder"]')).toHaveCount(0);
  // Gone from the box: the account, its key, and the file that was waiting. The key no longer opens anything.
  expect(sh(`docker exec ${BOX}-files-1 londa-dropbox list`)).toBe("");
  expect(sh(`docker exec ${BOX}-files-1 sh -c "ls /data/drop; ls /data/keys; ls /data/state/own"`).split(/\s+/).filter(Boolean)).toEqual(["root"]);
  await expect(send([{ name: "after.csv", body: "x" }])).rejects.toThrow();
  expect((await sql`select count(*)::int as n from imports where org_id = ${opId} and status = 'committed'`)[0]!.n).toBe(imported);
  for (const org of ["Londa", OP]) expect((await audits("connector.removed", org)).map((x) => x.reason), org).toEqual(["Removed the connector Drop folder. The operator moved to fetching from its own server."]);
  await admin.page.goto("/connectors");
  await expect(admin.page.locator('[data-testid=connector][data-connector="Drop folder"]')).toHaveCount(0);
  await expect(admin.page.locator('[data-testid=connector][data-connector="Our server"]')).toBeVisible();

  // The demo has none, and says why.
  const anon = await owner.context.browser()!.newContext();
  const demo = await anon.newPage();
  await demo.goto("/connectors");
  await expect(demo.getByRole("heading", { name: "Connectors are not in the demo" })).toBeVisible();
  await anon.close();
});

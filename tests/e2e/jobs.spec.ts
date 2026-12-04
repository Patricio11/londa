// Background work (ROADMAP.md Phase 11): a file is checked and committed by a worker, the screen
// shows how far it has got, and work that is interrupted is picked up and ends in the same place.
//
// The interruption is real. A worker process is started, killed outright in the middle of writing
// rows, in the middle of rebuilding the player model and in the middle of scoring the weeks, and
// started again. The database must hold nothing half done after each kill, and must end identical,
// row for row, to an import nobody interrupted.

import { spawn, type ChildProcess } from "node:child_process";
import { createReadStream, createWriteStream, mkdirSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { SAMPLE_FILES, type SampleFile } from "@/lib/sample/csv";
import { DB, fingerprintOf, type Prints, resetDb, sampleOperator, writeSmallSample } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;
// This spec's own queue, beside the product's: the server's worker never sees these jobs, so the
// worker started and killed here is the only one that can run them.
const QUEUE = "londa-work-interrupted";
process.env.LONDA_QUEUE = QUEUE;

const SHOTS = "screenshots/phase-11";
const DIR = "test-results/jobs-sample";
const sql = postgres(DB, { max: 1, onnotice: () => {} });
mkdirSync(SHOTS, { recursive: true });

test.describe.configure({ mode: "serial" });

type Who = { orgId: string; member: { id: string; displayName: string } };
interface JobRow { id: string; kind: string; status: string; step: string | null; done: number | null; total: number | null; attempts: number; error: string | null }

const jobRow = async (id: string): Promise<JobRow> => (await sql<JobRow[]>`select id, kind, status, step, done, total, attempts, error from jobs where id = ${id}`)[0]!;
const count = async (table: string, orgId: string) => Number((await sql.unsafe(`select count(*)::int as n from ${table} where org_id = $1`, [orgId]))[0]!.n);

let worker: ChildProcess | null = null;

/** A worker of its own process, on this spec's queue. */
function startWorker(log: string): ChildProcess {
  const out = createWriteStream(join(DIR, log), { flags: "a" });
  const child = spawn(process.execPath, ["--import", "tsx", "scripts/worker.ts"], {
    env: { ...process.env, DATABASE_URL: DB, LONDA_FIXED_NOW: FIXED_NOW, LONDA_QUEUE: QUEUE },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout!.pipe(out);
  child.stderr!.pipe(out);
  worker = child;
  return child;
}

/** Pulls the plug: no warning, no chance to tidy up. */
async function kill(child: ChildProcess): Promise<void> {
  const gone = new Promise((resolve) => child.once("exit", resolve));
  child.kill("SIGKILL");
  await gone;
  worker = null;
}

async function until(id: string, when: (j: JobRow) => boolean, what: string, timeoutMs = 120_000): Promise<JobRow> {
  const started = performance.now();
  for (;;) {
    const job = await jobRow(id);
    if (when(job)) return job;
    if (job.status === "failed") throw new Error(`The job failed while waiting for ${what}: ${job.error}`);
    if (performance.now() - started > timeoutMs) throw new Error(`Waited ${timeoutMs / 1000}s for ${what}. The job is ${job.status}, at "${job.step}" ${job.done}/${job.total}, attempt ${job.attempts}.`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

async function operator(): Promise<Who> {
  const { listMembers } = await import("@/db/queries/orgs");
  const org = await sampleOperator();
  return { orgId: org.id, member: (await listMembers(org.id)).find((m) => m.roles.includes("operator_admin"))! };
}

/** Uploads and checks a file there and then, the way a script does. */
async function checked(who: Who, kind: SampleFile): Promise<string> {
  const flow = await import("@/lib/import/flow");
  const stream = Readable.toWeb(createReadStream(join(DIR, `${kind}.csv`))) as Parameters<typeof flow.receiveUpload>[3];
  const id = await flow.receiveUpload(who, `${kind}.csv`, kind, stream);
  const { getImport } = await import("@/db/queries/imports");
  let record = await getImport(who.orgId, id);
  // A first file of its kind waits at the Match step: Londa's own proposal is taken, as a script does.
  if (record?.status === "uploaded" && record.mapping) {
    await flow.runCheck(who, id, kind, record.mapping);
    record = await getImport(who.orgId, id);
  }
  expect(record?.status, `${kind} checked`).toBe("checked");
  return id;
}

/** The files a job commits in this spec. The rest are committed there and then, with the model left for the jobs. */
const BY_JOB: readonly SampleFile[] = ["bets", "sessions", "limits"];

/** The whole sample. `interrupt` is given each job as it is queued, and returns when the job is done. */
async function importAll(who: Who, finish: (kind: SampleFile, jobId: string, importId: string) => Promise<void>): Promise<void> {
  const flow = await import("@/lib/import/flow");
  const { requestCommit } = await import("@/lib/jobs/request");
  for (const kind of SAMPLE_FILES) {
    const importId = await checked(who, kind);
    if (!BY_JOB.includes(kind)) {
      await flow.runCommit(who, importId, { rebuild: false });
      continue;
    }
    const jobId = await requestCommit(who, importId);
    await finish(kind, jobId, importId);
    expect((await jobRow(jobId)).status).toBe("done");
  }
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  resetDb();
  writeSmallSample(DIR);
});

test.afterAll(async () => {
  if (worker) await kill(worker);
  const { stopBoss } = await import("@/lib/jobs/queue");
  await stopBoss();
  await sql.end();
});

let reference: Prints;

async function ownQueue(): Promise<void> {
  const { installQueue } = await import("@/db/install-queue");
  await installQueue(DB, sql, QUEUE);
}

test("nobody interrupts: the worker commits the files, and this is how the database should end", async () => {
  test.setTimeout(420_000);
  await ownQueue();
  const who = await operator();
  startWorker("worker-clean.log");
  await importAll(who, async (_kind, jobId) => {
    const done = await until(jobId, (j) => j.status === "done", "the job to finish");
    expect(done.attempts, "done in one go").toBe(1);
  });
  await kill(worker!);
  reference = await fingerprintOf(sql);
  expect(reference.bets!.rows).toBeGreaterThan(10_000);
  expect(reference.runs!.rows).toBe(14);
  expect(reference.player_days!.rows).toBeGreaterThan(5_000);
  // Each job wrote its own audit entries once.
  const audit = await sql`select action, count(*)::int as n from audit_log where org_id = ${who.orgId} and action in ('import.committed', 'weeks.scored') group by 1 order by 1`;
  expect(audit.map((a) => `${a.action} ${a.n}`)).toEqual(["import.committed 9", "weeks.scored 3"]);
});

test("the worker is killed three times, part way through each kind of work, and the database ends the same", async () => {
  test.setTimeout(900_000);
  resetDb();
  await ownQueue();
  const who = await operator();
  const kills: string[] = [];

  await importAll(who, async (kind, jobId, importId) => {
    if (kind === "bets") {
      // 1. Killed while the rows are being written. The file is one transaction: nothing of it is there.
      startWorker("worker-killed.log");
      const writing = await until(jobId, (j) => j.step === "Writing the rows" && (j.done ?? 0) > 0, "rows to be written");
      await kill(worker!);
      kills.push(`rows at ${writing.done}`);
      await expect.poll(() => count("bets", who.orgId), "no bet of the half-written file is kept").toBe(0);
      expect((await sql`select status from imports where id = ${importId}`)[0]!.status, "the file is still only checked").toBe("checked");
      expect((await jobRow(jobId)).status, "the job is still owed").toBe("running");

      // 2. Picked up by a new worker, and killed again while the player model is being rebuilt.
      const daysBefore = await count("player_days", who.orgId);
      startWorker("worker-killed.log");
      const model = await until(jobId, (j) => j.attempts === 2 && j.step === "Bringing the player model up to date", "the model to start");
      expect((await sql`select status from imports where id = ${importId}`)[0]!.status, "the rows are committed by now").toBe("committed");
      await kill(worker!);
      kills.push(`model on attempt ${model.attempts}`);
      const bets = await count("bets", who.orgId);
      expect(bets, "every bet is there").toBe(reference.bets!.rows);
      // The model is one transaction too: either it finished, or it changed nothing and the days are still marked.
      const daysAfter = await count("player_days", who.orgId);
      const stillMarked = await count("rollup_dirty", who.orgId);
      expect(daysAfter === daysBefore ? stillMarked > 0 : stillMarked === 0, `player days ${daysBefore} then ${daysAfter}, ${stillMarked} days still marked`).toBe(true);

      // 3. Picked up a third time: the file is not written twice, and the rest is done.
      startWorker("worker-killed.log");
      const done = await until(jobId, (j) => j.status === "done", "the job to finish after two kills");
      expect(done.attempts).toBe(3);
      expect(await count("bets", who.orgId), "no bet twice").toBe(reference.bets!.rows);
      await kill(worker!);
      return;
    }
    if (kind === "sessions") {
      // Killed while the weeks are being scored, a few weeks in. The weeks already scored stand.
      startWorker("worker-killed.log");
      const scoring = await until(jobId, (j) => j.step === "Scoring the weeks" && (j.done ?? 0) >= 3, "three weeks to be scored");
      await kill(worker!);
      kills.push(`weeks at ${scoring.done} of ${scoring.total}`);
      expect(scoring.total).toBe(14);
      startWorker("worker-killed.log");
      const done = await until(jobId, (j) => j.status === "done", "the job to finish after the kill");
      expect(done.attempts).toBe(2);
      await kill(worker!);
      return;
    }
    startWorker("worker-killed.log");
    await until(jobId, (j) => j.status === "done", "the job to finish");
    await kill(worker!);
  });

  expect(kills).toHaveLength(3);
  console.log(`Killed at: ${kills.join("; ")}.`);
  const after = await fingerprintOf(sql);
  for (const [table, print] of Object.entries(reference)) {
    expect(after[table], `${table} is identical to the import nobody interrupted`).toEqual(print);
  }
  // Nothing was audited twice, though two of the jobs ran more than once.
  const audit = await sql`select action, count(*)::int as n from audit_log where org_id = ${who.orgId} and action in ('import.committed', 'weeks.scored') group by 1 order by 1`;
  expect(audit.map((a) => `${a.action} ${a.n}`)).toEqual(["import.committed 9", "weeks.scored 3"]);
  // No uploaded file is left behind on disk.
  expect((await sql`select count(*)::int as n from imports where org_id = ${who.orgId} and staged_path is not null`)[0]!.n).toBe(0);
});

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

test("on screen: the check and the commit run in the background, by the server's own worker, and the page shows the result", async ({ page }) => {
  test.setTimeout(240_000);
  resetDb();
  const orgId = (await sql`select id from orgs where is_sample`)[0]!.id as string;
  await signInAs(page, "Lerato P", "Operator admin");

  await upload(page, join(DIR, "players.csv"));
  const importId = page.url().split("/").pop()!;
  await page.getByRole("button", { name: "Check the file" }).click();
  await expect(page.getByTestId("check-read")).toHaveText("300", { timeout: 30_000 });
  await page.getByRole("button", { name: /^Commit 300 rows$/ }).click();
  await expect(page.getByTestId("import-committed")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("commit-added")).toHaveText("300");

  const jobs = await sql`select kind, status, attempts, by_label from jobs where org_id = ${orgId} and subject = ${importId} order by seq`;
  expect(jobs.map((j) => `${j.kind} ${j.status} ${j.attempts} ${j.by_label}`)).toEqual(["import.check done 1 Lerato P", "import.commit done 1 Lerato P"]);
  const audit = await sql`select action, actor_label from audit_log where org_id = ${orgId} and subject_id = ${importId} order by id`;
  expect(audit.map((a) => `${a.action} ${a.actor_label}`)).toEqual(["import.uploaded Lerato P", "import.committed Lerato P"]);

  // Week two: the same kind of file again needs no questions, so it goes straight to its check, in the background.
  await upload(page, join(DIR, "players.csv"));
  await expect(page.getByTestId("check-read")).toHaveText("300", { timeout: 30_000 });
  await expect(page.getByTestId("same-file-note")).toBeVisible();
});

test("on screen: the progress line says what is being done and how far, follows the work, and gives way to the result", async ({ page }) => {
  test.setTimeout(180_000);
  const orgId = (await sql`select id from orgs where is_sample`)[0]!.id as string;
  const lerato = (await sql`select id from org_members where org_id = ${orgId} and display_name = 'Lerato P'`)[0]!.id as string;
  await signInAs(page, "Lerato P", "Operator admin");
  await upload(page, join(DIR, "deposits.csv"));
  const importId = page.url().split("/").pop()!;
  await expect(page.getByRole("button", { name: "Check the file" })).toBeVisible();

  // Work under way that no worker will touch, so the screen can be read at leisure: its record is
  // written here and moved on by hand.
  const [{ id: jobId }] = (await sql`
    insert into jobs (org_id, kind, subject, status, step, done, total, by_member_id, by_label, attempts, created_at, started_at)
    values (${orgId}, 'import.check', ${importId}, 'running', 'Reading the file', 1200, 4598, ${lerato}, 'Lerato P', 1, now(), now()) returning id`) as unknown as [{ id: string }];
  await page.reload();
  const line = page.getByTestId("job-progress");
  await expect(line).toBeVisible();
  await expect(line).toHaveAttribute("data-status", "running");
  await expect(page.getByTestId("job-step")).toHaveText("Reading the file");
  await expect(page.getByTestId("job-count")).toHaveText(/^1.200 of 4.598$/);
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "26");
  // Nothing else can be done to the file while it is being read.
  await expect(page.getByRole("button", { name: "Check the file" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Discard this file" })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/01-progress-check.png`, fullPage: true });

  // The line follows the work without the page being touched.
  await sql`update jobs set done = 4100 where id = ${jobId}`;
  await expect(page.getByTestId("job-count")).toHaveText(/^4.100 of 4.598$/);
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "89");
  await sql`update jobs set step = 'Bringing the player model up to date', done = null, total = null where id = ${jobId}`;
  await expect(page.getByTestId("job-step")).toHaveText("Bringing the player model up to date");
  await expect(page.getByTestId("job-count")).toHaveCount(0);

  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  await page.waitForTimeout(500); // the colours ease from one theme to the other
  await page.screenshot({ path: `${SHOTS}/02-progress-dark.png`, fullPage: true });
  await page.evaluate(() => (document.documentElement.dataset.theme = "light"));
  await page.setViewportSize({ width: 360, height: 760 });
  await expect(line).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "nothing scrolls sideways at 360px").toBe(true);
  await page.screenshot({ path: `${SHOTS}/03-progress-360.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });

  // The work stops with a reason: the page reads itself again and says so, above the step the file is still at.
  await sql`update jobs set status = 'failed', error = 'Something went wrong and the work stopped. Nothing was half done. Try again, and tell Londa if it happens twice.', finished_at = now() where id = ${jobId}`;
  await expect(page.getByTestId("job-failed")).toContainText("Something went wrong and the work stopped.", { timeout: 15_000 });
  await expect(page.getByTestId("job-progress")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Check the file" })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/04-work-stopped.png`, fullPage: true });

  // Another operator's member cannot ask how the work is going.
  const other = await page.request.get(`/api/jobs/00000000-0000-0000-0000-000000000000`);
  expect(other.status()).toBe(404);
});

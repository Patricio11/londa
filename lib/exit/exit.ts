// An operator leaving (Phase 12). One piece of work: its records are exported to one file, its
// data is deleted, and a certificate says what was removed and what was kept.
//
// Kept on purpose, and said on the certificate:
//   - the audit log, which nobody can change or remove, the platform owner included;
//   - the operator's line in the registry, marked closed, so the log still says whose it is;
//   - the names of its staff as the log wrote them, with their sign-ins unlinked.
//
// Every step can be done again. If the work is interrupted it is run once more and finishes: a
// table already emptied is counted once, in the same transaction that emptied it.

import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";
import { ZipFile } from "yazl";
import { sql } from "@/db/client";
import { asPlatform } from "@/db/context";
import { logAccess } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { boxOf, getBoxRow, removeAccount } from "@/lib/connectors/box";
import { ConnectError } from "@/lib/connectors/sftp";
import { renderCertificate } from "@/lib/exit/certificate";
import { getExit, type Exit, type ExportFile, type Kept } from "@/lib/exit/store";
import { csvCell } from "@/lib/export/model";
import type { Progress } from "@/lib/import/flow";
import { removeStaged } from "@/lib/import/store";
import { JobRefused } from "@/lib/jobs/refused";

/** Tables that outlive the operator. Everything else that carries org_id is emptied. */
// audit_anchors: each day's seal of the audit log, kept with the log it vouches for.
// An invoice is Londa's own accounting record: it is kept, and the database would refuse to remove one that was issued.
const KEPT = new Set(["audit_log", "audit_anchors", "org_members", "exits", "invoices", "pilot_records"]);
/** Never written to the export: a way in, not a record. */
const NOT_EXPORTED: Record<string, string[]> = { invitations: ["token_hash"], packs: ["html"], pack_issues: ["html"], connectors: ["secret_cipher"], api_keys: ["hash"] };
/** Londa's own bookkeeping, of no use to the operator. Deleted, not exported. */
const BOOKKEEPING = new Set(["jobs", "upload_attempts", "rollup_dirty", "exits"]);

export function exportDir(): string {
  return resolve(/* turbopackIgnore: true */ process.cwd(), process.env.LONDA_EXPORT_DIR ?? ".londa/exports");
}
export const exportPath = (exitId: string): string => join(exportDir(), `${exitId}.zip`);

const words = (table: string) => table.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

async function operatorTables(): Promise<string[]> {
  const rows = await sql<Array<{ t: string }>>`
    select c.table_name as t from information_schema.columns c
    join information_schema.tables i on i.table_schema = c.table_schema and i.table_name = c.table_name and i.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'org_id' order by 1`;
  return rows.map((r) => r.t);
}

/** The order to empty the tables in: a table goes only after every table that points at it. */
async function deletionOrder(tables: string[]): Promise<string[]> {
  const edges = await sql<Array<{ child: string; parent: string }>>`
    select distinct c.relname as child, p.relname as parent from pg_constraint k
    join pg_class c on c.oid = k.conrelid join pg_class p on p.oid = k.confrelid
    join pg_namespace n on n.oid = c.relnamespace
    where k.contype = 'f' and n.nspname = 'public' and c.relname <> p.relname`;
  const left = new Set(tables);
  const order: string[] = [];
  while (left.size > 0) {
    const free = [...left].filter((t) => !edges.some((e) => e.parent === t && left.has(e.child)));
    if (free.length === 0) throw new Error(`These tables point at each other and cannot be emptied in order: ${[...left].join(", ")}`);
    for (const t of free.sort()) {
      order.push(t);
      left.delete(t);
    }
  }
  return order;
}

const cell = (v: unknown): string =>
  csvCell(v === null || v === undefined ? null : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : typeof v === "number" ? v : String(v));

async function writeTable(orgId: string, table: string, path: string): Promise<{ rows: number; sha256: string }> {
  const skip = NOT_EXPORTED[table] ?? [];
  const columns = (await sql<Array<{ c: string }>>`
    select column_name as c from information_schema.columns where table_schema = 'public' and table_name = ${table} order by ordinal_position`)
    .map((r) => r.c)
    .filter((c) => !skip.includes(c));
  const out = createWriteStream(path);
  const hash = createHash("sha256");
  let rows = 0;
  const write = async (line: string) => {
    hash.update(line);
    if (!out.write(line)) await once(out, "drain");
  };
  await write(`${columns.join(",")}\n`);
  // The table and its columns come from the database's own catalogue, never from a person.
  const filter = table === "orgs" ? "id" : "org_id";
  await sql.begin(async (tx) => {
    await tx.unsafe(`select ${columns.map((c) => `"${c}"`).join(", ")} from "${table}" where ${filter} = $1`, [orgId]).cursor(2000, async (batch) => {
      for (const row of batch) {
        rows += 1;
        await write(`${columns.map((c) => cell((row as Record<string, unknown>)[c])).join(",")}\n`);
      }
    });
  });
  out.end();
  await once(out, "finish");
  return { rows, sha256: hash.digest("hex") };
}

const README = (name: string) => `Records of ${name}, exported by Londa before its data was deleted.

One CSV file for each kind of record, with every column Londa held. Signed evidence packs are in
the packs folder as they were signed, one HTML file each. audit_log.csv is the full audit log,
each entry with its seal (hash) and the seal of the entry before it (prev_hash).

manifest.json lists every file with its number of rows and its SHA-256, so the export can be
checked against the certificate of deletion, which prints the same list.

Players appear only as the codes the operator's own files used. Londa never held a name.
`;

async function exportRecords(exit: Exit, name: string, progress: Progress): Promise<void> {
  const work = join(exportDir(), exit.id);
  await rm(work, { recursive: true, force: true });
  await mkdir(join(work, "packs"), { recursive: true });
  const tables = ["orgs", ...(await operatorTables()).filter((t) => !BOOKKEEPING.has(t))];
  const files: ExportFile[] = [];
  const zip = new ZipFile();
  let step = 0;
  for (const table of tables) {
    progress({ step: `Exporting ${words(table).toLowerCase()}`, done: step, total: tables.length + 1 });
    step += 1;
    const file = table === "orgs" ? "operator.csv" : `${table}.csv`;
    const made = await writeTable(exit.orgId, table, join(work, file));
    files.push({ name: file, rows: made.rows, sha256: made.sha256 });
    zip.addFile(join(work, file), file);
  }
  progress({ step: "Exporting the signed packs", done: step, total: tables.length + 1 });
  const packs = await sql<Array<{ name: string; html: string }>>`
    select month || '.html' as name, html from packs where org_id = ${exit.orgId} and html is not null
    union all
    select month || '-as-first-signed-' || to_char(signed_at at time zone 'UTC', 'YYYYMMDD-HH24MISS') || '.html', html from pack_issues where org_id = ${exit.orgId}
    order by 1`;
  for (const pack of packs) {
    const body = Buffer.from(pack.html, "utf8");
    files.push({ name: `packs/${pack.name}`, rows: null, sha256: createHash("sha256").update(body).digest("hex") });
    zip.addBuffer(body, `packs/${pack.name}`);
  }
  zip.addBuffer(Buffer.from(README(name), "utf8"), "README.txt");
  zip.addBuffer(Buffer.from(JSON.stringify({ operator: name, exit: exit.id, madeAt: getClock().now().toISOString(), files }, null, 2), "utf8"), "manifest.json");
  zip.end();
  const path = exportPath(exit.id);
  const hash = createHash("sha256");
  zip.outputStream.on("data", (chunk: Buffer) => hash.update(chunk));
  await pipeline(zip.outputStream, createWriteStream(path));
  await rm(work, { recursive: true, force: true });
  const bytes = (await stat(path)).size;
  const sha256 = hash.digest("hex");
  await sql`
    update exits set status = 'deleting', export_file = ${`${exit.id}.zip`}, export_bytes = ${bytes}, export_hash = ${sha256}, export_files = ${JSON.stringify(files)}::jsonb
    where id = ${exit.id} and status = 'exporting'`;
  await both(exit, "org.exported", `Exported the records of ${name} before deleting its data: ${files.length} files, SHA-256 ${sha256}.`, { files: files.length, bytes, sha256 }, name);
}

/** Written on Londa's side and on the operator's own log, which is kept. */
async function both(exit: Exit, action: "org.exported" | "org.deleted", reason: string, meta: Record<string, unknown>, name: string): Promise<void> {
  const [platform] = await sql<Array<{ org_id: string }>>`select org_id from org_members where id = ${exit.askedBy.id}`;
  for (const orgId of new Set([platform?.org_id, exit.orgId])) {
    if (orgId) await asPlatform(exit.askedBy.id, orgId, () => logAccess({ orgId, actor: exit.askedBy, action, subject: { type: "operator", id: name }, reason, meta }));
  }
}

async function deleteData(exit: Exit, progress: Progress): Promise<{ signIns: number; stagedFiles: number }> {
  const orgId = exit.orgId;
  // Uploaded files still waiting on disk go before the rows that name them.
  const staged = await sql<Array<{ p: string }>>`select staged_path as p from imports where org_id = ${orgId} and staged_path is not null`;
  for (const s of staged) await removeStaged(s.p);

  // Its drop folders go from the files box, with anything still waiting in them, before the rows that name them.
  const drops = await sql<Array<{ account: string }>>`select drop_account as account from connectors where org_id = ${orgId} and drop_account is not null and provisioned_at is not null`;
  if (drops.length > 0) {
    const box = boxOf(await getBoxRow());
    if (!box) throw new JobRefused("This operator has a drop folder on the files box, and the files box is not set up, so the folder cannot be removed. Nothing was deleted. Set the files box up under Integrations, then run the exit again.");
    try {
      for (const d of drops) await removeAccount(box, d.account);
    } catch (error) {
      if (error instanceof ConnectError) throw new JobRefused(`The operator's drop folder could not be removed from the files box, so nothing was deleted. ${error.message} Run the exit again when the files box answers.`);
      throw error;
    }
  }

  // The addresses invitations and resets were written to, so the emails kept about them go too.
  const invited = (await sql<Array<{ email: string }>>`select distinct lower(email) as email from invitations where org_id = ${orgId}`).map((r) => r.email);

  const order = await deletionOrder((await operatorTables()).filter((t) => !KEPT.has(t)));
  let step = 0;
  for (const table of order) {
    progress({ step: `Deleting ${words(table).toLowerCase()}`, done: step, total: order.length + 1 });
    step += 1;
    const [seen] = await sql<Array<{ done: boolean }>>`select removed ? ${table} as done from exits where id = ${exit.id}`;
    if (seen?.done) continue;
    await sql.begin(async (tx) => {
      const gone = await tx.unsafe(`delete from "${table}" where org_id = $1`, [orgId]);
      await tx`update exits set removed = removed || ${JSON.stringify({ [table]: gone.count })}::jsonb where id = ${exit.id}`;
    });
  }

  progress({ step: "Removing sign-ins", done: step, total: order.length + 1 });
  const now = getClock().now().toISOString();
  const people = await sql<Array<{ user_id: string; email: string }>>`
    select m.user_id, lower(u.email) as email from org_members m join users u on u.id = m.user_id where m.org_id = ${orgId} and m.user_id is not null`;
  await sql`update org_members set user_id = null, removed_at = coalesce(removed_at, ${now}::timestamptz) where org_id = ${orgId}`;
  let signIns = 0;
  for (const person of people) {
    // Someone who also works at another operator, or on Londa's own side, keeps their sign-in.
    const [elsewhere] = await sql<Array<{ n: number }>>`select count(*)::int as n from org_members where user_id = ${person.user_id} and removed_at is null`;
    if ((elsewhere?.n ?? 0) > 0) continue;
    await sql.begin(async (tx) => {
      await tx`delete from auth_sessions where user_id = ${person.user_id}`;
      await tx`delete from auth_accounts where user_id = ${person.user_id}`;
      await tx`delete from two_factors where user_id = ${person.user_id}`;
      await tx`delete from auth_verifications where position(${person.email} in lower(identifier)) > 0 or position(${person.user_id} in identifier) > 0`;
      await tx`delete from sign_in_attempts where lower(email) = ${person.email}`;
      await tx`delete from email_log where lower("to") = ${person.email}`;
      await tx`delete from users where id = ${person.user_id}`;
    });
    signIns += 1;
  }
  for (const email of invited) {
    const [known] = await sql<Array<{ n: number }>>`select count(*)::int as n from users where lower(email) = ${email}`;
    if ((known?.n ?? 0) === 0) await sql`delete from email_log where lower("to") = ${email}`;
  }
  return { signIns, stagedFiles: staged.length };
}

/** Runs an exit to its end. Called by the worker, for the platform owner who asked. */
export async function runExit(exitId: string, progress: Progress): Promise<void> {
  // Who asked is on the record itself, and the database checks that they are a platform owner
  // before it shows the record at all.
  const [asker] = await sql<Array<{ by: string }>>`select by_member_id as by from jobs where subject = ${exitId} and kind = 'org.exit' order by seq desc limit 1`;
  if (!asker?.by) throw new JobRefused("That exit does not exist.");
  const first = await asPlatform(asker.by, undefined, () => getExit(exitId));
  if (!first) throw new JobRefused("That exit does not exist.");
  await asPlatform(asker.by, first.orgId, async () => {
    let exit = first;
    const [org] = await sql<Array<{ name: string; licence_number: string | null; licensing_board: string | null; is_sample: boolean; kind: string }>>`
      select name, licence_number, licensing_board, is_sample, kind from orgs where id = ${exit.orgId}`;
    if (!org || org.kind !== "operator") throw new JobRefused("That operator does not exist.");
    if (exit.status === "done") return;

    if (exit.status === "exporting") {
      await exportRecords(exit, org.name, progress);
      exit = (await getExit(exitId))!;
    }
    const exportHash = exit.exportHash;
    if (exit.status !== "deleting" || !exportHash) throw new Error("The export was not recorded, so nothing is deleted.");

    const counts = await deleteData(exit, progress);
    progress({ step: "Writing the certificate" });
    exit = (await getExit(exitId))!;
    const finishedAt = getClock().now();
    const [audit] = await sql<Array<{ n: number; seal: string | null }>>`
      select count(*)::int as n, (select hash from audit_log where org_id = ${exit.orgId} order by id desc limit 1) as seal from audit_log where org_id = ${exit.orgId}`;
    const [staff] = await sql<Array<{ n: number }>>`select count(*)::int as n from org_members where org_id = ${exit.orgId}`;
    const [pilot] = await sql<Array<{ n: number }>>`select count(*)::int as n from pilot_records where org_id = ${exit.orgId}`;
    const kept: Kept[] = [
      { what: "Audit log", count: audit?.n ?? 0, why: "The record of who did what, sealed entry by entry. Nobody can change or remove it, Londa's platform owner included. It names players only by the operator's own codes." },
      { what: "Staff names", count: staff?.n ?? 0, why: "The audit log names who did each thing. The names stay as it wrote them. Their sign-ins are unlinked." },
      { what: "The operator's line in the registry", count: 1, why: "Its name and licence number, marked closed, so the audit log still says whose it is." },
      ...((pilot?.n ?? 0) > 0 ? [{ what: "The pilot record", count: pilot!.n, why: "When the data processing agreement was signed and by whom, and what the operator answered at the end of its pilot. Londa's own record of the agreement. It names no player." }] : []),
    ];
    const removed = Object.entries(exit.removed).filter(([, rows]) => rows > 0).sort((a, b) => b[1] - a[1]).map(([table, rows]) => ({ what: words(table), rows }));
    const html = renderCertificate({
      operator: { name: org.name, licenceNumber: org.licence_number, licensingBoard: org.licensing_board, isSample: org.is_sample },
      reason: exit.reason, askedBy: exit.askedBy.displayName, askedAt: exit.askedAt, finishedAt,
      exported: { file: exit.exportFile!, bytes: exit.exportBytes!, sha256: exportHash, files: exit.exportFiles ?? [] },
      removed, signIns: counts.signIns, stagedFiles: counts.stagedFiles, kept, audit: { entries: audit?.n ?? 0, seal: audit?.seal ?? null },
    });
    const hash = createHash("sha256").update(html, "utf8").digest("hex");
    const closed = await sql`
      update exits set status = 'done', kept = ${JSON.stringify(kept)}::jsonb, certificate_html = ${html}, certificate_hash = ${hash}, finished_at = ${finishedAt.toISOString()}::timestamptz
      where id = ${exit.id} and status = 'deleting' returning id`;
    if (closed.length === 0) return;
    await sql`update orgs set status = 'closed', closed_at = ${finishedAt.toISOString()}::timestamptz, closed_by = ${exit.askedBy.displayName} where id = ${exit.orgId}`;
    const total = removed.reduce((a, r) => a + r.rows, 0);
    await both(exit, "org.deleted", `Deleted the data of ${org.name}: ${total} rows in ${removed.length} tables, ${counts.signIns} sign-ins. The audit log is kept. ${exit.reason}`, { removed: exit.removed, signIns: counts.signIns, certificate: hash, export: exportHash }, org.name);
  });
}

/** The export file, for the platform owner to hand over. */
export function openExport(exitId: string) {
  return createReadStream(exportPath(exitId));
}

export async function removeExportFile(exitId: string): Promise<void> {
  await rm(exportPath(exitId), { force: true });
}

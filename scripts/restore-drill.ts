// npm run restore:drill -- [backups/londa-....dump.sealed]
// Restores a sealed backup into a database of its own, beside the real one and never over it,
// checks what came back against the record made with the backup, times every step, and removes
// the drill database again. With no file named it uses the newest backup.
//
// Passing means: the file is exactly what was sealed, every table came back with every row, each
// operator's audit log ends on the same seal and every seal in it still follows from the one
// before, and every table that stood behind a forced policy still does.

import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import postgres from "postgres";
import { differences, factsOf, type Facts } from "@/lib/backup/facts";
import { backupKey, open } from "@/lib/backup/seal";
import { ended, pgTool, targetOf } from "@/lib/backup/tools";
import { databaseUrl } from "@/lib/env";

const DRILL = "londa_restore_drill";
const key = backupKey();
const dir = resolve(process.env.LONDA_BACKUP_DIR ?? "backups");
const named = process.argv[2];
const file = named ? resolve(named) : join(dir, (await readdir(dir)).filter((f) => f.endsWith(".dump.sealed")).sort().at(-1) ?? "");
if (!file.endsWith(".dump.sealed")) throw new Error("No backup to restore. Run npm run backup first.");
const record = JSON.parse(await readFile(file.replace(/\.dump\.sealed$/, ".json"), "utf8")) as { sha256: string; bytes: number; madeAt: string; facts: Facts };

const since = (t: number) => Math.round((performance.now() - t) / 100) / 10;
const admin = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
const total = performance.now();
let failed: string[] = [];
try {
  await admin.unsafe(`drop database if exists ${DRILL} with (force)`);
  await admin.unsafe(`create database ${DRILL}`);

  let t = performance.now();
  const hash = createHash("sha256");
  const meter = new Transform({ transform(chunk: Buffer, _enc, done) { hash.update(chunk); done(null, chunk); } });
  const restore = pgTool("pg_restore", targetOf(databaseUrl(), DRILL), ["--no-owner", "--exit-on-error"]);
  restore.stdout.resume();
  await Promise.all([pipeline(createReadStream(file), meter, open(key), restore.stdin), ended(restore, "pg_restore")]);
  const restoreSeconds = since(t);
  if (hash.digest("hex") !== record.sha256) failed.push("the sealed file is not the one its record describes");

  t = performance.now();
  const drillUrl = new URL(databaseUrl());
  drillUrl.pathname = `/${DRILL}`;
  const drill = postgres(drillUrl.toString(), { max: 1, onnotice: () => {} });
  try {
    failed = failed.concat(differences(record.facts, await factsOf(drill)));
    // Every seal worked out again from the entry's own fields (migration 0008), over every operator.
    const [broken] = await drill<Array<{ n: number }>>`
      with chain as (
        select hash, prev_hash, lag(hash) over (partition by org_id order by id) as before,
          audit_seal(prev_hash, org_id, actor_member_id, actor_label, action, subject_type, subject_id, reason, meta, at) as want
        from audit_log)
      select count(*)::int as n from chain where hash is distinct from want or prev_hash is distinct from before`;
    if (broken!.n > 0) failed.push(`${broken!.n} audit entries no longer match their seal`);
  } finally {
    await drill.end();
  }
  const checkSeconds = since(t);

  console.log(`Backup of ${record.madeAt}, ${(record.bytes / 1048576).toFixed(1)} MB sealed.`);
  console.log(`Restored ${record.facts.rows.toLocaleString("en-ZA")} rows in ${Object.keys(record.facts.tables).length} tables: ${restoreSeconds} s.`);
  console.log(`Checked against the backup's record and every audit seal: ${checkSeconds} s.`);
  console.log(`Whole drill: ${since(total)} s.`);
} finally {
  await admin.unsafe(`drop database if exists ${DRILL} with (force)`);
  await admin.end();
}
if (failed.length > 0) {
  console.error("THE RESTORE DOES NOT MATCH THE BACKUP:");
  for (const f of failed) console.error(`  ${f}`);
  process.exit(1);
}
console.log("The restore matches the backup.");

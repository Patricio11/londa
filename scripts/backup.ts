// npm run backup
// Dumps the whole database and seals it as it is written (lib/backup/seal.ts). Beside the sealed
// file it writes a small record of what the database held, which the restore drill checks against.
// The record holds counts and seals, never a row.

import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import postgres from "postgres";
import { factsOf } from "@/lib/backup/facts";
import { backupKey, seal } from "@/lib/backup/seal";
import { ended, pgTool, targetOf } from "@/lib/backup/tools";
import { systemClock } from "@/lib/clock";
import { databaseUrl } from "@/lib/env";

const key = backupKey();
const dir = resolve(process.env.LONDA_BACKUP_DIR ?? "backups");
await mkdir(dir, { recursive: true });
const started = systemClock.now();
const name = `londa-${started.toISOString().replace(/[:.]/g, "-")}`;
const file = join(dir, `${name}.dump.sealed`);

const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
const facts = await factsOf(sql);
await sql.end();

const t0 = performance.now();
const dump = pgTool("pg_dump", targetOf(databaseUrl()), ["--format=custom", "--compress=6"]);
dump.stdin.end();
const hash = createHash("sha256");
const meter = new Transform({ transform(chunk: Buffer, _enc, done) { hash.update(chunk); done(null, chunk); } });
await Promise.all([pipeline(dump.stdout, seal(key), meter, createWriteStream(file)), ended(dump, "pg_dump")]);
const seconds = (performance.now() - t0) / 1000;
const bytes = (await stat(file)).size;

const record = { file: `${name}.dump.sealed`, madeAt: started.toISOString(), bytes, sha256: hash.digest("hex"), seconds: Math.round(seconds * 10) / 10, facts };
await writeFile(join(dir, `${name}.json`), JSON.stringify(record, null, 2));
console.log(`Backup sealed: ${file}`);
console.log(`${facts.rows.toLocaleString("en-ZA")} rows in ${Object.keys(facts.tables).length} tables, ${(bytes / 1048576).toFixed(1)} MB, ${record.seconds} s.`);

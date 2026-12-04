// Imports the generated files through the same pipeline the screens use:
// npm run sample:import -- --dir sample-data

import { createReadStream, existsSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { ReadableStream as WebStream } from "node:stream/web";
import { sql, tidy } from "@/db/client";
import { atGate, workAs } from "@/db/context";
import { getImport } from "@/db/queries/imports";
import { getDemoOrg, listMembers } from "@/db/queries/orgs";
import { getClock } from "@/lib/clock";
import { receiveUpload, runCheck, runCommit, type Who } from "@/lib/import/flow";
import { FILE_KINDS, isFileKind } from "@/lib/import/kinds";
import { rebuildModel } from "@/lib/model/rebuild";
import { runRecentWeeks } from "@/lib/run/run";

const dirArg = process.argv.indexOf("--dir");
const dir = dirArg >= 0 ? (process.argv[dirArg + 1] ?? "sample-data") : "sample-data";

const org = await atGate(getDemoOrg);
if (!org) throw new Error("No sample operator. Run npm run db:reset first.");
workAs(org.id);
const admin = (await listMembers(org.id)).find((m) => m.roles.includes("operator_admin"));
if (!admin) throw new Error("The sample operator has no operator admin.");
const who: Who = { orgId: org.id, member: admin };

const clock = getClock();
for (const kind of FILE_KINDS) {
  const file = join(dir, `${kind}.csv`);
  if (!existsSync(file)) {
    console.log(`${kind}.csv`.padEnd(18), "not found, skipped");
    continue;
  }
  const started = clock.now().getTime();
  const id = await receiveUpload(who, `${kind}.csv`, kind, Readable.toWeb(createReadStream(file)) as WebStream<Uint8Array>);
  let record = await getImport(org.id, id);
  if (record?.status === "uploaded" && isFileKind(record.kind) && record.mapping) {
    await runCheck(who, id, record.kind, record.mapping);
    record = await getImport(org.id, id);
  }
  if (record?.status !== "checked") {
    console.log(`${kind}.csv`.padEnd(18), record?.status ?? "missing", record?.refusal ?? "");
    continue;
  }
  const result = await runCommit(who, id, { rebuild: false });
  const seconds = ((clock.now().getTime() - started) / 1000).toFixed(1);
  console.log(
    `${kind}.csv`.padEnd(18),
    `read ${result?.rowsRead}`.padEnd(14),
    `added ${result?.rowsAdded}`.padEnd(14),
    `updated ${result?.rowsUpdated}`.padEnd(12),
    `set aside ${result?.rowsSetAside}`.padEnd(15),
    `${seconds}s`,
  );
}
// The player model is brought up to date once, after the last file.
const started = clock.now().getTime();
const model = await rebuildModel(org.id);
// As the import itself does after a large change: the planner is told what the model now holds.
if (model.playerDays >= 20_000) await tidy("player_days", "player_facts", "player_baselines");
console.log(
  "player model".padEnd(18),
  `${model.playerDays} player days, ${model.players} players, ${model.marketDays} market days, ${model.baselines} baselines`,
  ` ${((clock.now().getTime() - started) / 1000).toFixed(1)}s`,
);
const scoring = clock.now().getTime();
const runs = await runRecentWeeks(org.id, clock.now());
console.log("weekly runs".padEnd(18), `${runs.length} weeks scored`, ` ${((clock.now().getTime() - scoring) / 1000).toFixed(1)}s`);
await sql.end();

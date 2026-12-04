// Scores the newest week and the weeks behind it: npm run engine:run
// With a manifest, checks the newest run against it: npm run engine:run -- --manifest sample-data/manifest.json

import { existsSync, readFileSync } from "node:fs";
import { sql } from "@/db/client";
import { atGate, workAs } from "@/db/context";
import { getDemoOrg } from "@/db/queries/orgs";
import { getClock } from "@/lib/clock";
import { checkAgainstManifest } from "@/lib/run/check";
import { runRecentWeeks } from "@/lib/run/run";
import type { Manifest } from "@/lib/sample/generate";

const org = await atGate(getDemoOrg);
if (!org) throw new Error("No sample operator. Run npm run db:reset first.");
workAs(org.id);

const clock = getClock();
const started = clock.now().getTime();
const runs = await runRecentWeeks(org.id, clock.now());
const seconds = ((clock.now().getTime() - started) / 1000).toFixed(1);
if (runs.length === 0) {
  console.log("There is no data to score.");
} else {
  for (const r of runs) {
    const s = r.stats;
    console.log(
      r.weekId, `data to ${r.asOf}`, `scored ${r.playersScored}`.padEnd(13),
      `Keep ${s.keep.likely + s.keep.very_likely}`.padEnd(10),
      `Protect ${s.protect.watch + s.protect.concern + s.protect.act_now} (${s.protect.concern + s.protect.act_now} locked)`.padEnd(24),
      `silenced ${s.silencedPlayers}`,
    );
  }
  const newest = runs.at(-1)!;
  console.log(`${runs.length} weeks scored with rule set version ${newest.ruleSetVersion} in ${seconds}s.`);
  for (const skipped of newest.stats.skipped) console.log(`Skipped ${skipped.signalId}: ${skipped.why}`);

  const at = process.argv.indexOf("--manifest");
  const path = at >= 0 ? process.argv[at + 1] : undefined;
  if (path && existsSync(path)) {
    const manifest = JSON.parse(readFileSync(path, "utf8")) as Manifest;
    const check = await checkAgainstManifest(org.id, newest.weekId, manifest.planted, manifest.stopped);
    console.log(`\nManifest check for ${newest.weekId}: ${check.planted - check.wrong.length} of ${check.planted} planted players correct.`);
    for (const line of check.wrong) console.log(`  WRONG ${line}`);
    console.log(
      `Players nobody planted: ${check.unplantedOnKeep} on Keep, ${check.unplantedOnProtect} on Protect, ${check.unplantedSilenced} silenced, of ${check.playersScored} scored.`,
    );
    console.log(`By signal: ${Object.entries(check.unplantedBySignal).sort().map(([id, n]) => `${id} ${n}`).join(", ")}`);
    console.log(
      `Of the ${check.unplantedOnKeep} on Keep, the generator had really stopped ${check.unplantedOnKeepStopped}. ` +
        `The other ${check.unplantedOnKeepStillActive} are false alarms: ${Object.entries(check.falseAlarmsBySignal).sort().map(([id, n]) => `${id} ${n}`).join(", ")}`,
    );
    if (check.wrong.length > 0) process.exitCode = 1;
  }
}
await sql.end();

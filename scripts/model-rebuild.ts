// Brings the player model up to date: npm run model:rebuild
// With --full, every player day is rebuilt from the raw rows: npm run model:rebuild -- --full

import { sql } from "@/db/client";
import { atGate, workAs } from "@/db/context";
import { getDemoOrg } from "@/db/queries/orgs";
import { getClock } from "@/lib/clock";
import { rebuildModel } from "@/lib/model/rebuild";

const org = await atGate(getDemoOrg);
if (!org) throw new Error("No sample operator. Run npm run db:reset first.");
workAs(org.id);

const clock = getClock();
const started = clock.now().getTime();
const result = await rebuildModel(org.id, { full: process.argv.includes("--full") });
const seconds = ((clock.now().getTime() - started) / 1000).toFixed(1);

if (result.playerDays === 0) console.log(`Nothing was waiting. ${seconds}s`);
else {
  console.log(
    `Rebuilt ${result.playerDays} player days for ${result.players} players, ${result.marketDays} market days, ` +
      `${result.baselines} baselines measured back from ${result.asOf}. ${seconds}s`,
  );
}
await sql.end();

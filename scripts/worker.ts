// The background worker on its own: npm run worker
// For an installation where the work should not share a process with the screens. Start the
// server with LONDA_WORKER=off, and run as many of these as the work needs.

import { roleCheck } from "@/db/client";
import { stopBoss } from "@/lib/jobs/queue";
import { startWorker } from "@/lib/jobs/worker";

const role = await roleCheck();
if (role.bypasses) throw new Error(`The worker is connected as ${role.role}, which can bypass Row-Level Security. Connect as londa_app.`);
await startWorker();
console.log("The worker is taking work.");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    void stopBoss().finally(() => process.exit(0));
  });
}

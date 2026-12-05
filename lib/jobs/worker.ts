// The worker: takes jobs from the queue and runs them. It runs inside the product's own server
// (instrumentation.ts) so a small installation needs nothing else, and on its own as
// `npm run worker` where the work should not share a process with the screens.

import { getBoss, queueName, RETRY_LIMIT, type Ticket } from "@/lib/jobs/queue";
import { giveUp, runJob } from "@/lib/jobs/work";
import { connectorsTick } from "@/lib/connectors/tick";
import { sweep } from "@/lib/retention/retention";
import { rhythmTick } from "@/lib/rhythm/tick";

const store = globalThis as unknown as { londaWorker?: Promise<string> };

/** Starts taking work. Safe to call more than once: the second call does nothing. */
export function startWorker(): Promise<string> {
  store.londaWorker ??= (async () => {
    const boss = await getBoss();
    // Work the queue gave up on (its worker died every time it was tried): the record is closed, so the screen says so.
    await boss.work<Ticket>(`${queueName()}-given-up`, { pollingIntervalSeconds: 2, batchSize: 1 }, async ([job]) => {
      if (job) await giveUp(job.data);
    });
    // Rows past an operator's retention period are looked for now and four times a day. This only reports.
    const look = () => void sweep().catch((error) => console.error("The retention check stopped.", error));
    look();
    setInterval(look, 6 * 3600_000).unref();
    // Connectors: is a look due, has a due time passed with files missing. LONDA_CONNECTORS=off leaves it to be run by hand.
    if (process.env.LONDA_CONNECTORS !== "off") {
      const tick = () => void connectorsTick().catch((error) => console.error("The connectors' check stopped.", error));
      setInterval(tick, 60_000).unref();
    }
    // The weekly rhythm: the day's audit seal, the month's pack, Monday's email. LONDA_RHYTHM=off leaves it to be run by hand.
    if (process.env.LONDA_RHYTHM !== "off") {
      const beat = () => void rhythmTick().catch((error) => console.error("The weekly rhythm's check stopped.", error));
      setInterval(beat, 60_000).unref();
    }
    return boss.work<Ticket>(
      queueName(),
      // Several operators' work at once. The queue itself lets only one job run for each operator.
      { pollingIntervalSeconds: 0.5, batchSize: 1, localConcurrency: 4 },
      async ([job]) => {
        if (job) await runJob(job.data, job.retryCount >= RETRY_LIMIT);
      },
    );
  })();
  return store.londaWorker;
}

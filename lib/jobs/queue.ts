// The queue the background work waits in (pg-boss, which lives in Postgres: no other service).
// Its tables are installed by the owner when the database is migrated (db/migrate.ts). The product
// uses them as its own restricted role, and never changes their shape.
//
// One piece of work runs at a time for an operator, and the rest wait their turn: two files
// committed at once would each rebuild the same player model. A worker that stops sending its
// heartbeat (the process died) has its work handed out again.

import { PgBoss } from "pg-boss";
import { appDatabaseUrl } from "@/lib/env";

export const BOSS_SCHEMA = "pgboss";
/** A test can run its own queue beside the product's, so the product's worker leaves its work alone. */
export const queueName = (): string => process.env.LONDA_QUEUE || "londa-work";
export const RETRY_LIMIT = 3;
export const QUEUE_OPTIONS = { policy: "singleton", heartbeatSeconds: 10, retryLimit: RETRY_LIMIT, retryDelay: 1, expireInSeconds: 6 * 3600 } as const;

export interface Ticket {
  orgId: string;
  jobId: string;
}

const store = globalThis as unknown as { londaBoss?: Promise<PgBoss> };

/** The one connection to the queue in this process, started on first use. */
export function getBoss(): Promise<PgBoss> {
  store.londaBoss ??= (async () => {
    const boss = new PgBoss({
      connectionString: appDatabaseUrl(),
      schema: BOSS_SCHEMA,
      application_name: "londa-jobs",
      max: 4,
      // The owner installed the schema. This role could not change it, and must not try.
      migrate: false,
      createSchema: false,
      schedule: false,
      superviseIntervalSeconds: 5,
      monitorIntervalSeconds: 5,
    });
    boss.on("error", (error) => console.error("The job queue reported an error.", error));
    await boss.start();
    return boss;
  })();
  return store.londaBoss;
}

/** Hands a recorded job to the queue. */
export async function enqueue(ticket: Ticket): Promise<void> {
  const boss = await getBoss();
  await boss.send(queueName(), ticket, { singletonKey: ticket.orgId });
}

export async function stopBoss(): Promise<void> {
  const boss = store.londaBoss;
  if (!boss) return;
  store.londaBoss = undefined;
  await (await boss).stop({ graceful: false });
}

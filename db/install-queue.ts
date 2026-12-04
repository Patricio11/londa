// Installs the job queue's own tables (pg-boss, schema `pgboss`) as the owner, and lets the
// product's restricted role use them. The product never changes their shape: it starts the queue
// with migrate off (lib/jobs/queue.ts), so this is the only place they are made or upgraded.

import { PgBoss } from "pg-boss";
import type postgres from "postgres";
import { BOSS_SCHEMA, QUEUE_OPTIONS, queueName } from "@/lib/jobs/queue";

/** Where a job goes when the queue has given up on it, so its record can be closed (lib/jobs/worker.ts). */
export const deadQueueName = (name = queueName()): string => `${name}-given-up`;

export async function installQueue(ownerUrl: string, sql: ReturnType<typeof postgres>, name = queueName()): Promise<void> {
  const boss = new PgBoss({ connectionString: ownerUrl, schema: BOSS_SCHEMA, max: 2, schedule: false, supervise: false });
  boss.on("error", () => {});
  await boss.start();
  try {
    const dead = deadQueueName(name);
    if (!(await boss.getQueue(dead))) await boss.createQueue(dead);
    if (!(await boss.getQueue(name))) await boss.createQueue(name, { ...QUEUE_OPTIONS, deadLetter: dead });
  } finally {
    await boss.stop({ graceful: false });
  }
  await sql.unsafe(`
    grant usage on schema ${BOSS_SCHEMA} to londa_app;
    grant select, insert, update, delete on all tables in schema ${BOSS_SCHEMA} to londa_app;
    grant usage, select on all sequences in schema ${BOSS_SCHEMA} to londa_app;
    grant execute on all functions in schema ${BOSS_SCHEMA} to londa_app;`);
}

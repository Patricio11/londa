// Drops everything, migrates, seeds. Local and CI only: it refuses any database that is not
// on this machine.

import postgres from "postgres";
import { databaseUrl } from "@/lib/env";
import { runMigrations } from "@/db/migrate";
import { seed } from "@/db/seed";

const url = databaseUrl();
const host = new URL(url).hostname;
if (host !== "localhost" && host !== "127.0.0.1") {
  throw new Error(`db:reset only runs against a local database. Refusing ${host}.`);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });
await sql.unsafe("drop schema if exists public cascade; create schema public; drop schema if exists drizzle cascade;");
// The job queue's own tables stay, so a server that is running keeps working through a reset. Only the jobs go.
await sql.unsafe("do $$ begin if to_regclass('pgboss.job') is not null then delete from pgboss.job; end if; end $$;");
await sql.end();

await runMigrations();
await seed();
console.log("Database reset: migrated and seeded.");

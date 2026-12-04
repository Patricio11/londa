import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { installQueue } from "@/db/install-queue";
import { appDatabaseUrl, databaseUrl } from "@/lib/env";

export async function runMigrations(): Promise<void> {
  const sql = postgres(databaseUrl(), { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(sql), { migrationsFolder: "./db/migrations" });
    await giveAppRoleItsPassword(sql);
    await installQueue(databaseUrl(), sql);
  } finally {
    await sql.end();
  }
}

/**
 * The migration makes the product's role without a way to sign in. Here the owner gives it the
 * password in the product's own address (DATABASE_APP_URL), so the two always agree.
 */
async function giveAppRoleItsPassword(sql: ReturnType<typeof postgres>): Promise<void> {
  const app = new URL(appDatabaseUrl());
  const role = decodeURIComponent(app.username);
  if (role !== "londa_app") throw new Error(`The product must connect as londa_app. DATABASE_APP_URL names ${role}.`);
  const password = decodeURIComponent(app.password).replace(/'/g, "''");
  await sql.unsafe(`alter role londa_app login password '${password}'`);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("db/migrate.ts")) {
  await runMigrations();
  console.log("Migrations applied.");
}

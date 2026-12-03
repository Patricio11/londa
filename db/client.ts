import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseUrl } from "@/lib/env";
import * as schema from "@/db/schema";

// One pool per process. In development the module is reloaded on every edit, so it is kept on
// globalThis to stop connections piling up.
const store = globalThis as unknown as { londaSql?: ReturnType<typeof postgres> };

export const sql = store.londaSql ?? postgres(databaseUrl(), { max: 10, onnotice: () => {} });
if (process.env.NODE_ENV !== "production") store.londaSql = sql;

export const db = drizzle(sql, { schema });
export type Db = typeof db;

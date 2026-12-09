import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { currentContext, type DbContext } from "@/db/context";
import { appDatabaseUrl } from "@/lib/env";
import * as schema from "@/db/schema";

// One pool per process, connected as the role that cannot step around Row-Level Security. In
// development the module is reloaded on every edit, so it is kept on globalThis to stop
// connections piling up.
type Pool = ReturnType<typeof postgres>;
type Tx = postgres.TransactionSql;
const store = globalThis as unknown as { londaPool?: Pool };

const pool = store.londaPool ?? postgres(appDatabaseUrl(), {
  // LONDA_DB_POOL: fewer connections where many copies of the server run at once, each with its own pool.
  max: Number(process.env.LONDA_DB_POOL) || 10,
  idle_timeout: process.env.LONDA_DB_POOL ? 20 : undefined,
  onnotice: () => {},
});
if (process.env.NODE_ENV !== "production") store.londaPool = pool;

/** Tells the database whose work this transaction is. The settings end with the transaction. */
async function setContext(tx: Tx, ctx: DbContext): Promise<void> {
  await tx`select set_config('app.org_id', ${ctx.orgId ?? ""}, true), set_config('app.platform', ${ctx.platform ?? ""}, true), set_config('app.gate', ${ctx.gate ? "on" : ""}, true)`;
}

// What the driver calls a query: built lazily, sent by its `handler` when it is first awaited,
// and settled through `fulfil` and `fail`.
interface Pending {
  handler: ((q: Pending) => void) & Record<string, unknown>;
  fulfil(value: unknown): void;
  fail(error: unknown): void;
}
const isPending = (x: unknown): x is Pending =>
  typeof x === "object" && x !== null && typeof (x as Pending).handler === "function" && "executed" in x;

/**
 * Sends a query with its context. A query made straight on the pool (not inside a transaction the
 * caller opened) gets a transaction of its own, with the context set first. The caller hears the
 * answer only once that transaction has committed, so the next query always sees what this one
 * wrote. With no context the query is sent as it is, and the database gives it no operator's rows.
 */
function contextual(direct: Pending["handler"]): Pending["handler"] {
  const send = (q: Pending): void => {
    const ctx = currentContext();
    if (!ctx) return direct(q);
    const { fulfil, fail } = q;
    let answer: { value: unknown } | { error: unknown } | undefined;
    let heard!: () => void;
    const settled = new Promise<void>((resolve) => (heard = resolve));
    q.fulfil = (value) => ((answer = { value }), heard());
    q.fail = (error) => ((answer = { error }), heard());
    pool
      .begin(async (tx) => {
        await setContext(tx, ctx);
        // Any query made by the transaction carries the handler that sends on its connection.
        const onTx = (tx.unsafe("select 1") as unknown as Pending).handler;
        onTx(q);
        await settled;
        if (answer && "error" in answer) throw answer.error;
      })
      .then(
        () => fulfil.call(q, answer && "value" in answer ? answer.value : undefined),
        (error: unknown) => fail.call(q, error),
      );
  };
  return Object.assign(send, direct);
}

function carry<T>(made: T): T {
  if (isPending(made)) made.handler = contextual(made.handler);
  return made;
}

/** `sql` as the rest of the code knows it: the driver's, with the context carried by every query. */
export const sql: Pool = new Proxy(pool, {
  apply(target, _self, args: unknown[]) {
    return carry((target as unknown as (...a: unknown[]) => unknown)(...args));
  },
  get(target, prop) {
    if (prop === "unsafe") {
      return (...args: Parameters<Pool["unsafe"]>) => carry(target.unsafe(...args));
    }
    if (prop === "begin") {
      return (...args: unknown[]) => {
        const fn = args.pop() as (tx: Tx) => unknown;
        const ctx = currentContext();
        const wrapped = async (tx: Tx) => {
          if (ctx) await setContext(tx, ctx);
          const out = fn(tx);
          return Array.isArray(out) ? Promise.all(out) : out;
        };
        return (target.begin as (...a: unknown[]) => unknown)(...args, wrapped);
      };
    }
    return Reflect.get(target, prop);
  },
}) as Pool;

export const db = drizzle(sql, { schema });
export type Db = typeof db;

/** What the connected role may do. The product must not run as a role that can bypass the policies. */
export async function roleCheck(): Promise<{ role: string; bypasses: boolean }> {
  const [row] = await pool<{ role: string; bypasses: boolean }[]>`
    select current_user as role, (rolsuper or rolbypassrls) as bypasses from pg_roles where rolname = current_user`;
  return row ?? { role: "unknown", bypasses: true };
}

/** The tables the product may count and tidy after a large change. Nothing else is ever named. */
const TIDY = new Set(["players", "deposits", "withdrawals", "bets", "games", "game_sessions", "bonuses", "limit_changes", "sends", "player_days", "player_facts", "player_baselines", "run_players", "flags"]);

/**
 * Counts a table afresh after a large change, so the planner knows what is in it, and marks its
 * pages as readable from an index alone. It reads no operator's rows and needs no context. It
 * cannot run inside a transaction, so it goes straight to the pool. A failure here costs speed,
 * never correctness, so it is reported and not thrown.
 */
export async function tidy(...tables: string[]): Promise<void> {
  for (const table of tables) {
    if (!TIDY.has(table)) throw new Error(`"${table}" is not a table the product tidies.`);
    try {
      await pool.unsafe(`vacuum (analyze) ${table}`);
    } catch (error) {
      console.error(`Could not count ${table} afresh.`, error);
    }
  }
}

// Isolation by the database (ROADMAP.md Phase 11, Rule 10). The product connects as `londa_app`, a
// role that cannot step around Row-Level Security. This connects as that same role and proves:
// with nothing set there are no rows; operator A cannot read or write operator B; Londa's own side
// reaches only what a platform owner's membership opens, and never a player record.
//
// No browser. Operator A is the sample operator with the small sample imported, so every table
// holds rows. Operator B is made beside it by the owner, who is the only one who can.

import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { FIXED_NOW } from "../../playwright.config";
import { DB, importSmallSample, resetDb } from "./helpers";

process.env.DATABASE_URL ??= DB;
process.env.LONDA_FIXED_NOW ??= FIXED_NOW;

const appUrl = () => {
  const u = new URL(DB);
  u.username = "londa_app";
  u.password = "londa_app";
  return process.env.DATABASE_APP_URL ?? u.toString();
};

const owner = postgres(DB, { max: 1, onnotice: () => {} });
const app = postgres(appUrl(), { max: 1, onnotice: () => {} });

/** Tables that belong to no operator: people and their sign-ins, and Londa's own settings. Nothing else may lack org_id. */
const PLATFORM_LEVEL = ["users", "auth_sessions", "auth_accounts", "auth_verifications", "two_factors", "sign_in_attempts", "integrations", "email_log", "platform_config", "plans", "mapping_templates", "message_wordings"];
/** Tables Londa's own side reaches, with a platform owner's membership. Every other table is the operator's alone. */
const PLATFORM_REACH = ["orgs", "org_members", "invitations", "platform_requests", "runs", "packs", "pack_issues", "audit_log", "retention_reports", "exits", "support_sessions", "connectors", "billing", "invoices", "usage_months", "pilot_records", "pilot_figures"];
/** Londa's own records, of no one operator, that only the platform owner reaches: the database checks (Phase 12). */
const PLATFORM_ONLY = ["breaches", "breach_steps", "email_log"];
const GATE_READS = ["orgs", "org_members", "invitations", "support_sessions", "billing"];

let A: string;
let B: string;
let platformOrg: string;
let platformOwner: string;
let adminOfA: string;
let removedOwner: string;
let scoped: string[];

type Ctx = { org?: string; platform?: string; gate?: boolean };
type Tx = postgres.TransactionSql;

/** One transaction as the product's role with a context set, always rolled back. */
async function as<T>(ctx: Ctx, fn: (tx: Tx) => Promise<T>): Promise<T> {
  let out!: T;
  await app
    .begin(async (tx) => {
      await tx`select set_config('app.org_id', ${ctx.org ?? ""}, true), set_config('app.platform', ${ctx.platform ?? ""}, true), set_config('app.gate', ${ctx.gate ? "on" : ""}, true)`;
      out = await fn(tx);
      throw new Error("rollback");
    })
    .catch((e: Error) => {
      if (e.message !== "rollback") throw e;
    });
  return out;
}

const orgCol = (table: string) => (table === "orgs" ? "id" : "org_id");
const count = async (q: Tx | typeof owner, table: string, where = "true") =>
  Number((await q.unsafe(`select count(*)::int as n from ${table} where ${where}`))[0]!.n);

/** A statement the database must refuse. The transaction is left usable for the next one. */
async function refused(tx: Tx, statement: string): Promise<string> {
  try {
    await tx.savepoint((sp) => sp.unsafe(statement));
  } catch (e) {
    return (e as Error).message;
  }
  return "";
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  resetDb();
  A = (await importSmallSample("test-results/isolation-sample")).orgId;
  // A second operator, with a member, an invitation, an import, a player and a request of its own.
  [{ id: B }] = (await owner`insert into orgs (name, licence_number, status, created_at) values ('Second Bookmaker', 'SAMPLE-0000', 'active', now()) returning id`) as unknown as [{ id: string }];
  const [{ id: adminOfB }] = (await owner`insert into org_members (org_id, display_name, initials, roles, created_at) values (${B}, 'Bongani B', 'BB', '{operator_admin}', now()) returning id`) as unknown as [{ id: string }];
  await owner`insert into invitations (org_id, email, roles, token_hash, invited_by_label, created_at, expires_at) values (${B}, 'someone@second.example', '{viewer}', 'isolation-test-hash', 'Bongani B', now(), now() + interval '7 days')`;
  const [{ id: importB }] = (await owner`
    insert into imports select (jsonb_populate_record(null::imports, to_jsonb(i) || jsonb_build_object('id', gen_random_uuid(), 'org_id', ${B}::uuid))).*
    from imports i where org_id = ${A} and kind = 'players' limit 1 returning id`) as unknown as [{ id: string }];
  await owner`
    insert into players select (jsonb_populate_record(null::players, to_jsonb(p) || jsonb_build_object('org_id', ${B}::uuid, 'first_import_id', ${importB}::uuid, 'last_import_id', ${importB}::uuid))).*
    from players p where org_id = ${A} limit 5`;
  await owner`insert into platform_requests (org_id, kind, subject, note, asked_by_member_id, asked_by_label, asked_at, status) values (${B}, 'reopen_week', '2026-W40', 'Isolation test.', ${adminOfB}, 'Bongani B', now(), 'pending')`;
  await owner`insert into audit_log (org_id, actor_label, action, at) values (${B}, 'Bongani B', 'desk.opened', now())`;
  // Londa's own side: a platform owner, and one who was removed.
  [{ id: platformOrg }] = (await owner`select id from orgs where kind = 'platform'`) as unknown as [{ id: string }];
  [{ id: platformOwner }] = (await owner`insert into org_members (org_id, display_name, initials, roles, created_at) values (${platformOrg}, 'Owner O', 'OO', '{platform_admin}', now()) returning id`) as unknown as [{ id: string }];
  [{ id: removedOwner }] = (await owner`insert into org_members (org_id, display_name, initials, roles, created_at, removed_at) values (${platformOrg}, 'Gone G', 'GG', '{platform_admin}', now(), now()) returning id`) as unknown as [{ id: string }];
  [{ id: adminOfA }] = (await owner`select id from org_members where org_id = ${A} and 'operator_admin' = any(roles) limit 1`) as unknown as [{ id: string }];
  scoped = (await owner<{ t: string }[]>`
    select c.table_name as t from information_schema.columns c
    join information_schema.tables i on i.table_schema = c.table_schema and i.table_name = c.table_name and i.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'org_id' order by 1`).map((r) => r.t);
  scoped.push("orgs");
});

test.afterAll(async () => {
  await owner.end();
  await app.end();
});

test("the product's role owns nothing and cannot step around a policy", async () => {
  const [me] = await app`select current_user as role, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb from pg_roles where rolname = current_user`;
  expect(me).toMatchObject({ role: "londa_app", rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false });
  const owned = await owner`select c.relname from pg_class c join pg_roles r on r.oid = c.relowner where r.rolname = 'londa_app'`;
  expect(owned, "owns no table, so it cannot switch a policy off").toHaveLength(0);
  for (const forbidden of ["alter table players disable row level security", "alter table players no force row level security", "drop policy londa_operator on players", "set role londa", "update audit_log set action = action", "delete from audit_log", "truncate audit_log"]) {
    const why = await as({ org: A }, (tx) => refused(tx, forbidden));
    expect(why, forbidden).not.toBe("");
  }
});

test("every table is either an operator's and behind a forced policy, or one of the few that belong to no operator", async () => {
  const all = (await owner<{ t: string; on: boolean; forced: boolean; policies: number }[]>`
    select c.relname as t, c.relrowsecurity as on, c.relforcerowsecurity as forced,
      (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policies
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' order by 1`).map((r) => ({ ...r }));
  expect(all.length).toBeGreaterThan(40);
  for (const table of all) {
    if (PLATFORM_ONLY.includes(table.t)) {
      expect(scoped, `${table.t} belongs to no operator`).not.toContain(table.t);
      expect(table, table.t).toMatchObject({ on: true, forced: true });
      expect(table.policies, `${table.t} has a policy`).toBeGreaterThan(0);
      continue;
    }
    if (PLATFORM_LEVEL.includes(table.t)) {
      expect(scoped, `${table.t} is listed as belonging to no operator`).not.toContain(table.t);
      continue;
    }
    // A table added later without org_id, or without the policy, fails here.
    expect(scoped, `${table.t} carries org_id`).toContain(table.t);
    expect(table, table.t).toMatchObject({ on: true, forced: true });
    expect(table.policies, `${table.t} has a policy`).toBeGreaterThan(0);
  }
  // Londa's own side has a policy on exactly the tables listed, and the gate on exactly three.
  const reach = await owner<{ t: string; name: string }[]>`select c.relname as t, p.polname as name from pg_policy p join pg_class c on c.oid = p.polrelid order by 1, 2`;
  expect(reach.filter((p) => p.name === "londa_platform").map((p) => p.t).sort()).toEqual([...PLATFORM_REACH, ...PLATFORM_ONLY].sort());
  expect(reach.filter((p) => p.name === "londa_gate").map((p) => p.t).sort()).toEqual([...GATE_READS].sort());
  expect(reach.filter((p) => p.name === "londa_operator").map((p) => p.t).sort()).toEqual([...scoped].sort());
});

test("with nothing set there are no rows, and nothing can be written", async () => {
  let filled = 0;
  for (const table of scoped) {
    if ((await count(owner, table)) > 0) filled += 1;
    expect(await count(app as unknown as Tx, table), `${table} with no context`).toBe(0);
  }
  expect(filled, "the tables really hold rows").toBeGreaterThan(25);
  const why = await as({}, (tx) => refused(tx, `insert into org_members (org_id, display_name, initials, roles, created_at) values ('${A}', 'Nobody', 'NN', '{viewer}', now())`));
  expect(why).toContain("row-level security");
  expect(await as({}, (tx) => tx.unsafe(`update players set status = status`).then((r) => r.count))).toBe(0);
  expect(await as({}, (tx) => tx.unsafe(`delete from players`).then((r) => r.count))).toBe(0);
});

test("an operator reads every row of its own and not one of another's", async () => {
  for (const table of scoped) {
    const col = orgCol(table);
    const mine = await count(owner, table, `${col} = '${A}'`);
    expect(await as({ org: A }, (tx) => count(tx, table)), `${table}: A sees all of its own`).toBe(mine);
    expect(await as({ org: A }, (tx) => count(tx, table, `${col} <> '${A}'`)), `${table}: A sees nothing else`).toBe(0);
    expect(await as({ org: B }, (tx) => count(tx, table, `${col} = '${A}'`)), `${table}: B sees none of A's`).toBe(0);
  }
  // B's own rows are there for B, so the nothing above is the policy and not an empty table.
  expect(await as({ org: B }, (tx) => count(tx, "players"))).toBe(5);
  expect(await as({ org: B }, (tx) => count(tx, "orgs"))).toBe(1);
  expect(await as({ org: A }, (tx) => count(tx, "players"))).toBe(300);
  // A join cannot reach across either.
  expect(await as({ org: B }, (tx) => tx`select count(*)::int as n from players p join deposits d on d.player_code = p.player_code`.then((r) => r[0]!.n))).toBe(0);
});

test("an operator cannot write into another operator, change its rows, remove them, or move its own across", async () => {
  for (const table of scoped) {
    const col = orgCol(table);
    if ((await count(owner, table, `${col} = '${A}'`)) === 0) continue;
    await as({ org: B }, async (tx) => {
      // The audit log refuses any change at all; everywhere else the change simply finds no row.
      const changed = await tx.savepoint((sp) => sp.unsafe(`update ${table} set ${col} = ${col} where ${col} = '${A}'`)).then((r) => r.count, () => 0);
      expect(changed, `${table}: B changes none of A's rows`).toBe(0);
      const removed = await tx.savepoint((sp) => sp.unsafe(`delete from ${table} where ${col} = '${A}'`)).then((r) => r.count, () => 0);
      expect(removed, `${table}: B removes none of A's rows`).toBe(0);
    });
  }
  await as({ org: B }, async (tx) => {
    expect(await refused(tx, `insert into org_members (org_id, display_name, initials, roles, created_at) values ('${A}', 'Intruder', 'IN', '{operator_admin}', now())`)).toContain("row-level security");
    expect(await refused(tx, `insert into audit_log (org_id, actor_label, action, at) values ('${A}', 'Intruder', 'desk.opened', now())`)).toContain("row-level security");
    expect(await refused(tx, `insert into players select (jsonb_populate_record(null::players, to_jsonb(p) || jsonb_build_object('org_id', '${A}', 'player_code', 'P-INTRUDER'))).* from players p limit 1`)).toContain("row-level security");
    expect(await refused(tx, `update players set org_id = '${A}'`)).toContain("row-level security");
    expect(await refused(tx, `update orgs set id = '${A}' where id = '${B}'`)).not.toBe("");
    expect(await refused(tx, `insert into orgs (name, created_at) values ('A third operator', now())`)).toContain("Only the platform owner adds or removes an operator.");
  });
  expect(await count(owner, "org_members", `display_name = 'Intruder'`)).toBe(0);
});

test("platform access is a named platform owner, not a switch: anything else opens nothing", async () => {
  const forged = ["on", "true", "1", "00000000-0000-0000-0000-000000000000", adminOfA, removedOwner, A, platformOrg, "' or true --"];
  for (const value of forged) {
    await as({ org: B, platform: value }, async (tx) => {
      expect(await count(tx, "orgs"), `orgs with app.platform = ${value}`).toBe(1);
      expect(await count(tx, "org_members", `org_id <> '${B}'`), `staff with app.platform = ${value}`).toBe(0);
      expect(await count(tx, "audit_log", `org_id <> '${B}'`), `audit with app.platform = ${value}`).toBe(0);
    });
  }
  // The real one, working from Londa's own side.
  await as({ org: platformOrg, platform: platformOwner }, async (tx) => {
    for (const table of PLATFORM_REACH) {
      expect(await count(tx, table), `${table} as the platform owner`).toBe(await count(owner, table));
    }
    expect(await tx.unsafe(`update orgs set status = 'suspended' where id = '${B}'`).then((r) => r.count)).toBe(1);
    expect(await refused(tx, `insert into audit_log (org_id, actor_member_id, actor_label, action, at) values ('${B}', '${platformOwner}', 'Owner O', 'org.suspended', now())`)).toBe("");
    // A player record is never Londa's to read, with the membership or without.
    for (const table of scoped.filter((t) => !PLATFORM_REACH.includes(t))) {
      expect(await count(tx, table), `${table} is the operator's alone`).toBe(0);
    }
    expect(await refused(tx, `update players set status = status where org_id = '${A}' returning 1`)).toBe("");
    expect(await tx.unsafe(`update players set status = status`).then((r) => r.count)).toBe(0);
  });
  expect((await owner`select status from orgs where id = ${B}`)[0]!.status, "the test's own changes were rolled back").toBe("active");
});

test("the gate reads who is asking and nothing more, and writes nothing", async () => {
  await as({ gate: true }, async (tx) => {
    for (const table of GATE_READS) expect(await count(tx, table), table).toBe(await count(owner, table));
    for (const table of scoped.filter((t) => !GATE_READS.includes(t))) expect(await count(tx, table), `${table} at the gate`).toBe(0);
    expect(await tx.unsafe(`update orgs set name = 'Renamed'`).then((r) => r.count)).toBe(0);
    expect(await tx.unsafe(`delete from invitations`).then((r) => r.count)).toBe(0);
    expect(await refused(tx, `insert into org_members (org_id, display_name, initials, roles, created_at) values ('${A}', 'Gate', 'GA', '{operator_admin}', now())`)).toContain("row-level security");
  });
});

test("the platform check still works where the owner of the database is not a superuser", async () => {
  // A managed database gives no superuser. There the policies bind the owner too, so the look-up
  // must read as the gate does and must not call itself for ever.
  await owner.unsafe(`
    do $$ begin if not exists (select 1 from pg_roles where rolname = 'londa_plain_owner') then create role londa_plain_owner nologin nosuperuser nobypassrls; end if; end $$;
    grant usage on schema public to londa_plain_owner;
    grant select on orgs, org_members to londa_plain_owner;
    alter function londa_platform_lookup(uuid) owner to londa_plain_owner;`);
  try {
    await as({ org: platformOrg, platform: platformOwner }, async (tx) => {
      expect(await count(tx, "orgs")).toBe(await count(owner, "orgs"));
    });
    await as({ org: B, platform: adminOfA }, async (tx) => {
      expect(await count(tx, "orgs")).toBe(1);
    });
  } finally {
    await owner.unsafe(`alter function londa_platform_lookup(uuid) owner to current_user; revoke all on orgs, org_members from londa_plain_owner; revoke usage on schema public from londa_plain_owner; drop role londa_plain_owner;`);
  }
});

test("the product's own client carries the operator into every query, and forgets it afterwards", async () => {
  const { sql, db, roleCheck } = await import("@/db/client");
  const { inOrg, atGate, asPlatform, workAs } = await import("@/db/context");
  const { players, orgs } = await import("@/db/schema");
  expect(await roleCheck()).toEqual({ role: "londa_app", bypasses: false });
  const n = async () => Number((await sql`select count(*)::int as n from players`)[0]!.n);

  // importSmallSample set this process to work as A. A scope opened on purpose wins over it.
  expect(await n()).toBe(300);
  expect(await inOrg(B, n)).toBe(5);
  expect(await inOrg(B, () => db.select().from(players)), "the query builder too, handed back without an await").toHaveLength(5);
  expect(await inOrg(B, () => sql.begin((tx) => tx`select count(*)::int as n from players`)).then((r) => r[0]!.n)).toBe(5);
  expect(await inOrg(B, () => db.transaction((tx) => tx.select().from(players)))).toHaveLength(5);
  expect(await atGate(() => db.select().from(orgs))).toHaveLength(await count(owner, "orgs"));
  expect(await atGate(n)).toBe(0);
  expect(await asPlatform(platformOwner, platformOrg, n), "the platform owner reads no player").toBe(0);
  expect(await asPlatform(adminOfA, B, () => db.select().from(orgs)), "an operator's admin named as platform owner").toHaveLength(1);

  // Many at once on one pool: each answer is its own operator's, whichever connection carried it.
  const mixed = await Promise.all(Array.from({ length: 40 }, (_, i) => (i % 2 ? inOrg(B, n) : inOrg(A, n))));
  expect(mixed).toEqual(Array.from({ length: 40 }, (_, i) => (i % 2 ? 5 : 300)));

  // What one query writes, the next one reads: the answer comes back only once it is committed.
  // (The registry is the platform owner's to change, so this is done as the platform owner.)
  await asPlatform(platformOwner, B, async () => {
    for (let i = 0; i < 20; i++) {
      await sql`update orgs set province = ${`Province ${i}`} where id = ${B}`;
      expect((await sql`select province from orgs where id = ${B}`)[0]!.province).toBe(`Province ${i}`);
    }
    await sql`update orgs set province = null where id = ${B}`;
  });
  // A failed query is the caller's error, and the pool is left clean.
  await expect(inOrg(B, () => sql`select * from no_such_table`)).rejects.toThrow(/no_such_table/);
  expect(await inOrg(B, n)).toBe(5);

  // With no operator at all, the same client reads nothing.
  workAs("");
  expect(await n()).toBe(0);
  workAs(A);
  expect(await n()).toBe(300);
  // The product's pool is left open: the specs after this one share it.
});

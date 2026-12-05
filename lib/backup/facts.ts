// What a database holds, in a form two databases can be compared by: every table's row count, the
// newest seal of each operator's audit log, and how many tables stand behind a forced policy. A
// backup writes these down beside itself, and a restore is checked against them.

import type postgres from "postgres";

export interface Facts {
  tables: Record<string, number>;
  rows: number;
  auditSeals: Record<string, string>;
  forcedPolicies: number;
  migrations: number;
}

export async function factsOf(sql: ReturnType<typeof postgres>): Promise<Facts> {
  const names = await sql<Array<{ t: string }>>`
    select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1`;
  const tables: Record<string, number> = {};
  for (const { t } of names) {
    const [row] = await sql.unsafe<Array<{ n: string }>>(`select count(*)::text as n from public."${t}"`);
    tables[t] = Number(row!.n);
  }
  const seals = await sql<Array<{ org_id: string; hash: string }>>`select distinct on (org_id) org_id, hash from audit_log order by org_id, id desc`;
  const [forced] = await sql<Array<{ n: number }>>`
    select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity and c.relforcerowsecurity`;
  const [migrations] = await sql<Array<{ n: number }>>`select count(*)::int as n from drizzle.__drizzle_migrations`;
  return {
    tables,
    rows: Object.values(tables).reduce((a, b) => a + b, 0),
    auditSeals: Object.fromEntries(seals.map((s) => [s.org_id, s.hash])),
    forcedPolicies: forced!.n,
    migrations: migrations!.n,
  };
}

/** Every way two sets of facts differ, in words. Empty when they are the same. */
export function differences(want: Facts, got: Facts): string[] {
  const out: string[] = [];
  for (const t of new Set([...Object.keys(want.tables), ...Object.keys(got.tables)])) {
    if (want.tables[t] !== got.tables[t]) out.push(`${t}: ${want.tables[t] ?? "no table"} rows in the backup's record, ${got.tables[t] ?? "no table"} restored`);
  }
  for (const org of new Set([...Object.keys(want.auditSeals), ...Object.keys(got.auditSeals)])) {
    if (want.auditSeals[org] !== got.auditSeals[org]) out.push(`the audit log of operator ${org} does not end on the same seal`);
  }
  if (want.forcedPolicies !== got.forcedPolicies) out.push(`${want.forcedPolicies} tables were behind a forced policy, ${got.forcedPolicies} are after the restore`);
  if (want.migrations !== got.migrations) out.push(`${want.migrations} migrations were applied, ${got.migrations} are after the restore`);
  return out;
}

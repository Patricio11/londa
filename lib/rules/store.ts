// Rule set versions (ROADMAP.md Phase 8.1). A change never edits a rule set: it makes the next
// version. A run keeps the version it used, so an old week can always be read with its own rules.

import type { TransactionSql } from "postgres";
import { sql } from "@/db/client";
import { DEFAULT_RULE_SET, type RuleSet, upgradeRuleSet } from "@/lib/engine/rules";
import { getClock } from "@/lib/clock";
import { currentRuleSet } from "@/lib/run/run";

export interface RuleSetRecord {
  version: number;
  note: string;
  createdAt: Date;
  createdBy: string | null;
}

/**
 * The rule set the next run will use. Before anything is stored, that is the shipped defaults.
 * A rule set stored before Phase 10A is brought up to date first, as its own version, so what
 * this screen shows and what the run uses never differ.
 */
export async function getCurrentRules(orgId: string, now: Date = getClock().now()): Promise<RuleSet> {
  const [found] = await sql<Array<{ document: RuleSet }>>`
    select document from rule_sets where org_id = ${orgId} order by version desc limit 1`;
  if (!found) return DEFAULT_RULE_SET;
  if (!upgradeRuleSet(found.document)) return found.document;
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`londa.run.${orgId}`}))`;
    return (await currentRuleSet(tx as unknown as typeof sql, orgId, now)).rules;
  }) as Promise<RuleSet>;
}

export async function listRuleSets(orgId: string): Promise<RuleSetRecord[]> {
  const rows = await sql<Array<{ version: number; note: string; created_at: string; name: string | null }>>`
    select rs.version, rs.note, rs.created_at, m.display_name as name
    from rule_sets rs left join org_members m on m.id = rs.created_by
    where rs.org_id = ${orgId} order by rs.version desc`;
  return rows.map((r) => ({ version: r.version, note: r.note, createdAt: new Date(r.created_at), createdBy: r.name }));
}

export type Saved = { ok: true; version: number } | { ok: false; error: string };

/**
 * Stores a rule set as the next version. `baseVersion` is the version the changes were made
 * from: if someone else saved in the meantime, this is refused and nothing is lost.
 */
export async function saveRuleSet(orgId: string, memberId: string, rules: RuleSet, note: string, baseVersion: number, now: Date): Promise<Saved> {
  return sql.begin(async (tx) => {
    // The same lock the weekly run takes: a run never reads a rule set half written.
    await tx`select pg_advisory_xact_lock(hashtext(${`londa.run.${orgId}`}))`;
    const current = await currentRuleSet(tx as unknown as typeof sql, orgId, now);
    if (current.rules.version !== baseVersion) {
      return { ok: false, error: `The rules were changed to version ${current.rules.version} while this was open. Reload to see them, then make the change again.` } as Saved;
    }
    const version = baseVersion + 1;
    await (tx as TransactionSql)`
      insert into rule_sets (org_id, version, document, note, created_by, created_at)
      values (${orgId}, ${version}, ${JSON.stringify({ ...rules, version })}::jsonb, ${note}, ${memberId}, ${now.toISOString()}::timestamptz)`;
    return { ok: true, version } as Saved;
  }) as Promise<Saved>;
}

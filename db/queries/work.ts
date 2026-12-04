import { sql } from "@/db/client";
import type { Values } from "@/lib/engine/types";

export interface RunRecord {
  id: string;
  weekId: string;
  asOf: string;
  ruleSetVersion: number;
  playersScored: number;
  /** When the week's lists were first built, and when they were last scored. */
  firstScoredAt: Date;
  ranAt: Date;
  /** Set while the platform owner has reopened a frozen week. */
  reopenedUntil: Date | null;
}

export async function getRun(orgId: string, weekId: string): Promise<RunRecord | null> {
  const [r] = await sql<Array<{ id: string; week_id: string; as_of: string; rule_set_version: number; players_scored: number; first_scored_at: string; ran_at: string; reopened_until: string | null }>>`
    select id, week_id, as_of::text as as_of, rule_set_version, players_scored, first_scored_at, ran_at, reopened_until from runs where org_id = ${orgId} and week_id = ${weekId}`;
  return r ? { id: r.id, weekId: r.week_id, asOf: r.as_of, ruleSetVersion: r.rule_set_version, playersScored: r.players_scored, firstScoredAt: new Date(r.first_scored_at), ranAt: new Date(r.ran_at), reopenedUntil: r.reopened_until ? new Date(r.reopened_until) : null } : null;
}

export interface FlagRecord {
  signalId: string;
  values: Values;
  observedOn: string;
}

export interface WorkRecord {
  playerCode: string;
  keepLevel: string;
  protectLevel: string;
  /** Flags for the list asked for, never the silenced ones. */
  flags: FlagRecord[];
  lastActiveDay: string | null;
  products: string[];
  owner: { id: string; name: string; initials: string } | null;
  /** Keep: the newest contact this week. */
  contact: { channel: string; offer: string; by: string; at: Date } | null;
  /** Protect: how many actions were recorded this week, and the newest. */
  actionCount: number;
  lastAction: { action: string; by: string; at: Date } | null;
  /** Protect: when the first action this week was recorded. */
  firstActionAt: Date | null;
}

/** Every player on one list for one run, with what staff have done about them this week. */
export async function listWork(orgId: string, run: RunRecord, list: "keep" | "protect"): Promise<WorkRecord[]> {
  const level = sql.unsafe(list === "keep" ? "rp.keep_level" : "rp.protect_level");
  const rows = await sql<
    Array<{
      player_code: string; keep_level: string; protect_level: string; flags: FlagRecord[] | null; last_active_day: string | null;
      products: string[] | null;
      owner_id: string | null; owner_name: string | null; owner_initials: string | null;
      contact_channel: string | null; contact_offer: string | null; contact_by: string | null; contact_at: string | null;
      action_count: number; action: string | null; action_by: string | null; action_at: string | null; first_action_at: string | null;
    }>
  >`
    select rp.player_code, rp.keep_level, rp.protect_level,
      (select jsonb_agg(jsonb_build_object('signalId', f.signal_id, 'values', f.values, 'observedOn', f.observed_on::text) order by f.signal_id)
        from flags f where f.run_id = rp.run_id and f.player_code = rp.player_code and f.list = ${list} and not f.silenced) as flags,
      pf.last_active_day::text as last_active_day, pf.products,
      m.id as owner_id, m.display_name as owner_name, m.initials as owner_initials,
      c.channel as contact_channel, c.offer as contact_offer, c.by_label as contact_by, c.at as contact_at,
      coalesce(ac.n, 0)::int as action_count, ac.first_at as first_action_at, la.action, la.by_label as action_by, la.at as action_at
    from run_players rp
    left join player_facts pf on pf.org_id = rp.org_id and pf.player_code = rp.player_code
    left join assignments a on a.org_id = rp.org_id and a.week_id = ${run.weekId} and a.list = ${list} and a.player_code = rp.player_code
    left join org_members m on m.id = a.owner_member_id
    left join lateral (
      select channel, offer, by_label, at from contacts
      where org_id = rp.org_id and week_id = ${run.weekId} and player_code = rp.player_code order by at desc limit 1
    ) c on true
    left join lateral (
      select count(*) as n, min(at) as first_at from actions where org_id = rp.org_id and week_id = ${run.weekId} and player_code = rp.player_code
    ) ac on true
    left join lateral (
      select action, by_label, at from actions
      where org_id = rp.org_id and week_id = ${run.weekId} and player_code = rp.player_code order by at desc limit 1
    ) la on true
    where rp.org_id = ${orgId} and rp.run_id = ${run.id} and ${level} <> 'none'
    order by rp.player_code`;
  return rows.map((r) => ({
    playerCode: r.player_code,
    keepLevel: r.keep_level,
    protectLevel: r.protect_level,
    flags: r.flags ?? [],
    lastActiveDay: r.last_active_day,
    products: r.products ?? [],
    owner: r.owner_id ? { id: r.owner_id, name: r.owner_name ?? "", initials: r.owner_initials ?? "" } : null,
    contact: r.contact_at ? { channel: r.contact_channel ?? "", offer: r.contact_offer ?? "", by: r.contact_by ?? "", at: new Date(r.contact_at) } : null,
    actionCount: r.action_count,
    lastAction: r.action_at ? { action: r.action ?? "", by: r.action_by ?? "", at: new Date(r.action_at) } : null,
    firstActionAt: r.first_action_at ? new Date(r.first_action_at) : null,
  }));
}

/** How many Protect actions were recorded for a week. */
export async function countActions(orgId: string, weekId: string): Promise<number> {
  const [row] = await sql<Array<{ n: number }>>`select count(*)::int as n from actions where org_id = ${orgId} and week_id = ${weekId}`;
  return row?.n ?? 0;
}

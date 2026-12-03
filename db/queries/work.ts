import { sql } from "@/db/client";
import type { Values } from "@/lib/engine/types";

export interface RunRecord {
  id: string;
  weekId: string;
  asOf: string;
  ruleSetVersion: number;
  playersScored: number;
}

export async function getRun(orgId: string, weekId: string): Promise<RunRecord | null> {
  const [r] = await sql<Array<{ id: string; week_id: string; as_of: string; rule_set_version: number; players_scored: number }>>`
    select id, week_id, as_of::text as as_of, rule_set_version, players_scored from runs where org_id = ${orgId} and week_id = ${weekId}`;
  return r ? { id: r.id, weekId: r.week_id, asOf: r.as_of, ruleSetVersion: r.rule_set_version, playersScored: r.players_scored } : null;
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
  marketingOptIn: boolean;
  selfExcluded: boolean;
  onBreak: boolean;
  owner: { id: string; name: string; initials: string } | null;
  /** Keep: the newest contact this week. */
  contact: { channel: string; offer: string; by: string; at: Date } | null;
  /** Protect: how many actions were recorded this week, and the newest. */
  actionCount: number;
  lastAction: { action: string; by: string; at: Date } | null;
}

/** Every player on one list for one run, with what staff have done about them this week. */
export async function listWork(orgId: string, run: RunRecord, list: "keep" | "protect", now: Date): Promise<WorkRecord[]> {
  const at = now.toISOString();
  const level = sql.unsafe(list === "keep" ? "rp.keep_level" : "rp.protect_level");
  const rows = await sql<
    Array<{
      player_code: string; keep_level: string; protect_level: string; flags: FlagRecord[] | null; last_active_day: string | null;
      products: string[] | null; marketing_opt_in: boolean | null; self_excluded: boolean | null; on_break: boolean | null;
      owner_id: string | null; owner_name: string | null; owner_initials: string | null;
      contact_channel: string | null; contact_offer: string | null; contact_by: string | null; contact_at: string | null;
      action_count: number; action: string | null; action_by: string | null; action_at: string | null;
    }>
  >`
    select rp.player_code, rp.keep_level, rp.protect_level,
      (select jsonb_agg(jsonb_build_object('signalId', f.signal_id, 'values', f.values, 'observedOn', f.observed_on::text) order by f.signal_id)
        from flags f where f.run_id = rp.run_id and f.player_code = rp.player_code and f.list = ${list} and not f.silenced) as flags,
      pf.last_active_day::text as last_active_day, pf.products,
      p.marketing_opt_in,
      (p.self_excluded and (p.exclusion_ends_at is null or p.exclusion_ends_at > ${at}::timestamptz)) as self_excluded,
      coalesce(p.break_until > ${at}::timestamptz, false) as on_break,
      m.id as owner_id, m.display_name as owner_name, m.initials as owner_initials,
      c.channel as contact_channel, c.offer as contact_offer, c.by_label as contact_by, c.at as contact_at,
      coalesce(ac.n, 0)::int as action_count, la.action, la.by_label as action_by, la.at as action_at
    from run_players rp
    left join players p on p.org_id = rp.org_id and p.player_code = rp.player_code
    left join player_facts pf on pf.org_id = rp.org_id and pf.player_code = rp.player_code
    left join assignments a on a.org_id = rp.org_id and a.week_id = ${run.weekId} and a.list = ${list} and a.player_code = rp.player_code
    left join org_members m on m.id = a.owner_member_id
    left join lateral (
      select channel, offer, by_label, at from contacts
      where org_id = rp.org_id and week_id = ${run.weekId} and player_code = rp.player_code order by at desc limit 1
    ) c on true
    left join lateral (
      select count(*) as n from actions where org_id = rp.org_id and week_id = ${run.weekId} and player_code = rp.player_code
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
    // A missing record is never read as permission.
    marketingOptIn: r.marketing_opt_in ?? false,
    selfExcluded: r.self_excluded ?? false,
    onBreak: r.on_break ?? false,
    owner: r.owner_id ? { id: r.owner_id, name: r.owner_name ?? "", initials: r.owner_initials ?? "" } : null,
    contact: r.contact_at ? { channel: r.contact_channel ?? "", offer: r.contact_offer ?? "", by: r.contact_by ?? "", at: new Date(r.contact_at) } : null,
    actionCount: r.action_count,
    lastAction: r.action_at ? { action: r.action ?? "", by: r.action_by ?? "", at: new Date(r.action_at) } : null,
  }));
}

export interface LockedRecord {
  playerCode: string;
  reason: "protect_act_now" | "protect_concern" | "self_excluded" | "on_break";
  /** yyyy-mm-dd when it is known. */
  since: string | null;
  /** True when the player was not locked for this reason in the week before. */
  newThisWeek: boolean;
}

/**
 * Everyone locked for the week: on Protect at Concern or Act now in this run, or self-excluded or
 * on a break by the operator's own record. One row per player, the strongest reason first.
 */
export async function listLocked(orgId: string, run: RunRecord, now: Date): Promise<LockedRecord[]> {
  const at = now.toISOString();
  const rows = await sql<Array<{ player_code: string; reason: LockedRecord["reason"]; since: string | null; new_this_week: boolean }>>`
    with harm as (
      select rp.player_code, case rp.protect_level when 'act_now' then 'protect_act_now' else 'protect_concern' end as reason,
        (select min(f.observed_on)::text from flags f where f.run_id = rp.run_id and f.player_code = rp.player_code and f.list = 'protect') as since,
        not exists (
          select 1 from run_players prev join runs r on r.id = prev.run_id
          where prev.org_id = rp.org_id and prev.player_code = rp.player_code and prev.protect_level in ('concern', 'act_now')
            and r.as_of = ${run.asOf}::date - 7
        ) as new_this_week,
        case rp.protect_level when 'act_now' then 1 else 2 end as rank
      from run_players rp
      where rp.org_id = ${orgId} and rp.run_id = ${run.id} and rp.protect_level in ('concern', 'act_now')
    ),
    file as (
      select p.player_code, 'self_excluded' as reason, (p.exclusion_applied_at at time zone 'Africa/Johannesburg')::date::text as since,
        coalesce(p.exclusion_applied_at > (${run.asOf}::date - 6)::timestamp at time zone 'Africa/Johannesburg', false) as new_this_week, 3 as rank
      from players p
      where p.org_id = ${orgId} and p.self_excluded and (p.exclusion_ends_at is null or p.exclusion_ends_at > ${at}::timestamptz)
      union all
      select p.player_code, 'on_break', null, false, 4
      from players p where p.org_id = ${orgId} and p.break_until > ${at}::timestamptz
    )
    select distinct on (player_code) player_code, reason, since, new_this_week
    from (select * from harm union all select * from file) every
    order by player_code, rank`;
  return rows.map((r) => ({ playerCode: r.player_code, reason: r.reason, since: r.since, newThisWeek: r.new_this_week }));
}

/** Counts for the one line about a week: who was open to contact, who was contacted, what was recorded. */
export async function weekTotals(orgId: string, run: RunRecord, now: Date): Promise<{ openToContact: number; contacted: number; actions: number }> {
  const at = now.toISOString();
  const [row] = await sql<Array<{ open: number; contacted: number; actions: number }>>`
    with open as (
      select rp.player_code
      from run_players rp join players p on p.org_id = rp.org_id and p.player_code = rp.player_code
      where rp.org_id = ${orgId} and rp.run_id = ${run.id} and rp.keep_level <> 'none' and rp.protect_level not in ('concern', 'act_now')
        and p.marketing_opt_in
        and not (p.self_excluded and (p.exclusion_ends_at is null or p.exclusion_ends_at > ${at}::timestamptz))
        and not coalesce(p.break_until > ${at}::timestamptz, false)
    )
    select
      (select count(*)::int from open) as open,
      (select count(distinct c.player_code)::int from contacts c join open o on o.player_code = c.player_code
        where c.org_id = ${orgId} and c.week_id = ${run.weekId}) as contacted,
      (select count(*)::int from actions where org_id = ${orgId} and week_id = ${run.weekId}) as actions`;
  return { openToContact: row?.open ?? 0, contacted: row?.contacted ?? 0, actions: row?.actions ?? 0 };
}

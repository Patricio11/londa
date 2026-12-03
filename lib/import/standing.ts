// The players file is a snapshot: it says how things stand, not what changed. So each import is
// compared with what was held before it, and every change to consent, an exclusion or a break
// is kept with the import it was first seen in (ROADMAP.md Phase 5.2).

import type { TransactionSql } from "postgres";

export const STANDING_EVENT_KINDS = [
  "consent_opted_in",
  "consent_not_opted_in",
  "exclusion_started",
  "exclusion_changed",
  "exclusion_ended",
  "break_started",
  "break_ended",
] as const;
export type StandingEventKind = (typeof STANDING_EVENT_KINDS)[number];

/** Call before the players rows are written: keeps how every player stood, for the length of the transaction. */
export async function rememberStanding(tx: TransactionSql, orgId: string): Promise<void> {
  await tx`
    create temp table _standing_before on commit drop as
    select player_code, marketing_opt_in, opt_in_channel, opt_in_at, self_excluded,
      exclusion_requested_at, exclusion_applied_at, exclusion_ends_at, break_until
    from players where org_id = ${orgId}`;
}

/** Call after the players rows are written: one event for each thing that is new or different. */
export async function recordStandingChanges(tx: TransactionSql, orgId: string, importId: string, now: Date): Promise<number> {
  const rows = await tx`
    insert into standing_events (org_id, player_code, import_id, kind, detail, at)
    select p.org_id, p.player_code, ${importId}, e.kind, e.detail, ${now.toISOString()}::timestamptz
    from players p
    left join _standing_before b on b.player_code = p.player_code
    cross join lateral (
      select case when p.marketing_opt_in then 'consent_opted_in' else 'consent_not_opted_in' end as kind,
        jsonb_build_object('channel', p.opt_in_channel, 'optInAt', p.opt_in_at) as detail
      where b.player_code is null
        or (b.marketing_opt_in, b.opt_in_channel, b.opt_in_at) is distinct from (p.marketing_opt_in, p.opt_in_channel, p.opt_in_at)
      union all
      select 'exclusion_started',
        jsonb_build_object('requestedAt', p.exclusion_requested_at, 'appliedAt', p.exclusion_applied_at, 'endsAt', p.exclusion_ends_at)
      where p.self_excluded and not coalesce(b.self_excluded, false)
      union all
      select 'exclusion_changed',
        jsonb_build_object('requestedAt', p.exclusion_requested_at, 'appliedAt', p.exclusion_applied_at, 'endsAt', p.exclusion_ends_at)
      where p.self_excluded and coalesce(b.self_excluded, false)
        and (b.exclusion_requested_at, b.exclusion_applied_at, b.exclusion_ends_at)
          is distinct from (p.exclusion_requested_at, p.exclusion_applied_at, p.exclusion_ends_at)
      union all
      select 'exclusion_ended', '{}'::jsonb
      where not p.self_excluded and coalesce(b.self_excluded, false)
      union all
      select 'break_started', jsonb_build_object('until', p.break_until)
      where p.break_until is not null and b.break_until is distinct from p.break_until
      union all
      select 'break_ended', '{}'::jsonb
      where p.break_until is null and b.break_until is not null
    ) e
    where p.org_id = ${orgId} and p.last_import_id = ${importId}
    returning 1`;
  return rows.length;
}

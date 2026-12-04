// Where every player stands for one week, read from the database in one place. Every list,
// action and export that can put a player in front of a promotion loads the standing here and
// hands it to promotable() (Rule 1). Nothing else decides who may be contacted.

import { sql } from "@/db/client";
import { drawnForComparison } from "@/lib/guard/comparison";
import { playsNothingPromoted } from "@/lib/guard/promoted";
import { getPromo } from "@/lib/guard/promo-store";
import { type LockReason, NOT_LOCKS, type PlayerStanding, promotable, UNKNOWN_STANDING } from "@/lib/guard/promotable";
import { type LocalDay, type Week } from "@/lib/week";

export interface Standing extends PlayerStanding {
  /** The persistent Protect lock that applies, if any. */
  lock: { id: string; level: "concern" | "act_now"; since: string; lastHarmAsOf: string } | null;
  /** The review that applies, if any. */
  review: { id: string; since: string; by: string; note: string; at: Date } | null;
  exclusionAppliedAt: Date | null;
  exclusionEndsAt: Date | null;
  breakUntil: Date | null;
}

export const UNKNOWN: Standing = { ...UNKNOWN_STANDING, lock: null, review: null, exclusionAppliedAt: null, exclusionEndsAt: null, breakUntil: null };

const ISO = (day: LocalDay) => new Date(day * 86_400_000).toISOString().slice(0, 10);

/**
 * @param runId the run of the week asked for, or null when it was never scored
 * @param code one player, or every player of the operator when left out
 */
export async function loadStandings(orgId: string, o: { week: Week; runId: string | null; now: Date; code?: string }): Promise<Map<string, Standing>> {
  const at = o.now.toISOString();
  // A lock counts for a week when it began by that week and had not ended by it. For the week
  // we are in, "ended" means ended by now: a release takes effect at once.
  const until = new Date(Math.min(o.now.getTime(), o.week.end.getTime())).toISOString();
  const asOf = ISO(o.week.monday - 1);
  const one = o.code ?? null;
  const promo = await getPromo(orgId);
  const rows = await sql<
    Array<{
      player_code: string; marketing_opt_in: boolean; self_excluded: boolean; exclusion_applied_at: string | null; exclusion_ends_at: string | null;
      break_until: string | null; protect_level: string | null; keep_level: string | null;
      lock_id: string | null; lock_level: string | null; lock_since: string | null; lock_last: string | null;
      review_id: string | null; review_since: string | null; review_by: string | null; review_note: string | null; review_at: string | null;
      products: string[] | null;
    }>
  >`
    select p.player_code, p.marketing_opt_in,
      (p.self_excluded and (p.exclusion_ends_at is null or p.exclusion_ends_at > ${at}::timestamptz)) as self_excluded,
      p.exclusion_applied_at, p.exclusion_ends_at,
      case when p.break_until > ${at}::timestamptz then p.break_until end as break_until,
      rp.protect_level, rp.keep_level,
      lk.id as lock_id, lk.level as lock_level, lk.since::text as lock_since, lk.last_harm_as_of::text as lock_last,
      rv.id as review_id, rv.since::text as review_since, rv.placed_by_label as review_by, rv.place_note as review_note, rv.created_at as review_at,
      pf.products
    from players p
    left join player_facts pf on pf.org_id = p.org_id and pf.player_code = p.player_code
    left join run_players rp on rp.org_id = p.org_id and rp.run_id = ${o.runId}::uuid and rp.player_code = p.player_code
    -- The newest lock of each kind for each player, read once and joined. Asking the locks table
    -- again for every player took over a second at 50 000 players (Phase 11 load test).
    left join (
      select distinct on (l.player_code) l.player_code, id, level, since, last_harm_as_of from locks l
      where l.org_id = ${orgId} and (${one}::text is null or l.player_code = ${one}) and l.kind = 'protect'
        and l.since <= ${asOf}::date and (l.ended_at is null or l.ended_at > ${until}::timestamptz)
      order by l.player_code, l.created_at desc
    ) lk on lk.player_code = p.player_code
    left join (
      select distinct on (l.player_code) l.player_code, id, since, placed_by_label, place_note, created_at from locks l
      where l.org_id = ${orgId} and (${one}::text is null or l.player_code = ${one}) and l.kind = 'under_review'
        and l.created_at < ${o.week.end.toISOString()}::timestamptz and (l.ended_at is null or l.ended_at > ${until}::timestamptz)
      order by l.player_code, l.created_at desc
    ) rv on rv.player_code = p.player_code
    where p.org_id = ${orgId} and (${one}::text is null or p.player_code = ${one})`;

  const out = new Map<string, Standing>();
  for (const r of rows) {
    const runLevel = (r.protect_level ?? "none") as PlayerStanding["protectLevel"];
    const lockLevel = r.lock_id ? (r.lock_level === "act_now" ? "act_now" : "concern") : null;
    const standing: Standing = {
      // An open lock outlasts the flags that raised it: the player stays at the lock's level until released.
      protectLevel: lockLevel ? (runLevel === "act_now" ? "act_now" : lockLevel) : runLevel,
      selfExcluded: r.self_excluded,
      onBreak: r.break_until !== null,
      underReview: r.review_id !== null,
      marketingOptIn: r.marketing_opt_in,
      inComparisonGroup: false,
      notPromoted: playsNothingPromoted(r.products ?? [], promo),
      lock: r.lock_id ? { id: r.lock_id, level: lockLevel!, since: r.lock_since!, lastHarmAsOf: r.lock_last ?? r.lock_since! } : null,
      review: r.review_id
        ? { id: r.review_id, since: r.review_since!, by: r.review_by ?? "", note: r.review_note ?? "", at: new Date(r.review_at!) }
        : null,
      exclusionAppliedAt: r.exclusion_applied_at ? new Date(r.exclusion_applied_at) : null,
      exclusionEndsAt: r.exclusion_ends_at ? new Date(r.exclusion_ends_at) : null,
      breakUntil: r.break_until ? new Date(r.break_until) : null,
    };
    // The comparison group: a Keep player of that week's run who may otherwise be promoted to, and
    // whom the hash drew. A locked or unconsented player is never in it.
    if (r.keep_level && r.keep_level !== "none" && promotable(standing).ok && drawnForComparison(r.player_code, o.week.id)) {
      standing.inComparisonGroup = true;
    }
    out.set(r.player_code, standing);
  }
  return out;
}

/** A code with no row in the players file has no known standing, and that is never read as permission. */
export function standingOf(standings: ReadonlyMap<string, Standing>, code: string): Standing {
  return standings.get(code) ?? UNKNOWN;
}

/** Why a player may not be promoted to. Empty when they may. */
export function refusals(standing: PlayerStanding): readonly LockReason[] {
  const answer = promotable(standing);
  return answer.ok ? [] : answer.reasons;
}

/** The refusals that are locks on screen: everything but consent and the comparison group. */
export function lockReasons(standing: PlayerStanding): LockReason[] {
  return refusals(standing).filter((r) => !NOT_LOCKS.includes(r));
}

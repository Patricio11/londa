import { sql } from "@/db/client";
import { codePattern } from "@/db/queries/players";

export interface ConsentRow {
  playerCode: string;
  optedIn: boolean;
  channel: string;
  optInAt: Date | null;
  /** The import the current state was first seen in. */
  sourceFile: string | null;
  sourceAt: Date | null;
  /** How many times consent has been seen to change since the first import. */
  changes: number;
}

export async function countConsent(orgId: string): Promise<{ players: number; optedIn: number }> {
  const [r] = await sql<Array<{ players: number; opted_in: number }>>`
    select count(*)::int as players, count(*) filter (where marketing_opt_in)::int as opted_in from players where org_id = ${orgId}`;
  return { players: r?.players ?? 0, optedIn: r?.opted_in ?? 0 };
}

/** The consent ledger: how each player stands, and the import that first said so. */
export async function listConsent(
  orgId: string,
  o: { q: string; state: "all" | "in" | "out"; page: number; pageSize: number },
): Promise<{ rows: ConsentRow[]; total: number }> {
  const like = codePattern(o.q);
  const want = o.state === "all" ? null : o.state === "in";
  const rows = await sql<
    Array<{ player_code: string; marketing_opt_in: boolean; opt_in_channel: string; opt_in_at: string | null; file_name: string | null; seen_at: string | null; events: number; total: number }>
  >`
    select p.player_code, p.marketing_opt_in, p.opt_in_channel, p.opt_in_at, i.file_name, e.at as seen_at,
      (select count(*)::int from standing_events x where x.org_id = p.org_id and x.player_code = p.player_code and x.kind like 'consent_%') as events,
      count(*) over ()::int as total
    from players p
    left join lateral (
      select import_id, at from standing_events x
      where x.org_id = p.org_id and x.player_code = p.player_code and x.kind like 'consent_%' order by x.id desc limit 1
    ) e on true
    left join imports i on i.id = e.import_id
    where p.org_id = ${orgId} and p.player_code ilike ${like} and (${want}::boolean is null or p.marketing_opt_in = ${want})
    order by p.player_code
    limit ${o.pageSize} offset ${(o.page - 1) * o.pageSize}`;
  return {
    total: rows[0]?.total ?? 0,
    rows: rows.map((r) => ({
      playerCode: r.player_code,
      optedIn: r.marketing_opt_in,
      channel: r.opt_in_channel,
      optInAt: r.opt_in_at ? new Date(r.opt_in_at) : null,
      sourceFile: r.file_name,
      sourceAt: r.seen_at ? new Date(r.seen_at) : null,
      changes: Math.max(0, r.events - 1),
    })),
  };
}

export interface ExclusionRow {
  playerCode: string;
  kind: "exclusion" | "break";
  requestedAt: Date | null;
  appliedAt: Date | null;
  /** The end of an exclusion, or the day a break runs to. Null when the file gives none. */
  until: Date | null;
  firstSeenFile: string;
  firstSeenAt: Date;
  /** Set when a later import no longer carried it. */
  endSeenAt: Date | null;
}

/** Every self-exclusion and break the players file has ever carried, newest first, each with the import it was first seen in. */
export async function listExclusions(orgId: string): Promise<ExclusionRow[]> {
  const rows = await sql<
    Array<{ player_code: string; kind: string; detail: Record<string, string | null>; at: string; file_name: string; end_seen_at: string | null }>
  >`
    select e.player_code, e.kind, e.detail, e.at, i.file_name,
      (select min(x.at) from standing_events x
        where x.org_id = e.org_id and x.player_code = e.player_code and x.id > e.id
          and x.kind = case e.kind when 'exclusion_started' then 'exclusion_ended' else 'break_ended' end) as end_seen_at
    from standing_events e join imports i on i.id = e.import_id
    where e.org_id = ${orgId} and e.kind in ('exclusion_started', 'break_started')
    order by e.id desc`;
  const date = (v: string | null | undefined) => (v ? new Date(v) : null);
  return rows.map((r) => ({
    playerCode: r.player_code,
    kind: r.kind === "exclusion_started" ? "exclusion" : "break",
    requestedAt: date(r.detail.requestedAt),
    appliedAt: date(r.detail.appliedAt),
    until: date(r.kind === "exclusion_started" ? r.detail.endsAt : r.detail.until),
    firstSeenFile: r.file_name,
    firstSeenAt: new Date(r.at),
    endSeenAt: date(r.end_seen_at),
  }));
}

export interface LockRow {
  playerCode: string;
  kind: "protect" | "under_review";
  level: string | null;
  since: string;
  lastHarmAsOf: string | null;
  placedBy: string | null;
  placeNote: string | null;
  placedAt: Date;
  endedAt: Date | null;
  endedBy: string | null;
  endNote: string | null;
}

/** Protect locks and reviews: the open ones first, then the ones that were released or ended. */
export async function listLocks(orgId: string): Promise<LockRow[]> {
  const rows = await sql<
    Array<{
      player_code: string; kind: "protect" | "under_review"; level: string | null; since: string; last: string | null; placed_by_label: string | null;
      place_note: string | null; created_at: string; ended_at: string | null; ended_by_label: string | null; end_note: string | null;
    }>
  >`
    select player_code, kind, level, since::text as since, last_harm_as_of::text as last, placed_by_label, place_note, created_at, ended_at, ended_by_label, end_note
    from locks where org_id = ${orgId}
    order by (ended_at is not null), coalesce(ended_at, created_at) desc, player_code`;
  return rows.map((r) => ({
    playerCode: r.player_code, kind: r.kind, level: r.level, since: r.since, lastHarmAsOf: r.last, placedBy: r.placed_by_label, placeNote: r.place_note,
    placedAt: new Date(r.created_at), endedAt: r.ended_at ? new Date(r.ended_at) : null, endedBy: r.ended_by_label, endNote: r.end_note,
  }));
}

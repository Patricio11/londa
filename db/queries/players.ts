import { sql } from "@/db/client";
import { GROUP_OF, PRODUCTS, type ProductGroup } from "@/lib/engine/products";

export const PLAYER_SORTS = ["code", "registered", "last_active"] as const;
export type PlayerSort = (typeof PLAYER_SORTS)[number];

export interface PlayerListRow {
  playerCode: string;
  registeredAt: Date;
  status: string;
  /** yyyy-mm-dd, or null when the activity files hold nothing for this player. */
  lastActiveDay: string | null;
  products: string[];
  /** Self-excluded at this moment, by the operator's own record. */
  selfExcluded: boolean;
  exclusionAppliedAt: Date | null;
  exclusionEndsAt: Date | null;
  /** Set while a cooling-off break is running. */
  breakUntil: Date | null;
}

const ORDER: Record<PlayerSort, string> = {
  code: "p.player_code",
  registered: "p.registered_at",
  last_active: "f.last_active_day",
};

/** Search is by player code only: there is nothing else to search by (Rule 4). */
export function codePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export async function listPlayers(
  orgId: string,
  o: { q: string; sort: PlayerSort; dir: "asc" | "desc"; page: number; pageSize: number; now: Date; group?: ProductGroup | null },
): Promise<{ rows: PlayerListRow[]; total: number }> {
  const now = o.now.toISOString();
  const like = codePattern(o.q);
  // Every game (Phase 10A): only players who played a product of this group, when one is asked for.
  const groupProducts = o.group ? PRODUCTS.filter((p) => GROUP_OF[p] === o.group) : null;
  // The sort column and direction come from the fixed lists above, never from the request.
  const order = sql.unsafe(`${ORDER[o.sort]} ${o.dir === "asc" ? "asc" : "desc"} nulls last, p.player_code asc`);
  const rows = await sql<
    Array<{
      player_code: string; registered_at: string; status: string; last_active_day: string | null; products: string[] | null;
      self_excluded: boolean; exclusion_applied_at: string | null; exclusion_ends_at: string | null; break_until: string | null; total: number;
    }>
  >`
    select p.player_code, p.registered_at, p.status, f.last_active_day::text as last_active_day, f.products,
      (p.self_excluded and (p.exclusion_ends_at is null or p.exclusion_ends_at > ${now}::timestamptz)) as self_excluded,
      p.exclusion_applied_at, p.exclusion_ends_at,
      case when p.break_until > ${now}::timestamptz then p.break_until end as break_until,
      count(*) over ()::int as total
    from players p
    left join player_facts f on f.org_id = p.org_id and f.player_code = p.player_code
    where p.org_id = ${orgId} and p.player_code ilike ${like}
      and (${groupProducts}::text[] is null or f.products && ${groupProducts}::text[])
    order by ${order}
    limit ${o.pageSize} offset ${(o.page - 1) * o.pageSize}`;
  const date = (v: string | null) => (v ? new Date(v) : null);
  return {
    total: rows[0]?.total ?? 0,
    rows: rows.map((r) => ({
      playerCode: r.player_code,
      registeredAt: new Date(r.registered_at),
      status: r.status,
      lastActiveDay: r.last_active_day,
      products: r.products ?? [],
      selfExcluded: r.self_excluded,
      exclusionAppliedAt: date(r.exclusion_applied_at),
      exclusionEndsAt: date(r.exclusion_ends_at),
      breakUntil: date(r.break_until),
    })),
  };
}

export interface PlayerCounts {
  players: number;
  withActivity: number;
  locked: number;
  /** Codes that appear in the activity files but not in the players file. */
  unknownCodes: number;
}

export async function countPlayers(orgId: string, now: Date): Promise<PlayerCounts> {
  const at = now.toISOString();
  const [row] = await sql<Array<{ players: number; with_activity: number; locked: number; unknown_codes: number }>>`
    select
      (select count(*)::int from players where org_id = ${orgId}) as players,
      (select count(*)::int from players p join player_facts f on f.org_id = p.org_id and f.player_code = p.player_code
        where p.org_id = ${orgId}) as with_activity,
      (select count(*)::int from players where org_id = ${orgId}
        and ((self_excluded and (exclusion_ends_at is null or exclusion_ends_at > ${at}::timestamptz)) or break_until > ${at}::timestamptz)) as locked,
      (select count(*)::int from player_facts f where f.org_id = ${orgId}
        and not exists (select 1 from players p where p.org_id = f.org_id and p.player_code = f.player_code)) as unknown_codes`;
  return {
    players: row?.players ?? 0,
    withActivity: row?.with_activity ?? 0,
    locked: row?.locked ?? 0,
    unknownCodes: row?.unknown_codes ?? 0,
  };
}

// Holds an operator that sends files faster than anyone working by hand would. Each file is up to
// 500 MB on Londa's disk and is read three times, so a flood of them is the cheapest way to bring
// the service down for everyone. Kept in Postgres, so the limit holds across servers and restarts.
//
// On real time, not the business clock: a demo pins that clock, and a pinned clock would never let
// a hold end (the same reason as lib/auth/limits.ts).

import { sql } from "@/db/client";
import { systemClock } from "@/lib/clock";

/** Files an operator may send in the window. A weekly import is nine. */
export const UPLOAD_LIMIT = { files: 60, minutes: 10 } as const;

export interface UploadHold {
  /** Seconds until the oldest file in the window leaves it. */
  retryAfter: number;
  /** True for the first file turned away in this window: that one is written to the audit log, the rest are not. */
  first: boolean;
}

/** Counts this file against the operator's limit. Returns the hold when it is over. */
export async function countUpload(orgId: string, memberId: string | null): Promise<UploadHold | null> {
  const now = systemClock.now();
  const since = new Date(now.getTime() - UPLOAD_LIMIT.minutes * 60_000).toISOString();
  const [seen] = await sql<Array<{ taken: number; refused: number; oldest: Date | null }>>`
    select count(*) filter (where ok)::int as taken, count(*) filter (where not ok)::int as refused, min(at) filter (where ok) as oldest
    from upload_attempts where org_id = ${orgId} and at >= ${since}::timestamptz`;
  const over = (seen?.taken ?? 0) >= UPLOAD_LIMIT.files;
  await sql`insert into upload_attempts (org_id, member_id, ok, at) values (${orgId}, ${memberId}, ${!over}, ${now.toISOString()}::timestamptz)`;
  if (Math.random() < 0.02) await sql`delete from upload_attempts where org_id = ${orgId} and at < ${new Date(now.getTime() - 86_400_000).toISOString()}::timestamptz`;
  if (!over) return null;
  const oldest = seen?.oldest ? new Date(seen.oldest).getTime() : now.getTime();
  const retryAfter = Math.max(1, Math.ceil((oldest + UPLOAD_LIMIT.minutes * 60_000 - now.getTime()) / 1000));
  return { retryAfter, first: (seen?.refused ?? 0) === 0 };
}

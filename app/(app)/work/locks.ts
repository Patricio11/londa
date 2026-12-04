"use server";

// The recorded acts of the lock (ROADMAP.md Phase 5.1): place a player under review, end a
// review, release a Protect lock. Each is for a protection officer only, needs a note, and is
// audited. Self-exclusion and breaks are not here: they end when the operator's record says so.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/db/client";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { formatDayWithYear } from "@/lib/format";
import { LOCK_RELEASE_AFTER_DAYS, releasable } from "@/lib/guard/locks";
import { can } from "@/lib/guard/roles";
import { getSession } from "@/lib/session";
import { dayFromIso, isoOfDay, localDayOf } from "@/lib/week";
import type { WorkState } from "./actions";

const Input = z.object({ code: z.string().min(1).max(64), note: z.string().trim().min(1).max(1000) });
const NO_NOTE = "Write a note. It is the record of why this was done.";

function refresh(code: string): void {
  for (const path of ["/desk", "/keep", "/protect", "/exclusions", "/lists", "/lists/new", `/players/${code}`]) revalidatePath(path);
}

export async function placeReview(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: "That could not be saved. Reload and try again." };
  if (!can(session.member.roles, "review.place_or_end")) {
    await logRefused(session, "Only a protection officer places a player under review.");
    return { error: "Only a protection officer places a player under review." };
  }
  const input = Input.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: NO_NOTE };
  const { code, note } = input.data;
  const orgId = session.org.id;

  const [player] = await sql`select 1 from players where org_id = ${orgId} and player_code = ${code}`;
  if (!player) return { error: "The players file holds no player with this code." };
  const now = getClock().now();
  const placed = await sql`
    insert into locks (org_id, player_code, kind, since, created_at, placed_by_member_id, placed_by_label, place_note)
    values (${orgId}, ${code}, 'under_review', ${isoOfDay(localDayOf(now))}::date, ${now.toISOString()}::timestamptz,
      ${session.member.id}, ${session.member.displayName}, ${note})
    on conflict do nothing
    returning id`;
  if (placed.length === 0) return { error: "This player is already under review." };
  await logAccess({ orgId, actor: session.member, action: "review.placed", subject: { type: "player", id: code }, reason: note });
  refresh(code);
  return { ok: true };
}

export async function endReview(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: "That could not be saved. Reload and try again." };
  if (!can(session.member.roles, "review.place_or_end")) {
    await logRefused(session, "Only a protection officer ends a review.");
    return { error: "Only a protection officer ends a review." };
  }
  const input = Input.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: NO_NOTE };
  const { code, note } = input.data;
  const orgId = session.org.id;

  const now = getClock().now();
  const ended = await sql`
    update locks set ended_at = ${now.toISOString()}::timestamptz, ended_by_member_id = ${session.member.id},
      ended_by_label = ${session.member.displayName}, end_note = ${note}
    where org_id = ${orgId} and player_code = ${code} and kind = 'under_review' and ended_at is null
    returning id`;
  if (ended.length === 0) return { error: "This player is not under review." };
  await logAccess({ orgId, actor: session.member, action: "review.ended", subject: { type: "player", id: code }, reason: note });
  refresh(code);
  return { ok: true };
}

export async function releaseLock(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: "That could not be saved. Reload and try again." };
  if (!can(session.member.roles, "lock.release")) {
    await logRefused(session, "Only a protection officer releases a lock.");
    return { error: "Only a protection officer releases a lock." };
  }
  const input = Input.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: NO_NOTE };
  const { code, note } = input.data;
  const orgId = session.org.id;

  const [lock] = await sql<Array<{ id: string; last: string }>>`
    select id, last_harm_as_of::text as last from locks
    where org_id = ${orgId} and player_code = ${code} and kind = 'protect' and ended_at is null`;
  if (!lock) return { error: "This player has no Protect lock to release. A self-exclusion or a break ends when the operator's own record says so." };
  const [newest] = await sql<Array<{ as_of: string | null }>>`select max(as_of)::text as as_of from runs where org_id = ${orgId}`;
  if (!newest?.as_of) return { error: "No week has been scored yet." };

  // The rule is checked here, on the server, whatever the screen showed.
  const answer = releasable({ lastHarmAsOf: dayFromIso(lock.last), newestAsOf: dayFromIso(newest.as_of) });
  if (!answer.ok) {
    await logRefused(session, `Tried to release a Protect lock after ${answer.clearDays} clear days. ${LOCK_RELEASE_AFTER_DAYS} are needed.`, { type: "player", id: code });
    return {
      error: `This lock cannot be released yet. The player must be clear of Concern for ${LOCK_RELEASE_AFTER_DAYS} days, and the data shows ${answer.clearDays}. It can be released once the data reaches ${formatDayWithYear(answer.from)}.`,
    };
  }

  const now = getClock().now();
  const ended = await sql`
    update locks set ended_at = ${now.toISOString()}::timestamptz, ended_by_member_id = ${session.member.id},
      ended_by_label = ${session.member.displayName}, end_note = ${note}
    where id = ${lock.id} and ended_at is null
    returning id`;
  if (ended.length === 0) return { error: "This lock was already released." };
  await logAccess({
    orgId, actor: session.member, action: "lock.released", subject: { type: "player", id: code }, reason: note,
    meta: { lockId: lock.id, clearDays: answer.clearDays, lastHarmAsOf: lock.last },
  });
  refresh(code);
  return { ok: true };
}

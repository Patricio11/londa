// Holds an address that is being guessed at. Better Auth's own limits apply only to requests that
// come to /api/auth over HTTP; Londa's forms call it from server actions, which those limits never
// see. So the limits are kept here, in Postgres, so they hold across servers and restarts.
//
// The windows run on real time, not on the business clock: a demo pins that clock
// (LONDA_FIXED_NOW), and a pinned clock would never let a hold end.
//
// The code from the authenticator app has its own hold, in Better Auth's two-factor plugin: five
// wrong codes hold the account for fifteen minutes (lib/auth/server.ts).

import { and, eq, gte, isNull, lt } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db/client";
import { signInAttempts } from "@/db/schema";
import { systemClock } from "@/lib/clock";

import { type AttemptKind, type Attempt, heldUntil, LIMITS } from "@/lib/auth/hold";

export { LIMITS, heldUntil, type AttemptKind };

/** The network address the request came from: the first the proxy in front names. */
export async function requestIp(): Promise<string | null> {
  const h = await headers();
  // Each proxy adds the address it saw to the end of the list. Anything before that is whatever the
  // sender chose to write. So the address is counted from the end: one proxy in front by default
  // (LONDA_PROXY_HOPS says how many there are).
  const hops = Math.max(1, Number(process.env.LONDA_PROXY_HOPS ?? 1) || 1);
  const list = (h.get("x-forwarded-for") ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  return list.at(-hops) ?? list[0] ?? h.get("x-real-ip")?.trim() ?? null;
}

async function triesSince(kind: AttemptKind, by: "email" | "ip", value: string, since: Date): Promise<Attempt[]> {
  const column = by === "email" ? signInAttempts.email : signInAttempts.ip;
  return db
    .select({ at: signInAttempts.at, ok: signInAttempts.ok })
    .from(signInAttempts)
    // A try the platform owner lifted stays on record and is not counted.
    .where(and(eq(signInAttempts.kind, kind), eq(column, value), gte(signInAttempts.at, since), isNull(signInAttempts.clearedAt)));
}

export interface Hold {
  until: Date;
  by: "email" | "ip";
}

/** Whether a try of this kind, for this address, from this network address, is held now. */
export async function checkHold(kind: AttemptKind, email: string, ip: string | null): Promise<Hold | null> {
  const now = systemClock.now();
  const { perEmail, perIp } = LIMITS[kind];
  const byEmail = heldUntil(await triesSince(kind, "email", email, new Date(now.getTime() - 2 * perEmail.minutes * 60_000)), perEmail, now);
  if (byEmail) return { until: byEmail, by: "email" };
  if (ip) {
    const byIp = heldUntil(await triesSince(kind, "ip", ip, new Date(now.getTime() - 2 * perIp.minutes * 60_000)), perIp, now);
    if (byIp) return { until: byIp, by: "ip" };
  }
  return null;
}

/** Writes down a try. Now and then, clears tries older than a day. */
export async function recordTry(kind: AttemptKind, email: string, ip: string | null, ok: boolean): Promise<void> {
  const now = systemClock.now();
  await db.insert(signInAttempts).values({ kind, email, ip, ok, at: now });
  if (Math.random() < 0.02) await db.delete(signInAttempts).where(lt(signInAttempts.at, new Date(now.getTime() - 86_400_000)));
}

/** "Wait 15 minutes", in words. */
export function waitWords(hold: Hold): string {
  const minutes = Math.max(1, Math.ceil((hold.until.getTime() - systemClock.now().getTime()) / 60_000));
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/**
 * True the first time a held try is turned away in this hold, and false after: the audit log is
 * only ever added to, so a hold writes one entry, not one for every try made while it lasts.
 */
export async function firstRefusal(kind: AttemptKind, email: string): Promise<boolean> {
  const now = systemClock.now();
  const marker = `${kind}.held`;
  const since = new Date(now.getTime() - LIMITS[kind].perEmail.minutes * 60_000);
  const seen = await db.select({ id: signInAttempts.id }).from(signInAttempts).where(and(eq(signInAttempts.kind, marker), eq(signInAttempts.email, email), gte(signInAttempts.at, since))).limit(1);
  if (seen.length > 0) return false;
  await db.insert(signInAttempts).values({ kind: marker, email, ip: null, ok: false, at: now });
  return true;
}

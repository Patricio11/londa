"use server";

// The Monday email's switch and time, and the keys an operator's own systems ask Londa with
// (Phase 14B). Each change is written to the audit log, and so is each refusal.

import { revalidatePath } from "next/cache";
import { listKeys, makeKey, MAX_KEYS, revokeKey } from "@/lib/api/keys";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { isTime } from "@/lib/connectors/schedule";
import { can } from "@/lib/guard/roles";
import { getRhythm, setWeekly } from "@/lib/rhythm/store";
import { weeklyDue } from "@/lib/rhythm/words";
import { getSession, type Session } from "@/lib/session";
import { weekAt } from "@/lib/week";
import { refusedInSupport } from "@/lib/support/refuse";

export interface RhythmState {
  ok?: boolean;
  error?: string;
  done?: string;
  /** A key just made. Shown once and kept nowhere. */
  key?: string;
}

const FAILED = "That could not be done. Reload and try again.";
const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function admin(what: string): Promise<{ session: Session } | { error: string }> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (session.org.kind !== "operator" || !can(session.member.roles, "team_and_settings.manage")) {
    await logRefused(session, `Only an operator admin ${what}.`);
    return { error: `Only an operator admin ${what}.` };
  }
  if (session.demo) {
    await logRefused(session, `The demo does not ${what === "sets the Monday email" ? "change the Monday email" : "make or revoke keys"}.`);
    return { error: "This is the demo, with sample players. Sign in to your own operator to change this." };
  }
  return { session };
}

/** Whether the Monday email goes out, and at what time. */
export async function saveWeeklyAction(_: RhythmState, form: FormData): Promise<RhythmState> {
  const got = await admin("sets the Monday email");
  if ("error" in got) return got;
  const { session } = got;
  const on = text(form, "on") === "true";
  const at = text(form, "at");
  if (!isTime(at)) return { error: "Write the time as hours and minutes, like 07:00." };
  const before = await getRhythm(session.org.id);
  if (before.weeklyOn === on && before.weeklyAt === at) return { ok: true, done: "Nothing changed." };
  const now = getClock().now();
  const week = weekAt(now);
  await setWeekly(session.org.id, { on, at, by: session.member.displayName, now, passedWeek: now >= weeklyDue(week, at) ? week.id : null });
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "settings.changed", subject: { type: "setting", id: "The Monday email" },
    reason: on ? `The Monday email goes out on Mondays at ${at}` : "The Monday email is switched off",
    meta: { setting: "weekly_email", before: { on: before.weeklyOn, at: before.weeklyAt }, after: { on, at } },
  });
  revalidatePath("/settings");
  return { ok: true, done: "Saved." };
}

/** A new key for one of the operator's own systems. The key is in the answer and nowhere else. */
export async function makeKeyAction(_: RhythmState, form: FormData): Promise<RhythmState> {
  const got = await admin("makes a key for an outside system");
  if ("error" in got) return got;
  const { session } = got;
  // The key is the operator's secret. Someone from Londa working inside the operator must not be shown one.
  const support = await refusedInSupport(session, "make a key for the operator's systems");
  if (support) return { error: support };
  const name = text(form, "name");
  if (name.length < 2 || name.length > 60) return { error: "Name the system that will use the key, in 2 to 60 characters: CRM, Bonus engine." };
  const keys = await listKeys(session.org.id);
  if (keys.some((k) => !k.revokedAt && k.name.toLowerCase() === name.toLowerCase())) return { error: `A working key is already called ${name}. Revoke it first, or give this one another name.` };
  if (keys.filter((k) => !k.revokedAt).length >= MAX_KEYS) return { error: `An operator has at most ${MAX_KEYS} working keys. Revoke one that is no longer used.` };
  const made = await makeKey(session.org.id, name, session.member.displayName, getClock().now());
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "api_key.created", subject: { type: "key", id: name },
    reason: `A key for ${name}, ending ${made.key.slice(-4)}. It was shown once and is not kept.`, meta: { key: made.id },
  });
  revalidatePath("/settings");
  return { ok: true, key: made.key };
}

/** Revokes a key at once. Support access may do this: stopping a key is never the unsafe direction. */
export async function revokeKeyAction(_: RhythmState, form: FormData): Promise<RhythmState> {
  const got = await admin("revokes a key");
  if ("error" in got) return got;
  const { session } = got;
  const note = text(form, "note");
  if (note.length < 5) return { error: "Say why it is being revoked, in a few words." };
  const gone = await revokeKey(session.org.id, text(form, "id"), session.member.displayName, getClock().now()).catch(() => null);
  if (!gone) return { error: "That key is not there, or is already revoked." };
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "api_key.revoked", subject: { type: "key", id: gone.name },
    reason: `The key for ${gone.name}, ending ${gone.hint}, stopped working. ${note}`, meta: { key: gone.id, asked: gone.asked },
  });
  revalidatePath("/settings");
  return { ok: true };
}

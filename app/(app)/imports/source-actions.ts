"use server";

// Two things an operator's admin says about its own files (ROADMAP.md Phase 13): which platform
// they are exported from, and that they hold no personal contact detail. Both are on the record,
// with who said it.

import { revalidatePath } from "next/cache";
import { sql } from "@/db/client";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { can } from "@/lib/guard/roles";
import { getSession, type Session } from "@/lib/session";

export interface SourceState {
  ok?: boolean;
  error?: string;
  done?: string;
}

async function admin(): Promise<{ session: Session } | { error: string }> {
  const session = await getSession();
  if (!session) return { error: "That could not be saved. Sign in again." };
  if (!can(session.member.roles, "imports.run")) {
    const why = session.readOnly ? "This operator is read-only, so nothing about its files is changed." : "Only an operator admin says this about the operator's files.";
    await logRefused(session, why);
    return { error: why };
  }
  return { session };
}

export async function nameSourceAction(_: SourceState, form: FormData): Promise<SourceState> {
  const who = await admin();
  if ("error" in who) return who;
  const name = String(form.get("platform") ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80) return { error: "Write the name of the platform, as its maker calls it." };
  const { session } = who;
  const now = getClock().now();
  await sql`update orgs set source_platform = ${name}, source_named_at = ${now.toISOString()}::timestamptz, source_named_by = ${session.member.displayName} where id = ${session.org.id}`;
  await logAccess({ orgId: session.org.id, actor: session.member, action: "import.source_named", subject: { type: "setting", id: "source platform" }, reason: `The files are exported from ${name}.`, meta: { platform: name } });
  revalidatePath("/imports");
  return { ok: true, done: `Saved: the files come from ${name}.` };
}

export async function confirmNoContactAction(_: SourceState, form: FormData): Promise<SourceState> {
  const who = await admin();
  if ("error" in who) return who;
  if (form.get("confirm") !== "on") return { error: "Tick the box to confirm it." };
  const note = String(form.get("note") ?? "").trim();
  if (note.length < 10 || note.length > 500) return { error: "Say which files you looked at, in a sentence." };
  const { session } = who;
  const now = getClock().now();
  await sql`update orgs set no_contact_confirmed_at = ${now.toISOString()}::timestamptz, no_contact_confirmed_by = ${session.member.displayName}, no_contact_note = ${note} where id = ${session.org.id}`;
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "import.no_contact_confirmed", subject: { type: "setting", id: "personal contact detail" },
    reason: `Confirmed that the operator's files hold no name, phone number, email address, street address or ID number. ${note}`,
  });
  revalidatePath("/imports");
  return { ok: true, done: "Confirmed, and written in the audit log." };
}

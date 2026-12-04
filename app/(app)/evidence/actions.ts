"use server";

// Generating and signing an evidence pack. Both are audited. Signing is for a protection
// officer only, and a signed pack is never written to again.

import { revalidatePath } from "next/cache";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { can } from "@/lib/guard/roles";
import { parseMonth } from "@/lib/pack/month";
import { generatePack, signPack } from "@/lib/pack/store";
import { getSession } from "@/lib/session";

export interface PackState {
  ok?: boolean;
  error?: string;
}

export async function generatePackAction(_: PackState, form: FormData): Promise<PackState> {
  const session = await getSession();
  if (!session) return { error: "That could not be done. Reload and try again." };
  const roles = session.member.roles;
  if (!can(roles, "pack.sign") && !can(roles, "team_and_settings.manage")) {
    await logRefused(session, "Only a protection officer or an operator admin generates a pack.");
    return { error: "Only a protection officer or an operator admin generates a pack." };
  }
  const month = parseMonth(String(form.get("month") ?? ""));
  if (!month) return { error: "That is not a month." };
  const result = await generatePack(session.org.id, month, session.member, getClock().now());
  if (!result.ok) return { error: result.error };
  await logAccess({ orgId: session.org.id, actor: session.member, action: "pack.generated", subject: { type: "pack", id: month.id } });
  revalidatePath("/evidence");
  revalidatePath(`/evidence/${month.id}`);
  return { ok: true };
}

export async function signPackAction(_: PackState, form: FormData): Promise<PackState> {
  const session = await getSession();
  if (!session) return { error: "That could not be done. Reload and try again." };
  if (!can(session.member.roles, "pack.sign")) {
    await logRefused(session, "Only a protection officer signs an evidence pack.");
    return { error: "Only a protection officer signs an evidence pack." };
  }
  const month = parseMonth(String(form.get("month") ?? ""));
  if (!month) return { error: "That is not a month." };
  const result = await signPack(session.org.id, month, session.member, getClock().now());
  if (!result.ok) return { error: result.error };
  await logAccess({ orgId: session.org.id, actor: session.member, action: "pack.signed", subject: { type: "pack", id: month.id }, meta: { hash: result.hash } });
  revalidatePath("/evidence");
  revalidatePath(`/evidence/${month.id}`);
  return { ok: true };
}

"use server";

// The breach register. Only the platform owner, signed in for real on Londa's own side. Every
// entry and every step is written to Londa's audit log, and so is every refusal.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { PlatformState } from "@/app/(app)/platform/actions";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { addStep, getBreach, recordBreach, STEP_KINDS, STEP_LABEL, type StepKind } from "@/lib/breach/breaches";
import { getClock } from "@/lib/clock";
import { canHere } from "@/lib/guard/roles";
import { listOperators } from "@/lib/platform/operators";
import { getSession, type Session } from "@/lib/session";

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

async function owner(): Promise<{ session: Session } | { error: string }> {
  const session = await getSession();
  if (!session) return { error: "That could not be done. Sign in again." };
  if (session.demo || !canHere(session.member.roles, "platform.breaches", session.org.kind)) {
    await logRefused(session, "Only the platform owner keeps the breach register.");
    return { error: "Only the platform owner keeps the breach register." };
  }
  return { session };
}

/** A day and time typed on the form, read as South African time, which has no summer time. */
function when(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const at = new Date(`${value}:00+02:00`);
  return Number.isNaN(at.getTime()) ? null : at;
}

export async function recordBreachAction(_: PlatformState, form: FormData): Promise<PlatformState> {
  const who = await owner();
  if ("error" in who) return who;
  const title = text(form, "title");
  const what = text(form, "what");
  const dataKinds = text(form, "dataKinds");
  const foundHow = text(form, "foundHow");
  const people = text(form, "people");
  const foundAt = when(text(form, "foundAt"));
  if (title.length < 5 || title.length > 120) return { error: "Give it a short name, so it can be told from the next one." };
  if (what.length < 20) return { error: "Say what happened, as far as is known now. It can be added to." };
  if (dataKinds.length < 5) return { error: "Say what kinds of information were reached." };
  if (!foundAt) return { error: "Write the day and time it was found." };
  if (foundAt.getTime() > getClock().now().getTime()) return { error: "The time it was found is in the future." };
  if (foundHow.length < 5) return { error: "Say how it was found." };
  if (people.length < 1) return { error: "Say how many people, or that it is not yet known." };
  const chosen = new Set(form.getAll("operator").map(String));
  const operators = (await listOperators()).filter((o) => chosen.has(o.id)).map((o) => ({ id: o.id, name: o.name }));
  const breach = await recordBreach({ title, what, dataKinds, foundAt, foundHow, operators, people }, who.session.member);
  await logAccess({
    orgId: who.session.org.id, actor: who.session.member, action: "breach.recorded", subject: { type: "breach", id: breach.ref },
    reason: `${title}. ${operators.length === 0 ? "No operator named yet." : `Operators: ${operators.map((o) => o.name).join(", ")}.`}`,
    meta: { operators: operators.map((o) => o.name), people },
  });
  revalidatePath("/platform/breaches");
  redirect(`/platform/breaches/${breach.id}`);
}

export async function addStepAction(_: PlatformState, form: FormData): Promise<PlatformState> {
  const who = await owner();
  if ("error" in who) return who;
  const breach = await getBreach(text(form, "id"));
  if (!breach) return { error: "That entry does not exist." };
  if (breach.status === "closed") return { error: "That entry is closed. Record a new one if something more has come to light." };
  const kind = text(form, "kind") as StepKind;
  if (!STEP_KINDS.includes(kind)) return { error: "Choose what was done." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say what was done, by whom, and how it is known." };
  const doneAt = when(text(form, "doneAt"));
  if (!doneAt) return { error: "Write the day and time it was done." };
  if (doneAt.getTime() > getClock().now().getTime()) return { error: "That time is in the future." };
  await addStep(breach, kind, note, doneAt, who.session.member);
  await logAccess({ orgId: who.session.org.id, actor: who.session.member, action: "breach.step", subject: { type: "breach", id: breach.ref }, reason: `${STEP_LABEL[kind]}. ${note}` });
  revalidatePath(`/platform/breaches/${breach.id}`);
  return { ok: true };
}

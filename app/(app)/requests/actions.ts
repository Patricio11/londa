"use server";

// Asking the platform owner, and the platform owner deciding. Each step is written to the audit
// log with who did it and the note they gave, and a refusal is written too.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { WorkState } from "@/app/(app)/work/actions";
import { getRun } from "@/db/queries/work";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { can } from "@/lib/guard/roles";
import { requestWeekScore } from "@/lib/jobs/request";
import { getPack } from "@/lib/pack/store";
import { askPlatform, decideRequest, isReopened, REQUEST_KIND_LABEL, type RequestKind, withdrawRequest } from "@/lib/platform/requests";
import { isFrozen } from "@/lib/run/frozen";
import { refusedInSupport } from "@/lib/support/refuse";
import { getSession } from "@/lib/session";
import { parseWeekId } from "@/lib/week";
import { isProduct, PRODUCT_LABEL } from "@/lib/engine/products";

const Note = z.string().trim().min(10, "Write a note of at least 10 characters saying why.").max(1000, "Keep the note under 1,000 characters.");
const AskInput = z.object({ subject: z.string().trim().max(10), note: Note });
const DecideInput = z.object({ id: z.string().uuid(), decision: z.enum(["grant", "decline"]), note: Note });
const IdInput = z.object({ id: z.string().uuid() });
const FAILED = "That could not be done. Reload and try again.";

const subjectOf = (kind: RequestKind, subject: string) =>
  kind === "promote_product"
    ? { type: "promotion", id: isProduct(subject) ? PRODUCT_LABEL[subject] : subject }
    : kind === "connector"
      ? { type: "connector", id: subject === "drop" ? "A drop folder" : "Londa fetching from the operator's server" }
      : { type: kind === "reopen_week" ? "week" : "pack", id: subject };

function refresh() {
  revalidatePath("/", "layout");
}

/** An operator admin asks for a frozen week to be reopened. */
export async function askReopenWeek(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (!can(session.member.roles, "imports.run")) {
    await logRefused(session, "Only an operator admin asks for a week to be reopened.");
    return { error: "Only an operator admin asks for a week to be reopened." };
  }
  const support = await refusedInSupport(session, "ask the platform owner for anything");
  if (support) return { error: support };
  const input = AskInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.issues[0]?.message ?? FAILED };
  const week = parseWeekId(input.data.subject);
  const run = week ? await getRun(session.org.id, week.id) : null;
  const now = getClock().now();
  if (!week || !run) return { error: "That week has no lists." };
  if (!isFrozen(run.firstScoredAt, now, run.reopenedUntil)) return { error: "That week is not frozen: it can be scored again already." };
  const asked = await askPlatform({ orgId: session.org.id, kind: "reopen_week", subject: week.id, note: input.data.note, member: session.member, now });
  if (!asked.ok) return { error: asked.error };
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "request.made", subject: subjectOf("reopen_week", week.id), reason: input.data.note,
    meta: { requestId: asked.request.id, kind: "reopen_week", what: REQUEST_KIND_LABEL.reopen_week },
  });
  refresh();
  return { ok: true };
}

/** A protection officer asks for a signed pack to be re-issued. */
export async function askReissuePack(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (!can(session.member.roles, "pack.sign")) {
    await logRefused(session, "Only a protection officer asks for a signed pack to be re-issued.");
    return { error: "Only a protection officer asks for a signed pack to be re-issued." };
  }
  const input = AskInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.issues[0]?.message ?? FAILED };
  const pack = /^\d{4}-\d{2}$/.test(input.data.subject) ? await getPack(session.org.id, input.data.subject) : null;
  if (!pack?.hash) return { error: "That pack is not signed, so there is nothing to re-issue." };
  const now = getClock().now();
  const asked = await askPlatform({ orgId: session.org.id, kind: "reissue_pack", subject: pack.month, note: input.data.note, member: session.member, now });
  if (!asked.ok) return { error: asked.error };
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "request.made", subject: subjectOf("reissue_pack", pack.month), reason: input.data.note,
    meta: { requestId: asked.request.id, kind: "reissue_pack", what: REQUEST_KIND_LABEL.reissue_pack, hash: pack.hash },
  });
  refresh();
  return { ok: true };
}

/** The platform owner grants or declines, with a note. */
export async function grantOrDecline(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (!can(session.member.roles, "platform.requests")) {
    await logRefused(session, "Only the platform owner decides a request.");
    return { error: "Only the platform owner decides a request." };
  }
  const input = DecideInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: input.error.issues[0]?.message ?? FAILED };
  const grant = input.data.decision === "grant";
  const decided = await decideRequest({ id: input.data.id, grant, note: input.data.note, member: session.member, now: getClock().now(), onlyOrgId: session.org.kind === "platform" ? undefined : session.org.id });
  if (!decided.ok) return { error: decided.error };
  const r = decided.request;
  // On the operator's log, and on Londa's own when the platform owner is signed in there.
  for (const orgId of new Set([r.orgId, session.org.id])) {
    await logAccess({
      orgId, actor: session.member, action: grant ? "request.granted" : "request.declined", subject: subjectOf(r.kind, r.subject), reason: input.data.note,
      meta: { requestId: r.id, kind: r.kind, what: REQUEST_KIND_LABEL[r.kind], askedBy: r.askedBy },
    });
  }
  refresh();
  return { ok: true };
}

/** Whoever asked takes the request back while it waits. */
export async function withdraw(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (!can(session.member.roles, "requests.read")) {
    await logRefused(session, "Your role does not ask the platform owner.");
    return { error: "Your role does not ask the platform owner." };
  }
  const support = await refusedInSupport(session, "withdraw what the operator asked");
  if (support) return { error: support };
  const input = IdInput.safeParse(Object.fromEntries(form));
  if (!input.success) return { error: FAILED };
  const done = await withdrawRequest({ id: input.data.id, orgId: session.org.id, member: session.member, now: getClock().now() });
  if (!done.ok) return { error: done.error };
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "request.withdrawn", subject: subjectOf(done.request.kind, done.request.subject),
    meta: { requestId: done.request.id, kind: done.request.kind },
  });
  refresh();
  return { ok: true };
}

/** An operator admin scores a reopened week again, with the rules and data as they are now. */
export async function scoreReopenedWeek(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: FAILED };
  if (!can(session.member.roles, "imports.run")) {
    await logRefused(session, "Only an operator admin scores a week again.");
    return { error: "Only an operator admin scores a week again." };
  }
  const week = parseWeekId(String(form.get("subject") ?? ""));
  const run = week ? await getRun(session.org.id, week.id) : null;
  const now = getClock().now();
  if (!week || !run) return { error: "That week has no lists." };
  if (!isReopened(run.reopenedUntil, now)) return { error: "That week is frozen. Ask the platform owner to reopen it first." };
  // In the background: the Desk shows it under way, and the audit entry is written when it is done (lib/jobs/work.ts).
  await requestWeekScore({ orgId: session.org.id, member: session.member }, week.id);
  refresh();
  return { ok: true };
}

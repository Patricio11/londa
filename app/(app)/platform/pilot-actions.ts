"use server";

// The pilot, kept by the platform owner (ROADMAP.md Phase 13): the agreement signed, what "kept"
// means, what the operator answered at the end, its counts taken again, a mapping kept as a
// template, and message wording in more languages. Every change is in Londa's audit log, and what
// touches an operator is in the operator's too.

import { revalidatePath } from "next/cache";
import { logAccess } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { isFileKind, KIND_LABEL } from "@/lib/import/kinds";
import { keepTemplate, removeTemplate } from "@/lib/import/templates";
import { isId } from "@/lib/ids";
import { loadLanguages, saveWording } from "@/lib/messages/store";
import { LANGUAGES, type Wording, WORDING_KEYS, wordingTroubles } from "@/lib/messages/templates";
import { countPilotFor, getPilotFigures } from "@/lib/pilot/figures";
import { saveKeptDays, savePilotRecord } from "@/lib/pilot/store";
import { KEPT_DAYS } from "@/lib/pilot/words";
import { getOperator } from "@/lib/platform/operators";
import { logBoth, platformOwner } from "@/lib/platform/owner";
import { isoOfDay, localDayOf } from "@/lib/week";

export interface PilotState {
  ok?: boolean;
  error?: string;
  done?: string;
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const subjectOf = (name: string) => ({ type: "operator", id: name });

async function operatorFor(form: FormData) {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const id = text(form, "id");
  const op = isId(id) ? await getOperator(id) : null;
  if (!op) return { error: "No such operator." };
  if (op.status === "closed") return { error: `${op.name} has left Londa. Its pilot record is kept as it was.` };
  return { session: who.session, op };
}

const refresh = (id: string) => {
  for (const path of [`/platform/operators/${id}/pilot`, `/platform/operators/${id}`, "/platform/pilots"]) revalidatePath(path);
};

export async function recordAgreementAction(_: PilotState, form: FormData): Promise<PilotState> {
  const found = await operatorFor(form);
  if ("error" in found) return found;
  const { session, op } = found;
  const [signedOn, signedBy, forLonda, keptAt] = [text(form, "signedOn"), text(form, "signedBy"), text(form, "forLonda"), text(form, "keptAt")];
  const now = getClock().now();
  if (!isDay(signedOn)) return { error: "The day it was signed: a date." };
  if (signedOn > isoOfDay(localDayOf(now))) return { error: "The day it was signed cannot be in the future." };
  if (signedBy.length < 3 || signedBy.length > 120) return { error: `Who signed for ${op.name}: a name and what they are there.` };
  if (forLonda.length < 3 || forLonda.length > 120) return { error: "Who signed for Londa: a name." };
  if (keptAt.length < 3 || keptAt.length > 300) return { error: "Say where the signed copy is kept, so it can be found." };
  await savePilotRecord(op.id, { dpaSignedOn: signedOn, dpaSignedBy: signedBy, dpaForLonda: forLonda, dpaKeptAt: keptAt }, session.member.displayName, now);
  await logBoth(session, op.id, "pilot.agreement_recorded", `The data processing agreement with ${op.name} was signed on ${signedOn}, by ${signedBy} for the operator and ${forLonda} for Londa.`, subjectOf(op.name), { signedOn, keptAt });
  refresh(op.id);
  return { ok: true, done: "Recorded." };
}

export async function agreeKeptAction(_: PilotState, form: FormData): Promise<PilotState> {
  const found = await operatorFor(form);
  if ("error" in found) return found;
  const { session, op } = found;
  const days = Number(text(form, "days"));
  const note = text(form, "note");
  if (!(KEPT_DAYS as readonly number[]).includes(days)) return { error: "Choose the number of days." };
  if (note.length < 10 || note.length > 500) return { error: `Say who at ${op.name} agreed it, and when.` };
  await saveKeptDays(op.id, days, note, session.member.displayName, getClock().now());
  await logBoth(
    session, op.id, "pilot.kept_agreed",
    `Kept means a bet within ${days} days of the week's Monday${op.keptDays === days ? "" : `, where it was ${op.keptDays}`}. Every week's result is counted this way from now, past weeks included. ${note}`,
    subjectOf(op.name), { days, was: op.keptDays },
  );
  for (const path of ["/keep", "/desk"]) revalidatePath(path);
  refresh(op.id);
  return { ok: true, done: `Recorded: ${days} days.` };
}

export async function saveAnswersAction(_: PilotState, form: FormData): Promise<PilotState> {
  const found = await operatorFor(form);
  if ("error" in found) return found;
  const { session, op } = found;
  const [boardAsks, hoursSaved, wouldPay] = [text(form, "boardAsks"), text(form, "hoursSaved"), text(form, "wouldPay")];
  for (const [label, value] of [["What their board would want", boardAsks], ["Hours it saved", hoursSaved], ["What they would pay", wouldPay]] as const) {
    if (value.length > 2000) return { error: `${label} is too long. Keep it under 2,000 characters.` };
  }
  await savePilotRecord(op.id, { boardAsks: boardAsks || null, hoursSaved: hoursSaved || null, wouldPay: wouldPay || null }, session.member.displayName, getClock().now());
  const filled = [boardAsks && "what their board would want", hoursSaved && "hours it saved", wouldPay && "what they would pay"].filter(Boolean);
  // Which answers are written down, never the words: those are read on the pilot's page.
  await logBoth(session, op.id, "pilot.answers_saved", `Written down for ${op.name}: ${filled.length === 0 ? "nothing, the answers were cleared" : filled.join(", ")}.`, subjectOf(op.name), { filled });
  refresh(op.id);
  return { ok: true, done: "Saved." };
}

export async function recordDecisionAction(_: PilotState, form: FormData): Promise<PilotState> {
  const found = await operatorFor(form);
  if ("error" in found) return found;
  const { session, op } = found;
  const decision = text(form, "decision");
  const [on, note] = [text(form, "on"), text(form, "note")];
  const now = getClock().now();
  if (decision !== "yes" && decision !== "no") return { error: "Choose yes or no." };
  if (!isDay(on) || on > isoOfDay(localDayOf(now))) return { error: "The day they said it: a date, not in the future." };
  if (note.length < 5 || note.length > 1000) return { error: "Say who said it, and anything they said with it." };
  await savePilotRecord(op.id, { decision, decisionOn: on, decisionNote: note }, session.member.displayName, now);
  await logBoth(session, op.id, "pilot.decision_recorded", `${op.name} said ${decision} to paying for Londa, on ${on}. ${note}`, subjectOf(op.name), { decision, on });
  refresh(op.id);
  return { ok: true, done: `Recorded: ${decision}.` };
}

export async function countPilotAction(_: PilotState, form: FormData): Promise<PilotState> {
  const found = await operatorFor(form);
  if ("error" in found) return found;
  const { session, op } = found;
  // The counting runs as the operator's own work and hands back numbers. No player is read on Londa's side.
  const figures = await countPilotFor(op.id, getClock().now());
  await logBoth(session, op.id, "pilot.counted", `Counted ${op.name}'s pilot again: weeks scored, flags judged, results, packs. Counts only, no player.`, subjectOf(op.name), { weeks: figures.weeks.scored, imports: figures.imports.committed });
  refresh(op.id);
  return { ok: true, done: "Counted." };
}

export async function keepTemplateAction(_: PilotState, form: FormData): Promise<PilotState> {
  const found = await operatorFor(form);
  if ("error" in found) return found;
  const { session, op } = found;
  const kind = text(form, "kind");
  const note = text(form, "note");
  if (!isFileKind(kind)) return { error: "No such kind of file." };
  if (!op.sourcePlatform) return { error: `Nobody at ${op.name} has said which platform its files come from. Its admin names it on Imports.` };
  if (note.length > 300) return { error: "Keep the note under 300 characters." };
  const { figures } = await getPilotFigures(op.id);
  const held = figures.mappings.find((m) => m.kind === kind);
  if (!held) return { error: `${op.name} has no matched ${KIND_LABEL[kind].toLowerCase()} file in the newest count. Count again, then try.` };
  await keepTemplate({ platformName: op.sourcePlatform, kind, mapping: held.mapping, reading: held.reading, note: note || null, by: session.member.displayName, now: getClock().now() });
  const columns = Object.values(held.mapping).filter(Boolean).length;
  await logBoth(
    session, op.id, "template.kept",
    `Kept ${op.name}'s ${KIND_LABEL[kind].toLowerCase()} mapping as the template for ${op.sourcePlatform}: ${columns} column names and how their values are written. No row of any file.`,
    { type: "template", id: `${op.sourcePlatform} ${kind}` }, { platform: op.sourcePlatform, kind, columns },
  );
  refresh(op.id);
  revalidatePath("/platform/pilots/templates");
  return { ok: true, done: "Kept as a template." };
}

export async function removeTemplateAction(_: PilotState, form: FormData): Promise<PilotState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const id = text(form, "id");
  const gone = isId(id) ? await removeTemplate(id) : null;
  if (!gone) return { error: "No such template." };
  await logAccess({
    orgId: who.session.org.id, actor: who.session.member, action: "template.removed", subject: { type: "template", id: `${gone.platformName} ${gone.kind}` },
    reason: `Removed the ${gone.kind} template for ${gone.platformName}. Operators already matched keep their own mapping.`,
  });
  revalidatePath("/platform/pilots/templates");
  return { ok: true, done: "Removed." };
}

export async function saveWordingAction(_: PilotState, form: FormData): Promise<PilotState> {
  const who = await platformOwner("platform.operators");
  if ("error" in who) return who;
  const languageId = text(form, "languageId");
  const language = LANGUAGES.find((l) => l.id === languageId && l.id !== "en");
  if (!language) return { error: "No such language. English is shipped with Londa and is not changed here." };
  const wording: Wording = {};
  for (const key of WORDING_KEYS) {
    const value = text(form, key);
    if (value) wording[key] = value;
  }
  const reviewer = text(form, "reviewer");
  const reviewedOn = text(form, "reviewedOn");
  const wantInUse = text(form, "inUse") === "on";
  const now = getClock().now();
  if (reviewer.length > 120) return { error: "The reviewer's name is too long." };
  if (reviewedOn && (!isDay(reviewedOn) || reviewedOn > isoOfDay(localDayOf(now)))) return { error: "The day it was reviewed: a date, not in the future." };

  // What is typed must be sound even as a draft: a part in braces that cannot be filled is refused now, not at a player's page.
  const troubles = wordingTroubles(wording);
  const typed = WORDING_KEYS.filter((k) => wording[k]);
  const wrong = typed.find((k) => troubles[k]);
  if (wrong) return { error: `${wrong === "safer" ? "The safer-gambling message" : `The draft for ${wrong}`}: ${troubles[wrong]}` };
  if (wantInUse) {
    const missing = WORDING_KEYS.filter((k) => !wording[k]);
    if (missing.length > 0) return { error: `${language.label} cannot be used yet. Still to write: ${missing.map((k) => (k === "safer" ? "the safer-gambling message" : k)).join(", ")}.` };
    if (reviewer.length < 3 || !reviewedOn) return { error: `${language.label} cannot be used until a first-language speaker has reviewed the wording. Name them and give the day.` };
  }

  const before = (await loadLanguages()).find((l) => l.id === languageId);
  await saveWording({ languageId, wording, reviewer: reviewer || null, reviewedOn: reviewedOn || null, inUse: wantInUse, by: who.session.member.displayName, now });
  const entry = { orgId: who.session.org.id, actor: who.session.member, subject: { type: "language", id: language.label } };
  await logAccess({ ...entry, action: "wording.saved", reason: `Saved ${language.label} wording: ${typed.length} of ${WORDING_KEYS.length} texts.${reviewer ? ` Reviewer: ${reviewer}.` : " No reviewer named."}`, meta: { texts: typed } });
  if (wantInUse && !before?.inUse) await logAccess({ ...entry, action: "wording.in_use", reason: `${language.label} is in use. Reviewed by ${reviewer} on ${reviewedOn}. Staff at every operator can now copy drafts in it.` });
  if (!wantInUse && before?.inUse) await logAccess({ ...entry, action: "wording.withdrawn", reason: `${language.label} is out of use. No draft is offered in it until it is brought back.` });
  for (const path of ["/platform/pilots/wording", "/rules"]) revalidatePath(path);
  return { ok: true, done: wantInUse ? `${language.label} is in use.` : `Saved. ${language.label} is not in use.` };
}

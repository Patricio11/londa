"use server";

// Plans and billing, kept by the platform owner (ROADMAP.md Phase 15): Londa's own details, the
// plans and whether operators see them, each operator's pilot and terms, and its invoices. Every
// change is in Londa's audit log, and what touches an operator is in the operator's too.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAccess } from "@/lib/audit/logAccess";
import { changeDraft, draftInvoice, getInvoice, invoicesOf, issueInvoice, markPaid, markUnpaid, removeDraft, voidInvoice } from "@/lib/billing/invoices";
import { getConfig, getPlan, getStanding, listPlans, movePilotEnd, restore, saveBuyer, saveConfig, savePlan, setPaying, setPlansShown, setReadOnly, startPilot } from "@/lib/billing/store";
import {
  BUYER_FIELDS, centsOf, daysWords, invoiceEmail, isVatRegistered, type Line, LONDA_FIELDS, missingBuyer, missingToInvoice, money, monthLines, percentWords, pilotEnd, type Plan, planTrouble, rangeWords, sumsOf,
} from "@/lib/billing/words";
import { getClock } from "@/lib/clock";
import { sendEmail } from "@/lib/email/send";
import { formatDayWithYear } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { isId } from "@/lib/ids";
import { siteOrigin } from "@/lib/origin";
import { parseMonth } from "@/lib/pack/month";
import { getOperator, staffOf } from "@/lib/platform/operators";
import { logBoth, platformOwner } from "@/lib/platform/owner";
import { dayFromIso, localDayOf, startOfLocalDay } from "@/lib/week";

export interface BillingState {
  ok?: boolean;
  error?: string;
  done?: string;
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const whole = (v: string, min: number, max: number): number | null => (/^\d{1,6}$/.test(v) && Number(v) >= min && Number(v) <= max ? Number(v) : null);
const by = (session: { member: { displayName: string } }) => session.member.displayName;
const subjectOf = (name: string) => ({ type: "operator", id: name });

// ---- Londa's own details -----------------------------------------------------------------------

export async function saveLondaAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const details: Record<string, string> = {};
  for (const f of LONDA_FIELDS) {
    const v = text(form, f.id);
    if (v.length > 300) return { error: `${f.label} is too long.` };
    if (v) details[f.id] = v;
  }
  const pilotDays = whole(text(form, "pilotDays"), 1, 365);
  if (pilotDays === null) return { error: "Days a pilot runs: a whole number from 1 to 365." };
  const termsTyped = text(form, "termsDays");
  const termsDays = termsTyped === "" ? null : whole(termsTyped, 0, 120);
  if (termsTyped !== "" && termsDays === null) return { error: "Days to pay: a whole number from 0 to 120, or empty." };
  const vatTyped = text(form, "vat").replace("%", "").replace(",", ".").trim();
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(vatTyped)) return { error: "VAT: a percentage, such as 15." };
  const vatBp = Math.round(Number(vatTyped) * 100);

  const before = await getConfig();
  const changed: string[] = LONDA_FIELDS.filter((f) => (before.details[f.id] ?? "") !== (details[f.id] ?? "")).map((f) => f.label);
  if (before.pilotDays !== pilotDays) changed.push(`Days a pilot runs (${before.pilotDays} to ${pilotDays})`);
  if (before.termsDays !== termsDays) changed.push(`Days to pay (${before.termsDays ?? "not set"} to ${termsDays ?? "not set"})`);
  if (before.vatBp !== vatBp) changed.push(`VAT (${percentWords(before.vatBp)} to ${percentWords(vatBp)})`);
  if (changed.length === 0 && before.updatedAt) return { done: "Nothing was changed." };
  const now = getClock().now();
  await saveConfig({ details, pilotDays, termsDays, vatBp, by: by(who.session), now });
  await logAccess({
    orgId: who.session.org.id, actor: who.session.member, action: "billing.config_saved", subject: { type: "platform", id: "Londa's details" },
    reason: `Londa's details were saved. Changed: ${changed.join(", ") || "nothing"}.`, meta: { changed },
  });
  revalidatePath("/platform/billing/londa");
  const missing = missingToInvoice({ ...before, details, termsDays });
  return { ok: true, done: missing.length === 0 ? "Saved. Londa can issue invoices." : `Saved. Still needed before an invoice can be issued: ${missing.join(", ")}.` };
}

// ---- Plans -------------------------------------------------------------------------------------

export async function savePlanAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const id = text(form, "id");
  const existing = id ? (isId(id) ? await getPlan(id) : null) : null;
  if (id && !existing) return { error: "That plan does not exist." };
  const name = text(form, "name");
  if (name.length < 2 || name.length > 40) return { error: "Give the plan a name, up to 40 characters." };
  const minPlayers = whole(text(form, "from").replace(/\s/g, ""), 0, 999_999);
  if (minPlayers === null) return { error: "Active players, from: a whole number. Nought for the smallest plan." };
  const toTyped = text(form, "to").replace(/\s/g, "");
  const maxPlayers = toTyped === "" ? null : whole(toTyped, 1, 999_999);
  if (toTyped !== "" && maxPlayers === null) return { error: "Active players, up to: a whole number, or empty for no upper end." };
  if (maxPlayers !== null && maxPlayers <= minPlayers) return { error: "The upper end must be above where the plan starts." };
  const monthlyCents = centsOf(text(form, "monthly"));
  if (monthlyCents === null || monthlyCents <= 0) return { error: "A month, before VAT: an amount in rands, such as 15000." };
  const status = text(form, "status") as Plan["status"];
  if (!["draft", "live", "retired"].includes(status)) return { error: "Choose whether it is a draft, live or retired." };

  const all = await listPlans();
  const config = await getConfig();
  if (all.some((p) => p.id !== id && p.status !== "retired" && p.name.toLowerCase() === name.toLowerCase())) return { error: "Another plan has that name." };
  const after = [...all.filter((p) => p.id !== id), { id: id || "new", name, minPlayers, maxPlayers, monthlyCents, status }];
  if (status === "live") {
    const trouble = planTrouble(after);
    if (trouble.length > 0) return { error: `It cannot go live like this. ${trouble.join(" ")}` };
  } else if (config.plansShown) {
    // Shown to operators, the live plans must still make sense with this one taken out.
    const trouble = planTrouble(after);
    if (after.every((p) => p.status !== "live")) return { error: "Operators are shown the plans. Hide them first, or leave one live." };
    if (trouble.length > 0) return { error: `Operators are shown the plans, and without this one: ${trouble.join(" ")} Hide them first.` };
  }
  const now = getClock().now();
  await savePlan({ id: id || null, name, minPlayers, maxPlayers, monthlyCents, status, by: by(who.session), now });
  await logAccess({
    orgId: who.session.org.id, actor: who.session.member, action: "plan.saved", subject: { type: "plan", id: name },
    reason: `${existing ? "Plan changed" : "Plan added"}: ${name}, ${rangeWords({ minPlayers, maxPlayers }).toLowerCase()} active players, ${money(monthlyCents)} a month before VAT, ${status}.`,
    meta: { before: existing, after: { name, minPlayers, maxPlayers, monthlyCents, status } },
  });
  revalidatePath("/platform/billing/plans");
  return { ok: true };
}

export async function showPlansAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const shown = text(form, "shown") === "yes";
  const config = await getConfig();
  if (config.plansShown === shown) return { done: shown ? "They are shown already." : "They are hidden already." };
  if (shown) {
    const plans = await listPlans();
    if (plans.every((p) => p.status !== "live")) return { error: "No plan is live. Make the plans live first: a draft is never shown." };
    const trouble = planTrouble(plans);
    if (trouble.length > 0) return { error: trouble.join(" ") };
  }
  await setPlansShown(shown, by(who.session), getClock().now());
  await logAccess({
    orgId: who.session.org.id, actor: who.session.member, action: shown ? "plans.shown" : "plans.hidden", subject: { type: "platform", id: "Plans" },
    reason: shown ? "Operators are now shown the plans and their prices." : "The plans and their prices are hidden from operators.",
  });
  revalidatePath("/platform/billing/plans");
  return { ok: true, done: shown ? "Operators now see the live plans on their Billing page." : "Hidden. No operator sees a plan or a price." };
}

// ---- An operator's pilot and terms -------------------------------------------------------------

export async function startPilotAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  if (op.status === "closed") return { error: "It has left Londa." };
  if (await getStanding(op.id)) return { error: "It has terms already. Change those instead." };
  const first = text(form, "first");
  if (!isDay(first)) return { error: "Choose the pilot's first day." };
  const days = whole(text(form, "days"), 1, 365);
  if (days === null) return { error: "How many days: a whole number from 1 to 365." };
  const now = getClock().now();
  const firstDay = dayFromIso(first);
  const endsAt = pilotEnd(firstDay, days);
  if (endsAt <= now) return { error: "That pilot would be over already." };
  await startPilot(op.id, { startsAt: startOfLocalDay(firstDay), endsAt, by: by(who.session), now });
  const last = formatDayWithYear(firstDay + days - 1);
  await logBoth(who.session, op.id, "pilot.started", `A pilot of ${daysWords(days)}, free of charge, from ${formatDayWithYear(firstDay)} to the end of ${last}. After that Londa is read-only until terms are agreed. Nothing is deleted.`, subjectOf(op.name), { first, days, endsAt: endsAt.toISOString() });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true };
}

export async function extendPilotAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  const standing = await getStanding(op.id);
  const wasPilot = standing?.stage === "pilot" || (standing?.stage === "read_only" && standing.pilotEndsAt !== null && standing.monthlyCents === null);
  if (!standing || !wasPilot || !standing.pilotEndsAt) return { error: "It is not on a pilot." };
  const last = text(form, "last");
  if (!isDay(last)) return { error: "Choose the pilot's new last day." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say why. The operator reads this." };
  const now = getClock().now();
  const lastDay = dayFromIso(last);
  if (lastDay < localDayOf(now)) return { error: "The new last day is in the past. To end the pilot now, make the operator read-only." };
  const endsAt = startOfLocalDay(lastDay + 1);
  await movePilotEnd(op.id, { endsAt, by: by(who.session), now });
  const back = standing.stage === "read_only" ? " It was read-only and works in full again." : "";
  await logBoth(who.session, op.id, "pilot.extended", `The pilot now runs to the end of ${formatDayWithYear(lastDay)} (it was ${formatDayWithYear(localDayOf(standing.pilotEndsAt) - 1)}).${back} ${note}`, subjectOf(op.name), { from: standing.pilotEndsAt.toISOString(), to: endsAt.toISOString() });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true };
}

export async function setPayingAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  if (op.status === "closed") return { error: "It has left Londa." };
  const planId = text(form, "plan");
  const plan = planId && planId !== "none" ? (isId(planId) ? await getPlan(planId) : null) : null;
  if (planId && planId !== "none" && !plan) return { error: "That plan does not exist." };
  if (plan && plan.status === "retired") return { error: "That plan is retired." };
  const typed = text(form, "monthly");
  const monthlyCents = typed === "" ? (plan?.monthlyCents ?? null) : centsOf(typed);
  if (monthlyCents === null || monthlyCents <= 0) return { error: plan ? "The month's price: an amount in rands, or empty for the plan's own price." : "With no plan chosen, type the month's price in rands." };
  const discountTyped = text(form, "discount");
  const discountPercent = discountTyped === "" ? null : whole(discountTyped, 1, 100);
  if (discountTyped !== "" && discountPercent === null) return { error: "The discount: a whole percentage from 1 to 100, or empty." };
  const untilTyped = text(form, "until");
  if (untilTyped !== "" && !parseMonth(untilTyped)) return { error: "The discount's last month: as 2027-11, or empty for no end." };
  if (untilTyped !== "" && discountPercent === null) return { error: "A last month was given for a discount, with no discount." };
  const feeTyped = text(form, "setup");
  const setupFeeCents = feeTyped === "" ? null : centsOf(feeTyped);
  if (feeTyped !== "" && (setupFeeCents === null || setupFeeCents <= 0)) return { error: "The setup fee: an amount in rands, or empty for none." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say what was agreed, and with whom. The operator reads this." };

  const before = await getStanding(op.id);
  const now = getClock().now();
  await setPaying(op.id, { planId: plan?.id ?? null, monthlyCents, discountPercent, discountUntil: untilTyped || null, setupFeeCents, by: by(who.session), now });
  const words = [
    `${money(monthlyCents)} a month before VAT${plan ? `, on the ${plan.name} plan` : ""}`,
    ...(discountPercent ? [`less ${discountPercent}%${untilTyped ? ` to ${parseMonth(untilTyped)!.label}` : ""}`] : []),
    ...(setupFeeCents ? [`a setup fee of ${money(setupFeeCents)}, once`] : []),
  ].join(", ");
  const was = before?.stage === "read_only" ? " It was read-only and works in full again." : before?.stage === "pilot" ? " The pilot is over." : "";
  await logBoth(who.session, op.id, "billing.terms_set", `Terms: ${words}. Paid by EFT against an invoice.${was} ${note}`, subjectOf(op.name), { planId: plan?.id ?? null, monthlyCents, discountPercent, discountUntil: untilTyped || null, setupFeeCents, was: before?.stage ?? null });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true };
}

export async function makeReadOnlyAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  if (op.status === "closed") return { error: "It has left Londa." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say why. The operator reads this on every screen." };
  const standing = await getStanding(op.id);
  if (standing?.stage === "read_only") return { error: "It is read-only already." };
  await setReadOnly(op.id, { reason: note, by: by(who.session), now: getClock().now() });
  await logBoth(who.session, op.id, "billing.read_only", `Made read-only. Everything can still be read and downloaded, and nothing is deleted. ${note}`, subjectOf(op.name), { was: standing?.stage ?? null });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true };
}

export async function restoreAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say why. The operator reads this." };
  const standing = await getStanding(op.id);
  if (standing?.stage !== "read_only") return { error: "It is not read-only." };
  const to = await restore(op.id, { by: by(who.session), now: getClock().now() });
  await logBoth(who.session, op.id, "billing.restored", `Works in full again${to === "paying" ? ", on the terms agreed" : ", with no terms set"}. ${note}`, subjectOf(op.name), { to });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true };
}

export async function saveBuyerAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  const buyer: Record<string, string> = {};
  for (const f of BUYER_FIELDS) {
    const v = text(form, f.id);
    if (v.length > 300) return { error: `${f.label} is too long.` };
    if (v) buyer[f.id] = v;
  }
  if (buyer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email)) return { error: "That email address does not look right." };
  if (!(await saveBuyer(op.id, { buyer, by: by(who.session), now: getClock().now() }))) return { error: "Start its pilot or set its terms first." };
  await logBoth(who.session, op.id, "billing.buyer_saved", `Who Londa invoices at ${op.name} was saved: ${buyer.legalName ?? "no company name yet"}.`, subjectOf(op.name), { fields: Object.keys(buyer) });
  revalidatePath(`/platform/operators/${op.id}`);
  return { ok: true };
}

// ---- Invoices ----------------------------------------------------------------------------------

export async function draftInvoiceAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const op = await getOperator(text(form, "id"));
  if (!op) return { error: "That operator does not exist." };
  const standing = await getStanding(op.id);
  if (!standing) return { error: "Start its pilot or set its terms first." };
  const periodTyped = text(form, "period");
  const month = periodTyped === "none" ? null : parseMonth(periodTyped);
  if (periodTyped !== "none" && !month) return { error: "Choose the month it is for." };
  const held = await invoicesOf(op.id);
  let lines: Line[] = [];
  if (month) {
    if (standing.monthlyCents === null) return { error: "It has no monthly price agreed. Set its terms first, or draw up an invoice for something else." };
    if (held.some((i) => i.period === month.id && i.status !== "void")) return { error: `There is an invoice for ${month.label} already.` };
    const plan = standing.planId ? await getPlan(standing.planId) : null;
    // The setup fee goes on the operator's first invoice, once. Any invoice that still stands means it has been asked for.
    const feeCharged = held.some((i) => i.status !== "void");
    lines = monthLines(standing, month, { planName: plan?.name ?? null, withSetupFee: !feeCharged });
  }
  const config = await getConfig();
  const now = getClock().now();
  const id = await draftInvoice(op.id, { period: month?.id ?? null, lines, sums: sumsOf(lines, config.vatBp, isVatRegistered(config)), by: by(who.session), now });
  // A draft is Londa's own working paper: the operator is told nothing until it is issued.
  await logAccess({
    orgId: who.session.org.id, actor: who.session.member, action: "invoice.drafted", subject: { type: "invoice", id },
    reason: `An invoice to ${op.name} was drawn up${month ? ` for ${month.label}` : ""}. It is a draft: the operator does not see it.`, meta: { operator: op.id, period: month?.id ?? null },
  });
  redirect(`/platform/billing/invoices/${id}`);
}

async function draftOf(id: string) {
  const invoice = isId(id) ? await getInvoice(id) : null;
  const op = invoice ? await getOperator(invoice.orgId) : null;
  return invoice && op ? { invoice, op } : null;
}

export async function changeDraftAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const found = await draftOf(text(form, "invoice"));
  if (!found) return { error: "That invoice does not exist." };
  if (found.invoice.status !== "draft") return { error: "It has been issued. An issued invoice is not changed: void it and draw up another." };
  const lines: Line[] = [];
  for (let i = 0; i < 8; i++) {
    const words = text(form, `text${i}`);
    const amount = text(form, `amount${i}`);
    if (!words && !amount) continue;
    if (words.length < 2 || words.length > 160) return { error: `Line ${i + 1}: say what it is for, up to 160 characters.` };
    const cents = centsOf(amount);
    if (cents === null || cents === 0) return { error: `Line ${i + 1}: an amount in rands. A discount is typed with a minus.` };
    lines.push({ text: words, cents });
  }
  const config = await getConfig();
  if (!(await changeDraft(found.invoice.id, { lines, sums: sumsOf(lines, config.vatBp, isVatRegistered(config)) }))) return { error: "It is no longer a draft." };
  await logAccess({
    orgId: who.session.org.id, actor: who.session.member, action: "invoice.changed", subject: { type: "invoice", id: found.invoice.id },
    reason: `The draft invoice to ${found.op.name} was changed: ${lines.length} ${lines.length === 1 ? "line" : "lines"}.`, meta: { before: found.invoice.lines, after: lines },
  });
  revalidatePath(`/platform/billing/invoices/${found.invoice.id}`);
  return { ok: true, done: "Saved." };
}

export async function removeDraftAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const found = await draftOf(text(form, "invoice"));
  if (!found) return { error: "That invoice does not exist." };
  if (!(await removeDraft(found.invoice.id))) return { error: "It has been issued. An issued invoice is never removed: void it." };
  await logAccess({
    orgId: who.session.org.id, actor: who.session.member, action: "invoice.removed", subject: { type: "invoice", id: found.invoice.id },
    reason: `The draft invoice to ${found.op.name} was thrown away. It was never issued.`, meta: { lines: found.invoice.lines },
  });
  redirect(`/platform/operators/${found.op.id}`);
}

export async function issueInvoiceAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const found = await draftOf(text(form, "invoice"));
  if (!found) return { error: "That invoice does not exist." };
  const { invoice, op } = found;
  if (invoice.status !== "draft") return { error: "It has been issued already." };
  const due = text(form, "due");
  const now = getClock().now();
  if (!isDay(due) || dayFromIso(due) < localDayOf(now)) return { error: "Choose the last day to pay: today or later." };
  const config = await getConfig();
  const missing = missingToInvoice(config);
  if (missing.length > 0) return { error: `Londa's own details are not complete: ${missing.join(", ")}. Fill them in under Londa's details.` };
  const standing = await getStanding(op.id);
  const lacking = missingBuyer(standing?.buyer ?? {});
  if (lacking.length > 0) return { error: `Who is invoiced at ${op.name} is not complete: ${lacking.join(", ")}. Fill it in on the operator's page.` };
  if (invoice.lines.length === 0) return { error: "It has no lines." };
  // The sums are worked out again at this moment, from Londa's VAT standing as it is now.
  const sums = sumsOf(invoice.lines, config.vatBp, isVatRegistered(config));
  if (sums.totalCents <= 0) return { error: "Its total is not above nought." };
  await changeDraft(invoice.id, { lines: invoice.lines, sums });
  const number = await issueInvoice(invoice.id, { seller: config.details, buyer: standing!.buyer, dueDay: due, by: by(who.session), now });
  if (!number) return { error: "It has been issued already." };

  const origin = await siteOrigin();
  const dueWords = formatDayWithYear(dayFromIso(due));
  const admins = (await staffOf(op.id)).filter((m) => m.email && can(m.roles, "team_and_settings.manage"));
  const to = new Map<string, string>(admins.map((a) => [a.email!.toLowerCase(), a.displayName]));
  const accounts = standing!.buyer.email?.toLowerCase();
  if (accounts && !to.has(accounts)) to.set(accounts, standing!.buyer.legalName ?? op.name);
  for (const [address, name] of to) {
    await sendEmail({ to: address, ...invoiceEmail({ operator: op.name, name, number, total: money(sums.totalCents), due: dueWords, origin, id: invoice.id }), purpose: "billing" });
  }
  await logBoth(who.session, op.id, "invoice.issued", `Invoice ${number} was issued to ${op.name}: ${money(sums.totalCents)}${sums.vatCents > 0 ? `, of which VAT ${money(sums.vatCents)}` : ""}, to be paid by EFT by ${dueWords}. ${to.size} ${to.size === 1 ? "person was" : "people were"} told.`, { type: "invoice", id: number }, { invoice: invoice.id, totalCents: sums.totalCents, vatCents: sums.vatCents, due, told: to.size });
  revalidatePath(`/platform/billing/invoices/${invoice.id}`);
  return { ok: true };
}

export async function markPaidAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const found = await draftOf(text(form, "invoice"));
  if (!found) return { error: "That invoice does not exist." };
  const { invoice, op } = found;
  if (invoice.status !== "issued") return { error: invoice.status === "paid" ? "It is marked paid already." : "Only an issued invoice can be paid." };
  const paid = text(form, "paid");
  const now = getClock().now();
  if (!isDay(paid) || dayFromIso(paid) > localDayOf(now)) return { error: "The day the money arrived: today or earlier." };
  const note = text(form, "note");
  if (note.length < 3) return { error: "Say what the bank statement showed: the reference and the amount." };
  if (!(await markPaid(invoice.id, { paidDay: paid, note, by: by(who.session) }))) return { error: "It could not be marked paid." };
  await logBoth(who.session, op.id, "invoice.paid", `Invoice ${invoice.number} (${money(invoice.totalCents)}) was paid on ${formatDayWithYear(dayFromIso(paid))}. On the statement: ${note}`, { type: "invoice", id: invoice.number! }, { invoice: invoice.id, paid });
  revalidatePath(`/platform/billing/invoices/${invoice.id}`);
  return { ok: true };
}

export async function markUnpaidAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const found = await draftOf(text(form, "invoice"));
  if (!found) return { error: "That invoice does not exist." };
  const { invoice, op } = found;
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say why the payment is taken back. The operator reads this." };
  if (!(await markUnpaid(invoice.id))) return { error: "It is not marked paid." };
  await logBoth(who.session, op.id, "invoice.unpaid", `Invoice ${invoice.number} is no longer marked paid. ${note}`, { type: "invoice", id: invoice.number! }, { invoice: invoice.id, was: { paidDay: invoice.paidDay, paidNote: invoice.paidNote } });
  revalidatePath(`/platform/billing/invoices/${invoice.id}`);
  return { ok: true };
}

export async function voidInvoiceAction(_: BillingState, form: FormData): Promise<BillingState> {
  const who = await platformOwner("platform.billing");
  if ("error" in who) return who;
  const found = await draftOf(text(form, "invoice"));
  if (!found) return { error: "That invoice does not exist." };
  const { invoice, op } = found;
  const note = text(form, "note");
  if (note.length < 10) return { error: "Say why it is void. The operator reads this." };
  if (invoice.status === "paid") return { error: "It is marked paid. Take the payment back first, if it was recorded by mistake." };
  if (!(await voidInvoice(invoice.id, { reason: note, now: getClock().now() }))) return { error: "Only an issued invoice can be made void. A draft is thrown away instead." };
  await logBoth(who.session, op.id, "invoice.void", `Invoice ${invoice.number} (${money(invoice.totalCents)}) is void and is not to be paid. Its number is not used again. ${note}`, { type: "invoice", id: invoice.number! }, { invoice: invoice.id });
  revalidatePath(`/platform/billing/invoices/${invoice.id}`);
  return { ok: true };
}

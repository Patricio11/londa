// Plans and billing in words and sums (ROADMAP.md Phase 15). Pure: nothing here reads the
// database, so every sum on an invoice and every sentence about a pilot can be tested by itself.
// Money is whole cents, never a fraction.

import { formatCount, formatDayWithYear, formatRands } from "@/lib/format";
import { monthOf, parseMonth, type Month } from "@/lib/pack/month";
import { type LocalDay, localDayOf, startOfLocalDay } from "@/lib/week";

export type Stage = "pilot" | "paying" | "read_only";

/** Where an operator stands, as the database holds it. */
export interface Standing {
  stage: Stage;
  pilotStartedAt: Date | null;
  pilotEndsAt: Date | null;
  pilotReminded: number | null;
  planId: string | null;
  monthlyCents: number | null;
  discountPercent: number | null;
  discountUntil: string | null;
  setupFeeCents: number | null;
  payingSince: Date | null;
  readOnlyAt: Date | null;
  readOnlyReason: string | null;
  stageBefore: string | null;
  buyer: Record<string, string>;
  changedAt: Date;
  changedBy: string;
}

export const STAGE_WORDS: Record<Stage, string> = { pilot: "On the pilot", paying: "Paying", read_only: "Read-only" };

/** What Londa needs to know about itself before it can invoice anyone. */
export const LONDA_FIELDS = [
  { id: "legalName", label: "Company name", hint: "As registered.", needed: true },
  { id: "registration", label: "Company registration number", hint: "", needed: true },
  { id: "vatNumber", label: "VAT number", hint: "Leave empty while the company is not registered for VAT. Invoices then carry no VAT.", needed: false },
  { id: "address", label: "Address", hint: "As it should read on an invoice.", needed: true },
  { id: "email", label: "Email for accounts", hint: "Where an operator writes about an invoice.", needed: true },
  { id: "phone", label: "Phone", hint: "", needed: false },
  { id: "bankName", label: "Bank", hint: "", needed: true },
  { id: "bankHolder", label: "Account holder", hint: "", needed: true },
  { id: "bankAccount", label: "Account number", hint: "", needed: true },
  { id: "bankBranch", label: "Branch code", hint: "", needed: true },
  { id: "bankType", label: "Account type", hint: "For example: business cheque account.", needed: false },
] as const;
export type LondaField = (typeof LONDA_FIELDS)[number]["id"];

/** Who is invoiced at an operator. */
export const BUYER_FIELDS = [
  { id: "legalName", label: "Company name", hint: "As it should read on an invoice.", needed: true },
  { id: "registration", label: "Company registration number", hint: "", needed: false },
  { id: "vatNumber", label: "VAT number", hint: "", needed: false },
  { id: "address", label: "Address", hint: "", needed: true },
  { id: "email", label: "Email for invoices", hint: "Told when an invoice is issued, with the operator's admins.", needed: false },
] as const;

export interface LondaConfig {
  details: Record<string, string>;
  pilotDays: number;
  termsDays: number | null;
  vatBp: number;
  plansShown: boolean;
  updatedAt: Date | null;
  updatedBy: string | null;
}

/** What is still to be filled in before an invoice can be issued, in the owner's words. */
export function missingToInvoice(config: LondaConfig): string[] {
  const out: string[] = LONDA_FIELDS.filter((f) => f.needed && !config.details[f.id]?.trim()).map((f) => f.label);
  if (config.termsDays === null) out.push("Days to pay");
  return out;
}

export function missingBuyer(buyer: Record<string, string>): string[] {
  return BUYER_FIELDS.filter((f) => f.needed && !buyer[f.id]?.trim()).map((f) => f.label);
}

export const isVatRegistered = (config: LondaConfig): boolean => Boolean(config.details.vatNumber?.trim());

/** "15%" or "15.5%". */
export function percentWords(bp: number): string {
  return `${String(bp / 100).replace(/\.0+$/, "")}%`;
}

// ---- The pilot ---------------------------------------------------------------------------------

/** The pilot's last moment: the end of its last day, South African time. */
export const pilotEnd = (firstDay: LocalDay, days: number): Date => startOfLocalDay(firstDay + days);
/** The last full day of a pilot that ends at `endsAt`. */
export const lastDayOf = (endsAt: Date): LocalDay => localDayOf(endsAt) - 1;
/** Whole days still to go, counting today. Nought or less: it has ended. */
export const daysLeft = (endsAt: Date, now: Date): number => (now >= endsAt ? 0 : lastDayOf(endsAt) - localDayOf(now) + 1);

/** A reminder is written once at each of these many days before the pilot's last day is over. */
export const REMIND_AT = [14, 7, 1] as const;

/** The reminder now due, if any: the smallest mark reached that has not been written yet. */
export function reminderDue(endsAt: Date, now: Date, reminded: number | null): number | null {
  const left = daysLeft(endsAt, now);
  if (left <= 0) return null;
  const reached = REMIND_AT.filter((d) => left <= d);
  if (reached.length === 0) return null;
  const mark = Math.min(...reached);
  return reminded !== null && reminded <= mark ? null : mark;
}

export const daysWords = (n: number): string => (n === 1 ? "1 day" : `${formatCount(n)} days`);

/** One sentence on where the operator stands, for the operator and for the owner. */
export function standingWords(s: Standing | null, now: Date): string {
  if (!s) return "No terms have been set yet.";
  if (s.stage === "pilot" && s.pilotEndsAt) {
    const left = daysLeft(s.pilotEndsAt, now);
    const last = formatDayWithYear(lastDayOf(s.pilotEndsAt));
    return left > 0 ? `On the pilot, free of charge, until the end of ${last}: ${daysWords(left)} to go.` : `The pilot ended on ${last}.`;
  }
  if (s.stage === "paying") return "Paying by the month, by EFT against an invoice.";
  return `Read-only${s.readOnlyAt ? ` since ${formatDayWithYear(localDayOf(s.readOnlyAt))}` : ""}. ${s.readOnlyReason ?? ""}`.trim();
}

/** What read-only means, said the same way everywhere. */
export const READ_ONLY_MEANS =
  "Everything already here can be read and downloaded: the lists, each player's record, the evidence packs and the audit log. A pack that is there can still be signed, and a system asking whether a player may be promoted to is still answered. Nothing new comes in or goes out: no import, no promo list, no work recorded, no change to rules, team or settings. Nothing is deleted.";

export function pilotReminderEmail(o: { operator: string; name: string; endsAt: Date; now: Date; origin: string | null }): { subject: string; body: string } {
  const left = daysLeft(o.endsAt, o.now);
  const last = formatDayWithYear(lastDayOf(o.endsAt));
  return {
    subject: `${o.operator}: the Londa pilot ends in ${daysWords(left)}`,
    body: [
      `Hello ${o.name},`,
      "",
      `The pilot of Londa at ${o.operator} runs until the end of ${last}. That is ${daysWords(left)} from now.`,
      "",
      "When it ends, Londa becomes read-only until terms are agreed. " + READ_ONLY_MEANS,
      "",
      "To carry on without a break, or to ask for more time, answer this email or speak to your contact at Londa.",
      ...(o.origin ? ["", `${o.origin}/billing`] : []),
    ].join("\n"),
  };
}

export function pilotEndedEmail(o: { operator: string; name: string; endsAt: Date; origin: string | null }): { subject: string; body: string } {
  return {
    subject: `${o.operator}: the Londa pilot has ended. Londa is read-only`,
    body: [
      `Hello ${o.name},`,
      "",
      `The pilot of Londa at ${o.operator} ended on ${formatDayWithYear(lastDayOf(o.endsAt))}. Londa is now read-only.`,
      "",
      READ_ONLY_MEANS,
      "",
      "To carry on, answer this email or speak to your contact at Londa. Everything is as you left it.",
      ...(o.origin ? ["", `${o.origin}/billing`] : []),
    ].join("\n"),
  };
}

// ---- Active players and plans ------------------------------------------------------------------

export interface Plan {
  id: string;
  name: string;
  minPlayers: number;
  maxPlayers: number | null;
  monthlyCents: number;
  status: "draft" | "live" | "retired";
}

export const PLAN_STATUS: Record<Plan["status"], string> = { draft: "Draft", live: "Live", retired: "Retired" };

/** "Up to 20 000", "20 000 to 75 000", "75 000 and more". */
export function rangeWords(p: Pick<Plan, "minPlayers" | "maxPlayers">): string {
  if (p.maxPlayers === null) return `${formatCount(p.minPlayers)} and more`;
  return p.minPlayers <= 0 ? `Up to ${formatCount(p.maxPlayers)}` : `${formatCount(p.minPlayers)} to ${formatCount(p.maxPlayers)}`;
}

/** How many months the average is taken over. */
export const AVERAGE_OVER = 3;
/** A player is active in a month when they placed a bet in this many days to its end. */
export const ACTIVE_DAYS = 30;

/** The average of the newest months counted, at most three, rounded. Null: nothing counted yet. */
export function averageActive(months: ReadonlyArray<{ month: string; activePlayers: number }>): { players: number; over: number } | null {
  const newest = [...months].sort((a, b) => (a.month < b.month ? 1 : -1)).slice(0, AVERAGE_OVER);
  if (newest.length === 0) return null;
  return { players: Math.round(newest.reduce((sum, m) => sum + m.activePlayers, 0) / newest.length), over: newest.length };
}

/** The live plan a number of active players falls in. The upper end belongs to the next plan up. */
export function planFor(plans: readonly Plan[], players: number): Plan | null {
  const live = plans.filter((p) => p.status === "live").sort((a, b) => a.minPlayers - b.minPlayers);
  return live.find((p) => players >= p.minPlayers && (p.maxPlayers === null || players < p.maxPlayers)) ?? null;
}

/** Why a set of plans cannot go live as it stands: a gap or an overlap between them. Empty: it can. */
export function planTrouble(plans: readonly Plan[]): string[] {
  const live = plans.filter((p) => p.status === "live").sort((a, b) => a.minPlayers - b.minPlayers);
  const out: string[] = [];
  live.forEach((p, i) => {
    const next = live[i + 1];
    if (p.maxPlayers !== null && p.maxPlayers <= p.minPlayers) out.push(`${p.name} ends before it starts.`);
    if (!next) return;
    if (p.maxPlayers === null) out.push(`${p.name} has no upper end, and ${next.name} starts above it.`);
    else if (next.minPlayers < p.maxPlayers) out.push(`${p.name} and ${next.name} overlap.`);
    else if (next.minPlayers > p.maxPlayers) out.push(`No plan covers ${formatCount(p.maxPlayers)} to ${formatCount(next.minPlayers)} active players.`);
  });
  return out;
}

// ---- Invoices ----------------------------------------------------------------------------------

export interface Line {
  text: string;
  cents: number;
}

export interface Sums {
  subtotalCents: number;
  vatBp: number;
  vatCents: number;
  totalCents: number;
}

/** VAT is worked out on the subtotal and rounded to the cent, half up. With no VAT number there is none. */
export function sumsOf(lines: readonly Line[], vatBp: number, vatRegistered: boolean): Sums {
  const subtotalCents = lines.reduce((sum, l) => sum + l.cents, 0);
  const bp = vatRegistered ? vatBp : 0;
  const vatCents = Math.floor((subtotalCents * bp + 5000) / 10000);
  return { subtotalCents, vatBp: bp, vatCents, totalCents: subtotalCents + vatCents };
}

/** A discount in whole percent, rounded to the cent. */
export const discountCents = (cents: number, percent: number): number => Math.round((cents * percent) / 100);

/** The lines of a month's invoice from the terms agreed: the month, its discount while it lasts, and the setup fee once. */
export function monthLines(terms: Pick<Standing, "monthlyCents" | "discountPercent" | "discountUntil" | "setupFeeCents">, month: Month, o: { planName: string | null; withSetupFee: boolean }): Line[] {
  const lines: Line[] = [];
  if (o.withSetupFee && terms.setupFeeCents) lines.push({ text: "Setup, once", cents: terms.setupFeeCents });
  if (terms.monthlyCents === null) return lines;
  lines.push({ text: `Londa${o.planName ? `, ${o.planName} plan` : ""}, ${month.label}`, cents: terms.monthlyCents });
  if (terms.discountPercent && (!terms.discountUntil || month.id <= terms.discountUntil)) {
    lines.push({ text: `Less ${terms.discountPercent}%, as agreed${terms.discountUntil ? `, to ${parseMonth(terms.discountUntil)?.label ?? terms.discountUntil}` : ""}`, cents: -discountCents(terms.monthlyCents, terms.discountPercent) });
  }
  return lines;
}

/** "R 15 000.00" */
export const money = (cents: number): string => formatRands(cents, { cents: true });

/** Rands as typed ("15000", "15 000.50", "R15,000") into cents. Null: not an amount. */
export function centsOf(typed: string): number | null {
  const clean = typed.replace(/[Rr\s  ]/g, "").replace(/,(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!/^-?\d{1,9}(\.\d{1,2})?$/.test(clean)) return null;
  const negative = clean.startsWith("-");
  const [rands, part = ""] = clean.replace("-", "").split(".");
  const cents = Number(rands) * 100 + Number(part.padEnd(2, "0"));
  return negative ? -cents : cents;
}

/** The month after a month id. */
export function monthAfter(id: string): Month | null {
  const m = parseMonth(id);
  if (!m) return null;
  return m.month === 12 ? monthOf(m.year + 1, 1) : monthOf(m.year, m.month + 1);
}

export const INVOICE_STATUS: Record<string, string> = { draft: "Draft", issued: "Issued, not paid", paid: "Paid", void: "Void" };

export function invoiceEmail(o: { operator: string; name: string; number: string; total: string; due: string; origin: string | null; id: string }): { subject: string; body: string } {
  return {
    subject: `${o.operator}: invoice ${o.number} from Londa`,
    body: [
      `Hello ${o.name},`,
      "",
      `Invoice ${o.number} for ${o.total} has been issued to ${o.operator}. It is to be paid by EFT by ${o.due}.`,
      "",
      "The invoice, with the bank details and the reference to use, is in Londa under Billing.",
      ...(o.origin ? ["", `${o.origin}/billing/invoices/${o.id}`] : []),
    ].join("\n"),
  };
}

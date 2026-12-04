// Message drafts (ROADMAP.md Phase 8.2). Londa sends nothing: staff copy a draft into their own
// sending tool. A draft exists for each Keep reason, in English. Every other language is an
// empty slot until a first-language speaker is named and has approved the wording.
//
// No draft exists for any Protect reason. The one message for a Protect player is the
// safer-gambling message, whose wording is fixed here and carries the national helpline.
//
// The wording below was written for the sample operator. It has not been through legal review.

import type { KeepSignalId, Values } from "@/lib/engine/types";
import { formatCount, formatDay } from "@/lib/format";

/**
 * The National Responsible Gambling Programme's toll-free counselling line, open day and night.
 * Checked on 2026-12-04 against the National Gambling Board's and the Western Cape Government's pages.
 */
export const HELPLINE = { name: "National Responsible Gambling Programme", number: "0800 006 008" } as const;

export interface Language {
  id: string;
  label: string;
  /** The first-language speaker who approved the wording. Null until one is named. English shipped with Londa. */
  reviewer: string | null;
}

export const LANGUAGES: readonly Language[] = [
  { id: "en", label: "English", reviewer: "Shipped with Londa" },
  { id: "zu", label: "isiZulu", reviewer: null },
  { id: "xh", label: "isiXhosa", reviewer: null },
  { id: "af", label: "Afrikaans", reviewer: null },
  { id: "st", label: "Sesotho", reviewer: null },
];

export const AWAITING_REVIEW = "Awaiting review by a first-language speaker";

/** Every marketing draft ends with this: how to opt out, the age line and the helpline. */
const FOOT = `Reply STOP to opt out. 18+. ${HELPLINE.name} helpline ${HELPLINE.number}.`;

/** Wording by language, then by Keep reason. A language with no reviewer has no wording at all. */
const KEEP_TEXT: Record<string, Record<KeepSignalId, string> | undefined> = {
  en: {
    K1: `Hi from {operator}. It has been {days_since} days since your last bet with us. Your account is open whenever you would like to play again. ${FOOT}`,
    K2: `Hi from {operator}. Thank you for playing with us. If anything about paying in has become harder, our support team can help. ${FOOT}`,
    K3: `Hi from {operator}. A deposit of yours did not go through on {last_failed_day}. If you would like help with it, our support team is here. ${FOOT}`,
    K4: `Hi from {operator}. Congratulations on your recent win. Your account is open whenever you would like to play again. ${FOOT}`,
    K5: `Hi from {operator}. You finished your bonus on {met_day}. Your account is open whenever you would like to play again. ${FOOT}`,
    K6: `Hi from {operator}. We missed you on {market} the last two {weekday}. The next one is coming up. ${FOOT}`,
    K7: `Hi from {operator}. Welcome again. It has been {days_since} days since your first deposit. If you need help getting started, our support team is here. ${FOOT}`,
  },
};

/** The safer-gambling message. Fixed: it is not marketing, carries no offer and no opt-out line, and is the same for every player. */
const SAFER_TEXT: Record<string, string | undefined> = {
  en: `A message from {operator}. We are checking in because your wellbeing matters more than any bet. If gambling is worrying you, free and confidential help is there day and night from the ${HELPLINE.name} on ${HELPLINE.number}. You can also ask us to set a deposit limit, take a break, or close your account at any time.`,
};

const WEEKDAY = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"] as const;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The tokens a reason's values can fill. A token with nothing to fill it is left out, and the draft is then refused. */
export function tokensFor(signalId: KeepSignalId, values: Values, operator: string): Record<string, string> {
  const tokens: Record<string, string> = { operator };
  const set = (name: string, value: string | null) => {
    if (value !== null && value !== "") tokens[name] = value;
  };
  const day = (v: unknown) => (num(v) === null ? null : formatDay(num(v)!));
  if (signalId === "K1" || signalId === "K7") set("days_since", num(values.daysSince) === null ? null : formatCount(num(values.daysSince)!));
  if (signalId === "K3") set("last_failed_day", day(values.lastFailedDay));
  if (signalId === "K5") set("met_day", day(values.metDay));
  if (signalId === "K6") {
    set("market", typeof values.market === "string" ? values.market : null);
    set("weekday", num(values.weekday) === null ? null : (WEEKDAY[num(values.weekday)!] ?? null));
  }
  return tokens;
}

export type Filled = { ok: true; text: string } | { ok: false; why: string };

/** Fills every {token}. A draft with a token left open is never handed over. */
export function fill(template: string, tokens: Record<string, string>): Filled {
  const missing: string[] = [];
  const text = template.replace(/\{([a-z_]+)\}/g, (whole, name: string) => {
    const value = tokens[name];
    if (value === undefined) missing.push(name);
    return value ?? whole;
  });
  return missing.length > 0 ? { ok: false, why: `The records do not hold what {${missing[0]}} needs, so there is no draft for this reason.` } : { ok: true, text };
}

/** True when a language has a named reviewer and wording. Nothing else can be used. */
export function usable(languageId: string): boolean {
  const language = LANGUAGES.find((l) => l.id === languageId);
  return Boolean(language?.reviewer) && KEEP_TEXT[languageId] !== undefined && SAFER_TEXT[languageId] !== undefined;
}

/** The template for a Keep reason, with its tokens still open. Null for a language that cannot be used. */
export function keepTemplate(signalId: KeepSignalId, languageId: string): string | null {
  return usable(languageId) ? (KEEP_TEXT[languageId]?.[signalId] ?? null) : null;
}

export function keepDraft(signalId: KeepSignalId, values: Values, operator: string, languageId: string): Filled {
  const template = keepTemplate(signalId, languageId);
  if (template === null) return { ok: false, why: `${AWAITING_REVIEW}.` };
  return fill(template, tokensFor(signalId, values, operator));
}

export function saferTemplate(languageId: string): string | null {
  return usable(languageId) ? (SAFER_TEXT[languageId] ?? null) : null;
}

export function saferGamblingMessage(operator: string, languageId: string): Filled {
  const template = saferTemplate(languageId);
  if (template === null) return { ok: false, why: `${AWAITING_REVIEW}.` };
  return fill(template, { operator });
}

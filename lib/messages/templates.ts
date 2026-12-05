// Message drafts (ROADMAP.md Phase 8.2). Londa sends nothing: staff copy a draft into their own
// sending tool. A draft exists for each Keep reason, in English. Every other language is an
// empty slot until its wording is typed in on the platform console and a first-language speaker
// is named as having approved it (Phase 13). The wording is kept in the database, so a language
// comes into use with no change to this file: lib/messages/store.ts reads it.
//
// No draft exists for any Protect reason. The one message for a Protect player is the
// safer-gambling message, whose wording is fixed here and carries the national helpline.
//
// The wording below was written for the sample operator. It has not been through legal review.

import { KEEP_SIGNALS, type KeepSignalId, type Values } from "@/lib/engine/types";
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

// ---- Wording in every language (Phase 13) -------------------------------------------------------

/** The eight texts a language needs: one for each Keep reason, and the safer-gambling message. */
export const WORDING_KEYS = [...KEEP_SIGNALS, "safer"] as const;
export type WordingKey = (typeof WORDING_KEYS)[number];
export type Wording = Partial<Record<WordingKey, string>>;

export interface LanguageState extends Language {
  /** What has been typed in. English is whole; another language may be part way. */
  wording: Wording;
  reviewedOn: string | null;
  /** True when the wording is whole, sound, reviewed and switched on. Nothing else can be used. */
  inUse: boolean;
}

/** What the database holds for a language (message_wordings). */
export interface StoredWording {
  languageId: string;
  wording: Wording;
  reviewer: string | null;
  reviewedOn: string | null;
  inUse: boolean;
}

const ENGLISH: Wording = { ...KEEP_TEXT.en!, safer: SAFER_TEXT.en! };
const tokensIn = (text: string): string[] => [...new Set([...text.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]!))];
export const MAX_WORDING = 600;

/** The parts in braces a text may carry: the ones the English text for the same reason carries. */
export function tokensAllowed(key: WordingKey): string[] {
  return tokensIn(ENGLISH[key]!);
}

/**
 * Why a typed wording cannot be used, or null when it can. It must be able to be filled from the
 * same records as the English, and must still carry what every message carries: who it is from,
 * the helpline, and for a Keep draft the age line and how to opt out.
 */
export function wordingTrouble(key: WordingKey, text: string): string | null {
  const t = text.trim();
  if (!t) return "Nothing is written.";
  if (t.length > MAX_WORDING) return `It is longer than ${MAX_WORDING} characters.`;
  const allowed = tokensAllowed(key);
  const strange = tokensIn(t).filter((name) => !allowed.includes(name));
  if (strange.length > 0) return `{${strange[0]}} cannot be filled for this reason. It may carry: ${allowed.map((a) => `{${a}}`).join(", ")}.`;
  if (/[{}]/.test(t.replace(/\{[a-z_]+\}/g, ""))) return "A brace is left open. A part to fill is written like {operator}.";
  if (!t.includes("{operator}")) return "It must say who it is from: {operator}.";
  if (!t.replace(/\s/g, "").includes(HELPLINE.number.replace(/\s/g, ""))) return `It must carry the helpline number, ${HELPLINE.number}.`;
  if (key !== "safer") {
    if (!t.includes("18+")) return "It must carry the age line: 18+.";
    if (!t.includes("STOP")) return "It must say how to opt out: the word STOP.";
  } else if (t.includes("STOP")) return "The safer-gambling message is not marketing: it carries no opt-out line.";
  return null;
}

/** The first trouble in a language's wording, by key. Empty when all eight are sound. */
export function wordingTroubles(wording: Wording): Partial<Record<WordingKey, string>> {
  const out: Partial<Record<WordingKey, string>> = {};
  for (const key of WORDING_KEYS) {
    const trouble = wordingTrouble(key, wording[key] ?? "");
    if (trouble) out[key] = trouble;
  }
  return out;
}

export const wordingWhole = (wording: Wording): boolean => Object.keys(wordingTroubles(wording)).length === 0;

/** Every language as it stands: English as shipped, and the others as the database holds them. */
export function languagesWith(stored: readonly StoredWording[]): LanguageState[] {
  return LANGUAGES.map((l) => {
    if (l.id === "en") return { ...l, wording: ENGLISH, reviewedOn: null, inUse: true };
    const held = stored.find((s) => s.languageId === l.id);
    const wording = held?.wording ?? {};
    const reviewer = held?.reviewer?.trim() || null;
    // Switched on is not enough: a language is used only while its wording is whole and its reviewer named.
    return { ...l, reviewer, wording, reviewedOn: held?.reviewedOn ?? null, inUse: Boolean(held?.inUse) && reviewer !== null && wordingWhole(wording) };
  });
}

/** With nothing typed in: English, and four empty slots. */
export const SHIPPED: readonly LanguageState[] = languagesWith([]);

/** True when a language has a named reviewer and wording. Nothing else can be used. */
export function usable(languageId: string, set: readonly LanguageState[] = SHIPPED): boolean {
  return set.find((l) => l.id === languageId)?.inUse === true;
}

/** The template for a Keep reason, with its tokens still open. Null for a language that cannot be used. */
export function keepTemplate(signalId: KeepSignalId, languageId: string, set: readonly LanguageState[] = SHIPPED): string | null {
  return usable(languageId, set) ? (set.find((l) => l.id === languageId)?.wording[signalId] ?? null) : null;
}

export function keepDraft(signalId: KeepSignalId, values: Values, operator: string, languageId: string, set: readonly LanguageState[] = SHIPPED): Filled {
  const template = keepTemplate(signalId, languageId, set);
  if (template === null) return { ok: false, why: `${AWAITING_REVIEW}.` };
  return fill(template, tokensFor(signalId, values, operator));
}

export function saferTemplate(languageId: string, set: readonly LanguageState[] = SHIPPED): string | null {
  return usable(languageId, set) ? (set.find((l) => l.id === languageId)?.wording.safer ?? null) : null;
}

export function saferGamblingMessage(operator: string, languageId: string, set: readonly LanguageState[] = SHIPPED): Filled {
  const template = saferTemplate(languageId, set);
  if (template === null) return { ok: false, why: `${AWAITING_REVIEW}.` };
  return fill(template, { operator });
}

/** One text in a language, for the screen that offers it. */
export interface DraftText {
  languageId: string;
  label: string;
  text: string;
}

/** A Keep draft in every language in use whose wording can be filled, English first. */
export function keepDraftTexts(signalId: KeepSignalId, values: Values, operator: string, set: readonly LanguageState[]): DraftText[] {
  const out: DraftText[] = [];
  for (const l of set) {
    const draft = keepDraft(signalId, values, operator, l.id, set);
    if (draft.ok) out.push({ languageId: l.id, label: l.label, text: draft.text });
  }
  return out;
}

export function saferTexts(operator: string, set: readonly LanguageState[]): DraftText[] {
  const out: DraftText[] = [];
  for (const l of set) {
    const draft = saferGamblingMessage(operator, l.id, set);
    if (draft.ok) out.push({ languageId: l.id, label: l.label, text: draft.text });
  }
  return out;
}

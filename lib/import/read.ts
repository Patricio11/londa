// Reading a column in its own shape (ROADMAP.md Phase 10A.7). An operator's export writes times,
// money, yes and no, and its own words for products and statuses as its platform does. Each
// column is read the way its values show, the guess is shown on the Match step to confirm, and
// the answer is remembered for next week. Pure: no database, no clock. It runs in the browser
// too, for the Match step's examples.

import { PRODUCT_LABEL } from "@/lib/engine/products";

export type TimeLayout = "iso" | "ymd" | "dmy" | "mdy" | "epoch_s" | "epoch_ms" | "excel";
export type MoneyUnit = "cents" | "rands";
export type Delimiter = "," | ";" | "\t" | "|";

/** How a file is read, beside which column holds each field (the Mapping). */
export interface Reading {
  delimiter?: Delimiter;
  /** The operator's time zone, for times written without an offset. */
  zone?: string;
  /** Per time field: the layout its column is written in. */
  time?: Record<string, TimeLayout>;
  /** Per money field: rand or cents. */
  money?: Record<string, MoneyUnit>;
  /** Per enum or yes-or-no field: the file's own words (as wordKey gives them) to Londa's value. "" sets the row aside. */
  values?: Record<string, Record<string, string>>;
  /** Words a check found that match nothing yet, kept while the admin goes back to say what they are. */
  unknown?: Array<{ field: string; value: string }>;
}

export const TIME_LAYOUT_LABEL: Record<TimeLayout, string> = {
  iso: "2026-11-28T22:47:00+02:00 (ISO)",
  ymd: "2026-11-28 22:47 (year first)",
  dmy: "28/11/2026 22:47 (day first)",
  mdy: "11/28/2026 22:47 (month first)",
  epoch_s: "Seconds since 1970",
  epoch_ms: "Milliseconds since 1970",
  excel: "Excel day numbers",
};
export const MONEY_UNIT_LABEL: Record<MoneyUnit, string> = { rands: "Rand, like 150.00", cents: "Cents, like 15000" };

/** A word as it is compared: lower case, punctuation as spaces, spaces single. */
export const wordKey = (raw: string): string =>
  raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// ---- Delimiters ----

/** The separator of a file, from its first line: the one that splits it into the most cells, outside quotes. */
export function detectDelimiter(firstLine: string): Delimiter {
  const counts: Record<Delimiter, number> = { ",": 0, ";": 0, "\t": 0, "|": 0 };
  let quoted = false;
  for (const ch of firstLine) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch in counts) counts[ch as Delimiter] += 1;
  }
  let best: Delimiter = ",";
  for (const d of [";", "\t", "|"] as const) if (counts[d] > counts[best]) best = d;
  return best;
}

// ---- Times ----

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const monthOf = (word: string): number | null => {
  const i = MONTHS.indexOf(word.slice(0, 3).toLowerCase());
  return i < 0 ? null : i + 1;
};

/** The offset of a time zone at an instant, in minutes east of UTC. */
export function zoneOffsetMinutes(zone: string, at: number): number {
  // Offsets change on the hour at most, and a file has millions of times: one answer per zone per hour.
  const hour = Math.floor(at / 3_600_000);
  const key = `${zone}\u0001${hour}`;
  const known = OFFSETS.get(key);
  if (known !== undefined) return known;
  let format = FORMATS.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    FORMATS.set(zone, format);
  }
  const start = hour * 3_600_000;
  const parts = format.formatToParts(new Date(start));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  const offset = Math.round((asUtc - start) / 60_000);
  if (OFFSETS.size > 50_000) OFFSETS.clear();
  OFFSETS.set(key, offset);
  return offset;
}
const FORMATS = new Map<string, Intl.DateTimeFormat>();
const OFFSETS = new Map<string, number>();

/** A wall-clock time in a zone, as an instant. */
function inZone(y: number, mo: number, d: number, h: number, mi: number, s: number, zone: string): Date | null {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  const check = new Date(wall);
  if (check.getUTCDate() !== d || check.getUTCMonth() !== mo - 1) return null; // 31 November
  let at = wall - zoneOffsetMinutes(zone, wall) * 60_000;
  at = wall - zoneOffsetMinutes(zone, at) * 60_000;
  return new Date(at);
}

const withOffset = (base: Date, offset: string | undefined): Date => {
  if (!offset || offset === "Z") return base;
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(offset);
  if (!m) return base;
  const minutes = (Number(m[2]) * 60 + Number(m[3])) * (m[1] === "+" ? 1 : -1);
  return new Date(base.getTime() - minutes * 60_000);
};

const hourOf = (h: string | undefined, ampm: string | undefined): number => {
  let hour = Number(h ?? 0);
  const a = ampm?.toLowerCase();
  if (a === "pm" && hour < 12) hour += 12;
  if (a === "am" && hour === 12) hour = 0;
  return hour;
};

const YMD = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(am|pm)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;
const DMY = /^(\d{1,2})[-/. ]([a-z]{3,9}|\d{1,2})[-/., ]+(\d{2}|\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;

/** A count of seconds or days is a time only between 2000 and 2100. */
const plausible = (d: Date | null): Date | null => (d && d.getUTCFullYear() >= 2000 && d.getUTCFullYear() < 2100 ? d : null);

/** One value read as a time in a layout. Null when it is not one. A time with no offset is the operator's local time. */
export function readTime(raw: string, layout: TimeLayout, zone = "Africa/Johannesburg"): Date | null {
  const s = raw.trim();
  if (s === "") return null;
  switch (layout) {
    case "iso":
    case "ymd": {
      const m = YMD.exec(s);
      if (!m) return null;
      if (layout === "iso" && !m[8]) return null;
      const local = m[8] ? inZone(+m[1]!, +m[2]!, +m[3]!, hourOf(m[4], m[7]), +(m[5] ?? 0), +(m[6] ?? 0), "UTC") : inZone(+m[1]!, +m[2]!, +m[3]!, hourOf(m[4], m[7]), +(m[5] ?? 0), +(m[6] ?? 0), zone);
      return local && m[8] ? withOffset(local, m[8]) : local;
    }
    case "dmy":
    case "mdy": {
      const m = DMY.exec(s);
      if (!m) return null;
      const named = monthOf(m[2]!);
      const a = +m[1]!;
      const b = /^\d+$/.test(m[2]!) ? +m[2]! : named;
      if (b === null) return null;
      let year = +m[3]!;
      if (m[3]!.length === 2) year += 2000;
      const [day, month] = named !== null || layout === "dmy" ? [a, b] : [b, a];
      const local = inZone(year, month, day, hourOf(m[4], m[7]), +(m[5] ?? 0), +(m[6] ?? 0), m[8] ? "UTC" : zone);
      return local && m[8] ? withOffset(local, m[8]) : local;
    }
    case "epoch_s":
      return /^\d{9,10}(\.\d+)?$/.test(s) ? plausible(new Date(Math.round(Number(s) * 1000))) : null;
    case "epoch_ms":
      return /^\d{12,13}$/.test(s) ? plausible(new Date(Number(s))) : null;
    case "excel": {
      if (!/^\d{5}(\.\d+)?$/.test(s)) return null;
      // Excel counts days from 30 December 1899, in the workbook's own local time.
      const days = Number(s);
      const wall = Date.UTC(1899, 11, 30) + Math.round(days * 86_400_000);
      const d = new Date(wall);
      return plausible(inZone(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), zone));
    }
  }
}

export interface TimeGuess {
  layout: TimeLayout;
  /** True when the values could be day first or month first: no day above 12 was seen. */
  ambiguous: boolean;
  /** Share of the values the layout reads. */
  share: number;
}

/** The layout most of these values are written in. Null when no layout reads most of them. */
export function guessTimeLayout(values: readonly string[], zone?: string): TimeGuess | null {
  const filled = values.map((v) => v.trim()).filter(Boolean);
  if (filled.length === 0) return null;
  const order: TimeLayout[] = ["iso", "ymd", "dmy", "mdy", "epoch_ms", "epoch_s", "excel"];
  let best: TimeGuess | null = null;
  for (const layout of order) {
    const read = filled.filter((v) => readTime(v, layout, zone) !== null).length / filled.length;
    if (read >= 0.9 && (!best || read > best.share)) best = { layout, ambiguous: false, share: read };
  }
  if (!best) return null;
  if (best.layout === "dmy" || best.layout === "mdy") {
    // A first part above 12 is a day, a second part above 12 is a day. South Africa writes the day first.
    const firsts = filled.map((v) => DMY.exec(v)).filter((m): m is RegExpExecArray => m !== null && /^\d+$/.test(m[2]!));
    const dayFirst = firsts.some((m) => +m[1]! > 12);
    const monthFirst = firsts.some((m) => +m[2]! > 12);
    if (monthFirst && !dayFirst) return { layout: "mdy", ambiguous: false, share: best.share };
    return { layout: "dmy", ambiguous: !dayFirst && firsts.length > 0, share: best.share };
  }
  return best;
}

// ---- Money ----

/** A money value in cents. Null when it is not money in that unit. */
export function readMoney(raw: string, unit: MoneyUnit): number | null {
  let s = raw.trim().replace(/[\s   ]/g, "");
  if (s === "") return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/^(zar|r)/i, "").replace(/(zar|r)$/i, "");
  if (s.startsWith("-")) {
    negative = !negative;
    s = s.slice(1);
  }
  s = s.replace(/^(zar|r)/i, "");
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  if (unit === "cents") {
    if (!/^\d+$/.test(s)) return null;
    return (negative ? -1 : 1) * Number(s);
  }
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  let normal: string;
  if (lastComma >= 0 && lastDot >= 0) {
    // Both: the last one is the decimal mark.
    normal = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma >= 0) {
    // Only commas: "1 500,50" is a decimal comma, "1,500" is thousands.
    normal = /,\d{1,2}$/.test(s) && s.split(",").length === 2 ? s.replace(",", ".") : s.replace(/,/g, "");
  } else if ((s.match(/\./g) ?? []).length > 1) {
    normal = s.replace(/\./g, "");
  } else normal = s;
  if (!/^\d+(\.\d+)?$/.test(normal)) return null;
  const cents = Math.round(Number(normal) * 100);
  return Number.isFinite(cents) ? (negative ? -cents : cents) : null;
}

export interface MoneyGuess {
  unit: MoneyUnit;
  /** True when nothing in the column name or the values settles it. */
  ambiguous: boolean;
}

/** Rand or cents, from the column's name and its values. */
export function guessMoneyUnit(header: string, values: readonly string[]): MoneyGuess {
  const name = wordKey(header);
  if (/\bcents?\b/.test(name)) return { unit: "cents", ambiguous: false };
  if (/\b(rands?|zar)\b/.test(name)) return { unit: "rands", ambiguous: false };
  const filled = values.map((v) => v.trim()).filter(Boolean);
  if (filled.some((v) => /[.,]\d{1,2}\)?$/.test(v) || /^\(?-?\s*(r|zar)/i.test(v))) return { unit: "rands", ambiguous: false };
  // Whole numbers only. Read as cents, a typical value under R 10 is not a real deposit or stake.
  const numbers = filled.map((v) => Number(v.replace(/[^\d]/g, ""))).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  const median = numbers.length > 0 ? numbers[Math.floor(numbers.length / 2)]! : 0;
  return median > 0 && median < 1000 ? { unit: "rands", ambiguous: true } : { unit: "cents", ambiguous: true };
}

// ---- Yes and no ----

const YES = new Set(["true", "t", "yes", "y", "1", "on", "x", "opted in", "opt in", "subscribed", "consented", "agreed", "active", "ja"]);
const NO = new Set(["false", "f", "no", "n", "0", "off", "opted out", "opt out", "unsubscribed", "not consented", "inactive", "nee"]);

export function readBool(raw: string, values?: Record<string, string>): boolean | null {
  const k = wordKey(raw);
  const mapped = values?.[k];
  if (mapped === "true") return true;
  if (mapped === "false") return false;
  if (YES.has(k)) return true;
  if (NO.has(k)) return false;
  return null;
}

// ---- The operator's own words ----

/**
 * The words operators use for Londa's values. Matching takes the longest phrase found, so
 * "virtual racing" is virtual sports and "live roulette" is live casino.
 */
export const VALUE_WORDS: Record<string, Record<string, readonly string[]>> = {
  product: {
    sports: ["sport", "sports", "sportsbook", "sports betting", "football", "soccer", "rugby", "cricket", "tennis", "fixed odds", "pre match", "in play", "live betting", "esports"],
    horse_racing: ["horse", "horses", "horse racing", "racing", "tote", "greyhounds", "greyhound racing", "horseracing"],
    lucky_numbers: ["lucky numbers", "lucky number", "lotto", "lottery", "numbers", "49s", "rapido", "keno", "powerball", "number games"],
    virtual_sports: ["virtual", "virtuals", "virtual sports", "virtual football", "virtual racing", "virtual horses", "v sports"],
    slots: ["slot", "slots", "video slots", "jackpot slots", "pokies", "casino slots", "slot machine", "slot games"],
    live_casino: ["live casino", "live dealer", "live games", "live roulette", "live blackjack", "live baccarat", "game show", "game shows", "live table"],
    table_games: ["table", "tables", "table games", "roulette", "blackjack", "baccarat", "poker", "video poker", "card games", "rng table", "casino tables"],
    crash_instant: ["crash", "crash games", "aviator", "jetx", "spaceman", "instant", "instant win", "instant games", "scratch", "scratch cards", "mines", "plinko", "dice", "hilo"],
    other: [],
  },
  method: {
    card: ["card", "cards", "credit card", "debit card", "visa", "mastercard", "cc", "card payment"],
    instant_eft: ["instant eft", "instanteft", "ozow", "i pay", "ipay", "sid", "payfast", "eft instant", "instant bank"],
    voucher: ["voucher", "1voucher", "1 voucher", "ott", "ott voucher", "blu", "blu voucher", "flash", "kazang", "easyload"],
    bank_transfer: ["bank", "bank transfer", "eft", "manual eft", "wire", "bank deposit"],
    wallet: ["wallet", "ewallet", "e wallet", "skrill", "neteller", "paypal", "snapscan", "zapper", "apple pay", "google pay", "mobile money"],
    branch_cash: ["cash", "branch", "retail", "counter", "shop", "store", "in store"],
    other: ["other"],
  },
  deposit_status: {
    success: ["success", "successful", "approved", "completed", "complete", "ok", "paid", "settled", "accepted", "succeeded"],
    failed: ["failed", "failure", "error", "timeout", "timed out", "cancelled", "canceled", "abandoned", "expired"],
    declined: ["declined", "rejected", "insufficient funds", "refused", "denied", "do not honour", "blocked"],
  },
  withdrawal_status: {
    paid: ["paid", "completed", "complete", "success", "successful", "processed", "approved", "paid out"],
    cancelled_by_player: ["cancelled by player", "player cancelled", "reversed", "reversal", "reversed by player", "cancelled", "canceled", "withdrawn by player", "customer cancelled"],
    rejected: ["rejected", "declined", "failed", "denied", "refused"],
    pending: ["pending", "processing", "requested", "awaiting", "in progress", "queued", "open", "new"],
  },
  player_status: {
    active: ["active", "open", "enabled", "verified"],
    closed: ["closed", "deleted", "deactivated", "inactive", "terminated"],
    suspended: ["suspended", "blocked", "frozen", "locked", "on hold"],
  },
  channel: {
    sms: ["sms", "text", "text message"],
    whatsapp: ["whatsapp", "wa", "whats app"],
    email: ["email", "e mail", "mail"],
    app: ["app", "in app", "mobile app"],
    push: ["push", "push notification", "notification"],
    none: ["none", "no", "n a", "na", "not opted in"],
    other: ["other"],
  },
  limit_kind: {
    deposit_daily: ["daily deposit", "deposit daily", "daily", "daily deposit limit", "deposit limit daily", "per day"],
    deposit_monthly: ["monthly deposit", "deposit monthly", "monthly", "monthly deposit limit", "per month"],
    stake: ["stake", "wager", "bet limit", "stake limit", "max bet"],
    session: ["session", "time", "time limit", "session limit", "play time"],
  },
  purpose: {
    marketing: ["marketing", "promo", "promotion", "promotional", "campaign", "bonus", "offer"],
    service: ["service", "transactional", "account", "otp", "notification", "system", "operational"],
  },
};

const VALUE_LABEL: Record<string, string> = {
  true: "Yes", false: "No", instant_eft: "Instant EFT", bank_transfer: "Bank transfer", branch_cash: "Cash at a branch", sms: "SMS",
  whatsapp: "WhatsApp", cancelled_by_player: "Cancelled by the player", deposit_daily: "Daily deposit limit",
  deposit_monthly: "Monthly deposit limit", stake: "Stake limit", session: "Session time limit",
};

/** The Match step's choice for a word whose rows are set aside. A select item cannot carry an empty value. */
export const SET_ASIDE = "__aside";

/** A Londa value in words, for the Match step. */
export function valueLabel(field: string, value: string): string {
  if (field === "product" && value in PRODUCT_LABEL) return PRODUCT_LABEL[value as keyof typeof PRODUCT_LABEL];
  const plain = VALUE_LABEL[value] ?? value.replace(/_/g, " ");
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** Which word list a field's values are read with. */
export function wordListFor(kind: string, field: string): Record<string, readonly string[]> | null {
  if (field === "product") return VALUE_WORDS.product!;
  if (field === "method") return VALUE_WORDS.method!;
  if (field === "status") return kind === "deposits" ? VALUE_WORDS.deposit_status! : kind === "withdrawals" ? VALUE_WORDS.withdrawal_status! : kind === "players" ? VALUE_WORDS.player_status! : null;
  if (field === "opt_in_channel" || field === "channel") return VALUE_WORDS.channel!;
  if (field === "kind" && kind === "limits") return VALUE_WORDS.limit_kind!;
  if (field === "purpose") return VALUE_WORDS.purpose!;
  return null;
}

/**
 * Londa's value for one of the operator's words, or null when no phrase settles it. An exact
 * phrase beats a phrase inside the words, and a longer phrase beats a shorter one.
 */
export function matchWord(raw: string, allowed: readonly string[], words: Record<string, readonly string[]> | null): string | null {
  const k = wordKey(raw);
  if (k === "") return null;
  let best: { value: string; score: number } | null = null;
  let tie = false;
  for (const value of allowed) {
    const phrases = [value, wordKey(value), ...(words?.[value] ?? [])];
    for (const phrase of phrases) {
      const p = wordKey(phrase);
      if (!p) continue;
      const score = k === p ? 1000 + p.length : ` ${k} `.includes(` ${p} `) ? p.length : 0;
      if (score === 0) continue;
      if (!best || score > best.score) {
        tie = false;
        best = { value, score };
      } else if (score === best.score && value !== best.value) tie = true;
    }
  }
  return best && !tie ? best.value : null;
}

// Rule 4: player codes, not people. The importer refuses any file with a column that looks like
// a name, a 13-digit South African ID number, a phone number, an email address or a street
// address, and it names the column. Two checks: what the column is called, and what is in it.

import { normalise } from "@/lib/import/map";

export type PiiKind = "a name" | "an ID number" | "a phone number" | "an email address" | "an address" | "a date of birth";

export interface PiiFinding {
  column: string;
  looksLike: PiiKind;
  /** How it was found, in words for the screen. */
  because: string;
}

// Matched against whole words of the column name, so "username_changed" is caught and
// "payment_method" is not.
const HEADER_WORDS: Array<[RegExp, PiiKind]> = [
  [/^(first|last|full|middle|sur|given|family|user|display|nick)?_?names?$|^(first|last|full|sur)name$|^surname$|^initials$/, "a name"],
  // A column called just "id" is a row id, not an identity number, so it is not matched here.
  [/(^|_)(id|identity|passport|national)_?(no|num|number)$|^(sa|rsa)_?id$|^passport$|^identity$/, "an ID number"],
  [/(^|_)(phone|mobile|cell|cellphone|msisdn|tel|telephone|whatsapp_?(no|number))(_?(no|num|number))?$/, "a phone number"],
  [/(^|_)e_?mail(_?address)?$/, "an email address"],
  [/(^|_)(address|street|suburb|postal_?code|post_?code|zip)(_?line_?\d)?$/, "an address"],
  [/(^|_)(dob|date_?of_?birth|birth_?date|birthday)$/, "a date of birth"],
];

export function piiByHeader(headers: readonly string[]): PiiFinding[] {
  const found: PiiFinding[] = [];
  for (const header of headers) {
    const n = normalise(header);
    for (const [pattern, looksLike] of HEADER_WORDS) {
      if (pattern.test(n)) {
        found.push({ column: header, looksLike, because: `the column is called "${header}"` });
        break;
      }
    }
  }
  return found;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

/** South African mobile and landline numbers: +27 or 0, then nine digits. */
function looksLikePhone(value: string): boolean {
  const digits = value.replace(/[\s().-]/g, "");
  return /^(\+27|0027|27)[1-8]\d{8}$/.test(digits) || /^0[1-8]\d{8}$/.test(digits);
}

/** A 13-digit SA ID: a real date of birth in the first six digits and a valid Luhn check digit. */
export function looksLikeSaId(value: string): boolean {
  const v = value.trim();
  if (!/^\d{13}$/.test(v)) return false;
  const month = Number(v.slice(2, 4));
  const day = Number(v.slice(4, 6));
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) {
    let d = v.charCodeAt(12 - i) - 48;
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/**
 * Looks at the values of every column as the file streams past. A column is refused when a
 * fifth or more of its filled-in values look like personal detail, once at least 20 have been
 * seen (or all of them, in a small file). One odd value does not refuse a file. A column of them does.
 */
export class PiiScanner {
  private readonly counts = new Map<string, { seen: number; email: number; phone: number; id: number }>();

  constructor(headers: readonly string[]) {
    for (const h of headers) this.counts.set(h, { seen: 0, email: 0, phone: 0, id: 0 });
  }

  row(record: Record<string, string>): void {
    for (const [column, c] of this.counts) {
      const value = record[column];
      if (value === undefined || value === "") continue;
      c.seen += 1;
      if (EMAIL.test(value)) c.email += 1;
      else if (looksLikeSaId(value)) c.id += 1;
      else if (looksLikePhone(value)) c.phone += 1;
    }
  }

  findings(): PiiFinding[] {
    const found: PiiFinding[] = [];
    for (const [column, c] of this.counts) {
      if (c.seen === 0) continue;
      const enough = (n: number) => n >= Math.min(20, c.seen) * 0.2 && n / c.seen >= 0.2;
      const say = (n: number) => `${n} of its ${c.seen} values look like one`;
      if (enough(c.email)) found.push({ column, looksLike: "an email address", because: say(c.email) });
      else if (enough(c.id)) found.push({ column, looksLike: "an ID number", because: say(c.id) });
      else if (enough(c.phone)) found.push({ column, looksLike: "a phone number", because: say(c.phone) });
    }
    return found;
  }
}

/** The refusal, as the screen shows it. It names every column. */
export function refusalText(findings: readonly PiiFinding[]): string {
  const parts = findings.map((f) => `"${f.column}" looks like ${f.looksLike} (${f.because})`);
  return (
    `This file was refused because it holds personal detail: ${parts.join("; ")}. ` +
    "Londa holds player codes only. Remove the column from the export and upload the file again."
  );
}

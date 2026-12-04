// The reading Londa proposes for a file (Phase 10A.7): for each matched column, the time layout,
// rand or cents, and the file's own words matched to Londa's values. What the admin confirmed last
// time for this kind of file comes first. Pure: no database.

import { FIELDS, type FileKind, type Mapping } from "@/lib/import/kinds";
import type { FileProfile } from "@/lib/import/profile";
import { type Delimiter, guessMoneyUnit, matchWord, readBool, type Reading, wordKey, wordListFor } from "@/lib/import/read";

export function suggestReading(o: {
  kind: FileKind;
  mapping: Mapping;
  profile: FileProfile | null;
  saved?: Reading | null;
  zone: string;
  delimiter: Delimiter;
}): Reading {
  const reading: Reading = { delimiter: o.delimiter, zone: o.zone, time: {}, money: {}, values: {} };
  for (const field of FIELDS[o.kind]) {
    const column = o.mapping[field.name];
    if (!column) continue;
    const seen = o.profile?.columns[column];
    if (field.type === "time") {
      // A confident guess from this file's own values wins over last week's answer.
      const guess = seen?.time;
      reading.time![field.name] = guess && !guess.ambiguous ? guess.layout : (o.saved?.time?.[field.name] ?? guess?.layout ?? "iso");
    } else if (field.type === "cents") {
      // A column with no values yet still has a name: "Limit (ZAR)" is rand.
      const named = guessMoneyUnit(column, []);
      const guess = seen?.money ?? (named.ambiguous ? null : named);
      reading.money![field.name] = guess && !guess.ambiguous ? guess.unit : (o.saved?.money?.[field.name] ?? guess?.unit ?? "cents");
    } else if (field.type === "enum" || field.type === "bool") {
      const words: Record<string, string> = { ...(o.saved?.values?.[field.name] ?? {}) };
      for (const raw of seen?.distinct ?? []) {
        const key = wordKey(raw);
        if (key in words) continue;
        const value = field.type === "bool" ? boolWord(raw) : matchWord(raw, field.values ?? [], wordListFor(o.kind, field.name));
        if (value !== null) words[key] = value;
      }
      reading.values![field.name] = words;
    }
  }
  return reading;
}

const boolWord = (raw: string): string | null => {
  const b = readBool(raw);
  return b === null ? null : String(b);
};

export interface UnmatchedWord {
  field: string;
  value: string;
}

/** The file's words for an enum or yes-or-no field that nothing matches yet: the admin must say what each is. */
export function unmatchedWords(kind: FileKind, mapping: Mapping, reading: Reading, profile: FileProfile | null, more: readonly UnmatchedWord[] = []): UnmatchedWord[] {
  const out: UnmatchedWord[] = [];
  const seen = new Set<string>();
  const add = (field: string, value: string) => {
    const id = `${field}\u0001${wordKey(value)}`;
    if (seen.has(id) || wordKey(value) === "") return;
    seen.add(id);
    out.push({ field, value });
  };
  for (const field of FIELDS[kind]) {
    if (field.type !== "enum" && field.type !== "bool") continue;
    const column = mapping[field.name];
    if (!column) continue;
    const known = reading.values?.[field.name] ?? {};
    for (const raw of profile?.columns[column]?.distinct ?? []) {
      if (wordKey(raw) in known) continue;
      if (field.type === "bool" ? readBool(raw) !== null : matchWord(raw, field.values ?? [], wordListFor(kind, field.name)) !== null) continue;
      add(field.name, raw);
    }
  }
  for (const m of more) if (!(wordKey(m.value) in (reading.values?.[m.field] ?? {}))) add(m.field, m.value);
  return out;
}

const TIME_LAYOUTS = new Set<string>(["iso", "ymd", "dmy", "mdy", "epoch_s", "epoch_ms", "excel"]);

/**
 * A reading as it came from a form or the database, kept to what this kind of file has: a layout
 * Londa knows for each time field, rand or cents for each money field, and for each word one of the
 * field's own values or "" (set the row aside). The separator and zone are the ones given, never the form's.
 */
export function cleanReading(kind: FileKind, raw: unknown, delimiter: Delimiter, zone: string): Reading {
  const r = (raw && typeof raw === "object" ? raw : {}) as Reading;
  const out: Reading = { delimiter, zone, time: {}, money: {}, values: {} };
  for (const field of FIELDS[kind]) {
    if (field.type === "time") {
      const layout = r.time?.[field.name];
      if (typeof layout === "string" && TIME_LAYOUTS.has(layout)) out.time![field.name] = layout;
    } else if (field.type === "cents") {
      const unit = r.money?.[field.name];
      if (unit === "cents" || unit === "rands") out.money![field.name] = unit;
    } else if (field.type === "enum" || field.type === "bool") {
      const allowed = new Set(field.type === "bool" ? ["true", "false", ""] : [...(field.values ?? []), ""]);
      const words: Record<string, string> = {};
      for (const [word, value] of Object.entries(r.values?.[field.name] ?? {})) {
        const key = wordKey(word);
        if (key !== "" && typeof value === "string" && allowed.has(value)) words[key] = value;
      }
      out.values![field.name] = words;
    }
  }
  return out;
}

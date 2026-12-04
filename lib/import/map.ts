// Column matching. An operator's export rarely uses our names, so each field is matched to the
// file's column once, and the answer is saved for next week.

import { FIELDS, FILE_KINDS, type FileKind, type Mapping } from "@/lib/import/kinds";

export function normalise(header: string): string {
  return header
    .replace(/^﻿/, "")
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * A mapping for these headers. A saved mapping is used where its column still exists in the
 * file. Everything else is matched by name, then by the names a field is also known by.
 */
export function suggestMapping(headers: readonly string[], kind: FileKind, saved?: Mapping | null): Mapping {
  const byNormal = new Map<string, string>();
  for (const h of headers) if (!byNormal.has(normalise(h))) byNormal.set(normalise(h), h);
  const taken = new Set<string>();
  const mapping: Mapping = {};

  for (const field of FIELDS[kind]) {
    const fromSaved = saved?.[field.name];
    let column: string | null = fromSaved && headers.includes(fromSaved) && !taken.has(fromSaved) ? fromSaved : null;
    if (!column) {
      for (const name of [field.name, ...(field.aka ?? [])]) {
        const hit = byNormal.get(name);
        if (hit && !taken.has(hit)) {
          column = hit;
          break;
        }
      }
    }
    if (column) taken.add(column);
    mapping[field.name] = column;
  }
  return mapping;
}

/** Required fields with no column. An import cannot be checked until this is empty. */
export function missingRequired(kind: FileKind, mapping: Mapping): string[] {
  return FIELDS[kind].filter((f) => f.required && !mapping[f.name]).map((f) => f.label);
}

/** True when the saved mapping alone covers every required field of this file: week two. */
export function savedMappingFits(headers: readonly string[], kind: FileKind, saved: Mapping | null | undefined): boolean {
  if (!saved) return false;
  return FIELDS[kind].every((f) => {
    const column = saved[f.name];
    return column ? headers.includes(column) : !f.required;
  });
}

/** Which kind of file this looks like, from its name and then from its columns. */
export function detectKind(fileName: string, headers: readonly string[]): FileKind | null {
  const base = fileName.toLowerCase();
  const byName: Array<[RegExp, FileKind]> = [
    [/player|customer|account/, "players"],
    [/deposit/, "deposits"],
    [/withdraw/, "withdrawals"],
    [/bet|wager|ticket/, "bets"],
    [/bonus/, "bonuses"],
    [/limit/, "limits"],
    [/send|sent|message|campaign/, "sends"],
  ];
  for (const [pattern, kind] of byName) if (pattern.test(base)) return kind;

  let best: FileKind | null = null;
  let bestScore = 0;
  for (const kind of FILE_KINDS) {
    const mapping = suggestMapping(headers, kind);
    if (missingRequired(kind, mapping).length > 0) continue;
    const score = Object.values(mapping).filter(Boolean).length / FIELDS[kind].length;
    if (score > bestScore) {
      best = kind;
      bestScore = score;
    }
  }
  return best;
}

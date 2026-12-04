// The check step: read the whole file once, change nothing, and say what a commit would do.

import { EVENT_TIME, type FileKind, type Mapping } from "@/lib/import/kinds";
import { scanFile } from "@/lib/import/scan";
import type { Reading } from "@/lib/import/read";
import type { UnmatchedWord } from "@/lib/import/reading";
import { PiiScanner, type PiiFinding } from "@/lib/import/pii-guard";

export interface Problem {
  line: number;
  reason: string;
}

export interface CheckResult {
  rowsRead: number;
  rowsOk: number;
  rowsSetAside: number;
  /** The first problems in full, in file order. */
  firstProblems: Problem[];
  /** Every reason, with how many rows it set aside, most common first. */
  problemsByReason: Array<{ reason: string; rows: number }>;
  pii: PiiFinding[];
  /** The period the file covers, as ISO instants. Null for the players snapshot. */
  dataFrom: string | null;
  dataTo: string | null;
  /** Words in the file that match none of Londa's values, for the admin to say what each is. At most 50 per field. */
  unknownValues?: UnmatchedWord[];
}

/** "Amount is not above zero: "-5"" becomes "Amount is not above zero", so like reasons group. */
export function reasonFamily(reason: string): string {
  return reason.replace(/: ".*"$/, "");
}

const UNKNOWN_PER_FIELD = 50;

/** How often a long read says how far it has got. */
export const PROGRESS_EVERY = 2000;

export async function checkFile(path: string, kind: FileKind, mapping: Mapping, headers: readonly string[], now: Date, reading?: Reading | null, onRows?: (rowsRead: number) => void): Promise<CheckResult> {
  const scanner = new PiiScanner(headers);
  const byReason = new Map<string, number>();
  const firstProblems: Problem[] = [];
  const eventField = EVENT_TIME[kind];
  let rowsRead = 0;
  let rowsOk = 0;
  let from = Infinity;
  let to = -Infinity;
  const unknown = new Map<string, Set<string>>();

  for await (const { line, record, result } of scanFile(path, kind, mapping, now, reading)) {
    rowsRead += 1;
    if (onRows && rowsRead % PROGRESS_EVERY === 0) onRows(rowsRead);
    scanner.row(record);
    if (result.ok) {
      rowsOk += 1;
      const when = eventField ? result.row[eventField] : null;
      if (when instanceof Date) {
        from = Math.min(from, when.getTime());
        to = Math.max(to, when.getTime());
      }
    } else {
      if (firstProblems.length < 10) firstProblems.push({ line, reason: result.reason });
      const family = reasonFamily(result.reason);
      byReason.set(family, (byReason.get(family) ?? 0) + 1);
      if (result.unknown) {
        const words = unknown.get(result.unknown.field) ?? new Set<string>();
        if (words.size < UNKNOWN_PER_FIELD) words.add(result.unknown.value);
        unknown.set(result.unknown.field, words);
      }
    }
  }

  return {
    rowsRead,
    rowsOk,
    rowsSetAside: rowsRead - rowsOk,
    firstProblems,
    problemsByReason: [...byReason].map(([reason, rows]) => ({ reason, rows })).sort((a, b) => b.rows - a.rows),
    pii: scanner.findings(),
    dataFrom: Number.isFinite(from) ? new Date(from).toISOString() : null,
    dataTo: Number.isFinite(to) ? new Date(to).toISOString() : null,
    unknownValues: [...unknown].flatMap(([field, words]) => [...words].map((value) => ({ field, value }))),
  };
}

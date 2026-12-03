// The check step: read the whole file once, change nothing, and say what a commit would do.

import { EVENT_TIME, type FileKind, type Mapping } from "@/lib/import/kinds";
import { scanFile } from "@/lib/import/scan";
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
}

/** "Amount (cents) is not above zero: "-5"" becomes "Amount (cents) is not above zero", so like reasons group. */
export function reasonFamily(reason: string): string {
  return reason.replace(/: ".*"$/, "");
}

export async function checkFile(path: string, kind: FileKind, mapping: Mapping, headers: readonly string[], now: Date): Promise<CheckResult> {
  const scanner = new PiiScanner(headers);
  const byReason = new Map<string, number>();
  const firstProblems: Problem[] = [];
  const eventField = EVENT_TIME[kind];
  let rowsRead = 0;
  let rowsOk = 0;
  let from = Infinity;
  let to = -Infinity;

  for await (const { line, record, result } of scanFile(path, kind, mapping, now)) {
    rowsRead += 1;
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
  };
}

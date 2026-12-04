// One pass over a file, shared by the check and the commit so the two can never disagree:
// parse, validate, and set aside a row whose id already appeared earlier in the same file.

import type { FileKind, Mapping } from "@/lib/import/kinds";
import { readRows } from "@/lib/import/parse";
import type { Reading } from "@/lib/import/read";
import { validateRow, type Row, type RowResult } from "@/lib/import/validate";

/** The fields that make a row the same row, per file. */
export const ROW_KEY: Record<FileKind, readonly string[]> = {
  players: ["player_code"],
  deposits: ["deposit_id"],
  withdrawals: ["withdrawal_id"],
  bets: ["bet_id"],
  games: ["game_id"],
  sessions: ["session_id"],
  bonuses: ["bonus_id"],
  limits: ["player_code", "at", "kind"],
  sends: ["send_id"],
};

function keyOf(kind: FileKind, row: Row): string {
  return ROW_KEY[kind]
    .map((name) => {
      const v = row[name];
      return v instanceof Date ? String(v.getTime()) : String(v);
    })
    .join("\u0001");
}

export interface Scanned {
  line: number;
  record: Record<string, string>;
  result: RowResult;
}

/** With a reading, values are read in the file's own shape (Phase 10A.7). Without one, in Londa's own formats. */
export async function* scanFile(path: string, kind: FileKind, mapping: Mapping, now: Date, reading?: Reading | null): AsyncGenerator<Scanned> {
  const seen = new Set<string>();
  for await (const parsed of readRows(path, reading?.delimiter ?? ",")) {
    let result: RowResult = parsed.shapeProblem
      ? { ok: false, reason: parsed.shapeProblem }
      : validateRow(kind, parsed.record, mapping, now, reading);
    if (result.ok) {
      const key = keyOf(kind, result.row);
      if (seen.has(key)) result = { ok: false, reason: "The same id appears earlier in this file" };
      else seen.add(key);
    }
    yield { line: parsed.line, record: parsed.record, result };
  }
}

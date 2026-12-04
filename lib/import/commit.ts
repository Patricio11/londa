// The commit: one transaction per file. Either every good row lands and the import record says
// so, or nothing changes. Re-importing the same file changes nothing, because a row is known by
// its id and is only written when something about it is different.

import { sql } from "@/db/client";
import { PROGRESS_EVERY, reasonFamily } from "@/lib/import/check";
import { EVENT_TIME, FIELDS, type FileKind, type Mapping } from "@/lib/import/kinds";
import { PiiScanner, type PiiFinding } from "@/lib/import/pii-guard";
import { ROW_KEY, scanFile } from "@/lib/import/scan";
import type { Reading } from "@/lib/import/read";
import { recordStandingChanges, rememberStanding } from "@/lib/import/standing";
import type { Row } from "@/lib/import/validate";
import { ZONE } from "@/lib/week";

const TABLE: Record<FileKind, string> = {
  players: "players",
  deposits: "deposits",
  withdrawals: "withdrawals",
  bets: "bets",
  games: "games",
  sessions: "game_sessions",
  bonuses: "bonuses",
  limits: "limit_changes",
  sends: "sends",
};

/** The times in each file that place a row on a day. A bet moves two days: placed and settled. */
const DAY_COLUMNS: Record<FileKind, readonly string[]> = {
  players: [],
  deposits: ["at"],
  withdrawals: ["requested_at", "completed_at"],
  bets: ["placed_at", "settled_at"],
  // A game's product is read when the model is rebuilt; a new game list rebuilds it whole (lib/import/flow.ts).
  games: [],
  sessions: ["started_at", "ended_at"],
  bonuses: ["granted_at"],
  limits: ["at"],
  // A message changes nothing about how a player plays, so the model is not told about it.
  sends: [],
};

// Postgres takes at most 65 535 parameters in one statement. 3 000 rows of 15 columns stays under it.
const BATCH = 3000;

// Drizzle sets this connection to hand times over as text, so times are written as ISO text here.
const textOf = (d: Date | null) => (d ? d.toISOString() : null);

export class PiiRefused extends Error {
  constructor(readonly findings: PiiFinding[]) {
    super("The file holds personal detail");
  }
}

export interface CommitResult {
  rowsRead: number;
  rowsAdded: number;
  rowsUpdated: number;
  rowsUnchanged: number;
  rowsSetAside: number;
  dataFrom: Date | null;
  dataTo: Date | null;
}

/**
 * Builds one upsert for `count` rows. Column names come from this codebase, never from the
 * file, so they are safe to write into the statement. Every value is a parameter.
 */
function upsertSql(kind: FileKind, count: number): { text: string; columns: string[] } {
  const data = FIELDS[kind].map((f) => f.name);
  const key = ["org_id", ...ROW_KEY[kind]];
  const stamps = kind === "players" ? ["first_import_id", "last_import_id"] : ["import_id"];
  const columns = ["org_id", ...data, ...stamps];
  const changeable = data.filter((c) => !ROW_KEY[kind].includes(c));
  // On a change, the row points at the import that changed it. The first import is kept for players.
  const set = [...changeable, ...(kind === "players" ? ["last_import_id"] : ["import_id"])];

  const tuples: string[] = [];
  for (let r = 0; r < count; r++) {
    tuples.push(`(${columns.map((_, c) => `$${r * columns.length + c + 1}`).join(",")})`);
  }
  const text =
    `insert into ${TABLE[kind]} as t (${columns.join(",")}) values ${tuples.join(",")} ` +
    `on conflict (${key.join(",")}) do update set ${set.map((c) => `${c} = excluded.${c}`).join(", ")} ` +
    `where (${changeable.map((c) => `t.${c}`).join(",")}) is distinct from (${changeable.map((c) => `excluded.${c}`).join(",")}) ` +
    `returning (xmax = 0) as inserted`;
  const times = DAY_COLUMNS[kind];
  if (times.length === 0) return { text, columns };

  // The same statement notes which player days the rows landed on, so the model knows what to
  // rebuild (Phase 2). A new row marks its own days. A changed row marks the whole player,
  // because the day it used to sit on is not known. The first parameter is always the org id.
  const marked =
    `with up as (${text}, t.player_code as player_code, ${times.map((c, i) => `t.${c} as ts${i}`).join(", ")}), ` +
    `mark as (insert into rollup_dirty (org_id, player_code, day) ` +
    `select distinct $1::uuid, up.player_code, case when up.inserted then (v.ts at time zone '${ZONE}')::date end ` +
    `from up cross join lateral (values ${times.map((_, i) => `(up.ts${i})`).join(", ")}) v(ts) where v.ts is not null ` +
    `on conflict do nothing) ` +
    `select inserted from up`;
  return { text: marked, columns };
}

export async function commitFile(a: {
  orgId: string;
  importId: string;
  path: string;
  kind: FileKind;
  mapping: Mapping;
  headers: readonly string[];
  now: Date;
  reading?: Reading | null;
  /** Told how many rows have been read, every so often, for the progress line. */
  onRows?: (rowsRead: number) => void;
}): Promise<CommitResult> {
  const scanner = new PiiScanner(a.headers);
  const eventField = EVENT_TIME[a.kind];
  const out: CommitResult = { rowsRead: 0, rowsAdded: 0, rowsUpdated: 0, rowsUnchanged: 0, rowsSetAside: 0, dataFrom: null, dataTo: null };
  let from = Infinity;
  let to = -Infinity;

  await sql.begin(async (tx) => {
    // A players file is compared with how every player stood before it (Phase 5).
    if (a.kind === "players") await rememberStanding(tx, a.orgId);
    let good: Row[] = [];
    let bad: Array<{ line: number; reason: string; raw: Record<string, string> }> = [];

    const flushGood = async () => {
      if (good.length === 0) return;
      const { text, columns } = upsertSql(a.kind, good.length);
      const params: unknown[] = [];
      for (const row of good) {
        for (const c of columns) {
          if (c === "org_id") params.push(a.orgId);
          else if (c === "import_id" || c === "first_import_id" || c === "last_import_id") params.push(a.importId);
          else {
            const v = row[c] ?? null;
            params.push(v instanceof Date ? v.toISOString() : v);
          }
        }
      }
      const written = await tx.unsafe<Array<{ inserted: boolean }>>(text, params as never[]);
      const inserted = written.filter((w) => w.inserted).length;
      out.rowsAdded += inserted;
      out.rowsUpdated += written.length - inserted;
      out.rowsUnchanged += good.length - written.length;
      good = [];
    };

    const flushBad = async () => {
      if (bad.length === 0) return;
      // Plain text parameters with a cast: drizzle replaces the driver's json serialiser, so tx.json() cannot be used here.
      const params: Array<string | number> = [];
      const tuples = bad.map((b) => {
        const n = params.push(a.orgId, a.importId, b.line, b.reason, JSON.stringify(b.raw));
        return `($${n - 4}::uuid, $${n - 3}::uuid, $${n - 2}::int, $${n - 1}, $${n}::jsonb)`;
      });
      await tx.unsafe(`insert into import_rejects (org_id, import_id, row_number, reason, raw) values ${tuples.join(", ")}`, params as never[]);
      bad = [];
    };

    for await (const { line, record, result } of scanFile(a.path, a.kind, a.mapping, a.now, a.reading)) {
      out.rowsRead += 1;
      if (a.onRows && out.rowsRead % PROGRESS_EVERY === 0) a.onRows(out.rowsRead);
      scanner.row(record);
      if (result.ok) {
        good.push(result.row);
        const when = eventField ? result.row[eventField] : null;
        if (when instanceof Date) {
          from = Math.min(from, when.getTime());
          to = Math.max(to, when.getTime());
        }
        if (good.length >= BATCH) await flushGood();
      } else {
        out.rowsSetAside += 1;
        bad.push({ line, reason: result.reason, raw: record });
        if (bad.length >= BATCH) await flushBad();
      }
    }
    await flushGood();
    await flushBad();
    if (a.kind === "players") await recordStandingChanges(tx, a.orgId, a.importId, a.now);

    // The guard runs on every row of the commit too. A finding here undoes everything above.
    const findings = scanner.findings();
    if (findings.length > 0) throw new PiiRefused(findings);

    out.dataFrom = Number.isFinite(from) ? new Date(from) : null;
    out.dataTo = Number.isFinite(to) ? new Date(to) : null;

    await tx`
      update imports set
        status = 'committed', rows_read = ${out.rowsRead}, rows_added = ${out.rowsAdded}, rows_updated = ${out.rowsUpdated},
        rows_set_aside = ${out.rowsSetAside}, data_from = ${textOf(out.dataFrom)}, data_to = ${textOf(out.dataTo)},
        committed_at = ${textOf(a.now)}
      where id = ${a.importId} and org_id = ${a.orgId}`;
  });

  return out;
}

export { reasonFamily };

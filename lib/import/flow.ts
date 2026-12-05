// The four steps as the server runs them: upload, match columns, check, commit. The screens, the
// upload route and the command line all go through here, so there is one pipeline, not three.
import { sql, tidy } from "@/db/client";

import { rebuildModel } from "@/lib/model/rebuild";
import { runRecentWeeks, type RunSummary } from "@/lib/run/run";
import { randomUUID } from "node:crypto";
import type { ReadableStream as WebStream } from "node:stream/web";
import {
  createImport, findCommittedByHash, getImport, getOrgZone, getSavedShape, saveMapping, updateImport, type ImportRecord,
} from "@/db/queries/imports";
import { logAccess } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { checkFile, type CheckResult } from "@/lib/import/check";
import { commitFile, PiiRefused, type CommitResult } from "@/lib/import/commit";
import { FIELDS, isFileKind, type FileKind, type Mapping } from "@/lib/import/kinds";
import { detectKind, missingRequired, savedMappingFits, suggestMapping } from "@/lib/import/map";
import { readHeaders, readRows, sniffDelimiter } from "@/lib/import/parse";
import { type FileProfile, PROFILE_ROWS, Profiler } from "@/lib/import/profile";
import type { Delimiter, Reading } from "@/lib/import/read";
import { cleanReading, suggestReading, unmatchedWords } from "@/lib/import/reading";
import { piiByHeader, refusalText } from "@/lib/import/pii-guard";
import { removeStaged, saveUpload, UploadNotText, UploadTooLarge } from "@/lib/import/store";
import { templateShapeFor } from "@/lib/import/templates";

export interface Who {
  orgId: string;
  /** A null id is not a member of staff: a connector, or Londa itself. */
  member: { id: string | null; displayName: string };
}

export class ImportError extends Error {}

async function refuse(who: Who, id: string, stagedPath: string | null, refusal: string): Promise<void> {
  await removeStaged(stagedPath);
  await updateImport(who.orgId, id, { status: "refused", refusal, stagedPath: null, profile: null });
  await logAccess({ orgId: who.orgId, actor: who.member, action: "import.refused", subject: { type: "import", id }, reason: refusal });
}

/** Step 1. Saves the file, reads its header, and refuses it at once if a column name is personal. */
export async function receiveUpload(
  who: Who,
  fileName: string,
  kindHint: string | null,
  body: WebStream<Uint8Array>,
  /** How a file that needs no questions is checked. A screen hands it to a job; a script checks it there and then. */
  opts: { check?: (id: string) => Promise<unknown> } = {},
): Promise<string> {
  const cleanName = fileName.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "upload.csv";
  // A file turned away before it is kept has no import to hang the refusal on, so it is written against its name.
  const turnAway = async (why: string): Promise<never> => {
    await logAccess({ orgId: who.orgId, actor: who.member, action: "import.refused", subject: { type: "upload", id: cleanName }, reason: why });
    throw new ImportError(why);
  };
  if (!/\.csv$/i.test(cleanName)) await turnAway("Only .csv files can be imported.");

  const id = randomUUID();
  const now = getClock().now();
  const saved = await saveUpload(id, body).catch(async (error: unknown) => {
    if (error instanceof UploadNotText) return turnAway(error.message);
    if (error instanceof UploadTooLarge) await logAccess({ orgId: who.orgId, actor: who.member, action: "import.refused", subject: { type: "upload", id: cleanName }, reason: "The file is larger than 500 MB." });
    throw error;
  });
  const delimiter = await sniffDelimiter(saved.path);
  const headers = await readHeaders(saved.path, delimiter);

  const base = {
    id,
    orgId: who.orgId,
    fileName: cleanName,
    fileHash: saved.hash,
    importedBy: who.member.id,
    createdAt: now,
    headers,
    stagedPath: saved.path,
  };

  if (headers.length === 0 || headers.every((h) => h === "")) {
    await createImport({ ...base, kind: "unknown", status: "uploaded" });
    await refuse(who, id, saved.path, "This file was refused because it is empty or has no header line.");
    return id;
  }

  const byName = piiByHeader(headers);
  const kind = isFileKind(kindHint) ? kindHint : detectKind(cleanName, headers);
  if (byName.length > 0) {
    await createImport({ ...base, kind: kind ?? "unknown", status: "uploaded" });
    await refuse(who, id, saved.path, refusalText(byName));
    return id;
  }

  // What each column holds, so columns are matched by their values too, and each is read in its own layout.
  const zone = await getOrgZone(who.orgId);
  const profile = await profileFile(saved.path, headers, delimiter, zone);
  const stored = { profile: profile as unknown as Record<string, unknown>, reading: { delimiter, zone } as Record<string, unknown> };

  if (!kind) {
    await createImport({ ...base, ...stored, kind: "unknown", status: "uploaded" });
    await logAccess({ orgId: who.orgId, actor: who.member, action: "import.uploaded", subject: { type: "import", id }, reason: `File ${cleanName}, kind not yet known`, meta: { fileName: cleanName, fileHash: saved.hash } });
    return id;
  }

  const shape = await getSavedShape(who.orgId, kind);
  // A first file of this kind starts from the template kept for the platform the operator named, when there is one.
  // It is a head start only: the admin still sees and confirms every column, as for any first file.
  const start = shape ?? (await templateShapeFor(who.orgId, kind));
  const mapping = suggestMapping(headers, kind, start?.mapping, profile);
  const reading = suggestReading({ kind, mapping, profile, saved: start?.reading, zone, delimiter });
  await createImport({ ...base, ...stored, kind, status: "uploaded", mapping, reading: reading as Record<string, unknown> });
  await logAccess({ orgId: who.orgId, actor: who.member, action: "import.uploaded", subject: { type: "import", id }, reason: `${kind} file ${cleanName}`, meta: { fileName: cleanName, fileHash: saved.hash } });

  // Week two: the saved mapping fits and every word in the file is known, so the file goes straight to the check.
  if (shape && savedMappingFits(headers, kind, shape.mapping) && unmatchedWords(kind, mapping, reading, profile).length === 0) {
    if (opts.check) await opts.check(id);
    else await runCheck(who, id, kind, mapping, reading);
  }
  return id;
}

/** Reads the first rows of the file for the shapes of its columns. Nothing of a row is kept but its shape. */
async function profileFile(path: string, headers: string[], delimiter: Delimiter, zone: string): Promise<FileProfile> {
  const profiler = new Profiler(headers);
  let n = 0;
  for await (const { record } of readRows(path, delimiter)) {
    profiler.row(record);
    if (++n >= PROFILE_ROWS) break;
  }
  return profiler.finish(zone);
}

/** The reading to check a file with: the one given, kept to what the file kind has, or the one Londa proposes. */
async function readingFor(who: Who, record: ImportRecord, kind: FileKind, mapping: Mapping, given?: Reading | null): Promise<Reading> {
  const stored = (record.reading ?? {}) as Reading;
  const delimiter = stored.delimiter ?? ",";
  const zone = await getOrgZone(who.orgId);
  const saved = record.kind === kind && record.mapping ? stored : ((await getSavedShape(who.orgId, kind))?.reading ?? null);
  const proposed = suggestReading({ kind, mapping, profile: (record.profile as FileProfile | null) ?? null, saved, zone, delimiter });
  if (!given) return proposed;
  // The admin's answers over Londa's proposal: words learned in earlier weeks stay known.
  const chosen = cleanReading(kind, given, delimiter, zone);
  const values: Record<string, Record<string, string>> = {};
  for (const field of Object.keys({ ...proposed.values, ...chosen.values })) values[field] = { ...proposed.values?.[field], ...chosen.values?.[field] };
  return { delimiter, zone, time: { ...proposed.time, ...chosen.time }, money: { ...proposed.money, ...chosen.money }, values };
}

async function staged(who: Who, id: string, allowed: ImportRecord["status"][]): Promise<ImportRecord & { stagedPath: string; headers: string[] }> {
  const record = await getImport(who.orgId, id);
  if (!record) throw new ImportError("That import does not exist.");
  if (!allowed.includes(record.status)) throw new ImportError(`That import is ${record.status} and cannot be changed.`);
  if (!record.stagedPath || !record.headers) throw new ImportError("The uploaded file is no longer held. Upload it again.");
  return record as ImportRecord & { stagedPath: string; headers: string[] };
}

/** A change of this many rows is worth counting the table afresh for. */
const LARGE_CHANGE = 20_000;
const TABLE_OF: Record<FileKind, string> = {
  players: "players", deposits: "deposits", withdrawals: "withdrawals", games: "games", bets: "bets", sessions: "game_sessions",
  bonuses: "bonuses", limits: "limit_changes", sends: "sends",
};

/** Told where a long piece of work has got to: the words for the screen, and a count when there is one. */
export type Progress = (p: { step: string; done?: number; total?: number | null }) => void;

/**
 * Steps 2 and 3, the quick part. Records the mapping and the reading, and says at once when a
 * needed column has not been chosen. Nothing of the file is read yet.
 */
export async function prepareCheck(who: Who, id: string, kind: FileKind, mapping: Mapping, given?: Reading | null): Promise<void> {
  const record = await staged(who, id, ["uploaded", "checked"]);

  // Only our own field names, pointing only at columns the file really has.
  const clean: Mapping = {};
  for (const field of FIELDS[kind]) {
    const column = mapping[field.name];
    clean[field.name] = column && record.headers.includes(column) ? column : null;
  }
  const reading = await readingFor(who, record, kind, clean, given);
  // Words a check found stay on the Match step for this file, answered or not, until it is committed.
  const found = (record.reading as Reading | null)?.unknown;
  const asStored = (found?.length ? { ...reading, unknown: found } : reading) as Record<string, unknown>;
  await updateImport(who.orgId, id, { kind, mapping: clean, reading: asStored, status: "uploaded", checkResult: null });
  const missing = missingRequired(kind, clean);
  if (missing.length > 0) throw new ImportError(`Choose a column for: ${missing.join(", ")}.`);
}

/**
 * Steps 2 and 3, the long part. Reads the whole file with the mapping and the reading recorded by
 * prepareCheck, and changes nothing else. Stopped part way, it is simply read again.
 */
export async function checkStaged(who: Who, id: string, progress?: Progress): Promise<void> {
  const record = await staged(who, id, ["uploaded"]);
  if (!isFileKind(record.kind) || !record.mapping) throw new ImportError("Match the columns before checking.");
  const kind = record.kind;
  const stored = (record.reading ?? {}) as Reading;
  const reading = cleanReading(kind, stored, stored.delimiter ?? ",", await getOrgZone(who.orgId));
  // The first rows were counted when the file arrived. A longer file has no total until it is read.
  const profiled = (record.profile as FileProfile | null)?.rows ?? null;
  const total = profiled !== null && profiled < PROFILE_ROWS ? profiled : null;
  progress?.({ step: "Reading the file", done: 0, total });

  const result = await checkFile(record.stagedPath, kind, record.mapping, record.headers, getClock().now(), reading, (rows) =>
    progress?.({ step: "Reading the file", done: rows, total }),
  );
  if (result.pii.length > 0) {
    await refuse(who, id, record.stagedPath, refusalText(result.pii));
    return;
  }
  await updateImport(who.orgId, id, {
    status: "checked",
    checkResult: result as unknown as Record<string, unknown>,
    rowsRead: result.rowsRead,
    rowsSetAside: result.rowsSetAside,
  });
}

/** Steps 2 and 3 in one go, for a script or a test. The screens hand the long part to a job (lib/jobs/request.ts). */
export async function runCheck(who: Who, id: string, kind: FileKind, mapping: Mapping, given?: Reading | null): Promise<void> {
  await prepareCheck(who, id, kind, mapping, given);
  await checkStaged(who, id);
}

/**
 * Step 4. The file is written in one transaction, the mapping is saved for next week and the audit
 * row is written. Then the player model is brought up to date and the recent weeks are scored.
 *
 * `rebuild: false` leaves the player model and the weekly runs for the caller to bring up to date, which a script
 * loading several files in a row does once at the end.
 *
 * `resume` is for work picked up again after it was interrupted: a file whose rows are already
 * written is not written twice, and what was left undone is done.
 */
export async function runCommit(who: Who, id: string, opts: { rebuild?: boolean; progress?: Progress; resume?: boolean } = {}): Promise<CommitResult | null> {
  const before = await getImport(who.orgId, id);
  if (opts.resume && before?.status === "committed" && isFileKind(before.kind)) {
    await afterCommit(who, before, before.kind, getClock().now(), opts);
    return null;
  }
  const record = await staged(who, id, ["checked"]);
  if (!isFileKind(record.kind) || !record.mapping) throw new ImportError("Match the columns before committing.");
  const kind = record.kind;
  const now = getClock().now();
  const reading = record.reading ? cleanReading(kind, record.reading, ((record.reading as Reading).delimiter ?? ","), await getOrgZone(who.orgId)) : null;
  const total = record.rowsRead ?? null;
  opts.progress?.({ step: "Writing the rows", done: 0, total });

  let result: CommitResult;
  try {
    result = await commitFile({
      orgId: who.orgId, importId: id, path: record.stagedPath, kind, mapping: record.mapping, headers: record.headers, now, reading,
      onRows: (rows) => opts.progress?.({ step: "Writing the rows", done: rows, total }),
    });
  } catch (error) {
    if (error instanceof PiiRefused) {
      await refuse(who, id, record.stagedPath, refusalText(error.findings));
      return null;
    }
    throw error;
  }
  // Next week's file of this kind is read the same way without being asked.
  await saveMapping(who.orgId, kind, record.mapping, now, reading);
  // A large file changes what the planner should expect of its table (Phase 11 load test).
  if (result.rowsAdded + result.rowsUpdated >= LARGE_CHANGE) await tidy(TABLE_OF[kind]);
  await afterCommit(who, { ...record, rowsRead: result.rowsRead, rowsAdded: result.rowsAdded, rowsUpdated: result.rowsUpdated, rowsSetAside: result.rowsSetAside }, kind, now, opts);
  return result;
}

/** Whether the audit log already says this file was committed. */
async function hasCommitEntry(orgId: string, importId: string): Promise<boolean> {
  const [row] = await sql<Array<{ there: boolean }>>`
    select exists (select 1 from audit_log where org_id = ${orgId} and action = 'import.committed' and subject_id = ${importId}) as there`;
  return row?.there ?? false;
}

/**
 * What follows the rows being written. Every part can be done again without harm, so work that was
 * interrupted here is picked up by doing it all once more: the file is removed if it is still held,
 * the audit row is written if it is not there yet, the model takes in the days still marked, and
 * the weeks are scored afresh.
 */
async function afterCommit(who: Who, record: ImportRecord, kind: FileKind, now: Date, opts: { rebuild?: boolean; progress?: Progress }): Promise<void> {
  if (record.stagedPath) {
    await removeStaged(record.stagedPath);
    await updateImport(who.orgId, record.id, { profile: null, stagedPath: null });
  }
  if (!(await hasCommitEntry(who.orgId, record.id))) {
    await logAccess({
      orgId: who.orgId,
      actor: who.member,
      action: "import.committed",
      subject: { type: "import", id: record.id },
      reason: `${kind} file ${record.fileName}`,
      meta: { fileHash: record.fileHash, rowsRead: record.rowsRead, rowsAdded: record.rowsAdded, rowsUpdated: record.rowsUpdated, rowsSetAside: record.rowsSetAside },
    });
  }
  // The rows are safe. Bringing the player model up to date is a separate step: if it fails, the
  // import stands, the touched days stay marked, and the next rebuild picks them up.
  // Messages sent change nothing the weeks are scored from.
  if (opts.rebuild === false || kind === "sends") return;
  try {
    await bringUpToDate(who, `After importing ${record.fileName}`, { full: kind === "games", progress: opts.progress });
  } catch (error) {
    console.error("The player model or the weekly runs could not be brought up to date after an import.", error);
    // In a job the error is the job's to see, so it is tried again. A script or a test carries on as before.
    if (opts.progress) throw error;
  }
}

/**
 * Brings the player model up to date and scores the recent weeks again. The model is one
 * transaction: stopped part way it changes nothing and the touched days stay marked. Each week is
 * its own. So doing this again after an interruption ends in the same place.
 */
export async function bringUpToDate(who: Who, why: string, opts: { full?: boolean; progress?: Progress } = {}): Promise<RunSummary[]> {
  opts.progress?.({ step: "Bringing the player model up to date" });
  // A new game list can move any session to another product, so the model is rebuilt whole.
  const model = await rebuildModel(who.orgId, { full: opts.full });
  if (model.playerDays >= LARGE_CHANGE) await tidy("player_days", "player_facts", "player_baselines");
  // New data can change what any recent week says, so the recent weeks are scored again.
  const runs = await runRecentWeeks(who.orgId, getClock().now(), undefined, (done, total) => opts.progress?.({ step: "Scoring the weeks", done, total }));
  await logScored(who, runs, why);
  return runs;
}

/** Walks away from an upload before it is committed. The file is removed. */
export async function abandonImport(who: Who, id: string): Promise<void> {
  const record = await getImport(who.orgId, id);
  if (!record || (record.status !== "uploaded" && record.status !== "checked")) return;
  await removeStaged(record.stagedPath);
  await updateImport(who.orgId, id, { status: "abandoned", stagedPath: null, profile: null });
  await logAccess({ orgId: who.orgId, actor: who.member, action: "import.discarded", subject: { type: "import", id }, reason: `${record.kind} file ${record.fileName}`, meta: { fileName: record.fileName } });
}

/** The weekly lists were scored: who set it off, which weeks, under which rules, and how many players it locked. */
export async function logScored(who: Who, runs: RunSummary[], why: string): Promise<void> {
  // Frozen weeks were left as they stood, so they are counted and not claimed as scored.
  const scored = runs.filter((r) => !r.frozen);
  if (scored.length === 0) return;
  const newest = scored.at(-1)!;
  await logAccess({
    orgId: who.orgId, actor: who.member, action: "weeks.scored", subject: { type: "weeks", id: scored.length === 1 ? newest.weekId : `${scored[0]!.weekId} to ${newest.weekId}` }, reason: why,
    meta: { weeks: scored.length, frozenLeftAlone: runs.length - scored.length, ruleSetVersion: newest.ruleSetVersion, newLocks: scored.reduce((sum, r) => sum + r.newLocks, 0) },
  });
}

export async function earlierImportOfSameFile(orgId: string, record: ImportRecord): Promise<ImportRecord | null> {
  return findCommittedByHash(orgId, record.fileHash, record.id);
}

export type { CheckResult };

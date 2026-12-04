// The four steps as the server runs them: upload, match columns, check, commit. The screens, the
// upload route and the command line all go through here, so there is one pipeline, not three.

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
import { removeStaged, saveUpload } from "@/lib/import/store";

export interface Who {
  orgId: string;
  member: { id: string; displayName: string };
}

export class ImportError extends Error {}

async function refuse(who: Who, id: string, stagedPath: string | null, refusal: string): Promise<void> {
  await removeStaged(stagedPath);
  await updateImport(who.orgId, id, { status: "refused", refusal, stagedPath: null, profile: null });
  await logAccess({ orgId: who.orgId, actor: who.member, action: "import.refused", subject: { type: "import", id }, reason: refusal });
}

/** Step 1. Saves the file, reads its header, and refuses it at once if a column name is personal. */
export async function receiveUpload(who: Who, fileName: string, kindHint: string | null, body: WebStream<Uint8Array>): Promise<string> {
  const cleanName = fileName.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "upload.csv";
  if (!/\.csv$/i.test(cleanName)) throw new ImportError("Only .csv files can be imported.");

  const id = randomUUID();
  const now = getClock().now();
  const saved = await saveUpload(id, body);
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
  const mapping = suggestMapping(headers, kind, shape?.mapping, profile);
  const reading = suggestReading({ kind, mapping, profile, saved: shape?.reading, zone, delimiter });
  await createImport({ ...base, ...stored, kind, status: "uploaded", mapping, reading: reading as Record<string, unknown> });
  await logAccess({ orgId: who.orgId, actor: who.member, action: "import.uploaded", subject: { type: "import", id }, reason: `${kind} file ${cleanName}`, meta: { fileName: cleanName, fileHash: saved.hash } });

  // Week two: the saved mapping fits and every word in the file is known, so the file goes straight to the check.
  if (shape && savedMappingFits(headers, kind, shape.mapping) && unmatchedWords(kind, mapping, reading, profile).length === 0) {
    await runCheck(who, id, kind, mapping, reading);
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

/**
 * Steps 2 and 3. Records the mapping and the reading, reads the whole file, changes nothing else.
 * Without a reading, the one Londa proposes for the file is used.
 */
export async function runCheck(who: Who, id: string, kind: FileKind, mapping: Mapping, given?: Reading | null): Promise<void> {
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
  const missing = missingRequired(kind, clean);
  if (missing.length > 0) {
    await updateImport(who.orgId, id, { kind, mapping: clean, reading: asStored, status: "uploaded", checkResult: null });
    throw new ImportError(`Choose a column for: ${missing.join(", ")}.`);
  }

  const result = await checkFile(record.stagedPath, kind, clean, record.headers, getClock().now(), reading);
  if (result.pii.length > 0) {
    await updateImport(who.orgId, id, { kind, mapping: clean, reading: asStored });
    await refuse(who, id, record.stagedPath, refusalText(result.pii));
    return;
  }
  await updateImport(who.orgId, id, {
    kind,
    mapping: clean,
    reading: asStored,
    status: "checked",
    checkResult: result as unknown as Record<string, unknown>,
    rowsRead: result.rowsRead,
    rowsSetAside: result.rowsSetAside,
  });
}

/** Step 4. One transaction. Saves the mapping for next week and writes the audit row. */
/**
 * `rebuild: false` leaves the player model and the weekly runs for the caller to bring up to date, which a script
 * loading several files in a row does once at the end.
 */
export async function runCommit(who: Who, id: string, opts: { rebuild?: boolean } = {}): Promise<CommitResult | null> {
  const record = await staged(who, id, ["checked"]);
  if (!isFileKind(record.kind) || !record.mapping) throw new ImportError("Match the columns before committing.");
  const now = getClock().now();
  const reading = record.reading ? cleanReading(record.kind, record.reading, ((record.reading as Reading).delimiter ?? ","), await getOrgZone(who.orgId)) : null;

  let result: CommitResult;
  try {
    result = await commitFile({
      orgId: who.orgId, importId: id, path: record.stagedPath, kind: record.kind, mapping: record.mapping, headers: record.headers, now, reading,
    });
  } catch (error) {
    if (error instanceof PiiRefused) {
      await refuse(who, id, record.stagedPath, refusalText(error.findings));
      return null;
    }
    throw error;
  }

  await removeStaged(record.stagedPath);
  await updateImport(who.orgId, id, { profile: null });
  // Next week's file of this kind is read the same way without being asked.
  await saveMapping(who.orgId, record.kind, record.mapping, now, reading);
  // The rows are safe. Bringing the player model up to date is a separate step: if it fails, the
  // import stands, the touched days stay marked, and the next rebuild picks them up.
  // Messages sent change nothing the weeks are scored from.
  if (opts.rebuild !== false && record.kind !== "sends") {
    try {
      // A new game list can move any session to another product, so the model is rebuilt whole.
      await rebuildModel(who.orgId, { full: record.kind === "games" });
      // New data can change what any recent week says, so the recent weeks are scored again.
      await logScored(who, await runRecentWeeks(who.orgId, now), `After importing ${record.fileName}`);
    } catch (error) {
      console.error("The player model or the weekly runs could not be brought up to date after an import.", error);
    }
  }
  await logAccess({
    orgId: who.orgId,
    actor: who.member,
    action: "import.committed",
    subject: { type: "import", id },
    reason: `${record.kind} file ${record.fileName}`,
    meta: { fileHash: record.fileHash, rowsRead: result.rowsRead, rowsAdded: result.rowsAdded, rowsUpdated: result.rowsUpdated, rowsSetAside: result.rowsSetAside },
  });
  return result;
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

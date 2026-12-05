// A look: the connector goes to its folder, reads what is new, and takes each file through the
// same four steps a person takes on the Imports screen (lib/import/flow.ts). Nothing here writes
// a row of its own: a file a connector brings in is checked, refused, set aside and audited
// exactly as an uploaded one is.
//
// A file is written without anyone pressing a button only when nothing about it is new: its
// columns are the ones a person matched before, every word in it is known, and (unless the
// operator chose otherwise) the check set no row aside. Anything else is held for a person, who
// finishes it on the Imports screen.
//
// Every part can be done again. A look that was interrupted is picked up by looking once more.

import { Readable } from "node:stream";
import type { ReadableStream as WebStream } from "node:stream/web";
import { getImport, type ImportRecord } from "@/db/queries/imports";
import { logAccess } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { DROP_FOLDER, filesBox, NO_BOX, readerOn } from "@/lib/connectors/box";
import { addressFor } from "@/lib/connectors/net";
import { tellAdmins } from "@/lib/connectors/notify";
import { nextLook } from "@/lib/connectors/schedule";
import { ConnectError, withSftp, type RemoteFile, type Sftp, type SftpTarget } from "@/lib/connectors/sftp";
import { getConnector, isReady, openConnectorSecret, openFiles, recordLook, seenBefore, setFile, startFile, type Connector } from "@/lib/connectors/store";
import { formatDateTime } from "@/lib/format";
import { abandonImport, bringUpToDate, earlierImportOfSameFile, ImportError, receiveUpload, runCheck, runCommit, type CheckResult, type Progress, type Who } from "@/lib/import/flow";
import { FILE_KINDS, isFileKind } from "@/lib/import/kinds";
import { countUpload, UPLOAD_LIMIT } from "@/lib/import/limits";
import { detectKind } from "@/lib/import/map";
import type { Reading } from "@/lib/import/read";
import { MAX_UPLOAD_BYTES, UploadTooLarge } from "@/lib/import/store";
import { JobRefused } from "@/lib/jobs/refused";
import { isUnfinishedName, whyHeld } from "@/lib/connectors/judge";

/** The most files one look takes. The rest wait for the next. */
export const FILES_PER_LOOK = 30;

/** A file still being written is left for the next look: its size must hold still for this long. */
const settleMs = (): number => {
  const set = Number(process.env.LONDA_CONNECTOR_SETTLE_MS);
  return Number.isFinite(set) && set >= 0 && process.env.LONDA_CONNECTOR_SETTLE_MS ? set : 3000;
};
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The connector, as the one who did it: its files, checks and commits are on record under its name. */
export const actorOf = (c: { orgId: string; name: string }): Who => ({ orgId: c.orgId, member: { id: null, displayName: `Connector: ${c.name}` } });

/** Where a connector reads from, with the secret opened for this one use. */
export async function targetOf(c: Connector): Promise<{ target: SftpTarget; folder: string }> {
  if (c.kind === "drop") {
    const box = await filesBox();
    if (!box) throw new ConnectError(NO_BOX, "other");
    if (!c.dropAccount) throw new ConnectError("This connector has no drop folder yet.", "other");
    return { target: readerOn(box, c.dropAccount), folder: DROP_FOLDER };
  }
  const secret = await openConnectorSecret(c.orgId, c.id);
  if (!c.host || !c.port || !c.username || !c.hostKey || !secret) throw new ConnectError("The server's details are not all saved yet.", "other");
  // The name is turned into an address once, here, and that address is the one connected to.
  const host = await addressFor(c.host);
  return {
    target: { host, shownAs: c.host, port: c.port, username: c.username, hostKey: c.hostKey, ...(c.auth === "key" ? { privateKey: secret } : { password: secret }) },
    folder: c.folder || "/",
  };
}

const kindOrder = (name: string): number => {
  const kind = detectKind(name, []);
  return kind ? FILE_KINDS.indexOf(kind) : FILES_PER_LOOK;
};

const pathIn = (folder: string, name: string): string => `${folder.replace(/\/+$/, "")}/${name}`;

/** What is there to take: plain files, finished, holding still, and (for a pull) not read before. */
async function whatIsNew(c: Connector, sftp: Sftp, folder: string): Promise<{ take: RemoteFile[]; left: number }> {
  const first = (await sftp.list(folder)).filter((f) => !isUnfinishedName(f.name));
  if (first.length === 0) return { take: [], left: 0 };
  await wait(settleMs());
  const second = new Map((await sftp.list(folder)).map((f) => [f.name, f]));
  const still = first.filter((f) => {
    const again = second.get(f.name);
    return again && again.size === f.size && again.modifiedAt.getTime() === f.modifiedAt.getTime();
  });
  const fresh: RemoteFile[] = [];
  for (const f of still) {
    const seen = await seenBefore(c.orgId, c.id, f);
    // Read before and still in the drop folder: the look that read it stopped before removing it.
    if (seen && c.kind === "drop") await sftp.remove(pathIn(folder, f.name)).catch(() => {});
    if (!seen) fresh.push(f);
  }
  fresh.sort((a, b) => kindOrder(a.name) - kindOrder(b.name) || a.name.localeCompare(b.name));
  return { take: fresh.slice(0, FILES_PER_LOOK), left: Math.max(0, fresh.length - FILES_PER_LOOK) + (first.length - still.length) };
}

interface Tally {
  read: number;
  imported: number;
  held: number;
  refused: number;
  duplicate: number;
  left: number;
}

/** Reads one file off the server and into an import, and says what it is fit for. */
async function fetchOne(c: Connector, actor: Who, sftp: Sftp, folder: string, f: RemoteFile, tally: Tally): Promise<void> {
  const now = getClock().now();
  tally.read += 1;
  const fileId = await startFile({ orgId: c.orgId, connectorId: c.id, name: f.name, size: f.size, modifiedAt: f.modifiedAt, now });
  const path = pathIn(folder, f.name);
  const done = async (status: "refused" | "duplicate" | "held" | "ready", note: string | null, importId?: string, fileHash?: string) => {
    await setFile(c.orgId, fileId, { status, note, importId, fileHash });
    // In the drop folder a file is Londa's to clear away once it is safely read, whatever became of it.
    if (c.kind === "drop") await sftp.remove(path);
  };

  if (f.size > MAX_UPLOAD_BYTES) {
    const why = "The file is larger than 500 MB. Send a shorter period.";
    await logAccess({ orgId: c.orgId, actor: actor.member, action: "import.refused", subject: { type: "upload", id: f.name }, reason: why });
    tally.refused += 1;
    // Not read: 500 MB is not fetched just to be thrown away. Its line in the log says why it was not taken.
    await setFile(c.orgId, fileId, { status: "refused", note: why });
    if (c.kind === "drop") await sftp.remove(path);
    return;
  }

  const fits = new Set<string>();
  let importId: string;
  try {
    const body = Readable.toWeb(sftp.read(path)) as unknown as WebStream<Uint8Array>;
    importId = await receiveUpload(actor, f.name, null, body, { check: async (id) => void fits.add(id) });
  } catch (error) {
    if (error instanceof ImportError || error instanceof UploadTooLarge) {
      tally.refused += 1;
      return done("refused", error instanceof ImportError ? error.message : "The file is larger than 500 MB. Send a shorter period.");
    }
    // The server would not hand the file over (SFTP answers with a number): most often the account may list the folder but not read the file.
    if (typeof (error as { code?: unknown }).code === "number") {
      const why = `${f.name} is in the folder but the server would not let it be read: ${(error as Error).message}. Check that the account Londa signs in as may read the files.`;
      await setFile(c.orgId, fileId, { status: "failed", note: why });
      throw new ConnectError(why, "folder");
    }
    throw error;
  }
  const record = (await getImport(c.orgId, importId))!;
  await logAccess({
    orgId: c.orgId, actor: actor.member, action: "connector.file_fetched", subject: { type: "import", id: importId },
    reason: `${f.name}, ${c.kind === "drop" ? "from the drop folder" : `from ${c.host}`}`, meta: { connector: c.id, fileName: f.name, bytes: f.size, fileHash: record.fileHash },
  });

  if (record.status === "refused") {
    tally.refused += 1;
    return done("refused", record.refusal, importId, record.fileHash);
  }
  const earlier = await earlierImportOfSameFile(c.orgId, record);
  if (earlier) {
    await abandonImport(actor, importId);
    tally.duplicate += 1;
    return done("duplicate", `The very same file was imported on ${formatDateTime(earlier.committedAt ?? earlier.createdAt)}, so it was not imported again.`, importId, record.fileHash);
  }
  if (!fits.has(importId)) {
    const why = isFileKind(record.kind)
      ? "Its columns, or some of its words, are not ones Londa has been told about. Match them on the Imports screen: next time a file like it goes straight through."
      : "Londa cannot tell what kind of file this is. Say what it is on the Imports screen.";
    await hold(c, actor, importId, f.name, why);
    tally.held += 1;
    return done("held", why, importId, record.fileHash);
  }
  return done("ready", null, importId, record.fileHash);
}

async function hold(c: Connector, actor: Who, importId: string, name: string, why: string): Promise<void> {
  await logAccess({ orgId: c.orgId, actor: actor.member, action: "connector.file_held", subject: { type: "import", id: importId }, reason: `${name}: ${why}`, meta: { connector: c.id, fileName: name } });
}

/** Takes every file that is ready through its check and, when nothing about it is new, its commit. */
async function takeThrough(c: Connector, actor: Who, tally: Tally, progress: Progress): Promise<void> {
  const files = (await openFiles(c.orgId, c.id)).sort((a, b) => kindOrder(a.name) - kindOrder(b.name) || a.name.localeCompare(b.name));
  let full = false;
  let written = 0;
  for (const file of files) {
    if (file.status === "written") {
      written += 1;
      continue;
    }
    if (!file.importId) continue;
    let record: ImportRecord | null = await getImport(c.orgId, file.importId);
    if (!record) continue;
    try {
      if (record.status === "uploaded" && isFileKind(record.kind) && record.mapping) {
        progress({ step: `Checking ${file.name}` });
        await runCheck(actor, record.id, record.kind, record.mapping, record.reading as Reading | null);
        record = (await getImport(c.orgId, record.id))!;
      }
      if (record.status === "refused") {
        tally.refused += 1;
        await setFile(c.orgId, file.id, { status: "refused", note: record.refusal });
        continue;
      }
      if (record.status === "checked") {
        const why = whyHeld(record.checkResult as unknown as CheckResult, c.schedule.onUnreadable);
        if (why) {
          await hold(c, actor, record.id, file.name, why);
          tally.held += 1;
          await setFile(c.orgId, file.id, { status: "held", note: why });
          continue;
        }
        await runCommit(actor, record.id, { rebuild: false, progress: (p) => progress({ ...p, step: `${p.step}: ${file.name}` }) });
        record = (await getImport(c.orgId, record.id))!;
      }
      if (record.status === "refused") {
        tally.refused += 1;
        await setFile(c.orgId, file.id, { status: "refused", note: record.refusal });
      } else if (record.status === "committed") {
        // A new game list can move any session to another product, so the model is then rebuilt whole.
        full ||= record.kind === "games";
        written += record.kind === "sends" ? 0 : 1;
        tally.imported += 1;
        await setFile(c.orgId, file.id, { status: record.kind === "sends" ? "imported" : "written", note: record.rowsSetAside > 0 ? `${record.rowsSetAside} rows could not be read and were set aside.` : null });
      }
    } catch (error) {
      if (!(error instanceof ImportError)) throw error;
      await hold(c, actor, file.importId, file.name, error.message);
      tally.held += 1;
      await setFile(c.orgId, file.id, { status: "held", note: error.message });
    }
  }
  if (written === 0) return;
  // The rows are in. The player model takes them up and the recent weeks are scored once, for all the files together.
  await bringUpToDate(actor, `After the connector ${c.name} brought in ${written === 1 ? "a file" : `${written} files`}`, { full, progress });
  for (const file of await openFiles(c.orgId, c.id)) if (file.status === "written") await setFile(c.orgId, file.id, { status: "imported", note: file.note });
}

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

function summary(t: Tally): string {
  if (t.read + t.refused + t.duplicate + t.imported + t.held === 0) return t.left > 0 ? "Nothing was taken: the files there are still being written." : "Nothing new.";
  const parts = [
    t.imported > 0 ? `${t.imported} imported` : null,
    t.held > 0 ? `${t.held} held for a person` : null,
    t.refused > 0 ? `${t.refused} refused` : null,
    t.duplicate > 0 ? `${t.duplicate} already imported before` : null,
  ].filter(Boolean);
  return `${count(t.read, "file")} found${parts.length > 0 ? `: ${parts.join(", ")}` : ""}.${t.left > 0 ? ` ${count(t.left, "file waits", "files wait")} for the next look.` : ""}`;
}

/** Writes down how a look ended, and tells people what they need to know: once when it begins to fail, and when a file needs them. */
async function conclude(c: Connector, actor: Who, tally: Tally, problem: ConnectError | null): Promise<void> {
  const now = getClock().now();
  const message = problem ? problem.message : summary(tally);
  const { wasFailing } = await recordLook(c.orgId, c.id, { ok: !problem, message, now, nextLookAt: nextLook(c.kind, c.schedule, now, !problem) });
  if (problem && !wasFailing) {
    await logAccess({ orgId: c.orgId, actor: actor.member, action: "connector.look_failed", subject: { type: "connector", id: c.name }, reason: problem.message, meta: { connector: c.id, kind: problem.kind } });
    await tellAdmins(c.orgId, `Londa cannot read the connector ${c.name}`, [
      c.kind === "drop" ? "Londa could not look in your drop folder." : `Londa could not read your server ${c.host}.`,
      problem.message,
      "Londa keeps trying, and will not write again until it works or you change something. No file is imported meanwhile.",
    ]);
  }
  if (!problem && wasFailing) {
    await logAccess({ orgId: c.orgId, actor: actor.member, action: "connector.recovered", subject: { type: "connector", id: c.name }, reason: "It can be read again.", meta: { connector: c.id } });
  }
  if (tally.held + tally.refused > 0) {
    await tellAdmins(c.orgId, `${count(tally.held + tally.refused, "file needs", "files need")} you: connector ${c.name}`, [
      `The connector ${c.name} found ${count(tally.read, "file")}.`,
      ...(tally.held > 0 ? [`${count(tally.held, "file was", "files were")} held for a person. Open each on the Imports screen to finish or discard it.`] : []),
      ...(tally.refused > 0 ? [`${count(tally.refused, "file was", "files were")} refused. The connector's log says why.`] : []),
    ]);
  }
}

/**
 * The quick look the schedule makes first: is there anything to do at all. Most looks find
 * nothing, and those are settled here without a piece of background work being made for each.
 * Returns true when the look is over, false when there are files to read.
 */
export async function peek(c: Connector): Promise<boolean> {
  const actor = actorOf(c);
  const tally: Tally = { read: 0, imported: 0, held: 0, refused: 0, duplicate: 0, left: 0 };
  try {
    const { target, folder } = await targetOf(c);
    const waiting = await withSftp(target, async (sftp) => {
      const there = (await sftp.list(folder)).filter((f) => !isUnfinishedName(f.name));
      if (c.kind === "drop") return there.length;
      let fresh = 0;
      for (const f of there) if (!(await seenBefore(c.orgId, c.id, f))) fresh += 1;
      return fresh;
    });
    if (waiting > 0 || (await openFiles(c.orgId, c.id)).length > 0) return false;
  } catch (error) {
    if (!(error instanceof ConnectError)) throw error;
    await conclude(c, actor, tally, error);
    return true;
  }
  await conclude(c, actor, tally, null);
  return true;
}

/**
 * One look, start to end. `asked`: a person pressed Look now, so a server that cannot be read is
 * shown to them as the work failing. On the schedule it is recorded on the connector instead, and
 * said once, not at every look.
 */
export async function look(orgId: string, connectorId: string, progress: Progress, asked: boolean): Promise<void> {
  const c = await getConnector(orgId, connectorId);
  if (!c) throw new JobRefused("That connector does not exist.");
  if (!isReady(c) || !c.on) throw new JobRefused("That connector is not switched on.");
  const actor = actorOf(c);
  const tally: Tally = { read: 0, imported: 0, held: 0, refused: 0, duplicate: 0, left: 0 };
  let problem: ConnectError | null = null;

  progress({ step: c.kind === "drop" ? "Looking in the drop folder" : `Going to ${c.host}` });
  try {
    const { target, folder } = await targetOf(c);
    await withSftp(target, async (sftp) => {
      const found = await whatIsNew(c, sftp, folder);
      tally.left = found.left;
      let n = 0;
      for (const f of found.take) {
        // The same hold a person's uploads are under: a flood of files is not taken, by whatever door.
        const held = await countUpload(c.orgId, null);
        if (held) {
          if (held.first) await logAccess({ orgId: c.orgId, actor: actor.member, action: "import.refused", subject: { type: "upload", id: "too many files" }, reason: `More than ${UPLOAD_LIMIT.files} files arrived in ${UPLOAD_LIMIT.minutes} minutes, so no more are taken for now.` });
          tally.left += found.take.length - n;
          break;
        }
        progress({ step: `Reading ${f.name}`, done: n, total: found.take.length });
        await fetchOne(c, actor, sftp, folder, f, tally);
        n += 1;
      }
    });
  } catch (error) {
    if (!(error instanceof ConnectError)) throw error;
    problem = error;
  }

  // What was read before the connection failed, or on an earlier look that was interrupted, is still taken through.
  await takeThrough(c, actor, tally, progress);
  await conclude(c, actor, tally, problem);
  if (problem && asked) throw new JobRefused(problem.message);
}

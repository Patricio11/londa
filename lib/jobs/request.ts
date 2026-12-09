// Asking for background work, from a screen. The quick checks are made at once, so a person is
// told straight away what they can put right. The long part is recorded as a job and queued.

import { getImport } from "@/db/queries/imports";
import { ImportError, prepareCheck, type Who } from "@/lib/import/flow";
import type { FileKind, Mapping } from "@/lib/import/kinds";
import type { Reading } from "@/lib/import/read";
import { isHostedDemo } from "@/lib/env";
import { enqueue } from "@/lib/jobs/queue";
import { createJob, openJobFor, type JobKind } from "@/lib/jobs/store";

async function request(who: Who, kind: JobKind, subject: string | null, step: string, payload?: Record<string, unknown>): Promise<string> {
  const id = await createJob({ orgId: who.orgId, kind, subject, by: who.member, step, payload });
  if (isHostedDemo()) {
    // No worker to hand it to: the work runs here, once the answer has been sent. One try, and a failure is recorded as one.
    const { after } = await import("next/server");
    const { runJob } = await import("@/lib/jobs/work");
    after(() => runJob({ orgId: who.orgId, jobId: id }, true).catch((error) => console.error("Background work stopped in the hosted demo.", error)));
    return id;
  }
  await enqueue({ orgId: who.orgId, jobId: id });
  return id;
}

/** One piece of work at a time for a subject: a second press while the first is under way changes nothing. */
async function alreadyUnderWay(who: Who, subject: string): Promise<string | null> {
  return (await openJobFor(who.orgId, subject))?.id ?? null;
}

/** Steps 2 and 3 from the screen: the columns are recorded now, and the file is read in the background. */
export async function requestCheck(who: Who, importId: string, kind: FileKind, mapping: Mapping, reading?: Reading | null): Promise<string> {
  const open = await alreadyUnderWay(who, importId);
  if (open) return open;
  await prepareCheck(who, importId, kind, mapping, reading);
  return request(who, "import.check", importId, "Waiting to read the file");
}

/** A check of a file whose columns and reading are already recorded (week two, straight from the upload). */
export async function requestStoredCheck(who: Who, importId: string): Promise<string> {
  return (await alreadyUnderWay(who, importId)) ?? request(who, "import.check", importId, "Waiting to read the file");
}

/** Step 4 from the screen. */
export async function requestCommit(who: Who, importId: string): Promise<string> {
  const open = await alreadyUnderWay(who, importId);
  if (open) return open;
  const record = await getImport(who.orgId, importId);
  if (!record) throw new ImportError("That import does not exist.");
  if (record.status !== "checked") throw new ImportError(`That import is ${record.status} and cannot be changed.`);
  return request(who, "import.commit", importId, "Waiting to write the rows");
}

export const MODEL_SUBJECT = "model";

export async function requestModelUpdate(who: Who): Promise<string> {
  return (await alreadyUnderWay(who, MODEL_SUBJECT)) ?? request(who, "model.update", MODEL_SUBJECT, "Waiting to bring the player model up to date");
}

export async function requestWeekScore(who: Who, weekId: string): Promise<string> {
  return (await alreadyUnderWay(who, weekId)) ?? request(who, "week.score", weekId, "Waiting to score the week");
}

/** Deleting what a retention report named. The decision is recorded first, by name. */
export async function requestPrune(who: Who, reportId: string): Promise<string> {
  return (await alreadyUnderWay(who, reportId)) ?? request(who, "retention.prune", reportId, "Waiting to delete the rows");
}

/** An operator's exit. The work is recorded on Londa's own side: the operator's own records are what it removes. */
export async function requestExit(platform: Who, exitId: string): Promise<string> {
  return (await alreadyUnderWay(platform, exitId)) ?? request(platform, "org.exit", exitId, "Waiting to export the records");
}

/** A connector's look. `asked`: a person pressed Look now, so they are shown how it ended. */
export async function requestLook(who: Who, connectorId: string, asked: boolean): Promise<string> {
  return (await alreadyUnderWay(who, connectorId)) ?? request(who, "connector.look", connectorId, "Waiting to look", { asked });
}

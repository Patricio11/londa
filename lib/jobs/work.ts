// What each kind of background work does. A job is run as its operator's work and nothing else
// (db/context.ts), by the member who asked for it, and every part of it can be done again: work
// that was interrupted is picked up by running it once more.

import { inOrg } from "@/db/context";
import { getRun } from "@/db/queries/work";
import { getClock } from "@/lib/clock";
import { bringUpToDate, checkStaged, ImportError, logScored, runCommit, type Progress, type Who } from "@/lib/import/flow";
import { finishJob, getJob, reportProgress, startJob, type Job } from "@/lib/jobs/store";
import { isReopened } from "@/lib/platform/requests";
import { look } from "@/lib/connectors/look";
import { runExit } from "@/lib/exit/exit";
import { JobRefused } from "@/lib/jobs/refused";
import { prune } from "@/lib/retention/retention";
import { runWeek } from "@/lib/run/run";
import { parseWeekId } from "@/lib/week";

export { JobRefused };

const PROBLEM = "Something went wrong and the work stopped. Nothing was half done. Try again, and tell Londa if it happens twice.";

/** Writes progress no more than a few times a second, and never lets a slow write hold the work up. */
function progressFor(job: Job): { report: Progress; settle: () => Promise<void> } {
  let last = 0;
  let latest: Parameters<Progress>[0] | null = null;
  let writing: Promise<void> = Promise.resolve();
  const write = () => {
    const p = latest;
    latest = null;
    // Written as the job's own operator, whatever scope the work itself has opened (an exit works inside another operator).
    if (p) writing = writing.then(() => inOrg(job.orgId, () => reportProgress(job.orgId, job.id, p))).catch(() => {});
  };
  return {
    report: (p) => {
      latest = p;
      // Only how long since the last write, never the time of day: the one clock is not involved.
      const now = performance.now();
      // A new step is always shown. Counts within a step are thinned out.
      if (p.done === undefined || p.done === 0 || now - last >= 300) {
        last = now;
        write();
      }
    },
    settle: async () => {
      write();
      await writing;
    },
  };
}

async function perform(job: Job, who: Who, progress: Progress): Promise<void> {
  switch (job.kind) {
    case "import.check":
      await checkStaged(who, job.subject ?? "", progress);
      return;
    case "import.commit":
      await runCommit(who, job.subject ?? "", { progress, resume: job.attempts > 1 });
      return;
    case "model.update":
      await bringUpToDate(who, "Brought up to date by hand", { progress });
      return;
    case "week.score": {
      const week = parseWeekId(job.subject ?? "");
      const run = week ? await getRun(job.orgId, week.id) : null;
      const now = getClock().now();
      if (!week || !run) throw new JobRefused("That week has no lists.");
      if (!isReopened(run.reopenedUntil, now)) throw new JobRefused("That week is frozen. Ask the platform owner to reopen it first.");
      progress({ step: `Scoring week ${week.week}` });
      await logScored(who, [await runWeek(job.orgId, week, now)], `Week ${week.week} scored again, reopened by the platform owner`);
      return;
    }
    case "retention.prune":
      await prune(job.orgId, job.subject ?? "", who.member, progress);
      return;
    case "connector.look":
      await look(job.orgId, job.subject ?? "", progress, job.payload.asked === true);
      return;
    case "org.exit":
      await runExit(job.subject ?? "", progress);
      return;
  }
}

/**
 * Runs one job to its end. Returns normally when it is finished, done or failed for good. Throws
 * when it should be tried again, which the queue then does.
 */
export async function runJob(ticket: { orgId: string; jobId: string }, lastTry: boolean): Promise<void> {
  await inOrg(ticket.orgId, async () => {
    const job = await startJob(ticket.orgId, ticket.jobId);
    // Finished already, or never recorded: there is nothing to do.
    if (!job) return;
    const who: Who = { orgId: job.orgId, member: { id: job.by.id, displayName: job.by.displayName } };
    const { report, settle } = progressFor(job);
    try {
      await perform(job, who, report);
      await settle();
      await finishJob(job.orgId, job.id, { status: "done" });
    } catch (error) {
      await settle();
      if (error instanceof ImportError || error instanceof JobRefused) {
        await finishJob(job.orgId, job.id, { status: "failed", error: error.message });
        return;
      }
      console.error(`Background work ${job.kind} ${job.id} stopped.`, error);
      if (lastTry) {
        await finishJob(job.orgId, job.id, { status: "failed", error: PROBLEM });
        return;
      }
      await reportProgress(job.orgId, job.id, { step: "Interrupted. Londa is picking it up again." });
      throw error;
    }
  });
}

/** A job nobody will run again, because the queue gave up on it. */
export async function giveUp(ticket: { orgId: string; jobId: string }): Promise<void> {
  await inOrg(ticket.orgId, async () => {
    const job = await getJob(ticket.orgId, ticket.jobId);
    if (job && (job.status === "queued" || job.status === "running")) await finishJob(job.orgId, job.id, { status: "failed", error: PROBLEM });
  });
}

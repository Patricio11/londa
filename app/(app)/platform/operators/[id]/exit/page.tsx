import type { Metadata } from "next";
import Link from "next/link";
import { RemoveExportButton } from "@/components/admin/PlatformControls";
import { JobProgress } from "@/components/jobs/JobProgress";
import { buttonClass } from "@/components/ui/Button";
import { BlockedState } from "@/components/ui/State";
import { exitOf } from "@/lib/exit/store";
import { formatCount, formatDateTime } from "@/lib/format";
import { latestJobFor } from "@/lib/jobs/store";
import { getOperator } from "@/lib/platform/operators";
import { platformPage } from "@/lib/platform/page-guard";

export const metadata: Metadata = { title: "Operator exit" };

export default async function ExitPage({ params }: { params: Promise<{ id: string }> }) {
  const page = await platformPage("platform.operators", "Operators");
  if (!page) return null;
  if ("blocked" in page) return page.blocked;
  const op = await getOperator((await params).id);
  const exit = op ? await exitOf(op.id) : null;
  const back = (
    <Link href={op ? `/platform/operators/${op.id}` : "/platform/operators"} className="self-start text-[13px] text-blue underline underline-offset-2">
      {op ? op.name : "All operators"}
    </Link>
  );
  if (!op || !exit) {
    return (
      <BlockedState title="No exit to show" action={back}>
        Nothing has been exported or deleted for this operator.
      </BlockedState>
    );
  }
  const job = await latestJobFor(page.session.org.id, exit.id);
  const running = exit.status !== "done" && job && (job.status === "queued" || job.status === "running");
  return (
    <>
      <div className="flex flex-col gap-1">
        {back}
        <h2 className="text-[22px] font-semibold tracking-[-0.01em]">{op.name} is leaving</h2>
        <p className="text-ink-2" data-testid="exit-status" data-status={exit.status}>
          Asked for by {exit.askedBy.displayName} on {formatDateTime(exit.askedAt)}. {exit.reason}
        </p>
      </div>
      {running ? (
        <JobProgress id={job.id} initial={{ status: job.status, step: job.step, done: job.done, total: job.total }} title="Exporting its records, then deleting its data" />
      ) : null}
      {exit.status !== "done" && !running ? (
        <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium" data-testid="exit-stopped">
          The work stopped before it finished{job?.error ? `: ${job.error}` : "."} What it had deleted stays deleted and is counted. Tell Londa&apos;s engineer before anything else is done to this operator.
        </p>
      ) : null}
      {exit.status === "done" && exit.certificateHtml ? (
        <>
          <section className="flex flex-col gap-3 rounded-panel border border-rule bg-sheet px-5 py-4" aria-label="Export">
            <h3 className="text-[15px] font-semibold">The export</h3>
            {exit.exportRemovedAt ? (
              <p className="text-ink-2" data-testid="export-removed">
                Removed from Londa on {formatDateTime(exit.exportRemovedAt)} by {exit.exportRemovedBy}. The certificate still prints its SHA-256.
              </p>
            ) : (
              <>
                <p className="max-w-[640px] text-ink-2">
                  One zip file, {formatCount(exit.exportBytes ?? 0)} bytes: a CSV for each kind of record, the signed packs, and the audit log
                  with its seals. Hand it to the operator, then remove it from Londa: it is the last of the operator&apos;s data here.
                </p>
                <div className="flex flex-wrap gap-3">
                  <a href={`/platform/operators/${op.id}/exit/export`} className={buttonClass("primary")} data-testid="download-export">
                    Download the export
                  </a>
                  <RemoveExportButton exit={exit.id} />
                </div>
              </>
            )}
          </section>
          <p className="text-[13px] text-ink-2">
            The certificate below is stored as it was written. Its SHA-256 is <span className="font-mono break-all" data-testid="certificate-hash">{exit.certificateHash}</span>. Print this page to give it to the operator.
          </p>
          <div data-testid="exit-certificate" dangerouslySetInnerHTML={{ __html: exit.certificateHtml }} />
        </>
      ) : null}
    </>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { desc, eq, and, asc } from "drizzle-orm";
import { db } from "@/db/client";
import { importRejects } from "@/db/schema";
import { getImport, getOrgZone, getSavedShape } from "@/db/queries/imports";
import { CommitForm } from "@/components/imports/CommitForm";
import { JobProgress } from "@/components/jobs/JobProgress";
import { MatchForm } from "@/components/imports/MatchForm";
import { LinkButton } from "@/components/ui/Button";
import { LedgerLine } from "@/components/ui/LedgerLine";
import { BlockedState } from "@/components/ui/State";
import { Steps } from "@/components/ui/Steps";
import { formatCount, formatDateTime, formatDayRange } from "@/lib/format";
import type { CheckResult } from "@/lib/import/check";
import { earlierImportOfSameFile } from "@/lib/import/flow";
import { importReaderOrNull } from "@/lib/import/guard";
import { latestJobFor } from "@/lib/jobs/store";
import { FIELDS, IMPORT_STEPS, isFileKind, KIND_LABEL } from "@/lib/import/kinds";
import { suggestMapping } from "@/lib/import/map";
import type { FileProfile } from "@/lib/import/profile";
import type { Delimiter, Reading } from "@/lib/import/read";
import { suggestReading } from "@/lib/import/reading";
import { askForRole } from "@/lib/role-words";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Import" };

const DELIMITER_WORD: Record<Delimiter, string> = { ",": "commas", ";": "semicolons", "\t": "tabs", "|": "pipes" };

function Problems({ title, problems }: { title: string; problems: Array<{ line: number; reason: string }> }) {
  if (problems.length === 0) return null;
  return (
    <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label={title}>
      <h2 className="border-b border-rule px-5 py-3 text-[15px] font-semibold">{title}</h2>
      <ul>
        {problems.map((p) => (
          <li key={`${p.line}-${p.reason}`} className="flex gap-4 border-b border-rule px-5 py-2.5 last:border-b-0">
            <span className="w-20 shrink-0 font-mono text-[13px] text-ink-2">Line {formatCount(p.line)}</span>
            <span className="min-w-0 break-words">{p.reason}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function ImportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  const who = await importReaderOrNull();
  if (!who) {
    return (
      <BlockedState title="Imports is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        Only an operator admin imports files. {askForRole(await getSession(), "one")}
      </BlockedState>
    );
  }

  const record = await getImport(who.orgId, (await params).id);
  if (!record || record.status === "abandoned") notFound();
  if (who.readOnly && record.status !== "committed") {
    return (
      <BlockedState title="This file was not finished" action={<LinkButton href="/imports">See all imports</LinkButton>}>
        {record.fileName} was uploaded and never committed, so none of its rows are in Londa. Londa is read-only now, so it cannot be
        finished. Nothing of it has been deleted.
      </BlockedState>
    );
  }

  const fileLine = (
    <p className="text-ink-2">
      <span className="font-mono text-[13px] text-ink">{record.fileName}</span>
      {isFileKind(record.kind) ? ` · ${KIND_LABEL[record.kind]}` : ""} · uploaded {formatDateTime(record.createdAt)}
    </p>
  );

  // Reading a file and writing it are done in the background (Phase 11). While either is under way
  // the page shows how far it has got, and reads itself again when the work ends.
  const job = await latestJobFor(who.orgId, record.id);
  if (job && (job.status === "queued" || job.status === "running")) {
    const committing = job.kind === "import.commit";
    return (
      <>
        <Steps steps={IMPORT_STEPS} current={committing ? 3 : 2} />
        {fileLine}
        <JobProgress
          id={job.id}
          title={committing ? "Committing the file" : "Checking the file"}
          initial={{ status: job.status, step: job.step, done: job.done, total: job.total }}
        />
        <p className="text-ink-2">
          {committing
            ? "Every good row is written in one step, or nothing at all. Then the player model and this week's lists are brought up to date."
            : "The whole file is being read. Nothing is saved until you commit."}
        </p>
      </>
    );
  }
  // The last piece of work stopped without finishing: said plainly, above the step it left the file at.
  const stopped =
    job?.status === "failed" && ((job.kind === "import.check" && record.status === "uploaded") || (job.kind === "import.commit" && record.status !== "refused")) ? (
      <p role="alert" className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2 font-medium" data-testid="job-failed">
        {job.error} {record.status === "committed" ? "The rows of this file are saved. The lists may be behind: bring them up to date on Players." : "Nothing was saved."}
      </p>
    ) : null;

  if (record.status === "refused") {
    return (
      <>
        <Steps steps={IMPORT_STEPS} current={record.checkResult ? 2 : 0} stopped />
        {fileLine}
        <div data-testid="import-refused">
          <BlockedState title="This file was refused" action={<LinkButton href="/imports/new" variant="primary">Upload another file</LinkButton>}>
            {record.refusal} Nothing from this file was saved, and the uploaded copy has been removed.
          </BlockedState>
        </div>
      </>
    );
  }

  if (record.status === "uploaded") {
    const asked = (await searchParams).kind;
    const kind = isFileKind(asked) ? asked : isFileKind(record.kind) ? record.kind : null;
    const headers = record.headers ?? [];
    const profile = (record.profile as FileProfile | null) ?? null;
    const stored = (record.reading ?? {}) as Reading;
    const zone = await getOrgZone(who.orgId);
    const delimiter: Delimiter = stored.delimiter ?? ",";
    // The record's own mapping and reading are used for its own kind. Another kind is matched afresh.
    const own = kind !== null && kind === record.kind && record.mapping !== null;
    const saved = kind && !own ? await getSavedShape(who.orgId, kind) : null;
    const mapping = kind ? (own ? record.mapping! : suggestMapping(headers, kind, saved?.mapping, profile)) : {};
    const reading: Reading = kind
      ? { ...(own ? stored : suggestReading({ kind, mapping, profile, saved: saved?.reading, zone, delimiter })), unknown: stored.unknown }
      : {};
    return (
      <>
        <Steps steps={IMPORT_STEPS} current={1} />
        {fileLine}
        {stopped}
        <p className="text-ink-2" data-testid="file-shape" data-delimiter={delimiter}>
          {profile ? `Londa read the first ${formatCount(profile.rows)} rows. ` : ""}The columns are separated by {DELIMITER_WORD[delimiter]}.
        </p>
        <MatchForm id={record.id} kind={kind} fields={kind ? FIELDS[kind] : []} headers={headers} mapping={mapping} reading={reading} profile={profile} zone={zone} />
      </>
    );
  }

  if (record.status === "checked") {
    const check = record.checkResult as unknown as CheckResult;
    const earlier = await earlierImportOfSameFile(who.orgId, record);
    return (
      <>
        <Steps steps={IMPORT_STEPS} current={2} />
        {fileLine}
        {stopped}
        <LedgerLine
          label="What the check found"
          figures={[
            { value: formatCount(check.rowsRead), label: "rows read", testId: "check-read" },
            { value: formatCount(check.rowsOk), label: "ready to commit", testId: "check-ok" },
            { value: formatCount(check.rowsSetAside), label: "set aside", testId: "check-aside" },
          ]}
        />
        <p className="text-ink-2">
          {check.dataFrom && check.dataTo
            ? `The file covers ${formatDayRange(new Date(check.dataFrom), new Date(check.dataTo))}.`
            : "This file is a snapshot of players. It has no period."}{" "}
          No column looks like a name, an ID number, a phone number or an email address.
        </p>
        {earlier ? (
          <p className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2" data-testid="same-file-note">
            This exact file was already imported on {formatDateTime(earlier.committedAt ?? earlier.createdAt)}. Committing it again adds
            nothing.
          </p>
        ) : null}
        {check.problemsByReason.length > 0 ? (
          <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label="Why rows were set aside">
            <h2 className="border-b border-rule px-5 py-3 text-[15px] font-semibold">Why rows were set aside</h2>
            <ul>
              {check.problemsByReason.map((p) => (
                <li key={p.reason} className="flex justify-between gap-4 border-b border-rule px-5 py-2.5 last:border-b-0">
                  <span className="min-w-0 break-words">{p.reason}</span>
                  <span className="shrink-0 font-mono text-[13px]">{formatCount(p.rows)}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {check.unknownValues && check.unknownValues.length > 0 ? (
          <p className="rounded-tag border border-rule-strong bg-sheet-2 px-3 py-2" data-testid="unknown-words" data-count={check.unknownValues.length}>
            {check.unknownValues.length === 1 ? "One word" : `${formatCount(check.unknownValues.length)} words`} in this file{" "}
            {check.unknownValues.length === 1 ? "matches" : "match"} none of Londa&apos;s values, so{" "}
            {check.unknownValues.length === 1 ? "its rows are" : "their rows are"} set aside:{" "}
            {check.unknownValues.slice(0, 8).map((u) => `"${u.value}"`).join(", ")}
            {check.unknownValues.length > 8 ? " and more" : ""}. Choose Change the columns to say what each means.
          </p>
        ) : null}
        <Problems title="The first rows set aside, in full" problems={check.firstProblems} />
        <p className="text-ink-2">
          Rows set aside are kept with their reason and do not stop the good rows. Committing writes every good row in one step, or
          nothing at all.
        </p>
        <CommitForm id={record.id} rows={formatCount(check.rowsOk)} canCommit={check.rowsOk > 0} />
      </>
    );
  }

  // Committed.
  const unchanged = record.rowsRead - record.rowsSetAside - record.rowsAdded - record.rowsUpdated;
  const rejects = await db
    .select({ line: importRejects.rowNumber, reason: importRejects.reason })
    .from(importRejects)
    .where(and(eq(importRejects.orgId, who.orgId), eq(importRejects.importId, record.id)))
    .orderBy(asc(importRejects.rowNumber), desc(importRejects.id))
    .limit(10);

  return (
    <>
      <Steps steps={IMPORT_STEPS} current={4} />
      {fileLine}
      {stopped}
      <h2 className="text-[15px] font-semibold" data-testid="import-committed">
        File committed {record.committedAt ? formatDateTime(record.committedAt) : ""}
      </h2>
      <LedgerLine
        label="What the commit did"
        figures={[
          { value: formatCount(record.rowsRead), label: "rows read", testId: "commit-read" },
          { value: formatCount(record.rowsAdded), label: "added", testId: "commit-added" },
          { value: formatCount(record.rowsUpdated), label: "changed", testId: "commit-updated" },
          { value: formatCount(unchanged), label: "already held, unchanged", testId: "commit-unchanged" },
          { value: formatCount(record.rowsSetAside), label: "set aside", testId: "commit-aside" },
        ]}
      />
      <p className="text-ink-2">
        {record.dataFrom && record.dataTo
          ? `The file covers ${formatDayRange(record.dataFrom, record.dataTo)}.`
          : "This file is a snapshot of players. It has no period."}{" "}
        The column mapping is saved, so the next file of this kind goes straight to the check.
      </p>
      <Problems title="The first rows set aside, in full" problems={rejects} />
      <div className="flex flex-wrap gap-3">
        {who.readOnly ? null : (
          <LinkButton href="/imports/new" variant="primary">
            Import another file
          </LinkButton>
        )}
        <LinkButton href="/imports">See all imports</LinkButton>
      </div>
    </>
  );
}

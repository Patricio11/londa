import type { Metadata } from "next";
import Link from "next/link";
import { GoRow } from "@/components/ui/DetailRow";
import { listImports } from "@/db/queries/imports";
import { FileStatements } from "@/components/imports/FileStatements";
import { LinkButton } from "@/components/ui/Button";
import { BlockedState, EmptyState } from "@/components/ui/State";
import { formatCount, formatDateTime, formatDayRange } from "@/lib/format";
import { importReaderOrNull } from "@/lib/import/guard";
import { isFileKind, KIND_LABEL } from "@/lib/import/kinds";
import { askForRole } from "@/lib/role-words";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Imports" };

const STATUS_WORD: Record<string, string> = {
  uploaded: "Waiting for columns",
  checked: "Checked, not committed",
  committed: "Committed",
  refused: "Refused",
};

export default async function ImportsPage() {
  const who = await importReaderOrNull();
  if (!who) {
    return (
      <BlockedState title="Imports is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        Only an operator admin imports files. {askForRole(await getSession(), "one")}
      </BlockedState>
    );
  }

  const rows = await listImports(who.orgId);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[640px] text-ink-2">
          Every file {who.orgName} has uploaded: what it held, the dates it covers, who imported it, and any rows set aside.
        </p>
        {who.readOnly ? null : (
          <LinkButton href="/imports/new" variant="primary">
            Import files
          </LinkButton>
        )}
      </div>

      {rows.length === 0 ? (
        <section className="rounded-panel border border-rule bg-sheet px-5 py-4" data-testid="imports-empty">
          <EmptyState>No files have been imported yet. Imported files are listed here with their row counts and the dates they cover.</EmptyState>
        </section>
      ) : (
        <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label="Import history">
          <table className="ltable" data-testid="imports-table">
            <thead>
              <tr>
                <th scope="col">File</th>
                <th scope="col">Imported</th>
                <th scope="col">Covers</th>
                <th scope="col" className="num">Rows read</th>
                <th scope="col" className="num">Added</th>
                <th scope="col" className="num">Set aside</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const committed = r.status === "committed";
                const open = r.status === "uploaded" || r.status === "checked";
                return (
                  <GoRow key={r.id} href={`/imports/${r.id}`} data-status={r.status}>
                    <td data-lead>
                      <Link href={`/imports/${r.id}`} className="font-medium text-blue hover:text-blue-press">
                        {isFileKind(r.kind) ? KIND_LABEL[r.kind] : "Unknown kind"}
                      </Link>
                      <div className="font-mono text-[12px] break-all text-ink-3">{r.fileName}</div>
                    </td>
                    <td data-label="Imported">
                      <div>{formatDateTime(r.committedAt ?? r.createdAt)}</div>
                      <div className="text-[12px] text-ink-3">{r.importedByName ?? "Unknown"}</div>
                    </td>
                    <td data-label="Covers">
                      {r.dataFrom && r.dataTo ? formatDayRange(r.dataFrom, r.dataTo) : committed ? "A snapshot, no period" : ""}
                    </td>
                    <td data-label="Rows read" className="num">{r.rowsRead > 0 || committed ? formatCount(r.rowsRead) : ""}</td>
                    <td data-label="Added" className="num">{committed ? formatCount(r.rowsAdded) : ""}</td>
                    <td data-label="Set aside" className="num">{r.rowsRead > 0 || committed ? formatCount(r.rowsSetAside) : ""}</td>
                    <td data-label="Status">
                      {open ? (
                        <Link href={`/imports/${r.id}`} className="font-medium text-blue hover:text-blue-press">
                          {STATUS_WORD[r.status]}. Continue
                        </Link>
                      ) : (
                        <span className={r.status === "refused" ? "font-semibold" : undefined}>{STATUS_WORD[r.status] ?? r.status}</span>
                      )}
                    </td>
                  </GoRow>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <FileStatements orgId={who.orgId} readOnly={who.readOnly} />
    </>
  );
}

import { ConfirmNoContactButton, NameSourceButton } from "@/components/imports/FileStatementControls";
import { sql } from "@/db/client";
import { formatDateTime } from "@/lib/format";
import { isFileKind, KIND_LABEL } from "@/lib/import/kinds";
import { templatePlatforms } from "@/lib/import/templates";

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const ROW = "grid gap-2 border-b border-rule px-5 py-3 last:border-b-0 rail:grid-cols-[220px_minmax(0,1fr)_auto] rail:items-start rail:gap-4";

interface Newest {
  kind: string;
  headers: string[] | null;
  mapping: Record<string, string | null> | null;
}

/**
 * What an operator's admin says about its own files (ROADMAP.md Phase 13): the platform they
 * come from, and that they hold no personal contact detail. The columns of the newest file of
 * each kind are listed, so the confirmation is made looking at them.
 */
export async function FileStatements({ orgId, readOnly }: { orgId: string; readOnly: boolean }) {
  const [[org], newest, known] = await Promise.all([
    sql<Array<{ source_platform: string | null; source_named_at: string | null; source_named_by: string | null; no_contact_confirmed_at: string | null; no_contact_confirmed_by: string | null; no_contact_note: string | null }>>`
      select source_platform, source_named_at, source_named_by, no_contact_confirmed_at, no_contact_confirmed_by, no_contact_note from orgs where id = ${orgId}`,
    sql<Newest[]>`
      select distinct on (kind) kind, headers, mapping from imports where org_id = ${orgId} and status = 'committed' order by kind, committed_at desc`,
    templatePlatforms(),
  ]);
  if (!org) return null;
  const files = newest.filter((f) => f.headers && f.headers.length > 0);
  return (
    <section className={PANEL} aria-label="About your files" data-testid="file-statements">
      <div className="border-b border-rule px-5 pt-4 pb-3.5">
        <h2 className="text-[15px] font-semibold">About your files</h2>
        <p className="max-w-[720px] text-[13px] text-ink-2">Two things only you can say about the files you send. Each is written in the audit log with your name.</p>
      </div>
      <div className={ROW} data-testid="source-platform">
        <p className="text-[13px] text-ink-3">The platform they come from</p>
        <p>
          {org.source_platform ? (
            <>
              <span className="font-medium">{org.source_platform}</span>
              <span className="block text-[13px] text-ink-2">
                Named by {org.source_named_by}
                {org.source_named_at ? `, ${formatDateTime(new Date(org.source_named_at))}` : ""}.
              </span>
            </>
          ) : (
            <span className="font-medium">Not named yet.</span>
          )}
        </p>
        {readOnly ? null : <NameSourceButton current={org.source_platform} known={known} />}
      </div>
      <div className={ROW} data-testid="no-contact">
        <p className="text-[13px] text-ink-3">No personal contact detail</p>
        <div className="flex min-w-0 flex-col gap-2">
          <p>
            {org.no_contact_confirmed_at ? (
              <>
                <span className="font-medium">Confirmed</span> by {org.no_contact_confirmed_by}, {formatDateTime(new Date(org.no_contact_confirmed_at))}.
                <span className="block text-[13px] text-ink-2">{org.no_contact_note}</span>
              </>
            ) : (
              <span className="font-medium">Not confirmed yet.</span>
            )}
          </p>
          <p className="max-w-[640px] text-[13px] text-ink-2">
            Londa refuses a file with a column that looks like a name, a phone number, an email address, a street address, a date of birth or an
            ID number, by what the column is called and by what is in it. That check can miss a column with an unusual name, which is why you are
            asked as well.
          </p>
          {files.length === 0 ? (
            <p className="text-[13px] text-ink-2">No file has been imported yet. Once one is, its columns are listed here.</p>
          ) : (
            <ul className="flex flex-col gap-2" data-testid="file-columns">
              {files.map((f) => {
                const read = new Set(Object.values(f.mapping ?? {}).filter((h): h is string => Boolean(h)));
                const unread = (f.headers ?? []).filter((h) => !read.has(h));
                return (
                  <li key={f.kind} data-kind={f.kind} className="text-[13px]">
                    <span className="font-medium">{isFileKind(f.kind) ? KIND_LABEL[f.kind] : f.kind}</span>
                    <span className="block text-ink-2">
                      Read: <span className="font-mono text-[12px] break-words text-ink">{[...read].join(", ") || "none"}</span>
                    </span>
                    {unread.length > 0 ? (
                      <span className="block text-ink-2">
                        In the file, not read: <span className="font-mono text-[12px] break-words text-ink">{unread.join(", ")}</span>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {readOnly ? null : <ConfirmNoContactButton again={Boolean(org.no_contact_confirmed_at)} />}
      </div>
    </section>
  );
}

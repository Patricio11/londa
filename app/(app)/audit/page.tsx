import type { Metadata } from "next";
import Link from "next/link";
import { auditActors, auditHead, listAudit } from "@/db/queries/audit";
import { SealPanel } from "@/components/audit/SealPanel";
import { OutsideSeals } from "@/components/audit/OutsideSeals";
import { listAnchors } from "@/lib/rhythm/anchors";
import { dayFromIso } from "@/lib/week";
import { DetailHead, DetailRow } from "@/components/ui/DetailRow";
import { DownloadMenu } from "@/components/ui/DownloadMenu";
import { Stamp } from "@/components/ui/Dialog";
import { Facts, FactsNote } from "@/components/ui/Facts";
import { Button, LinkButton } from "@/components/ui/Button";
import { HiddenField } from "@/components/ui/HiddenField";
import { Pager } from "@/components/ui/Pager";
import { SearchField } from "@/components/ui/SearchField";
import { BlockedState, EmptyState } from "@/components/ui/State";
import { FilterBar, type FilterSpec } from "@/components/work/FilterBar";
import { AUDIT_ACTIONS, AUDIT_LABEL, subjectWords } from "@/lib/audit/words";
import type { AuditAction } from "@/lib/audit/logAccess";
import { formatCount, formatDateTime, formatDayWithYear } from "@/lib/format";
import { can, canHere } from "@/lib/guard/roles";
import { getSession } from "@/lib/session";
import { askForRole, signedInWords } from "@/lib/role-words";

export const metadata: Metadata = { title: "Audit" };

const PAGE_SIZE = 50;

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{
    action?: string;
    actor?: string;
    q?: string;
    page?: string;
  }>;
}) {
  const session = await getSession();
  if (!session) return null;
  if (!can(session.member.roles, "evidence_and_audit.read") && !canHere(session.member.roles, "platform.audit", session.org.kind)) {
    return (
      <BlockedState title="Audit is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not read the audit log. {askForRole(session)}
      </BlockedState>
    );
  }

  const canOpenPlayers = can(session.member.roles, "player.open");
  const asked = await searchParams;
  const orgId = session.org.id;
  const actors = await auditActors(orgId);
  const action = AUDIT_ACTIONS.find((a) => a === asked.action);
  const actor = actors.find((a) => a === asked.actor);
  const q = (asked.q ?? "").trim().slice(0, 40);
  const page = Math.max(1, Math.floor(Number(asked.page)) || 1);
  const [{ rows, total }, head, anchors] = await Promise.all([
    listAudit(orgId, { action, actor, q, withoutPeople: session.demo }, { page, pageSize: PAGE_SIZE }),
    auditHead(orgId),
    listAnchors(orgId, 7),
  ]);

  const query = (o: { page?: number } = {}) => {
    const p = new URLSearchParams();
    if (action) p.set("action", action);
    if (actor) p.set("actor", actor);
    if (q) p.set("q", q);
    if (o.page && o.page > 1) p.set("page", String(o.page));
    return p.toString();
  };
  const filtered = Boolean(action || actor || q);
  const filters: FilterSpec[] = [
    {
      name: "action",
      label: "What was done",
      options: [{ value: "all", label: "Everything" }, ...AUDIT_ACTIONS.map((a) => ({ value: a, label: AUDIT_LABEL[a] }))],
    },
    {
      name: "actor",
      label: "Who",
      options: [{ value: "all", label: "Anyone" }, ...actors.map((a) => ({ value: a, label: a }))],
    },
  ];
  const exportQuery = query();

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-[640px] text-ink-2">
          Who opened, exported, released, changed or generated what, newest first. An entry is written when the thing happens and is never edited or
          removed.
        </p>
        {/* The export is itself written to this log. */}
        <DownloadMenu
          href={exportQuery ? `/audit/export?${exportQuery}` : "/audit/export"}
          label={filtered ? "Download these entries" : "Download the log"}
          testId="audit-export"
          options={[
            { format: "pdf", note: "A4 across, to print or hand over" },
            { format: "xlsx", note: "To sort and filter, with each seal" },
            { format: "csv", note: "For other systems, with each seal" },
          ]}
        />
      </div>

      <SealPanel entries={formatCount(head.entries)} seal={head.seal} />
      <OutsideSeals
        days={anchors.map((x) => ({
          day: formatDayWithYear(dayFromIso(x.day)),
          entries: formatCount(x.entries),
          seal: x.seal,
        }))}
      />

      <div className="flex flex-col gap-3">
        <FilterBar filters={filters} />
        <form action="/audit" role="search" className="flex min-w-0 items-center gap-2 rail:max-w-[420px]">
          {action ? <HiddenField name="action" value={action} /> : null}
          {actor ? <HiddenField name="actor" value={actor} /> : null}
          <SearchField name="q" label="Search by what the entry was about" placeholder="Player code or month" defaultValue={q} className="flex-1" />
          <Button type="submit">Search</Button>
        </form>
      </div>

      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2" data-testid="audit-count">
        <span>
          <span className="font-mono text-ink">{formatCount(total)}</span> {total === 1 ? "entry" : "entries"}
          {filtered ? " match." : "."}
        </span>
        {filtered ? (
          <Link href="/audit" className="font-medium text-blue hover:text-blue-press">
            Show everything
          </Link>
        ) : null}
      </p>

      {rows.length === 0 ? (
        <section className="rounded-panel border border-rule bg-sheet px-5 py-4" data-testid="audit-empty">
          <EmptyState>{filtered ? "No entry matches. Change or clear the filters." : "Nothing has been written to the audit log yet."}</EmptyState>
        </section>
      ) : (
        <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label="Audit log">
          <table className="ltable" data-testid="audit-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Who</th>
                <th scope="col">What was done</th>
                <th scope="col">About</th>
                <th scope="col">Note</th>
                <DetailHead />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const what = AUDIT_LABEL[r.action as AuditAction] ?? r.action;
                const about = r.subjectType === "player" && r.subjectId ? `Player ${r.subjectId}` : subjectWords(r.subjectType, r.subjectId, r.meta);
                const searchable = r.subjectId && r.subjectId.length <= 24 ? r.subjectId : null;
                return (
                  <DetailRow
                    key={r.id}
                    data-action={r.action}
                    kind="Audit entry"
                    title={what}
                    description={`${r.actor}, ${formatDateTime(r.at)}`}
                    tone={r.action.startsWith("lock.") ? "lock" : "plain"}
                    stamp={<Stamp>Sealed</Stamp>}
                    foot={
                      <>
                        {searchable ? (
                          <LinkButton href={`/audit?q=${encodeURIComponent(searchable)}`} variant="quiet">
                            Every entry about this
                          </LinkButton>
                        ) : null}
                        {r.subjectType === "player" && r.subjectId && canOpenPlayers ? (
                          <LinkButton href={`/players/${encodeURIComponent(r.subjectId)}`} prefetch={false} variant="primary">
                            Open the player&rsquo;s page
                          </LinkButton>
                        ) : null}
                      </>
                    }
                    opens={`Details of the entry of ${formatDateTime(r.at)}: ${what}`}
                    detail={
                      <>
                        <Facts
                          rows={[
                            [
                              "When",
                              <span key="w" className="font-mono text-[13px]">
                                {formatDateTime(r.at)}
                              </span>,
                            ],
                            ["Who", r.actor],
                            ["What was done", what],
                            ["About", about],
                            ["Note", r.reason],
                            [
                              "Seal",
                              r.hash ? (
                                <span key="s" className="font-mono text-[12px] break-all" data-testid="entry-seal">
                                  {r.hash}
                                </span>
                              ) : null,
                            ],
                          ]}
                        />
                        <FactsNote>
                          The seal is made from this entry and the seal of the one before it. If either were changed, it would no longer match, and
                          Check the seal would say where.
                        </FactsNote>
                      </>
                    }
                  >
                    <td data-lead className="font-mono text-[13px] whitespace-nowrap">
                      {formatDateTime(r.at)}
                    </td>
                    <td data-label="Who">{r.actor}</td>
                    <td data-label="What was done" className="font-medium">
                      {AUDIT_LABEL[r.action as AuditAction] ?? r.action}
                    </td>
                    <td data-label="About">
                      {r.subjectType === "player" && r.subjectId ? (
                        <span>
                          Player <span className="font-mono text-[13px]">{r.subjectId}</span>
                        </span>
                      ) : (
                        subjectWords(r.subjectType, r.subjectId, r.meta)
                      )}
                    </td>
                    <td data-label="Note" className="max-w-[360px] text-ink-2">
                      {r.reason ?? ""}
                    </td>
                  </DetailRow>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <Pager
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
        hrefFor={(n) => {
          const text = query({ page: n });
          return text ? `/audit?${text}` : "/audit";
        }}
        noun="entries"
        nounOne="entry"
      />
    </>
  );
}

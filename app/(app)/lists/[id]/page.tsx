import type { Metadata } from "next";
import Link from "next/link";
import { LinkButton } from "@/components/ui/Button";
import { DownloadMenu } from "@/components/ui/DownloadMenu";
import { LedgerLine } from "@/components/ui/LedgerLine";
import { BlockedState } from "@/components/ui/State";
import { getClock } from "@/lib/clock";
import { formatCount, formatDateTime, formatDayWithYear } from "@/lib/format";
import { LOCK_REASON_LABEL } from "@/lib/guard/promotable";
import { Hold } from "@/components/ui/Hold";
import { holds } from "@/lib/guard/roles";
import { heldLines } from "@/lib/lists/build";
import { exportList, getSaved } from "@/lib/lists/saved";
import { getSession } from "@/lib/session";
import { localDayOf } from "@/lib/week";
import { signedInWords } from "@/lib/role-words";

export const metadata: Metadata = { title: "Promo list" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const HEAD = "border-b border-rule px-5 pt-4 pb-3.5";
const SHOWN = 240;

export default async function ListPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return null;
  if (!holds(session.member.roles, "lists.build_and_export")) {
    return (
      <BlockedState title="Promo lists is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not build promo lists.
      </BlockedState>
    );
  }
  const list = await getSaved(session.org.id, (await params).id);
  if (!list) {
    return (
      <BlockedState title="There is no list at this address" action={<LinkButton href="/lists">Go to Promo lists</LinkButton>}>
        The list may have been saved by another operator, or the address may be wrong.
      </BlockedState>
    );
  }

  // The same decision the export route makes, so the screen says in advance what the file will hold.
  const now = getClock().now();
  const ready = await exportList(session.org.id, list, now);
  const held = heldLines(list.heldBack);

  return (
    <Hold on={Boolean(session.readOnly)}>
      <div className="flex flex-col gap-1">
        <h2 className="text-[18px] font-semibold" data-testid="list-name">{list.name}</h2>
        <p className="text-ink-2" data-testid="list-sentence">{list.sentence}</p>
        <p className="text-[13px] text-ink-3">
          Built by {list.builtBy}, {formatDateTime(list.builtAt)}, on the data to {formatDayWithYear(localDayOf(list.dataTo))}.
        </p>
      </div>

      <LedgerLine
        label="This list"
        figures={[
          { value: formatCount(list.included), label: "players on the list", testId: "list-size" },
          { value: formatCount(list.matched), label: "matched the filters" },
          { value: formatCount(list.matched - list.included), label: "held back", testId: "list-held" },
        ]}
      />

      <div className="@container">
        <div className="grid grid-cols-1 items-start gap-6 @[820px]:grid-cols-[320px_minmax(0,1fr)]">
          <div className="flex flex-col gap-6">
            <section className={`${PANEL} border-t-[3px] border-t-lock`} aria-label="Held back" data-testid="held-back">
              <div className={HEAD}>
                <h2 className="text-[15px] font-semibold">Held back when it was built</h2>
              </div>
              {held.length === 0 ? (
                <p className="px-5 py-4 text-ink-2">Nobody the filters matched was held back.</p>
              ) : (
                <ul className="flex flex-col">
                  {held.map((h) => (
                    <li key={h.reason} className="flex items-baseline justify-between gap-4 border-b border-rule px-5 py-2.5 last:border-b-0" data-testid="held-line" data-reason={h.reason}>
                      <span>{LOCK_REASON_LABEL[h.reason]}</span>
                      <span className="font-mono font-medium">{formatCount(h.count)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={PANEL} aria-label="Export" data-testid="export-panel">
              <div className={HEAD}>
                <h2 className="text-[15px] font-semibold">Export</h2>
                <p className="text-[13px] text-ink-2">A file of player codes and nothing else. Every export is written to the audit log.</p>
              </div>
              <div className="flex flex-col items-start gap-3 px-5 py-4">
                {ready.ok ? (
                  <>
                    <p className="text-ink-2" data-testid="export-summary">
                      The file holds <span className="font-mono font-medium text-ink">{formatCount(ready.codes.length)}</span>{" "}
                      {ready.codes.length === 1 ? "code" : "codes"}, stamped with the data date in its name.
                    </p>
                    {ready.droppedSinceBuilt > 0 ? (
                      <p className="font-medium" data-testid="export-dropped">
                        {formatCount(ready.droppedSinceBuilt)} {ready.droppedSinceBuilt === 1 ? "player has" : "players have"} been locked, or
                        lost consent, since this list was built. {ready.droppedSinceBuilt === 1 ? "That player is" : "They are"} left out of the file.
                      </p>
                    ) : null}
                    <DownloadMenu
                      href={`/lists/${list.id}/export`}
                      label="Export the codes"
                      variant="primary"
                      align="start"
                      testId="export-link"
                      options={[
                        { format: "csv", note: "One column of codes, for the CRM" },
                        { format: "xlsx", note: "The codes under the list's name, to read" },
                        { format: "pdf", note: "A4, to print or keep" },
                      ]}
                    />
                  </>
                ) : (
                  <p className="font-medium" data-testid="export-blocked">{ready.message}</p>
                )}
                {list.lastExportedAt ? <p className="text-[12px] text-ink-3">Last exported {formatDateTime(list.lastExportedAt)}.</p> : null}
              </div>
            </section>
          </div>

          <section className={PANEL} aria-label="Players on the list">
            <div className={HEAD}>
              <h2 className="text-[15px] font-semibold">Players on the list</h2>
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-x-4 gap-y-1.5 px-5 py-4 font-mono text-[13px]">
              {list.codes.slice(0, SHOWN).map((code) => (
                <li key={code}>{code}</li>
              ))}
            </ul>
            {list.codes.length > SHOWN ? <p className="border-t border-rule px-5 py-2.5 text-[13px] text-ink-2">And {formatCount(list.codes.length - SHOWN)} more.</p> : null}
          </section>
        </div>
      </div>

      <p className="text-[13px]">
        <Link href="/lists" className="font-medium text-blue hover:text-blue-press">
          Every saved list
        </Link>
      </p>
    </Hold>
  );
}

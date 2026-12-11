import type { Metadata } from "next";
import Link from "next/link";
import { GoRow } from "@/components/ui/DetailRow";
import { LinkButton } from "@/components/ui/Button";
import { BlockedState, EmptyState } from "@/components/ui/State";
import { formatCount, formatDateTime } from "@/lib/format";
import { LOCK_REASON_LABEL } from "@/lib/guard/promotable";
import { Hold } from "@/components/ui/Hold";
import { can, holds } from "@/lib/guard/roles";
import { heldLines } from "@/lib/lists/build";
import { listSaved } from "@/lib/lists/saved";
import { getSession } from "@/lib/session";
import { askForRole, signedInWords } from "@/lib/role-words";

export const metadata: Metadata = { title: "Promo lists" };

export default async function ListsPage() {
  const session = await getSession();
  if (!session) return null;
  if (!holds(session.member.roles, "lists.build_and_export")) {
    return (
      <BlockedState title="Promo lists is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not build promo lists. {askForRole(session)}
      </BlockedState>
    );
  }
  const lists = await listSaved(session.org.id);

  return (
    <Hold on={Boolean(session.readOnly)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[640px] text-ink-2">
          Lists of player codes for a promotion. Locked players and players with no marketing consent are never on one, and each
          list says how many were held back.
        </p>
        {can(session.member.roles, "lists.build_and_export") ? (
          <LinkButton href="/lists/new" variant="primary">
            Build a list
          </LinkButton>
        ) : null}
      </div>

      {lists.length === 0 ? (
        <section className="rounded-panel border border-rule bg-sheet px-5 py-4" data-testid="lists-empty">
          <EmptyState>No list has been saved yet. A saved list is shown here with what it was built from, its size, and who was held back.</EmptyState>
        </section>
      ) : (
        <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label="Saved lists">
          <table className="ltable" data-testid="lists-table">
            <thead>
              <tr>
                <th scope="col">List</th>
                <th scope="col" className="num">Players</th>
                <th scope="col">Held back</th>
                <th scope="col">Built</th>
                <th scope="col">Exported</th>
              </tr>
            </thead>
            <tbody>
              {lists.map((l) => {
                const held = heldLines(l.heldBack);
                return (
                  <GoRow key={l.id} href={`/lists/${l.id}`} data-list={l.name}>
                    <td data-lead>
                      <Link href={`/lists/${l.id}`} className="font-medium text-blue hover:text-blue-press">
                        {l.name}
                      </Link>
                      <span className="mt-0.5 block text-[13px] text-ink-2">{l.sentence}</span>
                    </td>
                    <td data-label="Players" className="num">{formatCount(l.included)}</td>
                    <td data-label="Held back">
                      {held.length === 0 ? <span className="text-ink-3">Nobody</span> : held.map((h) => `${formatCount(h.count)} ${LOCK_REASON_LABEL[h.reason].toLowerCase()}`).join(", ")}
                    </td>
                    <td data-label="Built">
                      {l.builtBy}
                      <span className="block text-[12px] text-ink-3">{formatDateTime(l.builtAt)}</span>
                    </td>
                    <td data-label="Exported">
                      {l.lastExportedAt ? (
                        <>
                          {l.exportCount === 1 ? "Once" : `${formatCount(l.exportCount)} times`}
                          <span className="block text-[12px] text-ink-3">last {formatDateTime(l.lastExportedAt)}</span>
                        </>
                      ) : (
                        <span className="text-ink-3">Not yet</span>
                      )}
                    </td>
                  </GoRow>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </Hold>
  );
}

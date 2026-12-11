import type { Metadata } from "next";
import Link from "next/link";
import { countConsent, listConsent } from "@/db/queries/standing";
import { Button, LinkButton } from "@/components/ui/Button";
import { DetailHead, DetailRow } from "@/components/ui/DetailRow";
import { Stamp } from "@/components/ui/Dialog";
import { Facts, FactsNote } from "@/components/ui/Facts";
import { HiddenField } from "@/components/ui/HiddenField";
import { LedgerLine } from "@/components/ui/LedgerLine";
import { Pager } from "@/components/ui/Pager";
import { SearchField } from "@/components/ui/SearchField";
import { Segmented } from "@/components/ui/Segmented";
import { BlockedState, EmptyState } from "@/components/ui/State";
import { formatCount, formatDayWithYear } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { getSession } from "@/lib/session";
import { localDayOf } from "@/lib/week";
import { askForRole, signedInWords } from "@/lib/role-words";

export const metadata: Metadata = { title: "Consent" };

const PAGE_SIZE = 50;
const CHANNEL: Record<string, string> = {
  sms: "SMS",
  whatsapp: "WhatsApp",
  email: "Email",
  app: "App",
  none: "None given",
};
const STATES = [
  { value: "all", label: "Everyone" },
  { value: "in", label: "Opted in" },
  { value: "out", label: "Not opted in" },
] as const;

export default async function ConsentPage({ searchParams }: { searchParams: Promise<{ q?: string; state?: string; page?: string }> }) {
  const session = await getSession();
  if (!session) return null;
  if (!can(session.member.roles, "consent.read")) {
    return (
      <BlockedState title="Consent is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not read the consent ledger. {askForRole(session)}
      </BlockedState>
    );
  }

  const asked = await searchParams;
  const q = (asked.q ?? "").trim().slice(0, 40);
  const state = STATES.find((s) => s.value === asked.state)?.value ?? "all";
  const page = Math.max(1, Math.floor(Number(asked.page)) || 1);
  const orgId = session.org.id;
  const [counts, list] = await Promise.all([countConsent(orgId), listConsent(orgId, { q, state, page, pageSize: PAGE_SIZE })]);

  const href = (o: { state?: string; page?: number }) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    const s = o.state ?? state;
    if (s !== "all") p.set("state", s);
    if (o.page && o.page > 1) p.set("page", String(o.page));
    const text = p.toString();
    return text ? `/consent?${text}` : "/consent";
  };

  if (counts.players === 0) {
    return (
      <section className="rounded-panel border border-rule bg-sheet px-5 py-4" data-testid="consent-empty">
        <EmptyState>
          No players file has been imported yet. Once it is, this ledger shows who has opted in to marketing, by which channel, when, and the file
          that said so.
        </EmptyState>
      </section>
    );
  }

  return (
    <>
      <p className="text-[18px] leading-snug" data-testid="consent-figure">
        <span className="font-mono font-medium">{formatCount(counts.optedIn)}</span> of{" "}
        <span className="font-mono font-medium">{formatCount(counts.players)}</span> players have opted in to marketing.
      </p>
      <LedgerLine
        label="Consent"
        figures={[
          {
            value: formatCount(counts.optedIn),
            label: "opted in",
            testId: "count-opted-in",
          },
          {
            value: formatCount(counts.players - counts.optedIn),
            label: "not opted in",
            testId: "count-not-opted-in",
          },
          { value: formatCount(counts.players), label: "players in the file" },
        ]}
      />
      <p className="max-w-[720px] text-ink-2">
        A player with no opt-in on record is never put on a promo list and cannot be marked contacted. A missing record is read as no consent. The
        players file is a snapshot, so a change is known from the import it was first seen in.
      </p>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <form action="/consent" role="search" className="flex min-w-0 flex-1 items-center gap-2 rail:max-w-[420px]">
          {state !== "all" ? <HiddenField name="state" value={state} /> : null}
          <SearchField name="q" label="Search the ledger by player code" placeholder="Search by player code" defaultValue={q} className="flex-1" />
          <Button type="submit">Search</Button>
        </form>
        <Segmented
          label="Consent state"
          testId="consent-state-filter"
          segments={STATES.map((s) => ({
            label: s.label,
            href: href({ state: s.value }),
            current: s.value === state,
          }))}
        />
      </div>

      {q ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-2">
          <span>
            {formatCount(list.total)} {list.total === 1 ? "player code contains" : "player codes contain"}{" "}
            <span className="font-mono font-medium text-ink">{q}</span>.
          </span>
          <Link href={state === "all" ? "/consent" : `/consent?state=${state}`} className="font-medium text-blue hover:text-blue-press">
            Show everyone
          </Link>
        </p>
      ) : null}

      {list.rows.length === 0 ? (
        <section className="rounded-panel border border-rule bg-sheet px-5 py-4">
          <EmptyState>No player matches. Search looks at player codes only, because a code is all Londa holds about a player.</EmptyState>
        </section>
      ) : (
        <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label="Consent ledger">
          <table className="ltable" data-testid="consent-table">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Marketing</th>
                <th scope="col">Channel</th>
                <th scope="col">Opted in on</th>
                <th scope="col">First seen in</th>
                <DetailHead />
              </tr>
            </thead>
            <tbody>
              {list.rows.map((r) => (
                <DetailRow
                  key={r.playerCode}
                  data-code={r.playerCode}
                  data-opted-in={r.optedIn ? "true" : "false"}
                  kind="Marketing consent"
                  mono
                  tone={r.optedIn ? "plain" : "lock"}
                  stamp={<Stamp tone={r.optedIn ? "plain" : "lock"}>{r.optedIn ? "Opted in" : "Held back"}</Stamp>}
                  title={r.playerCode}
                  description="As the players file carries it. Londa records consent, it does not collect it."
                  foot={
                    <>
                      <LinkButton href={`/players/${encodeURIComponent(r.playerCode)}`} prefetch={false} variant="primary">
                        Open the player&rsquo;s page
                      </LinkButton>
                    </>
                  }
                  opens={`Details of the marketing consent of ${r.playerCode}`}
                  detail={
                    <>
                      <Facts
                        rows={[
                          [
                            "Player",
                            <span key="p" className="font-mono text-[13px] font-medium">
                              {r.playerCode}
                            </span>,
                          ],
                          [
                            "Marketing",
                            <span key="m" className="font-medium">
                              {r.optedIn ? "Opted in" : "Not opted in"}
                            </span>,
                          ],
                          ["Channel", r.optedIn ? (CHANNEL[r.channel] ?? r.channel) : null],
                          [
                            "Opted in on",
                            r.optedIn && r.optInAt ? (
                              <span key="o" className="font-mono text-[13px]">
                                {formatDayWithYear(localDayOf(r.optInAt))}
                              </span>
                            ) : null,
                          ],
                          [
                            "Changed",
                            r.changes === 0
                              ? "Never, across the files imported"
                              : r.changes === 1
                                ? "Once, across the files imported"
                                : `${r.changes} times, across the files imported`,
                          ],
                          [
                            "First seen in",
                            r.sourceFile && r.sourceAt ? (
                              <span key="f">
                                <span className="font-mono text-[13px]">{r.sourceFile}</span>, imported {formatDayWithYear(localDayOf(r.sourceAt))}
                              </span>
                            ) : (
                              "Not recorded"
                            ),
                          ],
                        ]}
                      />
                      <FactsNote>
                        {r.optedIn
                          ? "This player may be sent marketing, unless a lock, a self-exclusion or a break holds them back."
                          : "Without an opt-in on record this player is held back from every promotional list and export. Not having opted out is not consent."}
                      </FactsNote>
                    </>
                  }
                >
                  <td data-lead>
                    <Link href={`/players/${encodeURIComponent(r.playerCode)}`} prefetch={false} className="font-mono font-medium hover:text-blue">
                      {r.playerCode}
                    </Link>
                  </td>
                  <td data-label="Marketing" className={r.optedIn ? "" : "font-medium"}>
                    {r.optedIn ? "Opted in" : "Not opted in"}
                    {r.changes > 0 ? (
                      <span className="ml-2 text-[12px] font-normal text-ink-3">changed {r.changes === 1 ? "once" : `${r.changes} times`}</span>
                    ) : null}
                  </td>
                  <td data-label="Channel">{r.optedIn ? (CHANNEL[r.channel] ?? r.channel) : ""}</td>
                  <td data-label="Opted in on" className="font-mono text-[13px]">
                    {r.optedIn && r.optInAt ? formatDayWithYear(localDayOf(r.optInAt)) : ""}
                  </td>
                  <td data-label="First seen in">
                    {r.sourceFile && r.sourceAt ? (
                      <>
                        <span className="font-mono text-[13px]">{r.sourceFile}</span>
                        <span className="ml-2 text-[12px] text-ink-3">imported {formatDayWithYear(localDayOf(r.sourceAt))}</span>
                      </>
                    ) : (
                      <span className="text-ink-3">Not recorded</span>
                    )}
                  </td>
                </DetailRow>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {list.total > 0 ? (
        <Pager page={page} pageSize={PAGE_SIZE} total={list.total} noun="players" nounOne="player" hrefFor={(n) => href({ page: n })} />
      ) : null}
    </>
  );
}

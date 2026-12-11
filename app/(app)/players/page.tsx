import type { Metadata } from "next";
import Link from "next/link";
import { GoRow } from "@/components/ui/DetailRow";
import { countPlayers, listPlayers, PLAYER_SORTS, type PlayerListRow, type PlayerSort } from "@/db/queries/players";
import { Button, LinkButton } from "@/components/ui/Button";
import { LedgerLine } from "@/components/ui/LedgerLine";
import { LockTag } from "@/components/ui/LockTag";
import { Pager } from "@/components/ui/Pager";
import { SearchField } from "@/components/ui/SearchField";
import { SortHeader } from "@/components/ui/SortHeader";
import { BlockedState, EmptyState } from "@/components/ui/State";
import { getClock } from "@/lib/clock";
import { formatCount, formatDay, formatDaysAgo, formatDayWithYear } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { modelIsBehind } from "@/lib/model/rebuild";
import { getSession } from "@/lib/session";
import { localDayOf } from "@/lib/week";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { bringUpToDate } from "./actions";
import { JobProgress } from "@/components/jobs/JobProgress";
import { MODEL_SUBJECT } from "@/lib/jobs/request";
import { openJobFor } from "@/lib/jobs/store";
import { askForRole, signedInWords } from "@/lib/role-words";
import { GROUP_LABEL, PRODUCT_GROUPS, PRODUCT_LABEL, productOf } from "@/lib/engine/products";
import { Segmented } from "@/components/ui/Segmented";

export const metadata: Metadata = { title: "Players" };

const PAGE_SIZE = 50;
const DEFAULT_DIR: Record<PlayerSort, "asc" | "desc"> = { code: "asc", registered: "desc", last_active: "desc" };

type Query = { q?: string; sort?: string; dir?: string; page?: string; group?: string };

function lockReason(r: PlayerListRow): string | null {
  if (r.selfExcluded) {
    const since = r.exclusionAppliedAt ? ` since ${formatDayWithYear(localDayOf(r.exclusionAppliedAt))}` : "";
    const until = r.exclusionEndsAt ? `, until ${formatDayWithYear(localDayOf(r.exclusionEndsAt))}` : "";
    return `Self-excluded${since}${until}`;
  }
  if (r.breakUntil) return `On a cooling-off break until ${formatDayWithYear(localDayOf(r.breakUntil))}`;
  return null;
}

export default async function PlayersPage({ searchParams }: { searchParams: Promise<Query> }) {
  const session = await getSession();
  if (!session) return null;
  if (!can(session.member.roles, "player.open")) {
    return (
      <BlockedState title="Players is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {signedInWords(session)} in a role that does not open player records. {askForRole(session)}
      </BlockedState>
    );
  }

  const asked = await searchParams;
  const q = (asked.q ?? "").trim().slice(0, 40);
  const sort: PlayerSort = PLAYER_SORTS.find((s) => s === asked.sort) ?? "last_active";
  const dir = asked.dir === "asc" || asked.dir === "desc" ? asked.dir : DEFAULT_DIR[sort];
  const page = Math.max(1, Math.floor(Number(asked.page)) || 1);
  const group = PRODUCT_GROUPS.find((g) => g === asked.group) ?? null;

  const now = getClock().now();
  const today = localDayOf(now);
  const orgId = session.org.id;
  // `updating` is the work that brings the figures up to date, while it is waiting or under way.
  const [counts, list, behind, updating] = await Promise.all([
    countPlayers(orgId, now),
    listPlayers(orgId, { q, sort, dir, page, pageSize: PAGE_SIZE, now, group }),
    modelIsBehind(orgId),
    openJobFor(orgId, MODEL_SUBJECT),
  ]);

  const href = (o: { sort?: PlayerSort; dir?: "asc" | "desc"; page?: number; group?: string | null }) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    const g = o.group === undefined ? group : o.group;
    if (g) p.set("group", g);
    const s = o.sort ?? sort;
    const d = o.dir ?? dir;
    if (s !== "last_active" || d !== "desc") {
      p.set("sort", s);
      p.set("dir", d);
    }
    if (o.page && o.page > 1) p.set("page", String(o.page));
    const text = p.toString();
    return text ? `/players?${text}` : "/players";
  };
  // A click on the sorted column turns it round. A click on another column starts from that column's usual direction.
  const sortHref = (column: PlayerSort) =>
    href({ sort: column, dir: column === sort ? (dir === "asc" ? "desc" : "asc") : DEFAULT_DIR[column] });

  if (counts.players === 0) {
    return (
      <section className="rounded-panel border border-rule bg-sheet px-5 py-4" data-testid="players-empty">
        <EmptyState>
          No players file has been imported yet. Once it is, every player code is listed here with when they registered, when
          they were last active, and whether they are locked.
        </EmptyState>
      </section>
    );
  }

  return (
    <>
      <LedgerLine
        label="Players in the files"
        figures={[
          { value: formatCount(counts.players), label: "players", testId: "count-players" },
          { value: formatCount(counts.withActivity), label: "with activity in the files", testId: "count-active" },
          { value: formatCount(counts.locked), label: "locked now", testId: "count-locked" },
        ]}
      />

      {updating ? (
        <div data-testid="model-behind">
          <JobProgress id={updating.id} title="Bringing the figures up to date" initial={{ status: updating.status, step: updating.step, done: updating.done, total: updating.total }} />
        </div>
      ) : behind ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-rule-strong bg-sheet-2 px-5 py-3" data-testid="model-behind">
          <p className="max-w-[640px] font-medium">
            An import has landed that these figures do not include yet. Last active dates and products may be out of date.
          </p>
          {can(session.member.roles, "imports.run") ? (
            <form action={bringUpToDate}>
              <SubmitButton working="Bringing them up to date">Bring the figures up to date</SubmitButton>
            </form>
          ) : (
            <p className="text-ink-2">An operator admin can bring them up to date.</p>
          )}
        </section>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[13px] font-medium text-ink-2" id="plays-label">Plays</span>
        <Segmented
          label="Show players who play"
          testId="players-group"
          segments={[
            { label: "Anything", href: href({ group: null, page: 1 }), current: group === null },
            ...PRODUCT_GROUPS.filter((g) => g !== "other").map((g) => ({ label: g === "casino" ? "Casino games" : GROUP_LABEL[g], href: href({ group: g, page: 1 }), current: group === g })),
          ]}
        />
      </div>

      {/* On a wide screen the search box is in the top bar. */}
      <form action="/players" role="search" className="flex items-center gap-2 desk:hidden">
        <SearchField name="q" label="Search by player code" placeholder="Search by player code" defaultValue={q} className="flex-1" />
        <Button type="submit">Search</Button>
      </form>

      {q ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-2" data-testid="search-summary">
          <span>
            {list.total === 0 ? "No player code contains" : `${formatCount(list.total)} player ${list.total === 1 ? "code contains" : "codes contain"}`}{" "}
            <span className="font-mono font-medium text-ink">{q}</span>.
          </span>
          <Link href="/players" className="font-medium text-blue hover:text-blue-press">
            Show every player
          </Link>
        </p>
      ) : null}

      {list.rows.length === 0 ? (
        <section className="rounded-panel border border-rule bg-sheet px-5 py-4">
          <EmptyState>
            {q
              ? "Search looks at player codes only, because a code is all Londa holds about a player. Check the code and try again."
              : "There are no players on this page."}
          </EmptyState>
        </section>
      ) : (
        <section className="overflow-hidden rounded-panel border border-rule bg-sheet" aria-label="Players">
          <table className="ltable" data-testid="players-table">
            <thead>
              <tr>
                <SortHeader label="Player" href={sortHref("code")} direction={sort === "code" ? dir : undefined} />
                <SortHeader label="Registered" href={sortHref("registered")} direction={sort === "registered" ? dir : undefined} />
                <SortHeader label="Last active" href={sortHref("last_active")} direction={sort === "last_active" ? dir : undefined} />
                <th scope="col">Products</th>
                <th scope="col">Lock</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((r) => {
                const reason = lockReason(r);
                const last = r.lastActiveDay ? localDayOf(new Date(`${r.lastActiveDay}T12:00:00+02:00`)) : null;
                return (
                  <GoRow key={r.playerCode} href={`/players/${encodeURIComponent(r.playerCode)}`} data-code={r.playerCode} data-locked={reason ? "true" : "false"}>
                    <td data-lead>
                      <Link href={`/players/${encodeURIComponent(r.playerCode)}`} prefetch={false} className="font-mono font-medium hover:text-blue" data-testid="player-link">
                        {r.playerCode}
                      </Link>
                      {r.status !== "active" ? <span className="ml-2 text-[12px] text-ink-3">Account {r.status}</span> : null}
                    </td>
                    <td data-label="Registered" className="font-mono text-[13px]">{formatDayWithYear(localDayOf(r.registeredAt))}</td>
                    <td data-label="Last active">
                      {last === null ? (
                        <span className="text-ink-3">Nothing in the files</span>
                      ) : (
                        <span>
                          <span className="font-mono text-[13px]">{formatDay(last)}</span>
                          <span className="ml-2 text-[12px] text-ink-3">{formatDaysAgo(today - last)}</span>
                        </span>
                      )}
                    </td>
                    <td data-label="Products">{r.products.map((p) => PRODUCT_LABEL[productOf(p)]).join(", ")}</td>
                    <td data-label="Lock">{reason ? <LockTag reason={reason} side="left" /> : <span className="text-ink-3">Not locked</span>}</td>
                  </GoRow>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {list.total > 0 ? <Pager page={page} pageSize={PAGE_SIZE} total={list.total} noun="players" nounOne="player" hrefFor={(n) => href({ page: n })} /> : null}

      <p className="max-w-[720px] text-[13px] text-ink-3">
        A lock shown here comes from the players file: a self-exclusion or a cooling-off break. A lock raised by the Protect
        list shows on the Desk, on the Protect list and on the player&apos;s own page.
        {counts.unknownCodes > 0
          ? ` ${formatCount(counts.unknownCodes)} ${counts.unknownCodes === 1 ? "code appears" : "codes appear"} in the activity files but not in the players file, and ${counts.unknownCodes === 1 ? "is" : "are"} not listed.`
          : ""}
      </p>
    </>
  );
}

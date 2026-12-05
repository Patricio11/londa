import type { Metadata } from "next";
import Link from "next/link";
import { getNewestImport } from "@/db/queries/imports";
import { Tray } from "@/components/Tray";
import { LinkButton } from "@/components/ui/Button";
import { LedgerLine } from "@/components/ui/LedgerLine";
import { LockTag } from "@/components/ui/LockTag";
import { BlockedState, EmptyState } from "@/components/ui/State";
import { WorkRows } from "@/components/work/WorkRows";
import { getClock } from "@/lib/clock";
import { freshnessOf, LISTS_STALE_AFTER_DAYS } from "@/lib/freshness";
import { formatCount, formatDateTime, formatDayWithYear, weekLabel } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { newestRunnableWeek } from "@/lib/run/run";
import { frozenWords, isFrozen } from "@/lib/run/frozen";
import { JobProgress } from "@/components/jobs/JobProgress";
import { AskReopenWeekButton, ScoreAgainButton } from "@/components/requests/RequestButtons";
import { openJobFor } from "@/lib/jobs/store";
import { isReopened, latestRequestFor, REQUEST_STATUS_LABEL } from "@/lib/platform/requests";
import { getSession } from "@/lib/session";
import { resultSentence } from "@/lib/results/compare";
import { rowPowers } from "@/lib/work/powers";
import { DEADLINE_WORDS } from "@/lib/work/clocks";
import { weeklyCounts } from "@/lib/work/trend";
import { buildWeek } from "@/lib/work/view";
import { GROUP_LABEL, groupOf, PRODUCT_GROUPS } from "@/lib/engine/products";
import { TrendChart } from "@/components/charts/TrendChart";
import { dayFromIso, localDayOf, resolveWeek } from "@/lib/week";

export const metadata: Metadata = { title: "Desk" };

const TRAY_ROWS = 10;
const TREND_WEEKS = 14;

export default async function DeskPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const session = await getSession();
  if (!session) return null;

  if (!can(session.member.roles, "desk.see")) {
    return (
      <BlockedState title="The Desk is for the operator's staff" action={can(session.member.roles, "platform.requests") ? <LinkButton href="/requests">Go to requests</LinkButton> : undefined}>
        {session.member.displayName} looks after the platform, not an operator&apos;s players, so the Desk is not shown. What operators ask of the
        platform owner is under Requests.
      </BlockedState>
    );
  }

  const now = getClock().now();
  const asked = (await searchParams).week;
  const week = resolveWeek(asked, now);
  const label = weekLabel(week);
  const roles = session.member.roles;
  const mayImport = can(roles, "imports.run");
  const [newest, view, newestWeek, trend] = await Promise.all([
    getNewestImport(session.org.id),
    buildWeek(session.org.id, roles, week, now),
    newestRunnableWeek(session.org.id),
    weeklyCounts(session.org.id, week, TREND_WEEKS),
  ]);

  if (newest === null) {
    return (
      <section className="rounded-panel border border-rule bg-sheet px-5 py-4" data-testid="desk-empty">
        <EmptyState
          action={
            mayImport ? (
              <LinkButton href="/imports" variant="primary">
                Go to Imports
              </LinkButton>
            ) : undefined
          }
        >
          {session.org.name} has no files imported yet. The Keep and Protect lists for {label.week} appear here once this
          week&apos;s files are imported
          {mayImport ? "." : ". Ask your operator admin to import them."}
        </EmptyState>
      </section>
    );
  }

  if (!view.run) {
    return (
      <section className="rounded-panel border border-rule bg-sheet px-5 py-4" data-testid="desk-no-run">
        <EmptyState
          action={
            newestWeek && newestWeek.id !== week.id ? (
              <LinkButton href={`/desk?week=${newestWeek.id}`}>Go to Week {newestWeek.week}</LinkButton>
            ) : undefined
          }
        >
          There are no lists for {label.week}, {label.range}. A week&apos;s lists are built from the data up to the Sunday
          before it, and no import reaches that far{newestWeek ? `. The newest week with lists is Week ${newestWeek.week}.` : "."}
        </EmptyState>
      </section>
    );
  }

  const weekQuery = asked && view.week.id === asked ? `?week=${asked}` : "";
  const powers = rowPowers(session, newestWeek?.id === week.id);
  // Everyone who sees the Desk sees both lists on it (Appendix F). Only some may open the full list.
  const seeKeep = can(roles, "desk.see");
  const openKeep = can(roles, "keep.read");
  const seeProtect = seeKeep;
  const openProtect = can(roles, "protect.read");
  const dataTo = formatDayWithYear(dayFromIso(view.run.asOf));
  // A frozen week can be reopened only at the platform owner's grant, asked for by an operator admin.
  const frozen = isFrozen(view.run.firstScoredAt, now, view.run.reopenedUntil);
  const reopened = isReopened(view.run.reopenedUntil, now);
  // A reopened week being scored again in the background.
  const scoring = reopened ? await openJobFor(session.org.id, week.id) : null;
  const request = mayImport && (frozen || reopened) ? await latestRequestFor(session.org.id, "reopen_week", week.id) : null;

  const freshness = freshnessOf(newest, now);

  return (
    <>
      {freshness.state === "stale" ? (
        // Stale: the Desk says so in words (DESIGN.md 5.2), and names what it stops.
        <BlockedState
          title="The lists are out of date"
          action={mayImport ? <LinkButton href="/imports/new" variant="primary">Import this week&apos;s files</LinkButton> : undefined}
        >
          The newest data is to {formatDayWithYear(localDayOf(newest.dataTo))}, {freshness.dataAgeDays} days
          ago. The players below are as they stood then. No promotional list is exported on data more than{" "}
          {LISTS_STALE_AFTER_DAYS} days old{mayImport ? "." : ". Ask your operator admin to import this week's files."}
        </BlockedState>
      ) : null}
      <LedgerLine
        label={`${label.week} at a glance`}
        figures={[
          { value: formatCount(view.keep.length), label: "to keep", testId: "count-keep" },
          { value: formatCount(view.protect.length), label: "to protect", testId: "count-protect" },
          { value: formatCount(view.lockedTotal), label: "locked", testId: "count-locked" },
          { value: `${formatCount(view.contacted)} of ${formatCount(view.openToContact)}`, label: "open to contact, contacted", testId: "count-contacted" },
          { value: formatCount(view.overdue.length), label: "overdue", testId: "count-overdue" },
        ]}
      />

      <p className="text-[13px] text-ink-3" data-testid="run-line">
        Lists for {label.week}, built from the data up to {dataTo} with rule set version {view.run.ruleSetVersion}.
        {powers.current ? "" : " This is an earlier week: it can be read, and work is recorded on the newest week."}
        {frozenWords(view.run, now)}
      </p>

      {mayImport && (frozen || reopened) ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px]" data-testid="reopen-line">
          {scoring ? (
            <div className="w-full max-w-[640px]">
              <JobProgress id={scoring.id} title={`Scoring Week ${week.week} again`} initial={{ status: scoring.status, step: scoring.step, done: scoring.done, total: scoring.total }} />
            </div>
          ) : reopened ? (
            <ScoreAgainButton weekId={week.id} week={week.week} />
          ) : request?.status === "pending" ? (
            <span className="text-ink-2" data-testid="reopen-pending">
              {request.askedBy} asked the platform owner to reopen this week on {formatDateTime(request.askedAt)}. {REQUEST_STATUS_LABEL.pending}.
            </span>
          ) : (
            <>
              <AskReopenWeekButton weekId={week.id} week={week.week} />
              {request?.status === "declined" ? (
                <span className="text-ink-2" data-testid="reopen-declined">
                  The last request was declined by {request.decidedBy}: {request.decisionNote}
                </span>
              ) : null}
            </>
          )}
          <Link href="/requests" className="font-medium text-blue hover:text-blue-press">Every request</Link>
        </div>
      ) : null}

      {/* Keep on the left and Protect on the right. On a narrow screen they stack, Protect first. */}
      <div className="@container">
        <div className="grid grid-cols-1 items-start gap-6 @[920px]:grid-cols-2">
          {seeKeep ? (
            <div className="order-2 @[920px]:order-1">
              <Tray title="Keep" count={formatCount(view.keep.length)} tone="keep" testId="tray-keep" description="Players whose usual pattern has broken. They may be about to leave.">
                {view.keep.length === 0 ? (
                  <p className="px-5 py-4 text-ink-2">No players to keep for {label.week}.</p>
                ) : (
                  <>
                    <WorkRows rows={view.keep.slice(0, TRAY_ROWS)} weekId={week.id} weekQuery={weekQuery} powers={powers} label="Keep, the first ten" />
                    <div className="border-t border-rule px-5 py-2.5">
                      {openKeep ? (
<Link href={`/keep${weekQuery}`} className="font-medium text-blue hover:text-blue-press">
                        See all {formatCount(view.keep.length)}
                      </Link>
) : (
<span className="text-[13px] text-ink-2">Showing {formatCount(Math.min(TRAY_ROWS, view.keep.length))} of {formatCount(view.keep.length)}.</span>
)}
                    </div>
                  </>
                )}
              </Tray>
            </div>
          ) : null}
          {seeProtect ? (
            <div className="order-1 @[920px]:order-2">
              <Tray title="Protect" count={formatCount(view.protect.length)} tone="protect" testId="tray-protect" description="Players showing risk markers. Each needs a named person to look.">
                {view.protect.length === 0 ? (
                  <p className="px-5 py-4 text-ink-2">No players to protect for {label.week}.</p>
                ) : (
                  <>
                    <WorkRows rows={view.protect.slice(0, TRAY_ROWS)} weekId={week.id} weekQuery={weekQuery} powers={powers} label="Protect, the first ten" />
                    <div className="border-t border-rule px-5 py-2.5">
                      {openProtect ? (
<Link href={`/protect${weekQuery}`} className="font-medium text-blue hover:text-blue-press">
                        See all {formatCount(view.protect.length)}
                      </Link>
) : (
<span className="text-[13px] text-ink-2">Showing {formatCount(Math.min(TRAY_ROWS, view.protect.length))} of {formatCount(view.protect.length)}.</span>
)}
                    </div>
                  </>
                )}
              </Tray>
            </div>
          ) : null}
        </div>
      </div>

      {seeProtect && view.protect.length + view.keep.length > 0 ? (
        // Every game (Phase 10A): what the players on the lists play. Protection covers every game.
        <section className="rounded-panel border border-rule bg-sheet" aria-labelledby="by-game-title" data-testid="desk-by-game">
          <div className="border-b border-rule px-5 pt-4 pb-3.5">
            <h2 id="by-game-title" className="text-[15px] font-semibold">What they play</h2>
            <p className="text-[13px] text-ink-2">
              Players on Protect for {label.week}, by the kind of game they played. A player who plays more than one kind is counted under each.
            </p>
          </div>
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))]">
            {PRODUCT_GROUPS.filter((g) => g !== "other").map((g) => {
              const n = view.protect.filter((r) => r.products.some((p) => groupOf(p) === g)).length;
              return (
                <li key={g} className="flex flex-col gap-0.5 px-5 py-3.5 shadow-[1px_0_0_var(--rule),0_1px_0_var(--rule)]" data-testid="protect-by-group" data-group={g}>
                  <span className="text-[12px] text-ink-3">{g === "casino" ? "Casino games" : GROUP_LABEL[g]}</span>
                  <span className="font-mono text-[20px] font-medium" data-testid="protect-group-count">{formatCount(n)}</span>
                  {openProtect && n > 0 ? (
                    <Link href={`/protect?group=${g}${weekQuery ? `&${weekQuery.slice(1)}` : ""}`} className="text-[13px] font-medium text-blue hover:text-blue-press">
                      See them
                    </Link>
                  ) : (
                    <span className="text-[13px] text-ink-2">{n === 1 ? "player" : "players"} on Protect</span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="border-t border-rule px-5 py-2.5 text-[13px] text-ink-2" data-testid="keep-not-promoted">
            {(() => {
              const n = view.keep.filter((r) => r.notPromoted).length;
              return n === 0
                ? "Everyone on Keep plays something this operator promotes."
                : `${formatCount(n)} ${n === 1 ? "player" : "players"} on Keep ${n === 1 ? "plays" : "play"} only products this operator does not promote, such as casino games, and ${n === 1 ? "is" : "are"} not contacted.`;
            })()}
          </p>
        </section>
      ) : null}

      <div className="@container">
        <div className="grid grid-cols-1 items-start gap-6 @[920px]:grid-cols-2">
          <Tray
            title="Locked this week"
            count={formatCount(view.lockedThisWeek.length)}
            testId="tray-locked"
            description="These players moved from promotable to locked. They are held back from every list and export."
          >
            {view.lockedThisWeek.length === 0 ? (
              <p className="px-5 py-4 text-ink-2">Nobody moved to locked for {label.week}.</p>
            ) : (
              <ul className="flex flex-col">
                {view.lockedThisWeek.map((l) => (
                  <li key={l.code} className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-b border-rule px-5 py-2 last:border-b-0" data-testid="locked-row">
                    {powers.openPlayers ? (
                      <Link href={`/players/${encodeURIComponent(l.code)}${weekQuery}`} prefetch={false} className="w-[88px] font-mono text-[13px] font-medium hover:text-blue">
                        {l.code}
                      </Link>
                    ) : (
                      <span className="w-[88px] font-mono text-[13px] font-medium">{l.code}</span>
                    )}
                    <LockTag reason={l.since ? `${l.reason} since ${l.since}` : l.reason} />
                    <span className="text-[13px] text-ink-2">{l.reason}</span>
                    {l.since ? <span className="text-[13px] text-ink-3">since {l.since}</span> : null}
                  </li>
                ))}
              </ul>
            )}
            <p className="border-t border-rule px-5 py-2.5 text-[13px] text-ink-2">
              {formatCount(view.lockedTotal)} {view.lockedTotal === 1 ? "player is" : "players are"} locked in total.
            </p>
          </Tray>

          {seeProtect ? (
            <Tray title="Overdue" count={formatCount(view.overdue.length)} testId="tray-overdue" description={`Past the deadline with no action recorded. ${DEADLINE_WORDS}`}>
              {view.overdue.length === 0 ? (
                <p className="px-5 py-4 text-ink-2">Nothing is overdue.</p>
              ) : (
                <WorkRows rows={view.overdue} weekId={week.id} weekQuery={weekQuery} powers={powers} label="Overdue" />
              )}
              {view.dueToday.length > 0 ? (
                <div className="border-t border-rule" data-testid="due-today">
                  <h3 className="px-5 pt-3 pb-1 text-[13px] font-semibold">Due today: {formatCount(view.dueToday.length)}</h3>
                  <WorkRows rows={view.dueToday} weekId={week.id} weekQuery={weekQuery} powers={powers} label="Due today" />
                </div>
              ) : null}
            </Tray>
          ) : null}
        </div>
      </div>

      {trend.length > 1 ? (
        <section className="rounded-panel border border-rule bg-sheet" aria-labelledby="trend-title" data-testid="desk-trend">
          <div className="border-b border-rule px-5 pt-4 pb-3.5">
            <h2 id="trend-title" className="text-[15px] font-semibold">The last {trend.length} weeks</h2>
            <p className="text-[13px] text-ink-2">
              Players the rules put on each list, up to {label.week}. Locked players are counted here and kept off the Keep list itself.
            </p>
          </div>
          {/* Two charts, each on its own axis: Protect is a tenth the size of Keep and would lie flat on a shared one. */}
          <div className="@container">
            <div className="grid grid-cols-1 gap-x-10 gap-y-6 px-5 py-4 @[860px]:grid-cols-2">
              {seeKeep ? (
                <div className="flex flex-col gap-2">
                  <h3 className="flex items-center gap-2 text-[13px] font-semibold">
                    <span aria-hidden="true" className="h-[3px] w-4 rounded-full bg-viz-keep" />
                    Keep <span className="font-mono font-normal text-ink-2">{formatCount(trend.at(-1)?.keep ?? 0)} this week</span>
                  </h3>
                  <TrendChart
                    label={`Players on Keep, each week to ${label.week}`}
                    kind="line"
                    unit="count"
                    labels={trend.map((t) => `W${t.week.week}`)}
                    longLabels={trend.map((t) => `${weekLabel(t.week).week}, ${weekLabel(t.week).range}`)}
                    series={[{ id: "keep", label: "Keep", tone: "keep", values: trend.map((t) => t.keep) }]}
                    testId="trend-keep"
                  />
                </div>
              ) : null}
              {seeProtect ? (
                <div className="flex flex-col gap-2">
                  <h3 className="flex items-center gap-2 text-[13px] font-semibold">
                    <span aria-hidden="true" className="h-[3px] w-4 rounded-full bg-viz-protect" />
                    Protect <span className="font-mono font-normal text-ink-2">{formatCount(trend.at(-1)?.protect ?? 0)} this week</span>
                  </h3>
                  <TrendChart
                    label={`Players on Protect, each week to ${label.week}`}
                    kind="line"
                    unit="count"
                    labels={trend.map((t) => `W${t.week.week}`)}
                    longLabels={trend.map((t) => `${weekLabel(t.week).week}, ${weekLabel(t.week).range}`)}
                    series={[{ id: "protect", label: "Protect", tone: "protect", values: trend.map((t) => t.protect) }]}
                    testId="trend-protect"
                  />
                </div>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {view.lastWeek ? (
        <p className="border-t border-rule pt-4 text-ink-2" data-testid="last-week">
          <span className="font-medium text-ink">{view.lastWeek.label}.</span>{" "}
          {view.lastWeek.result.complete ? (
            resultSentence(view.lastWeek.result, view.lastWeek.result.days)
          ) : (
            <>
              {formatCount(view.lastWeek.result.open.contacted)} of {formatCount(view.lastWeek.result.open.players)} players open to contact were
              contacted, and {formatCount(view.lastWeek.result.comparison.players)}{" "}
              {view.lastWeek.result.comparison.players === 1 ? "was" : "were"} in the comparison group. Who bet again is known once the data
              reaches {formatDayWithYear(view.lastWeek.result.endsOn)}.
            </>
          )}{" "}
          {formatCount(view.lastWeek.actions)} Protect {view.lastWeek.actions === 1 ? "action was" : "actions were"} recorded.
          {can(roles, "keep.read") ? (
            <>
              {" "}
              <Link href="/keep?tab=results" className="font-medium text-blue hover:text-blue-press">
                See the results
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
    </>
  );
}

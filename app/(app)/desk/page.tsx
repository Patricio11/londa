import type { Metadata } from "next";
import Link from "next/link";
import { getNewestImport } from "@/db/queries/imports";
import { Tray } from "@/components/Tray";
import { LinkButton } from "@/components/ui/Button";
import { LedgerLine } from "@/components/ui/LedgerLine";
import { LockTag } from "@/components/ui/LockTag";
import { EmptyState } from "@/components/ui/State";
import { WorkRows } from "@/components/work/WorkRows";
import { getClock } from "@/lib/clock";
import { formatCount, formatDayWithYear, weekLabel } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { newestRunnableWeek } from "@/lib/run/run";
import { frozenWords } from "@/lib/run/frozen";
import { getSession } from "@/lib/session";
import { resultSentence } from "@/lib/results/compare";
import { rowPowers } from "@/lib/work/powers";
import { buildWeek } from "@/lib/work/view";
import { dayFromIso, resolveWeek } from "@/lib/week";

export const metadata: Metadata = { title: "Desk" };

const TRAY_ROWS = 10;

export default async function DeskPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const session = await getSession();
  if (!session) return null;

  const now = getClock().now();
  const asked = (await searchParams).week;
  const week = resolveWeek(asked, now);
  const label = weekLabel(week);
  const roles = session.member.roles;
  const mayImport = can(roles, "imports.run");
  const [newest, view, newestWeek] = await Promise.all([
    getNewestImport(session.org.id),
    buildWeek(session.org.id, roles, week, now),
    newestRunnableWeek(session.org.id),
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

  return (
    <>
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
            <Tray title="Overdue" count={formatCount(view.overdue.length)} testId="tray-overdue" description="At Act now with no recorded action after 2 working days.">
              {view.overdue.length === 0 ? (
                <p className="px-5 py-4 text-ink-2">Nothing is overdue.</p>
              ) : (
                <WorkRows rows={view.overdue} weekId={week.id} weekQuery={weekQuery} powers={powers} label="Overdue" />
              )}
            </Tray>
          ) : null}
        </div>
      </div>

      {view.lastWeek ? (
        <p className="border-t border-rule pt-4 text-ink-2" data-testid="last-week">
          <span className="font-medium text-ink">{view.lastWeek.label}.</span>{" "}
          {view.lastWeek.result.complete ? (
            resultSentence(view.lastWeek.result)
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

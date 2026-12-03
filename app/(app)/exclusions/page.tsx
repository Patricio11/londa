import type { Metadata } from "next";
import Link from "next/link";
import { listExclusions, listLocks, type ExclusionRow } from "@/db/queries/standing";
import { LinkButton } from "@/components/ui/Button";
import { LedgerLine } from "@/components/ui/LedgerLine";
import { BlockedState } from "@/components/ui/State";
import { getClock } from "@/lib/clock";
import { formatCount, formatDateTime, formatDayWithYear } from "@/lib/format";
import { LOCK_RELEASE_AFTER_DAYS, releasable } from "@/lib/guard/locks";
import { can } from "@/lib/guard/roles";
import { newestRunnableWeek } from "@/lib/run/run";
import { getSession } from "@/lib/session";
import { dayFromIso, localDayOf } from "@/lib/week";

export const metadata: Metadata = { title: "Exclusions" };

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const HEAD = "border-b border-rule px-5 pt-4 pb-3.5";

/** How many days after the request the exclusion was applied. Null when either date is missing. */
function daysLate(r: ExclusionRow): number | null {
  if (!r.requestedAt || !r.appliedAt) return null;
  return localDayOf(r.appliedAt) - localDayOf(r.requestedAt);
}

function PlayerLink({ code }: { code: string }) {
  return (
    <Link href={`/players/${encodeURIComponent(code)}`} prefetch={false} className="font-mono font-medium hover:text-blue">
      {code}
    </Link>
  );
}

export default async function ExclusionsPage() {
  const session = await getSession();
  if (!session) return null;
  if (!can(session.member.roles, "exclusions.read")) {
    return (
      <BlockedState title="Exclusions is not part of your role" action={<LinkButton href="/desk">Back to the Desk</LinkButton>}>
        {session.member.displayName} is signed in to this demo in a role that does not read exclusions. Use the demo role switcher
        in the top bar to view it as someone who can.
      </BlockedState>
    );
  }

  const now = getClock().now();
  const orgId = session.org.id;
  const [rows, locks, newestWeek] = await Promise.all([listExclusions(orgId), listLocks(orgId), newestRunnableWeek(orgId)]);
  const running = (r: ExclusionRow) => r.endSeenAt === null && (r.until === null || r.until.getTime() > now.getTime());
  const exclusions = rows.filter((r) => r.kind === "exclusion");
  const breaks = rows.filter((r) => r.kind === "break");
  const late = exclusions.filter((r) => (daysLate(r) ?? 0) > 0 || (r.requestedAt !== null && r.appliedAt === null));
  const reviews = locks.filter((l) => l.kind === "under_review");
  const protect = locks.filter((l) => l.kind === "protect");
  const state = (r: ExclusionRow) =>
    r.endSeenAt ? `Ended. Gone from the file imported ${formatDayWithYear(localDayOf(r.endSeenAt))}` : running(r) ? "Running" : `Ended ${r.until ? formatDayWithYear(localDayOf(r.until)) : ""}`;

  return (
    <>
      <LedgerLine
        label="Exclusions and locks"
        figures={[
          { value: formatCount(exclusions.filter(running).length), label: "self-excluded now", testId: "count-excluded" },
          { value: formatCount(breaks.filter(running).length), label: "on a break now", testId: "count-breaks" },
          { value: formatCount(late.length), label: "not applied on the day requested", testId: "count-late" },
          { value: formatCount(reviews.filter((l) => !l.endedAt).length), label: "under review", testId: "count-reviews" },
          { value: formatCount(protect.filter((l) => !l.endedAt).length), label: "Protect locks", testId: "count-protect-locks" },
        ]}
      />
      <p className="max-w-[720px] text-ink-2">
        Self-exclusions and breaks come from the players file. Londa cannot start, change or end one: it ends when the
        operator&apos;s own record says so. The file does not say who applied an exclusion, so this screen does not either.
      </p>

      <section className={PANEL} aria-label="Self-exclusions">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">Self-exclusions</h2>
          <p className="text-[13px] text-ink-2">When each was requested, when it was applied, until when, and the import it was first seen in.</p>
        </div>
        {exclusions.length === 0 ? (
          <p className="px-5 py-4 text-ink-2">No players file imported so far has carried a self-exclusion.</p>
        ) : (
          <table className="ltable" data-testid="exclusions-table">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Requested</th>
                <th scope="col">Applied</th>
                <th scope="col">Until</th>
                <th scope="col">State</th>
                <th scope="col">First seen in</th>
              </tr>
            </thead>
            <tbody>
              {exclusions.map((r, i) => {
                const gap = daysLate(r);
                const isLate = (gap ?? 0) > 0;
                return (
                  <tr key={`${r.playerCode}-${i}`} data-code={r.playerCode} data-late={isLate || (r.requestedAt && !r.appliedAt) ? "true" : "false"}>
                    <td data-lead><PlayerLink code={r.playerCode} /></td>
                    <td data-label="Requested" className="font-mono text-[13px]">{r.requestedAt ? formatDayWithYear(localDayOf(r.requestedAt)) : ""}</td>
                    <td data-label="Applied">
                      {r.appliedAt ? <span className="font-mono text-[13px]">{formatDayWithYear(localDayOf(r.appliedAt))}</span> : <span className="font-medium">No applied date in the file</span>}
                      {isLate ? (
                        <span className="mt-0.5 block text-[13px] font-semibold text-clay" data-testid="late-mark">
                          Applied {gap} {gap === 1 ? "day" : "days"} after it was requested
                        </span>
                      ) : null}
                    </td>
                    <td data-label="Until" className="font-mono text-[13px]">{r.until ? formatDayWithYear(localDayOf(r.until)) : <span className="font-sans text-ink-3">No end date</span>}</td>
                    <td data-label="State">{state(r)}</td>
                    <td data-label="First seen in">
                      <span className="font-mono text-[13px]">{r.firstSeenFile}</span>
                      <span className="ml-2 text-[12px] text-ink-3">imported {formatDayWithYear(localDayOf(r.firstSeenAt))}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section className={PANEL} aria-label="Cooling-off breaks">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">Cooling-off breaks</h2>
          <p className="text-[13px] text-ink-2">The file carries only the day a break runs to.</p>
        </div>
        {breaks.length === 0 ? (
          <p className="px-5 py-4 text-ink-2">No players file imported so far has carried a break.</p>
        ) : (
          <table className="ltable" data-testid="breaks-table">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Until</th>
                <th scope="col">State</th>
                <th scope="col">First seen in</th>
              </tr>
            </thead>
            <tbody>
              {breaks.map((r, i) => (
                <tr key={`${r.playerCode}-${i}`} data-code={r.playerCode}>
                  <td data-lead><PlayerLink code={r.playerCode} /></td>
                  <td data-label="Until" className="font-mono text-[13px]">{r.until ? formatDayWithYear(localDayOf(r.until)) : ""}</td>
                  <td data-label="State">{state(r)}</td>
                  <td data-label="First seen in">
                    <span className="font-mono text-[13px]">{r.firstSeenFile}</span>
                    <span className="ml-2 text-[12px] text-ink-3">imported {formatDayWithYear(localDayOf(r.firstSeenAt))}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={PANEL} aria-label="Under review" data-testid="reviews">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">Under review</h2>
          <p className="text-[13px] text-ink-2">Placed and ended by a protection officer, each time with a note. A review is placed from the player&apos;s page.</p>
        </div>
        {reviews.length === 0 ? (
          <p className="px-5 py-4 text-ink-2">Nobody has been placed under review.</p>
        ) : (
          <ul className="flex flex-col">
            {reviews.map((l, i) => (
              <li key={`${l.playerCode}-${i}`} className="flex flex-col gap-1 border-b border-rule px-5 py-3 last:border-b-0" data-testid="review-row" data-open={l.endedAt ? "false" : "true"}>
                <p className="flex flex-wrap items-baseline gap-x-3">
                  <PlayerLink code={l.playerCode} />
                  <span className="font-medium">{l.endedAt ? "Review ended" : "Under review"}</span>
                </p>
                <p className="text-ink-2">{l.placeNote}</p>
                <p className="text-[12px] text-ink-3">Placed by {l.placedBy}, {formatDateTime(l.placedAt)}</p>
                {l.endedAt ? (
                  <>
                    <p className="text-ink-2">{l.endNote}</p>
                    <p className="text-[12px] text-ink-3">Ended by {l.endedBy}, {formatDateTime(l.endedAt)}</p>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={PANEL} aria-label="Protect locks" data-testid="protect-locks">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">Protect locks</h2>
          <p className="text-[13px] text-ink-2">
            Made by the weekly run when a player reaches Concern. Each lasts until a protection officer releases it, which can
            happen once the player has been clear of Concern for {LOCK_RELEASE_AFTER_DAYS} days of data.
          </p>
        </div>
        {protect.length === 0 ? (
          <p className="px-5 py-4 text-ink-2">The weekly run has locked nobody.</p>
        ) : (
          <table className="ltable" data-testid="protect-locks-table">
            <thead>
              <tr>
                <th scope="col">Player</th>
                <th scope="col">Locked since the data to</th>
                <th scope="col">Last at Concern</th>
                <th scope="col">State</th>
              </tr>
            </thead>
            <tbody>
              {protect.map((l, i) => {
                const answer = !l.endedAt && l.lastHarmAsOf && newestWeek ? releasable({ lastHarmAsOf: dayFromIso(l.lastHarmAsOf), newestAsOf: newestWeek.monday - 1 }) : null;
                return (
                  <tr key={`${l.playerCode}-${i}`} data-code={l.playerCode} data-open={l.endedAt ? "false" : "true"} data-releasable={answer?.ok ? "true" : "false"}>
                    <td data-lead><PlayerLink code={l.playerCode} /></td>
                    <td data-label="Locked since the data to" className="font-mono text-[13px]">{formatDayWithYear(dayFromIso(l.since))}</td>
                    <td data-label="Last at Concern" className="font-mono text-[13px]">{l.lastHarmAsOf ? formatDayWithYear(dayFromIso(l.lastHarmAsOf)) : ""}</td>
                    <td data-label="State">
                      {l.endedAt ? (
                        <>
                          Released by {l.endedBy}, {formatDateTime(l.endedAt)}
                          <span className="mt-0.5 block text-[13px] text-ink-2">{l.endNote}</span>
                        </>
                      ) : answer?.ok ? (
                        <span className="font-medium">Can be released: clear for {answer.clearDays} days</span>
                      ) : answer ? (
                        `Locked. Can be released once the data reaches ${formatDayWithYear(answer.from)}`
                      ) : (
                        "Locked"
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

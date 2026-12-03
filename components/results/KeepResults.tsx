import { Segmented } from "@/components/ui/Segmented";
import { EmptyState } from "@/components/ui/State";
import { formatCount, formatDayWithYear, weekLabel } from "@/lib/format";
import { COMPARISON_SHARE_PCT } from "@/lib/guard/comparison";
import { DEFAULT_WINDOW, type GroupCount, MIN_GROUP, OUTCOME_DAYS, pool, rateOf, rateWords, resultSentence, WINDOWS } from "@/lib/results/compare";
import { keepResults } from "@/lib/results/keep";

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const HEAD = "border-b border-rule px-5 pt-4 pb-3.5";

/** A group's result in a table cell: the count, then the percentage or "too few to say". */
function Outcome({ group, testId }: { group: GroupCount; testId?: string }) {
  if (group.players === 0) return <span className="text-ink-3">Nobody</span>;
  return (
    <span data-testid={testId}>
      <span className="font-mono">
        {formatCount(group.betAgain)} of {formatCount(group.players)}
      </span>
      <span className="ml-2 text-[13px] text-ink-2">{rateWords(rateOf(group))}</span>
    </span>
  );
}

/** One group's figure in the pooled view. */
function Figure({ label, group, testId }: { label: string; group: GroupCount; testId: string }) {
  const rate = rateOf(group);
  return (
    <div className="flex flex-col gap-0.5 px-5 py-3.5 shadow-[1px_0_0_var(--rule),0_1px_0_var(--rule)]">
      <dd className={rate.kind === "rate" ? "font-mono text-[22px] leading-tight font-medium" : "text-[18px] leading-tight font-medium"} data-testid={testId}>
        {rateWords(rate)}
      </dd>
      <dt className="text-[12px] text-ink-2">
        {label}: {formatCount(group.betAgain)} of {formatCount(group.players)} bet again
      </dt>
    </div>
  );
}

/**
 * Keep results (ROADMAP.md Phase 6). Everyone open to contact against the comparison group, a
 * rolling window pooled and each week on its own. Contacted is a count inside the first group.
 */
export async function KeepResults({ orgId, now, windowAsked }: { orgId: string; now: Date; windowAsked: string | undefined }) {
  const window = WINDOWS.find((w) => String(w) === windowAsked) ?? DEFAULT_WINDOW;
  // Enough weeks for the longest window plus the two newest, whose 14 days cannot be over yet.
  const { weeks, dataTo } = await keepResults(orgId, now, Math.max(...WINDOWS) + 4);
  if (weeks.length === 0) {
    return (
      <section className={`${PANEL} px-5 py-4`} data-testid="results-empty">
        <EmptyState>No week has been scored yet, so there is nothing to compare. Results appear here once this week&apos;s files are imported.</EmptyState>
      </section>
    );
  }

  const complete = weeks.filter((w) => w.complete);
  const pooled = complete.slice(0, window);
  const total = pool(pooled);
  const first = pooled.at(-1);
  const last = pooled[0];
  const tooFew = rateOf(total.open).kind === "too_few" || rateOf(total.comparison).kind === "too_few";

  return (
    <>
      <p className="max-w-[720px] text-ink-2">
        Each week, {COMPARISON_SHARE_PCT}% of the Keep players who may be contacted go into a comparison group, drawn by a fixed rule
        and not by anyone&apos;s choice. They are not contacted through Londa that week. A player counts as having bet again when the
        files show a bet in the {OUTCOME_DAYS} days from that week&apos;s Monday.
      </p>

      <section className={PANEL} aria-label="Weeks pooled" data-testid="results-pooled">
        <div className={`${HEAD} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h2 className="text-[15px] font-semibold">
              {pooled.length === 0 ? "No week is complete yet" : pooled.length === 1 ? "The last complete week" : `The last ${pooled.length} complete weeks together`}
            </h2>
            <p className="text-[13px] text-ink-2">
              {first && last
                ? first === last
                  ? `${weekLabel(first.week).week}.`
                  : `${weekLabel(first.week).week} to ${weekLabel(last.week).week}. A player on Keep in two of these weeks is counted in each.`
                : `A week is complete when the data reaches the last of its ${OUTCOME_DAYS} days.`}
              {pooled.length > 0 && pooled.length < window ? ` Only ${pooled.length} of the ${window} asked for are complete.` : ""}
            </p>
          </div>
          <Segmented
            label="Weeks pooled"
            testId="results-window"
            segments={WINDOWS.map((w) => ({ label: `${w} weeks`, href: w === DEFAULT_WINDOW ? "/keep?tab=results" : `/keep?tab=results&window=${w}`, current: w === window }))}
          />
        </div>
        {pooled.length === 0 ? (
          <p className="px-5 py-4 text-ink-2">
            The newest data is to {dataTo === null ? "no day at all" : formatDayWithYear(dataTo)}. The first result appears when a week&apos;s{" "}
            {OUTCOME_DAYS} days are inside the data.
          </p>
        ) : (
          <>
            <p className="px-5 pt-4 pb-3 text-[16px] leading-relaxed" data-testid="pooled-sentence">
              {resultSentence(total)}
            </p>
            <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] border-t border-rule">
              <Figure label="Open to contact" group={total.open} testId="pooled-open-rate" />
              <Figure label="Comparison group" group={total.comparison} testId="pooled-comparison-rate" />
            </dl>
            <div className="flex flex-col gap-1.5 border-t border-rule px-5 py-3 text-[13px] text-ink-2">
              {tooFew ? (
                <p data-testid="too-few-note">
                  A group of fewer than {MIN_GROUP} players gets no percentage: one or two players would move it too far to mean anything.
                </p>
              ) : null}
              <p>
                The comparison is everyone open to contact against the comparison group, whether or not staff reached them. Staff choose
                whom to contact, so the contacted players alone are not a fair group. A gap between the two figures can still be chance,
                and more so when the comparison group is small.
              </p>
            </div>
          </>
        )}
      </section>

      <section className={PANEL} aria-label="Each week on its own">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">Each week on its own</h2>
          <p className="text-[13px] text-ink-2">Newest first. One week&apos;s comparison group is usually a handful of players.</p>
        </div>
        <table className="ltable" data-testid="results-weeks">
          <thead>
            <tr>
              <th scope="col">Week</th>
              <th scope="col">Open to contact, bet again</th>
              <th scope="col" className="num">Contacted</th>
              <th scope="col">Comparison group, bet again</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => {
              const label = weekLabel(w.week);
              return (
                <tr key={w.week.id} data-week={w.week.id} data-complete={w.complete ? "true" : "false"}>
                  <td data-lead>
                    <span className="font-medium">{label.week}</span>
                    <span className="ml-2 text-[13px] text-ink-3">{label.range}</span>
                  </td>
                  {w.complete ? (
                    <>
                      <td data-label="Open to contact, bet again"><Outcome group={w.open} testId="week-open" /></td>
                      <td data-label="Contacted" className="num">{formatCount(w.open.contacted)}</td>
                      <td data-label="Comparison group, bet again"><Outcome group={w.comparison} testId="week-comparison" /></td>
                    </>
                  ) : (
                    <>
                      <td data-label="Open to contact, bet again">
                        <span className="font-mono">{formatCount(w.open.players)}</span>
                        <span className="ml-2 text-[13px] text-ink-2" data-testid="week-pending">known once the data reaches {formatDayWithYear(w.endsOn)}</span>
                      </td>
                      <td data-label="Contacted" className="num">{formatCount(w.open.contacted)}</td>
                      <td data-label="Comparison group, bet again">
                        <span className="font-mono">{formatCount(w.comparison.players)}</span>
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}

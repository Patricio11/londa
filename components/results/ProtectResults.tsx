import { TrendChart } from "@/components/charts/TrendChart";
import { EmptyState } from "@/components/ui/State";
import { formatCount, weekLabel } from "@/lib/format";
import { durationWords } from "@/lib/results/compare";
import { protectResults } from "@/lib/results/protect";
import { DEADLINE_WORDS } from "@/lib/work/clocks";
import { PROTECT_ACTION_LABEL, type ProtectAction } from "@/lib/work/kinds";

const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";
const HEAD = "border-b border-rule px-5 pt-4 pb-3.5";
const WEEKS = 12;

/**
 * Protect results (ROADMAP.md Phase 6): how many players, how many were acted on, what was
 * done, and how long the first action took. Counts and times only. No comparison group and no
 * claim about what an action achieved (Rule 5).
 */
export async function ProtectResults({ orgId, now }: { orgId: string; now: Date }) {
  const weeks = await protectResults(orgId, WEEKS, now);
  if (weeks.length === 0) {
    return (
      <section className={`${PANEL} px-5 py-4`} data-testid="results-empty">
        <EmptyState>No week has been scored yet, so there is nothing to count.</EmptyState>
      </section>
    );
  }
  const byAction = new Map<string, number>();
  for (const w of weeks) for (const [action, count] of Object.entries(w.byAction)) byAction.set(action, (byAction.get(action) ?? 0) + count);
  const kinds = [...byAction.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  return (
    <>
      <p className="max-w-[720px] text-ink-2">
        What was done for the players on Protect, and how soon. These are counts and times. Londa does not measure what an action
        achieved, and there is no comparison group here: nobody on Protect is left without attention to make a number.
      </p>

      {weeks.length > 1 ? (
        <section className={PANEL} aria-labelledby="deadline-chart-title" data-testid="protect-chart">
          <div className={HEAD}>
            <h2 id="deadline-chart-title" className="text-[15px] font-semibold">First action against the deadline</h2>
            <p className="max-w-[720px] text-[13px] text-ink-2">Players on Protect each week, oldest on the left. {DEADLINE_WORDS}</p>
          </div>
          <div className="px-5 py-4">
            <TrendChart
              label="Players on Protect each week: acted on by the deadline, acted on late, past the deadline with no action, and not yet due"
              kind="stacked"
              unit="count"
              labels={[...weeks].reverse().map((w) => `W${w.week.week}`)}
              longLabels={[...weeks].reverse().map((w) => `${weekLabel(w.week).week}, ${weekLabel(w.week).range}`)}
              series={[
                { id: "on_time", label: "On time", tone: "blue", values: [...weeks].reverse().map((w) => w.onTime) },
                { id: "late", label: "Late", tone: "keep", values: [...weeks].reverse().map((w) => w.late) },
                { id: "missed", label: "Past the deadline, no action", tone: "protect", values: [...weeks].reverse().map((w) => w.missed) },
                { id: "waiting", label: "Not yet due", tone: "muted", values: [...weeks].reverse().map((w) => w.players - w.onTime - w.late - w.missed) },
              ]}
            />
          </div>
        </section>
      ) : null}

      <section className={PANEL} aria-label="Each week">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">Each week</h2>
          <p className="text-[13px] text-ink-2">
            Newest first. The time to the first action runs from the start of the Monday the list was for.
          </p>
        </div>
        <table className="ltable" data-testid="protect-results">
          <thead>
            <tr>
              <th scope="col">Week</th>
              <th scope="col" className="num">On Protect</th>
              <th scope="col">By level</th>
              <th scope="col" className="num">Acted on</th>
              <th scope="col" className="num">On time</th>
              <th scope="col" className="num">Actions</th>
              <th scope="col">Time to first action</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((w) => {
              const label = weekLabel(w.week);
              const levels = [
                w.byLevel.act_now > 0 ? `${formatCount(w.byLevel.act_now)} Act now` : "",
                w.byLevel.concern > 0 ? `${formatCount(w.byLevel.concern)} Concern` : "",
                w.byLevel.watch > 0 ? `${formatCount(w.byLevel.watch)} Watch` : "",
              ].filter(Boolean);
              return (
                <tr key={w.week.id} data-week={w.week.id}>
                  <td data-lead>
                    <span className="font-medium">{label.week}</span>
                    <span className="ml-2 text-[13px] text-ink-3">{label.range}</span>
                  </td>
                  <td data-label="On Protect" className="num">{formatCount(w.players)}</td>
                  <td data-label="By level">{levels.length === 0 ? <span className="text-ink-3">Nobody</span> : levels.join(", ")}</td>
                  <td data-label="Acted on" className="num" data-testid="acted-on">
                    {formatCount(w.actedOn)} of {formatCount(w.players)}
                  </td>
                  <td data-label="On time" className="num" data-testid="on-time">{formatCount(w.onTime)}</td>
                  <td data-label="Actions" className="num">{formatCount(w.actions)}</td>
                  <td data-label="Time to first action" data-testid="time-to-first">
                    {w.medianToFirstMs === null || w.longestToFirstMs === null ? (
                      <span className="text-ink-3">No action recorded</span>
                    ) : w.actedOn === 1 ? (
                      durationWords(w.medianToFirstMs)
                    ) : (
                      `Median ${durationWords(w.medianToFirstMs)}, longest ${durationWords(w.longestToFirstMs)}`
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className={PANEL} aria-label="Actions by kind" data-testid="protect-actions-by-kind">
        <div className={HEAD}>
          <h2 className="text-[15px] font-semibold">Actions by kind</h2>
          <p className="text-[13px] text-ink-2">Across the {weeks.length === 1 ? "week" : `${weeks.length} weeks`} above.</p>
        </div>
        {kinds.length === 0 ? (
          <p className="px-5 py-4 text-ink-2">No action has been recorded in these weeks.</p>
        ) : (
          <ul className="flex flex-col">
            {kinds.map(([action, count]) => (
              <li key={action} className="flex items-baseline justify-between gap-4 border-b border-rule px-5 py-2.5 last:border-b-0">
                <span>{PROTECT_ACTION_LABEL[action as ProtectAction] ?? action}</span>
                <span className="font-mono font-medium">{formatCount(count)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

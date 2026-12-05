import Link from "next/link";
import { LinkButton } from "@/components/ui/Button";
import { Pager } from "@/components/ui/Pager";
import { Segmented } from "@/components/ui/Segmented";
import { EmptyState } from "@/components/ui/State";
import { VerdictButtons } from "@/components/work/VerdictButtons";
import { formatCount, formatDateTime } from "@/lib/format";
import { VERDICT_LABEL } from "@/lib/pilot/words";
import { flagKey, verdictsOfWeek } from "@/lib/work/verdicts";
import type { RowView } from "@/lib/work/view";

const PAGE_SIZE = 25;
const PANEL = "overflow-hidden rounded-panel border border-rule bg-sheet";

/**
 * The Protect list, flag by flag, for the protection officer to judge (ROADMAP.md Phase 13):
 * right, noise, or not sure. The rules are tuned from what is judged here.
 */
export async function JudgeFlags({
  orgId, weekId, weekWords, rows, mayJudge, openPlayers, only, page, hrefFor,
}: {
  orgId: string;
  weekId: string;
  weekWords: string;
  rows: readonly RowView[];
  /** A protection officer or operator admin, at an operator that is not read-only. Others read the verdicts. */
  mayJudge: boolean;
  openPlayers: boolean;
  /** "open": only players with a flag not judged yet. */
  only: string | undefined;
  page: number;
  hrefFor: (o: { only?: string; page?: number }) => string;
}) {
  const verdicts = await verdictsOfWeek(orgId, weekId);
  const flags = rows.flatMap((r) => r.reasons.map((x) => ({ code: r.code, signalId: x.signalId })));
  const count = { right: 0, noise: 0, unsure: 0 };
  for (const f of flags) {
    const v = verdicts.get(flagKey(f.code, f.signalId));
    if (v) count[v.verdict] += 1;
  }
  const judged = count.right + count.noise + count.unsure;
  const waiting = rows.filter((r) => r.reasons.some((x) => !verdicts.has(flagKey(r.code, x.signalId))));
  const listed = only === "open" ? waiting : rows;
  const shown = listed.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <p className="max-w-[720px] text-ink-2">
        Every flag on the Protect list for {weekWords}, to be judged by someone who knows the player: was the flag right, or was it noise?
        A verdict changes nothing about the player, the level or the lock. It is how the rules are tuned: Rules shows how each signal
        has been judged.
      </p>
      <section className={`${PANEL} flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4`} aria-label="Judged so far" data-testid="judge-tally" data-judged={judged} data-flags={flags.length}>
        <p>
          <span className="font-mono font-medium">{formatCount(judged)}</span> of <span className="font-mono font-medium">{formatCount(flags.length)}</span> flags judged.{" "}
          <span className="text-ink-2">
            {formatCount(count.right)} right, {formatCount(count.noise)} noise, {formatCount(count.unsure)} not sure.
          </span>
        </p>
        <Segmented
          label="Which players"
          testId="judge-filter"
          segments={[
            { label: `Every player (${formatCount(rows.length)})`, href: hrefFor({}), current: only !== "open" },
            { label: `Still to judge (${formatCount(waiting.length)})`, href: hrefFor({ only: "open" }), current: only === "open" },
          ]}
        />
      </section>

      {rows.length === 0 ? (
        <section className={`${PANEL} px-5 py-4`}>
          <EmptyState>Nobody is on Protect for {weekWords}, so there is nothing to judge.</EmptyState>
        </section>
      ) : shown.length === 0 ? (
        <section className={`${PANEL} px-5 py-4`} data-testid="judge-done">
          <EmptyState action={<LinkButton href={hrefFor({})}>Show every player</LinkButton>}>Every flag for {weekWords} has been judged.</EmptyState>
        </section>
      ) : (
        <section className={`${PANEL} border-t-[3px] border-t-clay`} aria-label="Flags to judge" data-testid="judge-list">
          <ul>
            {shown.map((row) => (
              <li key={row.code} className="border-b border-rule px-5 py-4 last:border-b-0" data-testid="judge-player" data-code={row.code}>
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  {openPlayers ? (
                    <Link href={`/players/${encodeURIComponent(row.code)}?week=${weekId}`} prefetch={false} className="font-mono text-[13px] font-medium text-blue underline underline-offset-2 hover:text-blue-press">
                      {row.code}
                    </Link>
                  ) : (
                    <span className="font-mono text-[13px] font-medium">{row.code}</span>
                  )}
                  <span className="text-[13px] font-medium">{row.levelLabel}</span>
                  {row.lastActive ? <span className="text-[13px] text-ink-3">Last active {row.lastActive}</span> : null}
                </p>
                <ul className="mt-3 flex flex-col gap-4">
                  {row.reasons.map((reason) => {
                    const held = verdicts.get(flagKey(row.code, reason.signalId)) ?? null;
                    return (
                      <li key={reason.signalId} className="grid gap-x-6 gap-y-2 desk:grid-cols-[minmax(0,1fr)_auto] desk:items-start" data-testid="judge-flag" data-signal={reason.signalId}>
                        <div className="min-w-0">
                          <p className="flex items-baseline gap-2">
                            <span className="font-semibold">{reason.name}</span>
                            <span className="font-mono text-[12px] text-ink-3">{reason.signalId}</span>
                          </p>
                          <p className="leading-[1.45] text-ink-2">{reason.text}</p>
                          {held ? (
                            <p className="mt-1 text-[13px] text-ink-2" data-testid="verdict-held">
                              <span className="font-medium text-ink">{VERDICT_LABEL[held.verdict]}</span>, {held.by}, {formatDateTime(held.at)}
                              {held.note ? <span className="block">{held.note}</span> : null}
                            </p>
                          ) : mayJudge ? null : (
                            <p className="mt-1 text-[13px] text-ink-3">Not judged yet.</p>
                          )}
                        </div>
                        {mayJudge ? (
                          <VerdictButtons weekId={weekId} code={row.code} signalId={reason.signalId} signalName={reason.name} current={held?.verdict ?? null} note={held?.note ?? null} />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}
      {listed.length > PAGE_SIZE ? <Pager page={page} pageSize={PAGE_SIZE} total={listed.length} noun="players" nounOne="player" hrefFor={(n) => hrefFor({ only, page: n })} /> : null}
    </>
  );
}

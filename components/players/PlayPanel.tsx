import { duration } from "@/lib/engine/reasons";
import { GROUP_LABEL, PRODUCT_LABEL } from "@/lib/engine/products";
import { formatCount, formatDay, formatRands } from "@/lib/format";
import type { PlaySummary } from "@/lib/work/play";
import { localDayOf } from "@/lib/week";

const TILE = "flex flex-col gap-0.5 px-5 py-3.5 shadow-[1px_0_0_var(--rule),0_1px_0_var(--rule)]";
const hours = (minutes: number) => (minutes === 0 ? "None" : duration(minutes));
const net = (cents: number) => (cents < 0 ? `Lost ${formatRands(-cents)}` : cents > 0 ? `Won ${formatRands(cents)}` : "Even");
const time = (at: number) => {
  const d = new Date(at + 2 * 60 * 60 * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};

/**
 * How they play (Phase 10A.4): every product side by side, the sittings of the last seven days,
 * the play clock and the cost of an hour. Time comes from game sessions: a bet carries none.
 */
export function PlayPanel({ play, days, until, weekTo }: { play: PlaySummary; days: number; until: string; weekTo: string }) {
  const casino = play.products.filter((p) => p.group === "casino").reduce((sum, p) => sum + p.share, 0);
  const played = play.products.length > 0;
  return (
    <section className="@container overflow-hidden rounded-panel border border-rule bg-sheet" aria-labelledby="play-title" data-testid="play-panel">
      <div className="border-b border-rule px-5 pt-4 pb-3.5">
        <h2 id="play-title" className="text-[15px] font-semibold">How they play</h2>
        <p className="max-w-[720px] text-[13px] text-ink-2">
          Every product this player played in the {days} days to {until}, side by side. Time comes from game sessions, joined into
          sittings when the break between them is under 15 minutes. A bet carries no time.
        </p>
      </div>
      {!played ? (
        <p className="px-5 py-4 text-ink-2" data-testid="play-empty">
          Nothing played in these {days} days.
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))]" data-testid="play-figures">
            <li className={TILE} data-testid="play-clock">
              <span className="text-[12px] text-ink-3">Play clock, 7 days to {weekTo}</span>
              <span className="font-medium">{play.hasSessionsFile ? hours(play.week.minutes) : "Not known"}</span>
              <span className="text-[13px] text-ink-2">
                {play.hasSessionsFile
                  ? play.week.nightMinutes > 0
                    ? `${duration(play.week.nightMinutes)} of it after midnight`
                    : "None of it after midnight"
                  : "Needs a game sessions file"}
              </span>
            </li>
            <li className={TILE} data-testid="play-sittings-count">
              <span className="text-[12px] text-ink-3">Sittings, 7 days to {weekTo}</span>
              <span className="font-medium">{formatCount(play.week.sittings)}</span>
              <span className="text-[13px] text-ink-2">{play.week.sittings > 0 ? `The longest ${duration(play.week.longestMinutes)}` : "No game sessions"}</span>
            </li>
            <li className={TILE} data-testid="play-cost">
              <span className="text-[12px] text-ink-3">Cost per hour played</span>
              <span className="font-medium">{play.costPerHourCents !== null ? `${formatRands(play.costPerHourCents)} an hour` : "Nothing lost"}</span>
              <span className="text-[13px] text-ink-2">
                {play.minutes > 0 ? `Lost in game sessions over ${duration(play.minutes)} of play` : "No time played in these days"}
              </span>
            </li>
            <li className={TILE} data-testid="play-casino-share">
              <span className="text-[12px] text-ink-3">Stake on casino games</span>
              <span className="font-medium">{Math.round(casino * 100)}%</span>
              <span className="text-[13px] text-ink-2">Of {formatRands(play.stakeCents)} staked on every product</span>
            </li>
          </ul>

          <div className="overflow-x-auto border-t border-rule">
            <table className="w-full min-w-[640px] text-left text-[14px]" data-testid="play-products">
              <caption className="sr-only">Each product this player played, with time, rounds, stake, result and share of the stake</caption>
              <thead className="bg-sheet-2 text-[12px] font-medium text-ink-2">
                <tr>
                  <th scope="col" className="px-5 py-2 font-medium">Product</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Played</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Time</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Rounds</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Staked</th>
                  <th scope="col" className="py-2 pr-4 text-right font-medium">Won or lost</th>
                  <th scope="col" className="py-2 pr-5 text-right font-medium">Share of stake</th>
                </tr>
              </thead>
              <tbody>
                {play.products.map((p) => (
                  <tr key={p.product} className="border-t border-rule" data-testid="play-product" data-product={p.product} data-group={p.group}>
                    <th scope="row" className="px-5 py-2.5 font-medium">
                      {PRODUCT_LABEL[p.product]}
                      <span className="ml-2 text-[12px] font-normal text-ink-3">{GROUP_LABEL[p.group]}</span>
                    </th>
                    <td className="py-2.5 pr-4 text-right font-mono text-[13px]">
                      {[p.bets > 0 ? `${formatCount(p.bets)} ${p.bets === 1 ? "bet" : "bets"}` : null, p.sessions > 0 ? `${formatCount(p.sessions)} ${p.sessions === 1 ? "session" : "sessions"}` : null]
                        .filter(Boolean)
                        .join(", ")}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-[13px]">{p.minutes > 0 ? duration(p.minutes) : ""}</td>
                    <td className="py-2.5 pr-4 text-right font-mono text-[13px]">{p.rounds > 0 ? formatCount(p.rounds) : ""}</td>
                    <td className="py-2.5 pr-4 text-right font-mono text-[13px]">{formatRands(p.stakeCents)}</td>
                    <td className="py-2.5 pr-4 text-right font-mono text-[13px]">{net(p.netCents)}</td>
                    <td className="py-2.5 pr-5 text-right font-mono text-[13px]">{Math.round(p.share * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-rule px-5 py-4">
            <h3 className="text-[13px] font-semibold">Sittings in the 7 days to {weekTo}</h3>
            <p className="text-[13px] text-ink-2">The same days the week&apos;s flags were read from.</p>
            {play.sittings.length === 0 ? (
              <p className="pt-1 text-[13px] text-ink-2" data-testid="sittings-empty">
                {play.hasSessionsFile ? `No game sessions in the 7 days to ${weekTo}.` : "No game sessions file has been imported, so sittings cannot be shown."}
              </p>
            ) : (
              <ol className="flex flex-col pt-2" data-testid="sittings">
                {play.sittings.map((s) => (
                  <li key={s.start} className="grid gap-x-4 border-b border-rule py-2 last:border-b-0 rail:grid-cols-[150px_120px_minmax(0,1fr)_150px]" data-testid="sitting">
                    <span className="font-mono text-[13px] text-ink-2">
                      {formatDay(localDayOf(new Date(s.start)))}, {time(s.start)}
                    </span>
                    <span className="font-medium">{duration(s.minutes)}</span>
                    <span className="text-[13px] text-ink-2">
                      {s.products.map((p) => PRODUCT_LABEL[p as keyof typeof PRODUCT_LABEL] ?? p).join(", ")}
                      {s.pace !== null ? `, ${s.pace} rounds a minute` : ""}
                    </span>
                    <span className="font-mono text-[13px] rail:text-right">{net(s.netCents)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}
    </section>
  );
}

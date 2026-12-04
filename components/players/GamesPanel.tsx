import { BarList } from "@/components/charts/BarList";
import { formatCount, formatRands } from "@/lib/format";
import type { GamesSummary } from "@/lib/work/games";

const PRODUCT: Record<string, string> = { sports: "Sports", lucky_numbers: "Lucky numbers", other: "Other" };
const bets = (n: number) => `${formatCount(n)} ${n === 1 ? "bet" : "bets"}`;

/** What the player plays most and least, and where the money goes, for the days shown. */
export function GamesPanel({ summary, days, until }: { summary: GamesSummary; days: number; until: string }) {
  const { games, mostPlayed, leastPlayed, losesMost, winsMost } = summary;
  const total = games.reduce((s, g) => s + g.bets, 0);
  const net = games.reduce((s, g) => s + g.netCents, 0);
  return (
    <section className="@container overflow-hidden rounded-panel border border-rule bg-sheet" aria-labelledby="games-title" data-testid="games-panel">
      <div className="border-b border-rule px-5 pt-4 pb-3.5">
        <h2 id="games-title" className="text-[15px] font-semibold">What they play</h2>
        <p className="text-[13px] text-ink-2">
          Each league and draw this player bet on in the {days} days to {until}. Won or lost counts settled bets only.
        </p>
      </div>
      {games.length === 0 ? (
        <p className="px-5 py-4 text-ink-2" data-testid="games-empty">
          No bets in these {days} days.{days < 180 ? " A longer range may show some." : ""}
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))]" data-testid="games-summary">
            <li className="flex flex-col gap-0.5 px-5 py-3.5 shadow-[1px_0_0_var(--rule),0_1px_0_var(--rule)]" data-testid="games-most">
              <span className="text-[12px] text-ink-3">Plays most</span>
              <span className="font-medium">{mostPlayed!.game}</span>
              <span className="text-[13px] text-ink-2">
                {bets(mostPlayed!.bets)} of {formatCount(total)}, {formatRands(mostPlayed!.stakeCents)} staked
              </span>
            </li>
            <li className="flex flex-col gap-0.5 px-5 py-3.5 shadow-[1px_0_0_var(--rule),0_1px_0_var(--rule)]" data-testid="games-least">
              <span className="text-[12px] text-ink-3">Plays least</span>
              {leastPlayed ? (
                <>
                  <span className="font-medium">{leastPlayed.game}</span>
                  <span className="text-[13px] text-ink-2">{bets(leastPlayed.bets)}, {formatRands(leastPlayed.stakeCents)} staked</span>
                </>
              ) : (
                <span className="text-[13px] text-ink-2">Only one game in these days.</span>
              )}
            </li>
            <li className="flex flex-col gap-0.5 px-5 py-3.5 shadow-[1px_0_0_var(--rule),0_1px_0_var(--rule)]" data-testid="games-loses">
              <span className="text-[12px] text-ink-3">Loses most on</span>
              {losesMost ? (
                <>
                  <span className="font-medium">{losesMost.game}</span>
                  <span className="text-[13px] text-ink-2">Lost {formatRands(-losesMost.netCents)} over {bets(losesMost.bets)}</span>
                </>
              ) : (
                <span className="text-[13px] text-ink-2">Lost on no game in these days.</span>
              )}
            </li>
            <li className="flex flex-col gap-0.5 px-5 py-3.5 shadow-[1px_0_0_var(--rule),0_1px_0_var(--rule)]" data-testid="games-net">
              <span className="text-[12px] text-ink-3">Across every game</span>
              <span className="font-medium">{net < 0 ? `Lost ${formatRands(-net)}` : net > 0 ? `Won ${formatRands(net)}` : "Even"}</span>
              <span className="text-[13px] text-ink-2">
                {winsMost ? `Best on ${winsMost.game}, won ${formatRands(winsMost.netCents)}` : "Won on no game in these days"}
              </span>
            </li>
          </ul>
          <div className="grid grid-cols-1 gap-x-10 gap-y-6 border-t border-rule px-5 py-4 @[860px]:grid-cols-2">
            <div className="flex flex-col gap-2">
              <h3 className="text-[13px] font-semibold">Staked, by game</h3>
              <BarList
                label="Staked on each game"
                unit="rands"
                tone="blue"
                items={[...games].sort((a, b) => b.stakeCents - a.stakeCents).map((g) => ({ label: g.game, value: g.stakeCents, note: `${PRODUCT[g.product] ?? g.product}, ${bets(g.bets)}` }))}
                testId="games-staked"
              />
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-[13px] font-semibold">Won or lost, by game</h3>
              <BarList
                label="Won or lost on each game, settled bets"
                unit="rands"
                signed={{ below: { tone: "protect", words: "Lost" }, above: { tone: "blue", words: "Won" } }}
                items={[...games].sort((a, b) => a.netCents - b.netCents).map((g) => ({ label: g.game, value: g.netCents, note: g.open > 0 ? `${formatCount(g.open)} not settled yet` : undefined }))}
                testId="games-net-bars"
              />
            </div>
          </div>
        </>
      )}
    </section>
  );
}

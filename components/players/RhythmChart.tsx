"use client";

import { Tooltip } from "@/components/ui/Tooltip";

export interface RhythmWeek {
  /** "16 Nov" */
  label: string;
  /** "R 400" */
  amount: string;
  cents: number;
}

/**
 * Deposits per week as thin bars, with the player's own usual range as a band behind them
 * (DESIGN.md 8). One series, so the bars are ink and nothing is told by colour alone: each bar
 * has its figure on hover and focus, and the same figures are read out as a list.
 */
export function RhythmChart({ weeks, band }: { weeks: readonly RhythmWeek[]; band: { lowCents: number; highCents: number } | null }) {
  const top = Math.max(1, ...weeks.map((w) => w.cents), band?.highCents ?? 0);
  const pct = (cents: number) => `${(cents / top) * 100}%`;
  return (
    <div data-testid="rhythm-chart">
      {/* Each bar can be reached with the keyboard and says its own figure. */}
      <div className="relative h-24 border-b border-rule-strong" role="group" aria-label="Deposits per week">
        {band ? (
          <div
            aria-hidden="true"
            data-testid="rhythm-band"
            className="absolute inset-x-0 border-y border-rule-strong bg-sheet-2"
            style={{ bottom: pct(band.lowCents), height: `max(2px, ${pct(band.highCents - band.lowCents)})` }}
          />
        ) : null}
        <div className="absolute inset-0 flex items-end">
          {weeks.map((w) => (
            <Tooltip key={w.label} label={`Week of ${w.label}: ${w.amount}`} side="top">
              <span tabIndex={0} role="img" aria-label={`Week of ${w.label}: ${w.amount}`} className="group flex h-full flex-1 items-end justify-center">
                <span
                  className="w-[5px] rounded-t-[2px] bg-ink-2 group-hover:bg-ink group-focus-visible:bg-ink"
                  style={{ height: w.cents > 0 ? `max(2px, ${pct(w.cents)})` : "0" }}
                />
              </span>
            </Tooltip>
          ))}
        </div>
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-ink-3" aria-hidden="true">
        <span>{weeks[0]?.label}</span>
        <span>{weeks.at(-1)?.label}</span>
      </div>
    </div>
  );
}

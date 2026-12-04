"use client";

import { ChartFigures } from "@/components/charts/ChartFigures";
import { TONE_BG, type Tone } from "@/components/charts/TrendChart";
import { Tooltip } from "@/components/ui/Tooltip";
import { type ChartUnit, formatValue } from "@/lib/charts/scale";
import { cx } from "@/lib/cx";

export interface BarItem {
  label: string;
  value: number;
  /** A second line under the name, such as "34 bets". */
  note?: string;
}

/**
 * Ranked bars, one per row: the name, a bar from one baseline, and the figure at its end. In
 * the signed form the baseline is in the middle: a value below zero runs left in one tone and
 * above zero runs right in another, with the words saying which side is which.
 */
export function BarList({
  label,
  items,
  unit,
  tone = "blue",
  signed,
  testId,
}: {
  label: string;
  items: BarItem[];
  unit: ChartUnit;
  tone?: Tone;
  /** For a figure that can fall either side of zero: the tones and words for each side. */
  signed?: { below: { tone: Tone; words: string }; above: { tone: Tone; words: string } };
  testId?: string;
}) {
  const top = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  const words = (v: number) => (signed ? `${v < 0 ? signed.below.words : v > 0 ? signed.above.words : "Even"} ${formatValue(Math.abs(v), unit)}` : formatValue(v, unit));
  return (
    <figure className="flex flex-col gap-2" data-testid={testId}>
      {signed ? (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]" aria-label="Legend">
          {[signed.below, signed.above].map((side) => (
            <li key={side.words} className="flex items-center gap-2">
              <span aria-hidden="true" className={cx("h-3 w-3 rounded-[3px]", TONE_BG[side.tone])} />
              <span className="text-ink-2">{side.words}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <ol className="flex flex-col" aria-label={label}>
        {items.map((item) => {
          const share = (Math.abs(item.value) / top) * 100;
          const bar = (
            <span
              tabIndex={0}
              role="img"
              aria-label={`${item.label}: ${words(item.value)}`}
              className="group relative flex h-6 min-w-0 flex-1 items-center rounded-[2px] focus-visible:outline-offset-2"
            >
              {signed ? <span aria-hidden="true" className="absolute inset-y-0 left-1/2 w-px bg-rule-strong" /> : null}
              {item.value !== 0 ? (
                <span
                  aria-hidden="true"
                  className={cx(
                    "absolute h-3 transition-[filter] duration-[120ms] group-hover:brightness-110 group-focus-visible:brightness-110",
                    signed ? TONE_BG[item.value < 0 ? signed.below.tone : signed.above.tone] : TONE_BG[tone],
                    signed
                      ? item.value < 0
                        ? "right-1/2 rounded-l-[4px]"
                        : "left-1/2 rounded-r-[4px]"
                      : "left-0 rounded-r-[4px]",
                  )}
                  style={{ width: `max(2px, ${signed ? share / 2 : share}%)` }}
                />
              ) : null}
            </span>
          );
          return (
            <li key={item.label} className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_auto] items-center gap-x-3 py-1 rail:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_7.5rem]" data-testid="bar-item">
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="truncate text-[13px] text-ink">{item.label}</span>
                {item.note ? <span className="truncate text-[12px] text-ink-3">{item.note}</span> : null}
              </span>
              <Tooltip label={`${item.label}: ${words(item.value)}${item.note ? `, ${item.note}` : ""}`} side="top">
                {bar}
              </Tooltip>
              <span className="text-right font-mono text-[12px] whitespace-nowrap text-ink">{words(item.value)}</span>
            </li>
          );
        })}
      </ol>
      <ChartFigures caption={label} head={["", "Figure"]} rows={items.map((i) => [i.note ? `${i.label} (${i.note})` : i.label, words(i.value)])} />
    </figure>
  );
}

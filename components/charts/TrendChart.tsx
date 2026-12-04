"use client";

import { type KeyboardEvent, type PointerEvent, useId, useRef, useState } from "react";
import { ChartFigures } from "@/components/charts/ChartFigures";
import { type ChartUnit, formatTick, formatValue, niceTicks, percentTicks } from "@/lib/charts/scale";
import { cx } from "@/lib/cx";

export type Tone = "keep" | "protect" | "blue" | "muted";

export const TONE_BG: Record<Tone, string> = { keep: "bg-viz-keep", protect: "bg-viz-protect", blue: "bg-viz-blue", muted: "bg-viz-muted" };
const TONE_VAR: Record<Tone, string> = { keep: "var(--viz-keep)", protect: "var(--viz-protect)", blue: "var(--viz-blue)", muted: "var(--viz-muted)" };

export interface TrendSeries {
  id: string;
  label: string;
  tone: Tone;
  /** One value per position. Null is a gap: nothing known there. */
  values: Array<number | null>;
}

/**
 * Londa's chart of a figure over time: lines, columns, or stacked columns, on one axis from
 * zero. Every position has a readout on hover and on keyboard focus (arrow keys), the legend
 * names each series with its newest figure, and "Show the figures" opens the same numbers as a
 * table. Colour is never the only way to tell the series apart.
 */
export function TrendChart({
  label,
  kind,
  unit,
  labels,
  longLabels,
  series,
  testId,
  height = 168,
  note,
}: {
  /** What the chart shows, for a screen reader and as the table's caption. */
  label: string;
  kind: "line" | "columns" | "stacked";
  unit: ChartUnit;
  /** Short labels under the axis, oldest first: "W38". */
  labels: string[];
  /** The same positions in full, for the readout and the table: "Week 38, 14 to 20 Sep". */
  longLabels: string[];
  series: TrendSeries[];
  testId?: string;
  height?: number;
  /** A line under the chart, such as what a gap means. */
  note?: string;
}) {
  const [at, setAt] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const id = useId();
  const n = labels.length;

  const tops = labels.map((_, i) =>
    kind === "stacked" ? series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0) : Math.max(0, ...series.map((s) => s.values[i] ?? 0)),
  );
  const max = Math.max(0, ...tops);
  const ticks = unit === "percent" ? percentTicks(max) : niceTicks(max);
  const top = ticks.at(-1) || 1;
  const y = (v: number) => (v / top) * 100;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  // The x labels thin out so they never collide: about one per 56px of a 560px plot.
  const every = Math.max(1, Math.ceil(n / 10));

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const box = plot.current?.getBoundingClientRect();
    if (!box || n === 0) return;
    setAt(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n))));
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const from = at ?? n - 1;
      setAt(e.key === "Home" ? 0 : e.key === "End" ? n - 1 : Math.min(n - 1, Math.max(0, from + (e.key === "ArrowLeft" ? -1 : 1))));
    }
    if (e.key === "Escape") setAt(null);
  };

  const latest = (s: TrendSeries) => {
    for (let i = s.values.length - 1; i >= 0; i--) if (s.values[i] !== null && s.values[i] !== undefined) return s.values[i] as number;
    return null;
  };

  return (
    <figure className="flex flex-col gap-3" data-testid={testId}>
      {series.length > 1 ? (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]" aria-label="Legend">
          {series.map((s) => {
            const last = latest(s);
            return (
              <li key={s.id} className="flex items-center gap-2" data-testid="legend-item">
                <span aria-hidden="true" className={cx("shrink-0", TONE_BG[s.tone], kind === "line" ? "h-[3px] w-4 rounded-full" : "h-3 w-3 rounded-[3px]")} />
                <span className="text-ink-2">{s.label}</span>
                {last !== null ? <span className="font-mono text-[12px] text-ink">{formatValue(last, unit)}</span> : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        {/* The axis: clean steps from zero. */}
        <div className="relative w-10" style={{ height }} aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2 font-mono text-[11px] leading-none text-ink-3" style={{ bottom: `${y(t)}%` }}>
              {formatTick(t, unit)}
            </span>
          ))}
        </div>

        <div
          ref={plot}
          role="group"
          tabIndex={0}
          aria-label={`${label}. Use the arrow keys to read each position.`}
          aria-describedby={`${id}-readout`}
          onPointerMove={move}
          onPointerLeave={() => setAt(null)}
          onKeyDown={key}
          onFocus={() => setAt((was) => was ?? n - 1)}
          onBlur={() => setAt(null)}
          className="relative touch-pan-y rounded-[2px] focus-visible:outline-offset-4"
          style={{ height }}
        >
          {/* Hairline grid, recessive. */}
          {ticks.map((t) => (
            <span key={t} aria-hidden="true" className={cx("absolute inset-x-0 h-px", t === 0 ? "bg-rule-strong" : "bg-rule")} style={{ bottom: `${y(t)}%` }} />
          ))}

          {kind !== "line" ? (
            <div className="absolute inset-0 flex items-end" aria-hidden="true">
              {labels.map((l, i) => (
                <div key={l + i} className="flex h-full flex-1 items-end justify-center">
                  <div className={cx("flex h-full w-[min(24px,60%)] flex-col-reverse justify-start gap-[2px] transition-opacity duration-[120ms]", at !== null && at !== i && "opacity-60")}>
                    {(kind === "stacked" ? series : series.slice(0, 1)).map((s, si, all) => {
                      const v = s.values[i] ?? 0;
                      if (v <= 0) return null;
                      const isTop = all.slice(si + 1).every((later) => (later.values[i] ?? 0) <= 0);
                      return (
                        <span
                          key={s.id}
                          className={cx("block w-full shrink-0", TONE_BG[s.tone], isTop && "rounded-t-[4px]")}
                          style={{ height: `max(2px, calc(${y(v)}% - 2px))` }}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {kind === "line" ? (
            <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {series.map((s) => {
                // A gap in the values breaks the line: nothing is drawn across what is not known.
                const runs: string[][] = [];
                let run: string[] = [];
                s.values.forEach((v, i) => {
                  if (v === null || v === undefined) {
                    if (run.length) runs.push(run);
                    run = [];
                  } else run.push(`${x(i)},${100 - y(v)}`);
                });
                if (run.length) runs.push(run);
                return runs.map((points, r) => (
                  <polyline
                    key={`${s.id}-${r}`}
                    points={points.join(" ")}
                    fill="none"
                    stroke={TONE_VAR[s.tone]}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ));
              })}
            </svg>
          ) : null}

          {/* Markers: the newest point of each line always, every point under the crosshair. */}
          {kind === "line"
            ? series.map((s) =>
                s.values.map((v, i) => {
                  if (v === null || v === undefined) return null;
                  const newest = s.values.slice(i + 1).every((later) => later === null || later === undefined);
                  if (!newest && at !== i) return null;
                  return (
                    <span
                      key={`${s.id}-${i}`}
                      aria-hidden="true"
                      className={cx("absolute h-2.5 w-2.5 -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-sheet", TONE_BG[s.tone])}
                      style={{ left: `${x(i)}%`, bottom: `${y(v)}%` }}
                    />
                  );
                }),
              )
            : null}

          {at !== null ? (
            <>
              {kind === "line" ? <span aria-hidden="true" className="absolute inset-y-0 w-px bg-ink-3" style={{ left: `${x(at)}%` }} /> : null}
              <div
                aria-hidden="true"
                data-testid="chart-readout"
                className={cx(
                  "pointer-events-none absolute top-0 z-10 flex min-w-[150px] flex-col gap-1 rounded-tag border border-rule-strong bg-sheet px-2.5 py-2 text-[12px] shadow-float",
                  x(at) > 55 ? "-translate-x-[calc(100%+10px)]" : "translate-x-[10px]",
                )}
                style={{ left: `${x(at)}%` }}
              >
                <p className="font-medium text-ink-2">{longLabels[at]}</p>
                {series.map((s) => (
                  <p key={s.id} className="flex items-center gap-2">
                    <span className={cx("h-[3px] w-3 shrink-0 rounded-full", TONE_BG[s.tone])} />
                    <span className="font-mono font-semibold text-ink">{s.values[at] === null || s.values[at] === undefined ? "None" : formatValue(s.values[at] as number, unit)}</span>
                    <span className="text-ink-2">{s.label}</span>
                  </p>
                ))}
              </div>
            </>
          ) : null}
        </div>

        <div />
        <div className="relative mt-1.5 h-4" aria-hidden="true">
          {labels.map((l, i) =>
            i % every === (n - 1) % every ? (
              <span key={l + i} className="absolute -translate-x-1/2 font-mono text-[11px] whitespace-nowrap text-ink-3" style={{ left: `${x(i)}%` }}>
                {l}
              </span>
            ) : null,
          )}
        </div>
      </div>

      {/* What a screen reader hears for the position in focus. */}
      <p id={`${id}-readout`} className="sr-only" aria-live="polite">
        {at === null ? "" : `${longLabels[at]}: ${series.map((s) => `${s.label} ${s.values[at] === null || s.values[at] === undefined ? "none" : formatValue(s.values[at] as number, unit)}`).join(", ")}.`}
      </p>
      {note ? <figcaption className="text-[12px] text-ink-3">{note}</figcaption> : null}
      <ChartFigures
        caption={label}
        head={["", ...series.map((s) => s.label)]}
        rows={longLabels.map((l, i) => [l, ...series.map((s) => (s.values[i] === null || s.values[i] === undefined ? "None" : formatValue(s.values[i] as number, unit)))])}
      />
    </figure>
  );
}

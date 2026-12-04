// The arithmetic behind Londa's charts: clean axis ticks and figures in words. Pure, so the
// server and the browser agree and it can be tested without a screen.

import { formatCount, formatRands } from "@/lib/format";

/** What a chart's numbers are, so each figure is printed the way the rest of Londa prints it. */
export type ChartUnit = "count" | "percent" | "rands" | "hours";

/** A figure as Londa prints it: "1 284", "42.5%", "R 12 400", "3.5 hours". `cents` for rands. */
export function formatValue(value: number, unit: ChartUnit): string {
  if (unit === "percent") return `${(Math.round(value * 10) / 10).toFixed(1)}%`;
  if (unit === "rands") return formatRands(value);
  if (unit === "hours") {
    const h = Math.round(value * 10) / 10;
    return `${h % 1 === 0 ? formatCount(h) : h.toFixed(1)} ${h === 1 ? "hour" : "hours"}`;
  }
  return formatCount(Math.round(value));
}

/** A shorter figure for an axis: "0", "500", "10K", "R 20K", "40%". */
export function formatTick(value: number, unit: ChartUnit): string {
  const compact = (n: number) => (Math.abs(n) >= 10_000 ? `${formatCount(n / 1000)}K` : formatCount(n));
  if (unit === "percent") return `${formatCount(value)}%`;
  if (unit === "rands") return `R${" "}${compact(Math.round(value / 100))}`;
  return compact(value);
}

/**
 * Ticks from zero to a clean top at or above `max`, about `count` of them. Steps are 1, 2 or 5
 * times a power of ten. A chart of nothing still has an axis: 0 to 1.
 */
export function niceTicks(max: number, count = 4): number[] {
  const top = Math.max(max, 0);
  if (top === 0) return [0, 1];
  const raw = top / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power;
  const ticks: number[] = [];
  for (let t = 0; t < top + step * 0.5 && ticks.length < 12; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  if (ticks.at(-1)! < top) ticks.push(Math.round((ticks.at(-1)! + step) * 1e6) / 1e6);
  return ticks;
}

/** The ticks of a percentage axis: clean steps, never past 100. */
export function percentTicks(max: number): number[] {
  return niceTicks(Math.min(100, Math.max(max, 1))).filter((t) => t <= 100);
}

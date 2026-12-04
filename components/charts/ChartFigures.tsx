"use client";

import { Disclosure } from "@/components/ui/Disclosure";

/** Every chart's twin: the same figures as a table, behind "Show the figures". */
export function ChartFigures({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  return (
    <Disclosure summary="Show the figures" testId="chart-figures">
      <div className="mt-1 overflow-hidden rounded-panel border border-rule">
        <table className="ltable">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={h + i} scope="col" className={i === 0 ? undefined : "num"}>
                  {h || "Position"}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={r[0]! + ri}>
                {r.map((cell, i) =>
                  i === 0 ? (
                    <td key={i} data-lead className="text-ink">
                      {cell}
                    </td>
                  ) : (
                    <td key={i} data-label={head[i]} className="num text-ink">
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Disclosure>
  );
}

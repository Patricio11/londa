import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HEADERS, LINE, SAMPLE_FILES, type SampleFile } from "@/lib/sample/csv";
import { generateBookmaker, type Manifest } from "@/lib/sample/generate";
import type { Sink } from "@/lib/sample/ledger";
import { localDayOf } from "@/lib/week";

export const DB = process.env.DATABASE_URL ?? "postgres://londa:londa@localhost:5440/londa";

/** Every spec file starts from a freshly migrated and seeded database. */
export function resetDb(): void {
  execSync("npm run db:reset", { stdio: "ignore" });
}

/** A small sample bookmaker written to disk: 300 players, 14 weeks, data to Sun 29 Nov 2026. */
export function writeSmallSample(dir: string): Record<SampleFile, { path: string; rows: number }> & { manifest: Manifest } {
  mkdirSync(dir, { recursive: true });
  const lines = Object.fromEntries(SAMPLE_FILES.map((f) => [f, [HEADERS[f]]])) as Record<SampleFile, string[]>;
  const sink: Sink = {
    player: (r) => lines.players.push(LINE.players(r)),
    deposit: (r) => lines.deposits.push(LINE.deposits(r)),
    withdrawal: (r) => lines.withdrawals.push(LINE.withdrawals(r)),
    bet: (r) => lines.bets.push(LINE.bets(r)),
    bonus: (r) => lines.bonuses.push(LINE.bonuses(r)),
    limit: (r) => lines.limits.push(LINE.limits(r)),
  };
  const manifest = generateBookmaker({ seed: 3, players: 300, weeks: 14, end: localDayOf(new Date("2026-11-29T12:00:00+02:00")) }, sink);
  const files = Object.fromEntries(
    SAMPLE_FILES.map((f) => {
      const path = join(dir, `${f}.csv`);
      writeFileSync(path, `${lines[f].join("\n")}\n`);
      return [f, { path, rows: lines[f].length - 1 }];
    }),
  ) as Record<SampleFile, { path: string; rows: number }>;
  return { ...files, manifest };
}

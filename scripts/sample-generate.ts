// Writes the sample bookmaker's files: npm run sample:generate -- --players 5000 --weeks 26
// Options: --seed 1  --players 5000  --weeks 26  --end 2026-11-29  --out sample-data

import { closeSync, mkdirSync, openSync, writeSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getClock } from "@/lib/clock";
import { HEADERS, LINE, SAMPLE_FILES, type SampleFile } from "@/lib/sample/csv";
import { generateBookmaker } from "@/lib/sample/generate";
import type { Sink } from "@/lib/sample/ledger";
import { localDayOf, weekdayOf } from "@/lib/week";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const seed = Number(arg("seed") ?? 1);
const players = Number(arg("players") ?? 5000);
const weeks = Number(arg("weeks") ?? 26);
const out = arg("out") ?? "sample-data";

// The last day of data: the one asked for, or the most recent Sunday that has fully passed.
let end: number;
const asked = arg("end");
if (asked) {
  end = localDayOf(new Date(`${asked}T12:00:00+02:00`));
} else {
  const today = localDayOf(getClock().now());
  end = today - 1 - weekdayOf(today - 1) - 1; // step back to a Sunday
  while (weekdayOf(end) !== 6) end -= 1;
}

mkdirSync(out, { recursive: true });

// Rows are written as they are made. Nothing is held whole in memory.
const BUFFER_AT = 1 << 16;
const files = Object.fromEntries(
  SAMPLE_FILES.map((name) => [name, { fd: openSync(join(out, `${name}.csv`), "w"), buf: `${HEADERS[name]}\n`, rows: 0 }]),
) as Record<SampleFile, { fd: number; buf: string; rows: number }>;

function put(name: SampleFile, line: string): void {
  const f = files[name];
  f.buf += `${line}\n`;
  f.rows += 1;
  if (f.buf.length >= BUFFER_AT) {
    writeSync(f.fd, f.buf);
    f.buf = "";
  }
}

const sink: Sink = {
  player: (r) => put("players", LINE.players(r)),
  deposit: (r) => put("deposits", LINE.deposits(r)),
  withdrawal: (r) => put("withdrawals", LINE.withdrawals(r)),
  bet: (r) => put("bets", LINE.bets(r)),
  game: (r) => put("games", LINE.games(r)),
  session: (r) => put("sessions", LINE.sessions(r)),
  bonus: (r) => put("bonuses", LINE.bonuses(r)),
  limit: (r) => put("limits", LINE.limits(r)),
  send: (r) => put("sends", LINE.sends(r)),
};

const manifest = generateBookmaker({ seed, players, weeks, end }, sink);

for (const name of SAMPLE_FILES) {
  const f = files[name];
  if (f.buf) writeSync(f.fd, f.buf);
  closeSync(f.fd);
  console.log(`${name}.csv`.padEnd(18), String(f.rows).padStart(9), "rows");
}
writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`manifest.json       ${manifest.planted.length} planted players. Data ${manifest.dataFrom} to ${manifest.dataTo}.`);

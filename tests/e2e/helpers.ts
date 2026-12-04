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
export function writeSmallSample(dir: string, players = 300): Record<SampleFile, { path: string; rows: number }> & { manifest: Manifest } {
  mkdirSync(dir, { recursive: true });
  const lines = Object.fromEntries(SAMPLE_FILES.map((f) => [f, [HEADERS[f]]])) as Record<SampleFile, string[]>;
  const sink: Sink = {
    player: (r) => lines.players.push(LINE.players(r)),
    deposit: (r) => lines.deposits.push(LINE.deposits(r)),
    withdrawal: (r) => lines.withdrawals.push(LINE.withdrawals(r)),
    bet: (r) => lines.bets.push(LINE.bets(r)),
    game: (r) => lines.games.push(LINE.games(r)),
    session: (r) => lines.sessions.push(LINE.sessions(r)),
    bonus: (r) => lines.bonuses.push(LINE.bonuses(r)),
    limit: (r) => lines.limits.push(LINE.limits(r)),
    send: (r) => lines.sends.push(LINE.sends(r)),
  };
  const manifest = generateBookmaker({ seed: 3, players, weeks: 14, end: localDayOf(new Date("2026-11-29T12:00:00+02:00")) }, sink);
  const files = Object.fromEntries(
    SAMPLE_FILES.map((f) => {
      const path = join(dir, `${f}.csv`);
      writeFileSync(path, `${lines[f].join("\n")}\n`);
      return [f, { path, rows: lines[f].length - 1 }];
    }),
  ) as Record<SampleFile, { path: string; rows: number }>;
  return { ...files, manifest };
}

/**
 * Imports the small sample through the real pipeline, the way the screens do: every file is
 * checked and committed, and the last one brings the model up to date and scores the weeks.
 */
export async function importSmallSample(dir: string, players = 300): Promise<ReturnType<typeof writeSmallSample> & { orgId: string }> {
  const files = writeSmallSample(dir, players);
  const { createReadStream } = await import("node:fs");
  const { Readable } = await import("node:stream");
  const { getDemoOrg, listMembers } = await import("@/db/queries/orgs");
  const flow = await import("@/lib/import/flow");
  const { getImport } = await import("@/db/queries/imports");
  const { isFileKind } = await import("@/lib/import/kinds");
  const org = (await getDemoOrg())!;
  const who = { orgId: org.id, member: (await listMembers(org.id)).find((m) => m.roles.includes("operator_admin"))! };
  for (const kind of SAMPLE_FILES) {
    const stream = Readable.toWeb(createReadStream(files[kind].path)) as Parameters<typeof flow.receiveUpload>[3];
    const id = await flow.receiveUpload(who, `${kind}.csv`, kind, stream);
    const record = await getImport(org.id, id);
    if (record?.status === "uploaded" && isFileKind(record.kind) && record.mapping) await flow.runCheck(who, id, record.kind, record.mapping);
    await flow.runCommit(who, id, { rebuild: kind === "limits" });
  }
  return { ...files, orgId: org.id };
}

/** Opens a Download menu and takes the file in one format. The menu's items are `${testId}-${format}`. */
export async function downloadAs(page: import("@playwright/test").Page, testId: string, format: "csv" | "xlsx" | "pdf") {
  await page.getByTestId(testId).click();
  const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), page.getByTestId(`${testId}-${format}`).click()]);
  return download;
}

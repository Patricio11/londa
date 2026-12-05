// Half of the test that tries every door (ROADMAP.md Phase 5.4): the half that notices a new
// door. The other half, tests/e2e/doors.spec.ts, opens each door on a real database.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOTS = ["app", "lib", "components", "db"];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) ? [path.replaceAll("\\", "/")] : [];
  });
}

const files = ROOTS.flatMap(sources);
const doorsSource = readFileSync("lib/guard/doors.ts", "utf8");
const doorFiles = [...doorsSource.matchAll(/files: \[(.*)\],$/gm)].flatMap((m) => [...m[1]!.matchAll(/"([^"]+)"/g)].map((x) => x[1]!));
const doorIds = [...doorsSource.matchAll(/^\s+id: "([^"]+)"/gm)].map((m) => m[1]);

/** Files that read a player's standing to show it, and send no set of players out for contact. Reviewed by hand. */
const READS_ONLY = [
  "lib/guard/standing.ts", // the loader itself
  "lib/guard/promotable.ts", // the rule itself
  "lib/guard/doors.ts", // the list of doors
  "lib/pack/figures.ts", // counts how many players the lock held each week, for the evidence pack: figures only, no codes leave
  "lib/results/keep.ts", // counts who was open to contact and who was in the comparison group: figures only, no codes leave
  "app/(app)/players/[code]/page.tsx", // one player's own page: shows the lock, and the contact button asks the action
];

describe("every door is on the list", () => {
  it("names exactly the doors that exist", () => {
    expect(doorIds).toEqual(["keep.rows", "keep.mark_contacted", "lists.preview", "lists.export", "api.promotable", "messages.draft"]);
  });

  it("every file a door names exists", () => {
    for (const file of doorFiles) expect(files, file).toContain(file);
  });

  it("no file decides who may be contacted without being a door", () => {
    // Anything that calls the rule, loads standings, or builds or exports a list is deciding.
    const deciding = files.filter((file) => {
      // Comments that mention the rule are not calls to it.
      const text = readFileSync(file, "utf8").split("\n").filter((line) => !/^\s*(\/\/|\/?\*)/.test(line)).join("\n");
      return /\b(promotable|loadStandings|refusals|contactRefusal|buildList|exportList|decide)\(/.test(text);
    });
    const unknown = deciding.filter((file) => !doorFiles.includes(file) && !READS_ONLY.includes(file));
    expect(unknown, "these files decide who may be contacted and are not named by any door in lib/guard/doors.ts").toEqual([]);
  });

  it("no route sends a file out without being a door", () => {
    // A route sends a file when it writes the header itself or uses the one helper that does.
    const senders = files.filter((file) => /route\.ts$/.test(file) && /text\/csv|content-disposition|@\/lib\/export\/respond/i.test(readFileSync(file, "utf8")));
    // Files that leave Londa and are not lists of players to contact. Reviewed by hand.
    const records = [
      "app/(app)/audit/export/route.ts", // the audit log, for the operator's own board or regulator
      "app/(app)/evidence/[month]/download/route.ts", // the evidence pack: counts only, no player code
      "app/(app)/platform/operators/[id]/exit/export/route.ts", // an operator's own records, handed back when it leaves: the platform owner only
      "app/(app)/platform/operators/[id]/pilot/report/route.ts", // the pilot report: counts and the operator's own answers, no player code, the platform owner only
    ];
    expect(senders.filter((file) => !doorFiles.includes(file) && !records.includes(file))).toEqual([]);
    expect(senders).toContain("app/(app)/lists/[id]/export/route.ts");
  });
});

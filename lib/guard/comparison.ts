// The comparison group (ROADMAP.md Phase 6). Each week a set share of the Keep players who may
// be promoted to is left uncontacted, so there is something fair to compare against. Who is in
// it is decided by a hash of the player code and the week: the same answer every time it is
// asked, with nothing stored and nobody choosing.

import { createHash } from "node:crypto";

/** The share of promotable Keep players that goes into the comparison group, in percent. */
export const COMPARISON_SHARE_PCT = 10;

/**
 * The player's bucket for the week, 0 to 99: the first 32 bits of md5("code:week") modulo 100.
 * md5 is used because Postgres has it too, so a test can work the group out without this code.
 */
export function comparisonBucket(code: string, weekId: string): number {
  const hex = createHash("md5").update(`${code}:${weekId}`).digest("hex").slice(0, 8);
  return Number.parseInt(hex, 16) % 100;
}

/** Whether the hash puts the player in the group that week. Only a promotable Keep player is really in it. */
export function drawnForComparison(code: string, weekId: string, sharePct: number = COMPARISON_SHARE_PCT): boolean {
  return comparisonBucket(code, weekId) < sharePct;
}

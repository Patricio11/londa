// The check against the manifest (ROADMAP.md Phase 3): the run must flag every planted player
// correctly, and it reports how many players nobody planted it flagged, by signal. That second
// number is the false alarm estimate for the sample set.

import { sql } from "@/db/client";
import type { SignalId } from "@/lib/engine/types";
import type { Planted } from "@/lib/sample/planted";

export interface ManifestCheck {
  /** One line per planted player that did not come out as the manifest says. Empty means all correct. */
  wrong: string[];
  planted: number;
  /** Players the generator did not plant, flagged by each signal. */
  unplantedBySignal: Partial<Record<SignalId, number>>;
  unplantedOnKeep: number;
  /** Of those on Keep, the ones whose activity the generator really ended: true catches. */
  unplantedOnKeepStopped: number;
  /** Of those on Keep, the ones the generator left active: false alarms. */
  unplantedOnKeepStillActive: number;
  /** False alarms by Keep signal. */
  falseAlarmsBySignal: Partial<Record<SignalId, number>>;
  unplantedOnProtect: number;
  unplantedSilenced: number;
  playersScored: number;
}

export async function checkAgainstManifest(
  orgId: string,
  weekId: string,
  planted: readonly Planted[],
  stopped: Readonly<Record<string, string>> = {},
): Promise<ManifestCheck> {
  const [run] = await sql<Array<{ id: string; players_scored: number }>>`
    select id, players_scored from runs where org_id = ${orgId} and week_id = ${weekId}`;
  if (!run) throw new Error(`No run for ${weekId}.`);
  const players = await sql<Array<{ player_code: string; keep_level: string; protect_level: string; keep_silenced: boolean }>>`
    select player_code, keep_level, protect_level, keep_silenced from run_players where run_id = ${run.id}`;
  const flags = await sql<Array<{ player_code: string; list: string; signal_id: SignalId; silenced: boolean }>>`
    select player_code, list, signal_id, silenced from flags where run_id = ${run.id} order by signal_id`;

  const byCode = new Map(players.map((p) => [p.player_code, p]));
  const shown = (code: string, list: string) => flags.filter((f) => f.player_code === code && f.list === list && !f.silenced).map((f) => f.signal_id);
  const plantedCodes = new Set(planted.map((p) => p.code));

  const wrong: string[] = [];
  for (const p of planted) {
    const got = byCode.get(p.code);
    const keep = shown(p.code, "keep");
    const protect = shown(p.code, "protect");
    const keepLevel = got?.keep_level ?? "none";
    const protectLevel = got?.protect_level ?? "none";
    const problems: string[] = [];
    if (keep.join() !== [...p.expect.keep].sort().join()) problems.push(`Keep signals ${keep.join(" ") || "none"}, expected ${p.expect.keep.join(" ") || "none"}`);
    if (protect.join() !== [...p.expect.protect].sort().join()) problems.push(`Protect signals ${protect.join(" ") || "none"}, expected ${p.expect.protect.join(" ") || "none"}`);
    if (keepLevel !== p.expect.keepLevel) problems.push(`Keep level ${keepLevel}, expected ${p.expect.keepLevel}`);
    if (protectLevel !== p.expect.protectLevel) problems.push(`Protect level ${protectLevel}, expected ${p.expect.protectLevel}`);
    if (p.expect.silencedByQuietAfterHarm && !got?.keep_silenced) problems.push("expected a Keep signal silenced by quiet after harm");
    if (problems.length > 0) wrong.push(`${p.code} ${p.pattern}: ${problems.join("; ")}`);
  }

  const unplantedBySignal: Partial<Record<SignalId, number>> = {};
  for (const f of flags) {
    if (plantedCodes.has(f.player_code) || f.silenced) continue;
    unplantedBySignal[f.signal_id] = (unplantedBySignal[f.signal_id] ?? 0) + 1;
  }
  const unplanted = players.filter((p) => !plantedCodes.has(p.player_code));
  const onKeep = unplanted.filter((p) => p.keep_level !== "none");
  const falseAlarmsBySignal: Partial<Record<SignalId, number>> = {};
  for (const f of flags) {
    if (f.list !== "keep" || f.silenced || plantedCodes.has(f.player_code) || f.player_code in stopped) continue;
    falseAlarmsBySignal[f.signal_id] = (falseAlarmsBySignal[f.signal_id] ?? 0) + 1;
  }
  return {
    wrong,
    planted: planted.length,
    unplantedBySignal,
    unplantedOnKeep: onKeep.length,
    unplantedOnKeepStopped: onKeep.filter((p) => p.player_code in stopped).length,
    unplantedOnKeepStillActive: onKeep.filter((p) => !(p.player_code in stopped)).length,
    falseAlarmsBySignal,
    unplantedOnProtect: unplanted.filter((p) => p.protect_level !== "none").length,
    unplantedSilenced: unplanted.filter((p) => p.keep_silenced).length,
    playersScored: run.players_scored,
  };
}

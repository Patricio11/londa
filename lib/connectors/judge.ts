// What a connector decides without touching anything: which names in a folder are still being
// written, and whether a checked file may go in with nobody looking.

import type { CheckResult } from "@/lib/import/check";

/** Names a sending system uses for a file it has not finished: left alone until renamed. */
export function isUnfinishedName(name: string): boolean {
  return name.startsWith(".") || name.endsWith("~") || /\.(part|partial|tmp|temp|filepart|crdownload|uploading)$/i.test(name);
}

/** Whether a checked file may be written with nobody looking, and if not, why. */
export function whyHeld(result: CheckResult, onUnreadable: "hold" | "commit"): string | null {
  if ((result.unknownValues?.length ?? 0) > 0) return "It holds words Londa has not been told the meaning of. Say what they mean on the Imports screen.";
  if (result.rowsOk === 0) return result.rowsRead === 0 ? "It has a header line and no rows." : "None of its rows could be read.";
  if (result.rowsSetAside > 0 && onUnreadable === "hold") {
    return `${result.rowsSetAside} of its ${result.rowsRead} rows could not be read. Look at them on the Imports screen, then write the rest or discard the file.`;
  }
  return null;
}

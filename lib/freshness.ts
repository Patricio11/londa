// The freshness line (DESIGN.md 5.2). Pure: the newest committed import and the time go in,
// the state and the words come out.

import { formatDay, formatDaysAgo } from "@/lib/format";
import { localDayOf } from "@/lib/week";

export const IMPORT_DUE_AFTER_DAYS = 8;
export const LISTS_STALE_AFTER_DAYS = 15;

export type FreshnessState = "none" | "current" | "due" | "stale";

export interface Freshness {
  state: FreshnessState;
  /** The whole line as shown in the top bar. */
  text: string;
  /** Days since the last day the data covers. Null when nothing has been imported. */
  dataAgeDays: number | null;
}

export interface NewestImport {
  dataTo: Date;
  committedAt: Date;
}

export function freshnessOf(newest: NewestImport | null, now: Date): Freshness {
  if (!newest) {
    return { state: "none", text: "No data imported yet", dataAgeDays: null };
  }
  const today = localDayOf(now);
  const dataDay = localDayOf(newest.dataTo);
  const dataAgeDays = today - dataDay;
  const dataTo = `data to ${formatDay(dataDay)}`;
  if (dataAgeDays > LISTS_STALE_AFTER_DAYS) {
    return { state: "stale", text: `Lists are out of date · ${dataTo}`, dataAgeDays };
  }
  if (dataAgeDays > IMPORT_DUE_AFTER_DAYS) {
    return { state: "due", text: `Import due · ${dataTo}`, dataAgeDays };
  }
  const imported = formatDaysAgo(today - localDayOf(newest.committedAt));
  return {
    state: "current",
    text: `Data to ${formatDay(dataDay)} · imported ${imported}`,
    dataAgeDays,
  };
}

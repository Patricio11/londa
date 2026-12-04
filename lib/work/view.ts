// One week of work, shaped for the screen and already cut down to what the role may see. The
// server builds this: a screen never receives a reason it is not allowed to show.

import { countActions, getRun, listWork, type RunRecord, type WorkRecord } from "@/db/queries/work";
import { reasonFor } from "@/lib/engine/reasons";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import type { SignalId, SignalResult } from "@/lib/engine/types";
import { formatDay, formatDaysAgo, formatDayWithYear } from "@/lib/format";
import { LOCK_REASON_LABEL, type LockReason, NOT_LOCKS } from "@/lib/guard/promotable";
import { can, type Role } from "@/lib/guard/roles";
import { loadStandings, lockReasons, refusals, type Standing, standingOf } from "@/lib/guard/standing";
import { keepWeekResult, type KeepWeekResult, newestDataDay } from "@/lib/results/keep";
import { type Clock, clockFor } from "@/lib/work/clocks";
import { KEEP_LEVEL_LABEL, PROTECT_LEVEL_LABEL, protectStatus, type ProtectStatus, type WorkList } from "@/lib/work/kinds";
import { dayFromIso, localDayOf, shiftWeek, startOfLocalDay, type Week } from "@/lib/week";

export interface ReasonView {
  signalId: string;
  name: string;
  text: string;
}

export interface RowView {
  code: string;
  list: WorkList;
  level: string;
  levelLabel: string;
  /** Marks in the margin: one, two or three. */
  ticks: number;
  /** Empty when the role may not read reasons for this list. */
  reasons: ReasonView[];
  lastActive: string | null;
  products: string[];
  owner: { id: string; name: string; initials: string } | null;
  /** Keep only: no marketing opt-in on record, so no contact through Londa. */
  noConsent: boolean;
  /** Keep only: in this week's comparison group, so shown greyed and not contacted through Londa. */
  comparison: boolean;
  /** Keep only: plays nothing the operator promotes, so never on a promotional list (Phase 10A.6). */
  notPromoted: boolean;
  /** Why the player is locked out of every promotion, in words. Null when they are not. */
  lockReason: string | null;
  contacted: { channel: string; offer: string; by: string; when: string } | null;
  status: ProtectStatus;
  actionCount: number;
  overdue: boolean;
  /** Protect only: the deadline for a first action and where the row stands against it. */
  clock: Clock | null;
}

export interface LockedView {
  code: string;
  reason: string;
  since: string | null;
}

export interface WeekView {
  week: Week;
  run: RunRecord | null;
  keep: RowView[];
  protect: RowView[];
  /** Everyone locked for the week. */
  lockedTotal: number;
  /** Players who moved from promotable to locked this week. */
  lockedThisWeek: LockedView[];
  overdue: RowView[];
  /** Protect rows with no action whose deadline is today. */
  dueToday: RowView[];
  openToContact: number;
  contacted: number;
  /** Keep players in this week's comparison group. */
  comparison: number;
  actionsRecorded: number;
  /** The week before, in one line. Null when it was never scored. */
  lastWeek: { label: string; result: KeepWeekResult; actions: number } | null;
}

const KEEP_RANK: Record<string, number> = { very_likely: 0, likely: 1 };
const PROTECT_RANK: Record<string, number> = { act_now: 0, concern: 1, watch: 2 };

function reasons(record: WorkRecord): ReasonView[] {
  return record.flags.map((f) => ({
    signalId: f.signalId,
    name: SIGNAL_NAME[f.signalId as SignalId] ?? f.signalId,
    text: reasonFor({ signalId: f.signalId, values: f.values, observedOn: dayFromIso(f.observedOn) } as SignalResult),
  }));
}

function lastActive(record: WorkRecord, today: number): string | null {
  if (!record.lastActiveDay) return null;
  const day = dayFromIso(record.lastActiveDay);
  return `${formatDay(day)}, ${formatDaysAgo(today - day)}`;
}

/** The words for a lock: the category only. The signals behind a Protect lock are never part of it. */
export function lockWords(reasons: readonly LockReason[]): string | null {
  return reasons.length === 0 ? null : reasons.map((r) => LOCK_REASON_LABEL[r]).join(". ");
}

/** The Keep rows of a week: everyone a Keep rule raised who is not locked. No marketing consent is not a lock: the player stays, marked. */
export function keepRows(records: readonly WorkRecord[], standings: ReadonlyMap<string, Standing>, today: number): RowView[] {
  const rows: RowView[] = [];
  for (const r of records) {
    const refused = refusals(standingOf(standings, r.playerCode));
    if (refused.some((reason) => !NOT_LOCKS.includes(reason))) continue;
    rows.push({
      code: r.playerCode,
      list: "keep",
      level: r.keepLevel,
      levelLabel: KEEP_LEVEL_LABEL[r.keepLevel as keyof typeof KEEP_LEVEL_LABEL] ?? r.keepLevel,
      ticks: r.keepLevel === "very_likely" ? 2 : 1,
      reasons: reasons(r),
      lastActive: lastActive(r, today),
      products: r.products,
      owner: r.owner,
      noConsent: refused.includes("no_marketing_consent"),
      comparison: refused.includes("comparison_group"),
      notPromoted: refused.includes("not_promoted"),
      lockReason: null,
      contacted: r.contact ? { channel: r.contact.channel, offer: r.contact.offer, by: r.contact.by, when: formatDay(localDayOf(r.contact.at)) } : null,
      status: "open",
      actionCount: 0,
      overdue: false,
      clock: null,
    });
  }
  return rows.sort((a, b) => (KEEP_RANK[a.level] ?? 9) - (KEEP_RANK[b.level] ?? 9) || a.code.localeCompare(b.code));
}

/** Open to contact: on Keep, not locked, with a marketing opt-in, and not in the comparison group. Contacted is counted inside that group. */
function contactFigures(keep: readonly RowView[]): { openToContact: number; contacted: number; comparison: number } {
  const open = keep.filter((r) => !r.noConsent && !r.comparison && !r.notPromoted);
  return { openToContact: open.length, contacted: open.filter((r) => r.contacted).length, comparison: keep.filter((r) => r.comparison).length };
}

export async function buildWeek(orgId: string, roles: readonly Role[], week: Week, now: Date): Promise<WeekView> {
  const run = await getRun(orgId, week.id);
  const empty: WeekView = {
    week, run, keep: [], protect: [], lockedTotal: 0, lockedThisWeek: [], overdue: [], dueToday: [], openToContact: 0, contacted: 0, comparison: 0, actionsRecorded: 0, lastWeek: null,
  };
  if (!run) return empty;

  const today = localDayOf(now);
  // Everyone who sees the Desk sees both lists on it (Appendix F). The full Keep and Protect screens check their own permission.
  const [keepRecords, protectRecords, standings, actionsRecorded] = await Promise.all([
    listWork(orgId, run, "keep"),
    listWork(orgId, run, "protect"),
    loadStandings(orgId, { week, runId: run.id, now }),
    countActions(orgId, week.id),
  ]);
  const mayReadProtectReasons = can(roles, "protect.reasons");

  const keep = keepRows(keepRecords, standings, today);

  const protect: RowView[] = protectRecords.map((r) => {
    const clock = clockFor({ level: r.protectLevel, monday: week.monday, firstAction: r.firstActionAt, now });
    return {
    code: r.playerCode,
    list: "protect",
    level: r.protectLevel,
    levelLabel: PROTECT_LEVEL_LABEL[r.protectLevel as keyof typeof PROTECT_LEVEL_LABEL] ?? r.protectLevel,
    ticks: r.protectLevel === "act_now" ? 3 : r.protectLevel === "concern" ? 2 : 1,
    // A retention lead sees the code, the level and the lock. Never the reason (Appendix F).
    reasons: mayReadProtectReasons ? reasons(r) : [],
    lastActive: lastActive(r, today),
    products: r.products,
    owner: r.owner,
    noConsent: false,
    comparison: false,
    notPromoted: false,
    lockReason: lockWords(lockReasons(standingOf(standings, r.playerCode))),
    contacted: null,
    status: protectStatus(r.lastAction?.action ?? null),
    actionCount: r.actionCount,
    overdue: clock?.state === "overdue",
    clock,
  };
  });
  // By level, then the ones nobody has acted on, then by code.
  protect.sort((a, b) => (PROTECT_RANK[a.level] ?? 9) - (PROTECT_RANK[b.level] ?? 9) || a.actionCount - b.actionCount || a.code.localeCompare(b.code));

  // Locked: everyone promotable() refuses for a reason that is a lock. New this week: the lock began with this run,
  // the exclusion was applied in the seven days the run covers, or the review was placed inside the week.
  const lockedThisWeek: LockedView[] = [];
  let lockedTotal = 0;
  const weekStart = startOfLocalDay(dayFromIso(run.asOf) - 6).getTime();
  for (const [code, standing] of standings) {
    const why = lockReasons(standing);
    if (why.length === 0) continue;
    lockedTotal += 1;
    const first = why[0]!;
    let since: number | null = null;
    let isNew = false;
    if ((first === "protect_concern" || first === "protect_act_now") && standing.lock) {
      since = dayFromIso(standing.lock.since);
      isNew = standing.lock.since === run.asOf;
    } else if (first === "self_excluded" && standing.exclusionAppliedAt) {
      since = localDayOf(standing.exclusionAppliedAt);
      isNew = standing.exclusionAppliedAt.getTime() >= weekStart;
    } else if (first === "under_review" && standing.review) {
      since = dayFromIso(standing.review.since);
      isNew = standing.review.at.getTime() >= week.start.getTime();
    }
    if (isNew) lockedThisWeek.push({ code, reason: LOCK_REASON_LABEL[first], since: since === null ? null : formatDayWithYear(since) });
  }
  lockedThisWeek.sort((a, b) => a.code.localeCompare(b.code));

  let lastWeek: WeekView["lastWeek"] = null;
  const before = shiftWeek(week, -1);
  const previous = await getRun(orgId, before.id);
  if (previous) {
    // Last week's line reads from the results (Phase 6), so the Desk and the Results tab cannot disagree.
    const newest = await newestDataDay(orgId);
    const [result, actions] = await Promise.all([
      keepWeekResult(orgId, before, previous, newest ? dayFromIso(newest) : null, now),
      countActions(orgId, before.id),
    ]);
    lastWeek = { label: `Week ${before.week}`, result, actions };
  }

  return { week, run, keep, protect, lockedTotal, lockedThisWeek, overdue: protect.filter((p) => p.overdue), dueToday: protect.filter((p) => p.clock?.state === "due_today"), ...contactFigures(keep), actionsRecorded, lastWeek };
}

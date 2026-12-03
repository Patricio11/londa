// One week of work, shaped for the screen and already cut down to what the role may see. The
// server builds this: a screen never receives a reason it is not allowed to show.

import { getRun, listLocked, listWork, weekTotals, type LockedRecord, type RunRecord, type WorkRecord } from "@/db/queries/work";
import { reasonFor } from "@/lib/engine/reasons";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import type { SignalId, SignalResult } from "@/lib/engine/types";
import { formatDay, formatDaysAgo, formatDayWithYear } from "@/lib/format";
import { LOCK_REASON_LABEL, promotable, type LockReason } from "@/lib/guard/promotable";
import { can, type Role } from "@/lib/guard/roles";
import { isOverdue, KEEP_LEVEL_LABEL, PROTECT_LEVEL_LABEL, protectStatus, type ProtectStatus, type WorkList } from "@/lib/work/kinds";
import { dayFromIso, localDayOf, shiftWeek, type Week } from "@/lib/week";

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
  /** Protect only: at Concern or Act now, so locked out of every promotion. */
  locked: boolean;
  contacted: { channel: string; offer: string; by: string; when: string } | null;
  status: ProtectStatus;
  actionCount: number;
  overdue: boolean;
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
  openToContact: number;
  contacted: number;
  actionsRecorded: number;
  /** The week before, in one line. Null when it was never scored. */
  lastWeek: { label: string; openToContact: number; contacted: number; actions: number } | null;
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

function lockedView(l: LockedRecord): LockedView {
  return {
    code: l.playerCode,
    // The category only. The signals behind a Protect lock are never shown here.
    reason: LOCK_REASON_LABEL[l.reason as LockReason],
    since: l.since ? formatDayWithYear(dayFromIso(l.since)) : null,
  };
}

export async function buildWeek(orgId: string, roles: readonly Role[], week: Week, now: Date): Promise<WeekView> {
  const run = await getRun(orgId, week.id);
  const empty: WeekView = {
    week, run, keep: [], protect: [], lockedTotal: 0, lockedThisWeek: [], overdue: [], openToContact: 0, contacted: 0, actionsRecorded: 0, lastWeek: null,
  };
  if (!run) return empty;

  const today = localDayOf(now);
  // Everyone who sees the Desk sees both lists on it (Appendix F). The full Keep and Protect screens check their own permission.
  const [keepRecords, protectRecords, locked, totals] = await Promise.all([
    listWork(orgId, run, "keep", now),
    listWork(orgId, run, "protect", now),
    listLocked(orgId, run, now),
    weekTotals(orgId, run, now),
  ]);
  const mayReadProtectReasons = can(roles, "protect.reasons");

  const keep: RowView[] = [];
  for (const r of keepRecords) {
    const standing = promotable({
      protectLevel: r.protectLevel as "none" | "watch" | "concern" | "act_now",
      selfExcluded: r.selfExcluded,
      onBreak: r.onBreak,
      underReview: false,
      marketingOptIn: r.marketingOptIn,
      inComparisonGroup: false,
    });
    const refused: readonly LockReason[] = standing.ok ? [] : standing.reasons;
    // Locked players are not on the Keep list at all. No marketing consent is not a lock: the player stays, marked.
    if (refused.some((reason) => reason !== "no_marketing_consent")) continue;
    keep.push({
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
      locked: false,
      contacted: r.contact ? { channel: r.contact.channel, offer: r.contact.offer, by: r.contact.by, when: formatDay(localDayOf(r.contact.at)) } : null,
      status: "open",
      actionCount: 0,
      overdue: false,
    });
  }
  keep.sort((a, b) => (KEEP_RANK[a.level] ?? 9) - (KEEP_RANK[b.level] ?? 9) || a.code.localeCompare(b.code));

  const protect: RowView[] = protectRecords.map((r) => {
    const locked = r.protectLevel === "concern" || r.protectLevel === "act_now";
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
      locked,
      contacted: null,
      status: protectStatus(r.lastAction?.action ?? null),
      actionCount: r.actionCount,
      overdue: isOverdue({ level: r.protectLevel, hasAction: r.actionCount > 0, monday: week.monday, today }),
    };
  });
  // By level, then the ones nobody has acted on, then by code.
  protect.sort((a, b) => (PROTECT_RANK[a.level] ?? 9) - (PROTECT_RANK[b.level] ?? 9) || a.actionCount - b.actionCount || a.code.localeCompare(b.code));

  let lastWeek: WeekView["lastWeek"] = null;
  const before = shiftWeek(week, -1);
  const previous = await getRun(orgId, before.id);
  if (previous) {
    const t = await weekTotals(orgId, previous, now);
    lastWeek = { label: `Week ${before.week}`, openToContact: t.openToContact, contacted: t.contacted, actions: t.actions };
  }

  return {
    week,
    run,
    keep,
    protect,
    lockedTotal: locked.length,
    lockedThisWeek: locked.filter((l) => l.newThisWeek).map(lockedView),
    overdue: protect.filter((p) => p.overdue),
    openToContact: totals.openToContact,
    contacted: totals.contacted,
    actionsRecorded: totals.actions,
    lastWeek,
  };
}

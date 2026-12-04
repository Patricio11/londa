// One player's history in one place: every time the weekly lists put them on a list, moved them
// or took them off, every lock and release, every contact and recorded action, and every time
// someone opened their page or was refused. Read from the runs and the audit log: nothing is
// stored for it, so it cannot disagree with them. Who sees which part follows the caller's role.

import { sql } from "@/db/client";
import { SIGNAL_NAME } from "@/lib/engine/rules";
import type { SignalId } from "@/lib/engine/types";
import { CONTACT_CHANNEL_LABEL, KEEP_LEVEL_LABEL, PROTECT_ACTION_LABEL, PROTECT_LEVEL_LABEL, type ContactChannel, type ProtectAction } from "@/lib/work/kinds";
import { parseWeekId } from "@/lib/week";
import { type PlayDayRow, playJourney } from "@/lib/work/journey";

export type TimelineKind = "lists" | "work" | "access" | "play";

export interface TimelineEntry {
  at: Date;
  kind: TimelineKind;
  /** A list entry belongs to a week, not to a moment: the screen shows the week. */
  week: number | null;
  who: string;
  what: string;
  note: string | null;
}

export interface TimelineScope {
  keep: boolean;
  protect: boolean;
  /** Who opened the page and who was refused: for those who read the audit log. */
  access: boolean;
}

const LEVELS = {
  keep: { name: "Keep", label: KEEP_LEVEL_LABEL as Record<string, string> },
  protect: { name: "Protect", label: PROTECT_LEVEL_LABEL as Record<string, string> },
};

interface WeekRow { week_id: string; rule_set_version: number; keep_level: string | null; protect_level: string | null; keep_signals: string[]; protect_signals: string[] }
interface AuditRow { at: string; actor_label: string; action: string; reason: string | null; meta: Record<string, unknown> | null }

const signalNames = (ids: string[]) => ids.map((s) => SIGNAL_NAME[s as SignalId] ?? s).join(", ");
const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** What an audit entry about a player says on the timeline, and which side of the work it belongs to. Null: not shown. */
function fromAudit(r: AuditRow, names: ReadonlyMap<string, string>): { kind: TimelineKind; side: "keep" | "protect" | "access"; what: string; note: string | null } | null {
  const meta = r.meta ?? {};
  switch (r.action) {
    case "player.opened":
      return { kind: "access", side: "access", what: "Opened this page", note: meta.reduced === true ? "Shown the head and the lock only." : null };
    case "access.refused":
      return { kind: "access", side: "access", what: "Was refused", note: r.reason };
    case "keep.contacted": {
      const channel = CONTACT_CHANNEL_LABEL[text(meta.channel) as ContactChannel] ?? text(meta.channel);
      return { kind: "work", side: "keep", what: `Marked contacted by ${channel}`, note: text(meta.offer) ? `Offer: ${text(meta.offer)}` : null };
    }
    case "protect.action_recorded":
      return { kind: "work", side: "protect", what: PROTECT_ACTION_LABEL[text(meta.action) as ProtectAction] ?? "Recorded a Protect action", note: r.reason };
    case "owner.assigned": {
      const side = meta.list === "protect" ? "protect" : "keep";
      // The owner is named as they are now called. A member who has left keeps the name they had.
      const owner = typeof meta.ownerId === "string" ? (names.get(meta.ownerId) ?? "a member who has since left") : null;
      return { kind: "work", side, what: owner ? `Gave the ${LEVELS[side].name} row to ${owner}` : `Took the owner off the ${LEVELS[side].name} row`, note: null };
    }
    case "review.placed":
      return { kind: "work", side: "protect", what: "Placed under review", note: r.reason };
    case "review.ended":
      return { kind: "work", side: "protect", what: "Ended the review", note: r.reason };
    case "lock.placed":
      return { kind: "work", side: "protect", what: "Locked", note: r.reason };
    case "lock.released":
      return { kind: "work", side: "protect", what: "Released the Protect lock", note: r.reason };
    default:
      return null;
  }
}

/** Newest first. */
export async function playerTimeline(orgId: string, code: string, scope: TimelineScope): Promise<TimelineEntry[]> {
  const [weeks, audit, members, playDays] = await Promise.all([
    sql<WeekRow[]>`
      select r.week_id, r.rule_set_version, rp.keep_level, rp.protect_level,
        coalesce((select array_agg(f.signal_id order by f.signal_id) from flags f
          where f.run_id = r.id and f.player_code = ${code} and f.list = 'keep' and not f.silenced), '{}') as keep_signals,
        coalesce((select array_agg(f.signal_id order by f.signal_id) from flags f
          where f.run_id = r.id and f.player_code = ${code} and f.list = 'protect' and not f.silenced), '{}') as protect_signals
      from runs r left join run_players rp on rp.run_id = r.id and rp.player_code = ${code}
      where r.org_id = ${orgId} order by r.as_of`,
    sql<AuditRow[]>`
      select at, actor_label, action, reason, meta from audit_log
      where org_id = ${orgId} and subject_type = 'player' and subject_id = ${code} order by id`,
    sql<Array<{ id: string; display_name: string }>>`select id, display_name from org_members where org_id = ${orgId}`,
    scope.keep || scope.protect
      ? sql<PlayDayRow[]>`
          select day::text as day, bets_by_product as by_product from player_days
          where org_id = ${orgId} and player_code = ${code} and bets_by_product <> '{}'::jsonb order by day`
      : Promise.resolve([] as PlayDayRow[]),
  ]);
  const names = new Map(members.map((m) => [m.id, m.display_name]));

  const out: Array<TimelineEntry & { order: number }> = [];
  let order = 0;

  // The lists: an entry for each week the player's place on a list changed.
  const before = { keep: "none", protect: "none" };
  for (const w of weeks) {
    const week = parseWeekId(w.week_id);
    if (!week) continue;
    for (const side of ["keep", "protect"] as const) {
      const level = (side === "keep" ? w.keep_level : w.protect_level) ?? "none";
      const was = before[side];
      before[side] = level;
      if (level === was || !scope[side]) continue;
      const { name, label } = LEVELS[side];
      const signals = side === "keep" ? w.keep_signals : w.protect_signals;
      const what =
        level === "none" ? `Left ${name}` : was === "none" ? `Joined ${name} at ${label[level] ?? level}` : `Moved on ${name} from ${label[was] ?? was} to ${label[level] ?? level}`;
      const why = level === "none" ? "No rule raised this player." : `${signalNames(signals)}.`;
      out.push({ at: week.start, kind: "lists", week: week.week, who: "Londa", what, note: `${why} Rule set version ${w.rule_set_version}.`, order: order++ });
    }
  }

  for (const r of audit) {
    const entry = fromAudit(r, names);
    if (!entry || !scope[entry.side]) continue;
    out.push({ at: new Date(r.at), kind: entry.kind, week: null, who: r.actor_label, what: entry.what, note: entry.note, order: order++ });
  }

  for (const j of playJourney(playDays)) out.push({ at: j.at, kind: "play", week: null, who: "Londa", what: j.what, note: j.note, order: order++ });

  return out.sort((a, b) => b.at.getTime() - a.at.getTime() || b.order - a.order).map((e) => ({ at: e.at, kind: e.kind, week: e.week, who: e.who, what: e.what, note: e.note }));
}

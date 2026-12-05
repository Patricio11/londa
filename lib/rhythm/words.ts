// The words of the Monday email. Pure: it is given numbers and the names of things, and has no
// way to reach a player's record, so it cannot name one.

import { formatCount, formatDayWithYear, weekLabel } from "@/lib/format";
import { can, type Role } from "@/lib/guard/roles";
import { dayFromIso, startOfLocalDay, type Week } from "@/lib/week";

/** A day's closing seal of the audit log. */
export interface DaySeal {
  /** "2026-12-02" */
  day: string;
  entries: number;
  seal: string;
}

/** The instant the Monday email is due in a week: Monday at the operator's chosen time, South African time. */
export function weeklyDue(week: Week, at: string): Date {
  const [h, m] = at.split(":").map(Number) as [number, number];
  return new Date(startOfLocalDay(week.monday).getTime() + (h * 60 + m) * 60_000);
}

/** Everything the Monday email says, as numbers and names of things. Never a player. */
export interface WeekFacts {
  operator: string;
  week: Week;
  /** The freshness line, as the top bar shows it. */
  freshness: string;
  /** False when this week's lists have not been made. */
  scored: boolean;
  keep: { total: number; veryLikely: number; likely: number; open: number };
  protect: { total: number; actNow: number; concern: number; watch: number };
  locked: number;
  /** Months whose pack is generated and not signed, as "November 2026". */
  unsignedPacks: string[];
  connectorsInTrouble: number;
  /** The newest daily seals of the audit log, newest first. */
  anchors: DaySeal[];
  /** Londa's address, or null when it is not known: the email then says where to look in words. */
  origin: string | null;
}

const count = (n: number, one: string, many = `${one}s`): string => `${formatCount(n)} ${n === 1 ? one : many}`;

export function weeklySubject(f: WeekFacts): string {
  const w = weekLabel(f.week);
  return `Londa, ${w.week.toLowerCase()}: ${w.range}`;
}

/** The body for one person. What it holds depends on what their role may see in Londa itself. */
export function weeklyBody(f: WeekFacts, person: { name: string; roles: readonly Role[] }): string {
  const w = weekLabel(f.week);
  const lines: string[] = [`Good morning ${person.name}.`, "", `${f.operator}, ${w.week}: ${w.range}.`, `${f.freshness}.`, ""];

  if (!f.scored) {
    lines.push("This week's lists have not been made yet, because the files for last week have not been imported. Nothing below can be counted until they are.", "");
  } else {
    if (can(person.roles, "protect.read")) {
      lines.push(
        "Protect",
        f.protect.total === 0
          ? "Nobody is on Protect this week."
          : `${count(f.protect.total, "player")} on Protect: ${formatCount(f.protect.actNow)} at Act now, ${formatCount(f.protect.concern)} at Concern, ${formatCount(f.protect.watch)} at Watch.`,
        `${count(f.locked, "player is", "players are")} locked from promotion.`,
        "",
      );
    }
    if (can(person.roles, "keep.read")) {
      lines.push(
        "Keep",
        f.keep.total === 0
          ? "Nobody is on Keep this week."
          : `${count(f.keep.total, "player")} on Keep: ${formatCount(f.keep.veryLikely)} very likely to leave, ${formatCount(f.keep.likely)} likely. ${count(f.keep.open, "is", "are")} open to contact.`,
        "",
      );
    }
  }

  if (f.unsignedPacks.length > 0 && (can(person.roles, "pack.sign") || can(person.roles, "team_and_settings.manage"))) {
    lines.push(
      "Evidence pack",
      `${f.unsignedPacks.length === 1 ? `The pack for ${f.unsignedPacks[0]} is` : `The packs for ${f.unsignedPacks.join(" and ")} are`} generated and ${f.unsignedPacks.length === 1 ? "waits" : "wait"} for a protection officer's signature.`,
      "",
    );
  }
  if (f.connectorsInTrouble > 0 && can(person.roles, "imports.run")) {
    lines.push("Connectors", `${count(f.connectorsInTrouble, "connector")} cannot be read, or ${f.connectorsInTrouble === 1 ? "has" : "have"} files missing that were due. Open Connectors.`, "");
  }

  if (f.anchors.length > 0 && can(person.roles, "evidence_and_audit.read")) {
    lines.push(
      "The audit log's seal",
      "Keep this email. It holds the audit log's seal as it stood at the end of each day. If the log were ever rewritten, these would no longer match it: anyone who reads the audit log can hold one against it on the Audit screen.",
      ...f.anchors.map((a) => `${formatDayWithYear(dayFromIso(a.day))}: ${formatCount(a.entries)} entries, seal ${a.seal}`),
      "",
    );
  }

  lines.push(f.origin ? `${f.origin}/desk` : "Open the Desk in Londa.", "", "No player is named in this email, and none ever will be.", "", "Londa");
  return lines.join("\n");
}

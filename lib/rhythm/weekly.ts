// The Monday email (ROADMAP.md Phase 14). One to each member of an operator's staff who has a
// sign-in: the week's counts for what their role works on, and a link. It carries counts only.
// No player's code, and nothing about any one player, is ever in an email: the composer below is
// given numbers and has no way to name anyone.

import { getNewestImport } from "@/db/queries/imports";
import { listConnectors, inTrouble } from "@/lib/connectors/store";
import { sendEmail } from "@/lib/email/send";
import { freshnessOf } from "@/lib/freshness";
import { can } from "@/lib/guard/roles";
import { parseMonth } from "@/lib/pack/month";
import { listPackMonths } from "@/lib/pack/store";
import { getOrg, staffOf } from "@/lib/platform/operators";
import { listAnchors } from "@/lib/rhythm/anchors";
import { type WeekFacts, weeklyBody, weeklySubject } from "@/lib/rhythm/words";
import { buildWeek } from "@/lib/work/view";
import type { Week } from "@/lib/week";

export const originOf = (): string | null => process.env.BETTER_AUTH_URL?.replace(/\/+$/, "") || null;

/** Months whose pack is generated and unsigned, oldest first, as "November 2026". */
export async function unsignedPackMonths(orgId: string): Promise<string[]> {
  return (await listPackMonths(orgId))
    .filter((m) => m.pack && !m.pack.hash)
    .map((m) => m.month)
    .sort((a, b) => a.first - b.first)
    .map((m) => parseMonth(m.id)?.label ?? m.id);
}

export async function weekFacts(orgId: string, week: Week, now: Date): Promise<WeekFacts> {
  // An operator admin's view: the widest. What each person is told is cut down by their own role in weeklyBody.
  const [org, view, newest, packs, connectors, anchors] = await Promise.all([
    getOrg(orgId),
    buildWeek(orgId, ["operator_admin"], week, now),
    getNewestImport(orgId),
    unsignedPackMonths(orgId),
    listConnectors(orgId),
    listAnchors(orgId, 7),
  ]);
  const at = (rows: ReadonlyArray<{ level: string }>, level: string) => rows.filter((r) => r.level === level).length;
  return {
    operator: org?.name ?? "Your operator",
    week,
    freshness: freshnessOf(newest, now).text,
    scored: view.run !== null,
    keep: { total: view.keep.length, veryLikely: at(view.keep, "very_likely"), likely: at(view.keep, "likely"), open: view.openToContact },
    protect: { total: view.protect.length, actNow: at(view.protect, "act_now"), concern: at(view.protect, "concern"), watch: at(view.protect, "watch") },
    locked: view.lockedTotal,
    unsignedPacks: packs,
    connectorsInTrouble: connectors.filter(inTrouble).length,
    anchors,
    origin: originOf(),
  };
}

/** Writes the Monday email to everyone on the operator's staff who has a sign-in and sees the Desk. Returns how many. */
export async function sendWeekly(orgId: string, week: Week, now: Date): Promise<number> {
  const facts = await weekFacts(orgId, week, now);
  const people = (await staffOf(orgId)).filter((m) => m.email && can(m.roles, "desk.see"));
  const subject = weeklySubject(facts);
  for (const person of people) {
    await sendEmail({ to: person.email!, subject, body: weeklyBody(facts, { name: person.displayName, roles: person.roles }), purpose: "weekly" });
  }
  return people.length;
}

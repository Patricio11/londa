// The weekly rhythm's clockwork (ROADMAP.md Phase 14). Once a minute the worker asks, for every
// active operator: has a day ended whose audit seal is not yet written down, has a month ended
// whose pack is not yet generated, and has Monday's time come with the email not yet written.
// Each answer is acted on once, by whichever worker claims it first, and each act is in the
// operator's audit log under "Londa".

import { atGate, inOrg } from "@/db/context";
import { sql } from "@/db/client";
import { logAccess } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { formatCount, formatDayWithYear, weekLabel } from "@/lib/format";
import { getStanding } from "@/lib/billing/store";
import { billingFor } from "@/lib/billing/tick";
import { pilotFor } from "@/lib/pilot/figures";
import { anchorYesterday } from "@/lib/rhythm/anchors";
import { monthBefore } from "@/lib/pack/month";
import { generateDuePack, LONDA, remindUnsigned } from "@/lib/rhythm/packs";
import { beginRhythm, claimPackMonth, claimPackReminder, claimWeekly, getRhythm, isBefore } from "@/lib/rhythm/store";
import { sendWeekly } from "@/lib/rhythm/weekly";
import { weeklyDue } from "@/lib/rhythm/words";
import { dayFromIso, localDayOf, weekAt } from "@/lib/week";

export interface Rhythmed {
  anchors: number;
  packs: number;
  emails: number;
  /** Pilots reminded or ended, and months of active players counted (Phase 15). */
  billing: number;
}

/** One operator's pass. Run inside that operator's scope. */
export async function rhythmFor(orgId: string, now: Date): Promise<Rhythmed> {
  const out: Rhythmed = { anchors: 0, packs: 0, emails: 0, billing: 0 };
  const week = weekAt(now);
  let rhythm = await getRhythm(orgId);
  if (rhythm.isNew) {
    // Met for the first time after Monday's hour: this week's email is not sent late to someone who was not here on Monday.
    await beginRhythm(orgId, { sentWeek: now >= weeklyDue(week, rhythm.weeklyAt) ? week.id : null });
    rhythm = await getRhythm(orgId);
  }

  // 1. Yesterday's closing seal of the audit log.
  const anchor = await anchorYesterday(orgId, now);
  if (anchor) {
    out.anchors += 1;
    await logAccess({
      orgId, actor: LONDA, action: "audit.anchored", subject: { type: "audit", id: anchor.day },
      reason: `The log's seal at the end of ${formatDayWithYear(dayFromIso(anchor.day))}: ${formatCount(anchor.entries)} entries`,
      meta: { day: anchor.day, entries: anchor.entries, seal: anchor.seal },
    });
  }

  // 2. The pack for the month that has ended.
  const month = monthBefore(localDayOf(now));
  if (isBefore(rhythm.packCheckedMonth, month.id) && (await claimPackMonth(orgId, month.id))) {
    if (await generateDuePack(orgId, now)) out.packs += 1;
  }

  // 3. Monday's email, and the reminder of an unsigned pack that goes with it.
  if (now >= weeklyDue(week, rhythm.weeklyAt)) {
    if (isBefore(rhythm.packRemindedWeek, week.id) && (await claimPackReminder(orgId, week.id))) await remindUnsigned(orgId, rhythm.weeklyOn);
    if (rhythm.weeklyOn && isBefore(rhythm.weeklySentWeek, week.id) && (await claimWeekly(orgId, week.id))) {
      // A read-only operator has no new week to be told about: the email is passed over, and says so in the log.
      const readOnly = (await getStanding(orgId))?.stage === "read_only";
      const people = readOnly ? 0 : await sendWeekly(orgId, week, now);
      out.emails += people;
      const w = weekLabel(week);
      await logAccess({
        orgId, actor: LONDA, action: "weekly.sent", subject: { type: "week", id: week.id },
        reason: readOnly
          ? `The Monday email for ${w.week}, ${w.range} was not written: the operator is read-only, and nothing new has come in.`
          : `The Monday email for ${w.week}, ${w.range}: ${people === 0 ? "nobody has a sign-in to write to" : `written to ${people} ${people === 1 ? "person" : "people"}`}. Counts only, no player named.`,
        meta: { week: week.id, people, readOnly },
      });
    }
  }

  // 4. Billing: a month's active players counted, a pilot about to end, a pilot that has ended.
  const billed = await billingFor(orgId, now);
  out.billing += billed.counted + billed.reminded + billed.ended;

  // 5. The pilot's counts, taken again every few hours for an operator that has had a pilot, for the platform owner to read.
  await pilotFor(orgId, now);
  return out;
}

/** One pass over every active operator. Safe to run from several workers at once, and as often as wanted. */
export async function rhythmTick(now: Date = getClock().now()): Promise<Rhythmed> {
  const orgs = await atGate(() => sql<Array<{ id: string }>>`select id from orgs where kind = 'operator' and status = 'active'`);
  const total: Rhythmed = { anchors: 0, packs: 0, emails: 0, billing: 0 };
  for (const org of orgs) {
    try {
      const one = await inOrg(org.id, () => rhythmFor(org.id, now));
      total.anchors += one.anchors;
      total.packs += one.packs;
      total.emails += one.emails;
      total.billing += one.billing;
    } catch (error) {
      // One operator's trouble does not stop the others' Monday.
      console.error(`The weekly rhythm stopped for operator ${org.id}.`, error);
    }
  }
  return total;
}

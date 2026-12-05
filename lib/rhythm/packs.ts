// The monthly pack on a schedule (ROADMAP.md Phase 14). On the first of the month Londa generates
// the pack for the month that has just ended and tells the protection officers it waits for their
// signature. While a pack stays unsigned they are reminded each Monday. Londa never signs: a pack
// is a person's word that they have read it.

import { logAccess } from "@/lib/audit/logAccess";
import { sendEmail } from "@/lib/email/send";
import { can } from "@/lib/guard/roles";
import { type Month, monthBefore } from "@/lib/pack/month";
import { generatePack, getPack, listPackMonths } from "@/lib/pack/store";
import { staffOf } from "@/lib/platform/operators";
import { originOf, unsignedPackMonths } from "@/lib/rhythm/weekly";
import { localDayOf } from "@/lib/week";

export const LONDA = { id: null, displayName: "Londa" } as const;

/** Everyone who signs packs, and the operator's admins, who see that one is waiting. */
async function tellSigners(orgId: string, subject: string, lines: string[], month: string | null): Promise<number> {
  const people = (await staffOf(orgId)).filter((m) => m.email && (can(m.roles, "pack.sign") || can(m.roles, "team_and_settings.manage")));
  const origin = originOf();
  const where = origin ? `${origin}/evidence${month ? `/${month}` : ""}` : "Open Evidence in Londa.";
  for (const person of people) await sendEmail({ to: person.email!, subject, body: [...lines, "", where, "", "Londa"].join("\n"), purpose: "pack" });
  return people.length;
}

/**
 * Generates the pack for the month just ended, when that month has weekly lists and no pack yet.
 * Returns the month it generated, or null. The caller has already claimed the month, so this runs once.
 */
export async function generateDuePack(orgId: string, now: Date): Promise<Month | null> {
  const month = monthBefore(localDayOf(now));
  if (await getPack(orgId, month.id)) return null;
  const known = (await listPackMonths(orgId)).find((m) => m.month.id === month.id);
  // A month with no weekly list has nothing to account for.
  if (!known || known.weeks === 0) return null;
  const made = await generatePack(orgId, month, LONDA, now);
  if (!made.ok) return null;
  const told = await tellSigners(
    orgId,
    `The evidence pack for ${month.label} is ready to sign`,
    [
      `Londa has generated the evidence pack for ${month.label}.`,
      "It waits for a protection officer to read and sign it. Until it is signed its figures are worked out afresh each time it is opened; signing freezes it.",
    ],
    month.id,
  );
  await logAccess({
    orgId, actor: LONDA, action: "pack.generated", subject: { type: "pack", id: month.id },
    reason: `On the first of the month, by schedule. ${told === 0 ? "Nobody with a sign-in could be told." : `${told} ${told === 1 ? "person was" : "people were"} told it waits for a signature.`}`,
    meta: { scheduled: true, told },
  });
  return month;
}

/**
 * The Monday reminder while a pack is unsigned. `inWeekly`: the Monday email is on and says it
 * already, so no second email is written and only the record is kept.
 */
export async function remindUnsigned(orgId: string, inWeekly: boolean): Promise<string[]> {
  const months = await unsignedPackMonths(orgId);
  if (months.length === 0) return [];
  const told = inWeekly
    ? 0
    : await tellSigners(
        orgId,
        months.length === 1 ? `The evidence pack for ${months[0]} is still unsigned` : `${months.length} evidence packs are still unsigned`,
        [`${months.length === 1 ? `The evidence pack for ${months[0]} is` : `The evidence packs for ${months.join(" and ")} are`} generated and not yet signed by a protection officer.`],
        null,
      );
  await logAccess({
    orgId, actor: LONDA, action: "pack.reminded", subject: { type: "pack", id: months.join(", ") },
    reason: `Still unsigned: ${months.join(" and ")}. ${inWeekly ? "Said in the Monday email." : `${told} ${told === 1 ? "person was" : "people were"} written to.`}`,
    meta: { months, inWeekly, told },
  });
  return months;
}

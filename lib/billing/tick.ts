// Billing's part of the clockwork (ROADMAP.md Phase 15). Once a minute, for each active operator:
// count the active players of a month that has ended, remind of a pilot that is about to end, and
// make read-only a pilot whose last day is over. Each is done once, by whichever worker claims it
// first, and each is in the operator's audit log and in Londa's own under "Londa".

import { atGate, inOrg } from "@/db/context";
import { sql } from "@/db/client";
import { logAccess, type AuditAction } from "@/lib/audit/logAccess";
import { claimPilotReminder, endPilotIfOver, getStanding } from "@/lib/billing/store";
import { countUsage } from "@/lib/billing/usage";
import { daysLeft, daysWords, lastDayOf, pilotEndedEmail, pilotReminderEmail, reminderDue } from "@/lib/billing/words";
import { sendEmail } from "@/lib/email/send";
import { formatDayWithYear } from "@/lib/format";
import { can } from "@/lib/guard/roles";
import { getOrg, staffOf } from "@/lib/platform/operators";

const LONDA = { id: null, displayName: "Londa" } as const;
const originOf = (): string | null => process.env.BETTER_AUTH_URL?.replace(/\/+$/, "") || null;

interface Owner {
  orgId: string;
  name: string;
  email: string;
}

/** The platform owners, to be told what the clockwork did about an operator's pilot. */
export async function platformOwners(): Promise<Owner[]> {
  return atGate(() => sql<Owner[]>`
    select o.id as "orgId", m.display_name as name, u.email
    from org_members m join orgs o on o.id = m.org_id join users u on u.id = m.user_id
    where o.kind = 'platform' and m.removed_at is null and 'platform_admin' = any(m.roles) order by m.created_at`);
}

/** Written to the operator's log and to Londa's own. Run inside the operator's scope. */
async function record(orgId: string, owners: readonly Owner[], action: AuditAction, operator: string, reason: string, meta: Record<string, unknown>): Promise<void> {
  const entry = { actor: LONDA, action, subject: { type: "operator", id: operator }, reason, meta };
  await logAccess({ orgId, ...entry });
  for (const platformOrg of new Set(owners.map((o) => o.orgId))) await inOrg(platformOrg, () => logAccess({ orgId: platformOrg, ...entry }));
}

export interface Billed {
  counted: number;
  reminded: number;
  ended: number;
}

/** One operator's pass. Run inside that operator's scope. */
export async function billingFor(orgId: string, now: Date): Promise<Billed> {
  const out: Billed = { counted: await countUsage(orgId, now), reminded: 0, ended: 0 };
  const standing = await getStanding(orgId);
  if (!standing || standing.stage !== "pilot" || !standing.pilotEndsAt) return out;
  const endsAt = standing.pilotEndsAt;
  const over = now >= endsAt;
  const mark = over ? null : reminderDue(endsAt, now, standing.pilotReminded);
  if (!over && mark === null) return out;
  if (over ? !(await endPilotIfOver(orgId, now)) : !(await claimPilotReminder(orgId, mark!))) return out;

  const [org, staff, owners] = await Promise.all([getOrg(orgId), staffOf(orgId), platformOwners()]);
  const operator = org?.name ?? "The operator";
  const origin = originOf();
  const admins = staff.filter((m) => m.email && can(m.roles, "team_and_settings.manage"));
  const last = formatDayWithYear(lastDayOf(endsAt));
  for (const person of admins) {
    const email = over ? pilotEndedEmail({ operator, name: person.displayName, endsAt, origin }) : pilotReminderEmail({ operator, name: person.displayName, endsAt, now, origin });
    await sendEmail({ to: person.email!, ...email, purpose: "billing" });
  }
  for (const owner of owners) {
    await sendEmail({
      to: owner.email,
      subject: over ? `${operator}: the pilot has ended. It is read-only` : `${operator}: the pilot ends in ${daysWords(daysLeft(endsAt, now))}`,
      body: [
        `Hello ${owner.name},`,
        "",
        over
          ? `The pilot at ${operator} ended on ${last}, and Londa made it read-only. Nothing was deleted. Give it more time, or agree terms, on the operator's page.`
          : `The pilot at ${operator} runs until the end of ${last}. When it ends Londa makes it read-only, unless it has more time or terms by then.`,
        `Its admins were told: ${admins.length === 0 ? "nobody, it has no admin with a sign-in" : admins.map((a) => a.displayName).join(", ")}.`,
        ...(origin ? ["", `${origin}/platform/operators/${orgId}`] : []),
      ].join("\n"),
      purpose: "billing",
    });
  }
  if (over) {
    out.ended += 1;
    await record(orgId, owners, "pilot.ended", operator, `The pilot ended on ${last}. Londa is read-only from here. Nothing is deleted.`, { endedAt: endsAt.toISOString(), told: admins.length });
  } else {
    out.reminded += 1;
    await record(orgId, owners, "pilot.reminded", operator, `The pilot ends on ${last}, in ${daysWords(daysLeft(endsAt, now))}. Its admins were told.`, { daysToGo: mark, told: admins.length });
  }
  return out;
}

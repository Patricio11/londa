"use server";

// The daily work: assign an owner, mark a Keep player contacted, record an action on a Protect
// player. Every one checks the role on the server, checks the player really is on that week's
// list, and is audited.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sql } from "@/db/client";
import { logAccess, logRefused } from "@/lib/audit/logAccess";
import { getClock } from "@/lib/clock";
import { can } from "@/lib/guard/roles";
import { getSession } from "@/lib/session";
import { contactRefusal, onList } from "@/lib/work/contact";
import { CONTACT_CHANNELS, PROTECT_ACTIONS } from "@/lib/work/kinds";

export interface WorkState {
  ok?: boolean;
  error?: string;
}

const WEEK = z.string().regex(/^\d{4}-W\d{2}$/);
const CODE = z.string().min(1).max(64);

function refresh(code: string): void {
  for (const path of ["/desk", "/keep", "/protect", `/players/${code}`]) revalidatePath(path);
}

const AssignInput = z.object({ weekId: WEEK, code: CODE, list: z.enum(["keep", "protect"]), ownerId: z.string().uuid().or(z.literal("")) });

export async function assignOwner(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  const input = AssignInput.safeParse(Object.fromEntries(form));
  if (!session || !input.success) return { error: "That could not be saved. Reload and try again." };
  const { weekId, code, list, ownerId } = input.data;
  const need = list === "keep" ? "keep.work" : "protect.work";
  if (!can(session.member.roles, need)) {
    await logRefused(session, "Your role does not assign players on this list.");
    return { error: "Your role does not assign players on this list." };
  }
  if (!(await onList(session.org.id, weekId, code, list, getClock().now()))) return { error: "This player is not on that list for this week." };

  const now = getClock().now();
  if (ownerId === "") {
    await sql`delete from assignments where org_id = ${session.org.id} and week_id = ${weekId} and list = ${list} and player_code = ${code}`;
  } else {
    // An owner must be someone at this operator who works this list.
    const owner = session.members.find((m) => m.id === ownerId);
    if (!owner || !can(owner.roles, need)) return { error: "That person does not work this list." };
    await sql`
      insert into assignments (org_id, week_id, list, player_code, owner_member_id, assigned_by_member_id, assigned_at)
      values (${session.org.id}, ${weekId}, ${list}, ${code}, ${ownerId}, ${session.member.id}, ${now.toISOString()}::timestamptz)
      on conflict (org_id, week_id, list, player_code) do update set
        owner_member_id = excluded.owner_member_id, assigned_by_member_id = excluded.assigned_by_member_id, assigned_at = excluded.assigned_at`;
  }
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "owner.assigned", subject: { type: "player", id: code },
    meta: { weekId, list, ownerId: ownerId || null },
  });
  refresh(code);
  return { ok: true };
}

const ContactInput = z.object({ weekId: WEEK, code: CODE, channel: z.enum(CONTACT_CHANNELS), offer: z.string().trim().max(200) });

export async function markContacted(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  const input = ContactInput.safeParse(Object.fromEntries(form));
  if (!session) return { error: "That could not be saved. Reload and try again." };
  if (!input.success) return { error: "Choose how the player was contacted." };
  if (!can(session.member.roles, "keep.work")) {
    await logRefused(session, "Your role does not work the Keep list.");
    return { error: "Your role does not work the Keep list." };
  }
  const { weekId, code, channel, offer } = input.data;
  const now = getClock().now();
  // Rule 1: the lock wins. The same decision the every-door test tries.
  const refusal = await contactRefusal(session.org.id, weekId, code, now);
  if (refusal) {
    await logRefused(session, refusal, { type: "player", id: code });
    return { error: refusal };
  }

  await sql`
    insert into contacts (org_id, week_id, player_code, channel, offer, by_member_id, by_label, at)
    values (${session.org.id}, ${weekId}, ${code}, ${channel}, ${offer}, ${session.member.id}, ${session.member.displayName}, ${now.toISOString()}::timestamptz)`;
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "keep.contacted", subject: { type: "player", id: code }, meta: { weekId, channel, offer },
  });
  refresh(code);
  return { ok: true };
}

const ActionInput = z.object({ weekId: WEEK, code: CODE, action: z.enum(PROTECT_ACTIONS), note: z.string().trim().min(1).max(1000) });

export async function recordAction(_: WorkState, form: FormData): Promise<WorkState> {
  const session = await getSession();
  if (!session) return { error: "That could not be saved. Reload and try again." };
  if (!can(session.member.roles, "protect.work")) {
    await logRefused(session, "Your role does not record actions on the Protect list.");
    return { error: "Your role does not record actions on the Protect list." };
  }
  const input = ActionInput.safeParse(Object.fromEntries(form));
  if (!input.success) {
    const fields = input.error.issues.map((i) => i.path[0]);
    return { error: fields.includes("action") ? "Choose what was done." : "Write a note. It is what the evidence pack shows for this action." };
  }
  const { weekId, code, action, note } = input.data;
  if (!(await onList(session.org.id, weekId, code, "protect", getClock().now()))) return { error: "This player is not on the Protect list for this week." };

  const now = getClock().now();
  await sql`
    insert into actions (org_id, week_id, player_code, action, note, by_member_id, by_label, at)
    values (${session.org.id}, ${weekId}, ${code}, ${action}, ${note}, ${session.member.id}, ${session.member.displayName}, ${now.toISOString()}::timestamptz)`;
  await logAccess({
    orgId: session.org.id, actor: session.member, action: "protect.action_recorded", subject: { type: "player", id: code }, reason: note, meta: { weekId, action },
  });
  refresh(code);
  return { ok: true };
}
